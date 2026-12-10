import test from 'node:test';
import assert from 'node:assert/strict';
import { ALIVE_CAP, FIRST_DELAY, WARNING_SECONDS, createWavePlan, encounterForRound, HordeDirector } from '../src/wave-director.js';
import { Simulation } from '../src/simulation.js';
import { hordeHud, hordeWarningText } from '../src/horde-hud.js';

const caps = { k9:3, brute:2, mutant:2 };
const world = { bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12}, obstacles:[], stations:[],
  playerStart:{x:0,z:0}, spawnPoints:[{x:0,z:9},{x:9,z:0},{x:-9,z:0},{x:0,z:-9}] };

function fixture(round, overrides = {}) {
  const events = [];
  const sim = new Simulation({random:()=>.5,intelligenceEnabled:false,world:{...world,...overrides},onEvent:e=>events.push(e)});
  sim.start();
  sim.round=round-1; sim._nextWave();
  // Scheduler isolation: real spawning/placement, but no pursuit, damage,
  // corpse updates or player skill assumptions.
  sim._updateEnemies=()=>{};
  return {sim,events};
}

function advance(sim, seconds) {
  for(let t=0;t<seconds-1e-8;t+=.04) sim.update(Math.min(.04,seconds-t));
}

test('rounds 1–4 retain legacy schedules and later plans are finite, deterministic and distinct', () => {
  for(let round=1;round<=4;round++){
    assert.equal(createWavePlan(round),null);
    const {sim,events}=fixture(round);
    assert.equal(sim._director,null);
    assert.equal(sim.spawnTimer,.6);
    assert.equal(sim.unspawned,6+3*(round-1));
    assert.equal(events.at(-1).horde,undefined);
  }
  assert.deepEqual([5,6,7].map(r=>encounterForRound(r).id),['hunt','breach','frequency']);
  for(let round=5;round<=500;round++){
    const plan=createWavePlan(round), slots=plan.groups.flatMap(group=>group.species);
    assert.deepEqual(plan,createWavePlan(round));
    assert.equal(plan.total,Math.min(60,6+3*(round-1)));
    assert.equal(slots.length,plan.total);
    assert.ok(plan.cadence>=.28);
    let offset=0;
    for(const group of plan.groups){
      assert.equal(group.start,offset);
      assert.ok(group.species.length>=1&&group.species.length<=6);
      offset+=group.species.length;
      assert.equal(group.end,offset);
      assert.ok(group.delay>=FIRST_DELAY&&group.delay<=4.45);
    }
    assert.equal(offset,plan.total);
  }
  const compositions=[5,6,7].map(round=>createWavePlan(round).groups.flatMap(g=>g.species));
  assert.ok(compositions[0].filter(t=>t==='runner'||t==='k9').length/compositions[0].length>.5);
  assert.ok(compositions[1].filter(t=>t==='brute'||t==='mutant').length>1);
  assert.ok(createWavePlan(7).groups[1].delay>createWavePlan(5).groups[1].delay);
});

test('each authored slot respects live special caps, ignores corpses and falls back after two retries', () => {
  for(const round of [5,6,7]){
    const plan=createWavePlan(round),director=new HordeDirector(plan);
    for(const group of plan.groups)for(let slot=group.start;slot<group.end;slot++){
      const desired=group.species[slot-group.start], cap=caps[desired];
      assert.equal(director.nextType(slot,[]),desired);
      if(cap){
        const enemies=Array.from({length:cap},()=>({type:desired,dead:false,arrival:.4}));
        assert.equal(director.nextType(slot,enemies),'shambler');
        enemies[0].dead=true;
        assert.equal(director.nextType(slot,enemies),desired);
      }
      director.rejectSpawn(); assert.equal(director.nextType(slot,[]),desired);
      director.rejectSpawn(); assert.equal(director.nextType(slot,[]),'shambler');
      director.afterSpawn(slot+1,{x:0,z:0},[],{x:10,z:10});
    }
  }
});

test('group pressure grants one bounded recovery window without consuming slots or changing composition',()=>{
  const plan=createWavePlan(7),director=new HordeDirector(plan),player={x:0,z:0};
  const slot=plan.groups[0].end;
  const contacts=Array.from({length:4},()=>({x:1,z:2,dead:false}));
  const normal=director.afterSpawn(slot,{x:1,z:2},[],player);
  const pressured=director.afterSpawn(slot,{x:1,z:2},contacts,player);
  assert.ok(Math.abs(pressured-normal-1.2)<1e-8);
  assert.equal(director.afterSpawn(slot,{x:1,z:2},contacts.map(e=>({...e,dead:true})),player),normal);
  assert.equal(director.afterSpawn(slot-1,{x:1,z:2},contacts,player),plan.cadence);
  assert.equal(director.nextType(slot,[]),plan.groups[1].species[0]);
  assert.equal(director.view(slot,pressured,4).phase,'lull');
  assert.equal(director.view(slot,1,4).phase,'warning');
  assert.equal(director.takeWarning(slot,2),false);
  assert.equal(director.takeWarning(slot,1.25),true);
  assert.equal(director.takeWarning(slot,0),false);
  assert.equal(director.view(slot+1,.2,4).phase,'surge');
  assert.equal(director.view(slot,0,ALIVE_CAP).phase,'holding');
  assert.equal(director.view(plan.total,0,1).phase,'cleanup');
});

test('route spread only chooses from already legal candidates and falls back safely',()=>{
  const d=new HordeDirector(createWavePlan(5)),player={x:0,z:0};
  const east={x:9,z:0},west={x:-9,z:0},north={x:0,z:-9},east2={x:8,z:1};
  d.afterSpawn(1,east,[],player);
  assert.deepEqual(d.spreadCandidates([east,west,north],player),[west,north]);
  assert.deepEqual(d.spreadCandidates([east,east2],player),[east,east2]);
  assert.deepEqual(d.spreadCandidates([east],player),[east]);
});

test('real scheduler delivers every slot with staged lulls, one warning per later group and unchanged clear rewards',()=>{
  for(const round of [5,6,7,10,24,100]){
    const {sim,events}=fixture(round),plan=sim._director.plan;
    const arrivals=[];
    for(let step=0;step<4000&&sim.phase==='wave';step++){
      sim.update(.04);
      if(sim.enemies.length){
        assert.equal(sim.enemies.length,1,'never batch spawn in one substep');
        arrivals.push({time:sim.elapsed,type:sim.enemies[0].type});
        assert.equal(sim.waveSlot+sim.unspawned,plan.total);
        assert.equal(sim.remaining,sim.unspawned+1);
        assert.ok(sim._walkable(sim.enemies[0].x,sim.enemies[0].z,sim.enemies[0].radius));
        sim.enemies=[];
      }
    }
    assert.equal(arrivals.length,plan.total);
    assert.equal(sim.phase,'intermission');
    assert.equal(sim.intermission,12);
    assert.equal(sim.player.points,500+100+50*round);
    assert.equal(sim.grenades,4);
    assert.equal(sim.snapshot().nextEncounter.id,encounterForRound(round+1,sim._runDirectorSeed).id);
    assert.equal(sim.snapshot().horde,null);
    assert.equal(events.filter(e=>e.type==='hordewarning').length,plan.groups.length-1);
    assert.deepEqual(arrivals.map(e=>e.type),plan.groups.flatMap(g=>g.species));
    for(const group of plan.groups.slice(1)){
      const gap=arrivals[group.start].time-arrivals[group.start-1].time;
      assert.ok(gap>=group.delay-.00001,'group gap was bypassed');
      assert.ok(gap<=group.delay+.041,'unexpected delay in unobstructed arena');
    }
  }
});

test('alive cap holds a pending slot, pause freezes its warning and reset discards director state',()=>{
  const {sim,events}=fixture(6);
  const plan=sim._director.plan;
  sim.enemies=Array.from({length:ALIVE_CAP},()=>({dead:false,type:'shambler',x:0,z:8,radius:.32}));
  advance(sim,2);
  assert.equal(sim.waveSlot,0);
  assert.equal(sim.unspawned,plan.total);
  assert.equal(sim.snapshot().horde.phase,'holding');
  const before=sim.snapshot(),eventCount=events.length;
  sim.pause(true); advance(sim,10);
  assert.equal(sim.elapsed,before.elapsed);
  assert.deepEqual(sim.snapshot().horde,before.horde);
  assert.equal(events.length,eventCount);
  sim.pause(false); sim.enemies=[]; sim.update(.04);
  assert.equal(sim.waveSlot,0,'a held slot must warn again before arrival');
  assert.equal(events.at(-1).type,'hordewarning');
  assert.equal(events.at(-1).reason,'capacity');
  advance(sim,WARNING_SECONDS+.04);
  assert.equal(sim.waveSlot,1);
  assert.equal(sim.unspawned,plan.total-1);
  sim._hurt(1000,{x:0,z:0});
  assert.equal(sim.phase,'gameover');
  const afterDeath=events.length; advance(sim,10);
  assert.equal(events.length,afterDeath);
  assert.equal(sim.snapshot().horde,null);
  sim.start();
  assert.equal(sim._director,null);
  assert.equal(sim.snapshot().horde,null);
  assert.equal(sim.snapshot().nextEncounter,null);
});

test('failed placement retains slot, retries slowly, and impossible maps never falsely clear',()=>{
  const {sim,events}=fixture(5,{spawnPoints:[{x:0,z:-9}],
    obstacles:[{minX:-12,maxX:12,minZ:-5,maxZ:-4}]});
  const total=sim.unspawned;
  advance(sim,3);
  assert.equal(sim.unspawned,total);
  assert.equal(sim.remaining,total);
  assert.equal(sim.waveSlot,0);
  assert.equal(sim._director.horde.retries,2);
  assert.equal(sim.snapshot().horde.phase,'blocked');
  assert.ok(!events.some(e=>e.type==='spawn'||e.type==='roundclear'));
  sim.world.spawnPoints.push({x:0,z:9});
  advance(sim,.5);
  assert.equal(sim.waveSlot,1);
  assert.equal(sim.unspawned,total-1);
  assert.equal(sim.enemies[0].type,'shambler');
  assert.equal(sim._director.horde.retries,0);
});

test('directed close concealed arrivals receive the normal surfacing warning',()=>{
  const {sim}=fixture(5,{spawnPoints:[{x:0,z:2}]});
  const e=sim._spawnEnemy();
  assert.ok(e);
  assert.equal(e.arrival,.65);
  assert.ok(e.y<0);
});

test('seeded decks preserve introductions, cover all encounters, avoid adjacent repeats and support random access',()=>{
  const unique=new Set();
  for(const seed of [0,1,7,123456,0xffffffff,0x80000000]){
    let prior=encounterForRound(7,seed).id;
    const normal=Array.from({length:1100},(_,i)=>i+8).filter(r=>r%10!==0);
    for(let index=0;index+2<normal.length;index+=3){
      const rounds=normal.slice(index,index+3),block=rounds.map(r=>encounterForRound(r,seed).id);
      assert.equal(new Set(block).size,3);
      assert.notEqual(block[0],prior);
      prior=block[2];
      for(let i=0;i<3;i++){
        const p=createWavePlan(rounds[i],seed);
        assert.equal(p.encounter.id,block[i]);
        assert.equal(p.groups.flatMap(g=>g.species).length,p.total);
        assert.deepEqual(p,createWavePlan(rounds[i],seed));
      }
    }
    for(let round=10;round<=1000;round+=10)assert.equal(encounterForRound(round,seed).id,'containment');
    unique.add(Array.from({length:12},(_,i)=>encounterForRound(i+8,seed).id).join());
    assert.equal(createWavePlan(1e9,seed).total,60);
  }
  assert.ok(unique.size>1);
  const late={};
  for(let r=23;r<29;r++){
    const p=createWavePlan(r,3);late[p.encounter.id]=p.cadence;
  }
  assert.deepEqual(late,{hunt:.34,breach:.42,frequency:.28});
  const patterns=new Set(Array.from({length:20},(_,seed)=>JSON.stringify(createWavePlan(51,seed).groups.map(g=>g.species))));
  assert.ok(patterns.size>3,'later squads must vary beyond encounter identity');
});

test('one run seed survives combat RNG draws and intermission preview matches the next real wave',()=>{
  let draws=0;
  const sim=new Simulation({world,random:()=>{draws++;return .12345;},directorSeed:42});
  sim.start();sim.round=3;sim._nextWave();
  assert.equal(draws,0,'do not draw director randomness in the introduction');
  assert.equal(sim._runDirectorSeed,42);
  sim._nextWave();
  assert.equal(sim._runDirectorSeed,42);
  assert.equal(draws,0,'explicit QA seed does not consume combat RNG');
  sim.round=7;sim._clearWave();
  const preview=sim.snapshot().nextEncounter;
  for(let i=0;i<100;i++)sim.random();
  sim._nextWave();
  assert.equal(sim._director.plan.encounter.id,preview.id);
  assert.deepEqual(sim._director.plan,createWavePlan(8,42));
  sim.start();assert.equal(sim._runDirectorSeed,42);
  sim.round=4;sim._nextWave();assert.equal(sim._runDirectorSeed,42);
  const defaultSim=new Simulation({world,random:()=>.25});
  defaultSim.start();defaultSim.round=4;defaultSim._nextWave();
  assert.equal(defaultSim._runDirectorSeed,0x40000000);
});

test('cap stalls suppress stale group warnings and re-arm a single full countdown before a resumed spawn',()=>{
  const {sim,events}=fixture(7),plan=sim._director.plan;
  // Deliver opening group normally, then force the cap before the next warning.
  for(let step=0;step<200&&sim.waveSlot<plan.groups[0].end;step++){
    sim.update(.04);sim.enemies=[];
  }
  const slot=sim.waveSlot,warningCount=events.filter(e=>e.type==='hordewarning').length;
  sim.enemies=Array.from({length:ALIVE_CAP},()=>({type:'shambler',dead:false,x:0,z:8,radius:.32}));
  advance(sim,10);
  assert.equal(sim.spawnTimer,0);
  assert.equal(sim.waveSlot,slot);
  assert.equal(sim.snapshot().horde.phase,'holding');
  assert.equal(sim.snapshot().horde.seconds,null);
  assert.equal(events.filter(e=>e.type==='hordewarning').length,warningCount);
  sim.enemies=[];
  sim.update(.04);
  assert.equal(sim.spawnTimer,WARNING_SECONDS);
  assert.equal(sim.snapshot().horde.phase,'warning');
  assert.equal(events.at(-1).reason,'capacity');
  advance(sim,1.2);
  assert.equal(sim.waveSlot,slot);
  advance(sim,.08);
  assert.equal(sim.waveSlot,slot+1);
  assert.equal(events.filter(e=>e.type==='hordewarning').length,warningCount+1);
});

test('mid-squad cap recovery also warns; a long cap hold never causes a batch spawn',()=>{
  const {sim,events}=fixture(24);
  advance(sim,FIRST_DELAY+.04);
  assert.equal(sim.waveSlot,1);
  sim.enemies=Array.from({length:ALIVE_CAP},()=>({type:'shambler',dead:false,x:0,z:8,radius:.32}));
  advance(sim,3);
  sim.enemies=[];
  sim.update(.25);
  assert.equal(sim.waveSlot,1);
  assert.equal(sim.snapshot().horde.phase,'warning');
  assert.equal(events.filter(e=>e.type==='hordewarning').length,1);
  advance(sim,WARNING_SECONDS+.04);
  assert.equal(sim.waveSlot,2);
  assert.equal(sim.enemies.length,1);
});

test('successive cap recoveries within one squad produce distinct accessible warnings',()=>{
  const {sim,events}=fixture(24);
  advance(sim,FIRST_DELAY+.04);
  assert.equal(sim.waveSlot,1);
  // Fill the cap with stationary contacts to isolate the scheduler. Releasing
  // one place at a time causes two genuine holds/resumptions in group one.
  sim.enemies=Array.from({length:ALIVE_CAP},()=>({type:'shambler',dead:false,x:0,z:8,radius:.32}));
  const warnings=[];
  for(let i=0;i<2;i++){
    advance(sim,2);
    assert.equal(sim.snapshot().horde.phase,'holding');
    const slot=sim.waveSlot;
    sim.enemies.shift();
    sim.update(.04);
    const event=events.at(-1);
    assert.equal(event.type,'hordewarning');
    assert.equal(event.reason,'capacity');
    assert.equal(event.horde.group,1);
    assert.equal(event.horde.pending,sim.unspawned);
    assert.equal(sim.spawnTimer,WARNING_SECONDS);
    warnings.push(hordeWarningText(event.horde,event.reason));
    assert.match(warnings.at(-1),new RegExp(event.horde.pending+' contacts still to arrive this wave'));
    advance(sim,WARNING_SECONDS+.04);
    assert.equal(sim.waveSlot,slot+1);
    assert.equal(sim.enemies.length,ALIVE_CAP);
  }
  // main.js deliberately skips unchanged live-region text. Both real events
  // must have different copy, even though the encounter/group are identical.
  assert.notEqual(warnings[0],warnings[1]);
  assert.equal(events.filter(e=>e.type==='hordewarning').length,2);
  assert.match(hordeWarningText({name:'THE HUNT',group:4,groups:4,pending:1},'capacity'),/1 contact still to arrive this wave/);
});

test('pressure recovery ignores arriving, vault-held and occluded contacts',()=>{
  const d=new HordeDirector(createWavePlan(7)),p={x:0,z:0},slot=d.plan.groups[0].end;
  const contacts=Array.from({length:4},()=>({x:1,z:2,dead:false}));
  const normal=d.afterSpawn(slot,p,[],p);
  for(const kind of ['arrival','listening','dead']){
    const modified=contacts.map((e,i)=>i===0?{...e,[kind]:kind==='arrival'?.1:true}:e);
    assert.equal(d.afterSpawn(slot,p,modified,p),normal);
  }
  assert.equal(d.afterSpawn(slot,p,contacts,p,e=>e!==contacts[0]),normal);
  assert.ok(d.afterSpawn(slot,p,contacts,p)>normal);
});

test('regional preference yields to a distant legal anchor before accepting a close arrival',()=>{
  const {sim}=fixture(5,{bounds:{minX:-20,maxX:20,minZ:-80,maxZ:20},
    playerStart:{x:0,z:0},spawnPoints:[{x:0,z:2},{x:0,z:-65,vault:true}]});
  const enemy=sim._spawnEnemy();
  assert.ok(enemy);
  assert.equal(enemy.z,-65);
});

test('close fallback chooses the furthest viable point and gives a K9 a brief post-surface grace',()=>{
  const {sim,events}=fixture(5,{spawnPoints:[{x:0,z:1},{x:0,z:2.8}]});
  sim.waveSlot=2; // Hunt opening's K9 slot.
  const e=sim._spawnEnemy();
  assert.equal(e.type,'k9');
  assert.ok(Math.hypot(e.x,e.z)>3.9);
  assert.equal(e.arrival,.65);
  assert.equal(e.specialCooldown,1.4);
  assert.equal(events.at(-1).closeArrival,true);
});

test('spawn listeners observe the accepted slot and finite budget atomically',()=>{
  const {sim}=fixture(5);
  const total=sim.unspawned;
  let observed;
  sim.onEvent=e=>{
    if(e.type==='spawn') observed={slot:sim.waveSlot,unspawned:sim.unspawned,snapshot:sim.snapshot(),timer:sim.spawnTimer};
  };
  advance(sim,FIRST_DELAY+.04);
  assert.equal(observed.slot,1);
  assert.equal(observed.unspawned,total-1);
  assert.equal(observed.snapshot.remaining,total);
  assert.equal(observed.snapshot.horde.pending,total-1);
  assert.equal(observed.snapshot.horde.active,1);
  assert.ok(observed.timer>0);
});

test('HUD distinguishes living and pending contacts and does not promise an arrival during a hold or retry',()=>{
  const d=new HordeDirector(createWavePlan(5));
  const lull=d.view(4,2.1,0);
  assert.deepEqual(hordeHud(lull,null),{primary:'14 LEFT · 0 ACTIVE',secondary:'HUNT 2/4 · LULL 3s',phase:'lull'});
  assert.match(hordeHud(d.view(4,1.1,2),null).secondary,/INBOUND 2s/);
  assert.match(hordeHud(d.view(4,0,ALIVE_CAP),null).secondary,/HOLD$/);
  d.rejectSpawn();
  assert.match(hordeHud(d.view(4,.5,2),null).secondary,/RETRY$/);
  assert.match(hordeHud(d.view(d.plan.total,0,2),null).secondary,/SWEEP$/);
  assert.equal(hordeHud(null,encounterForRound(6)).secondary,'NEXT · THE BREACH');
  assert.match(hordeWarningText(lull,'group'),/group 2 of 4 inbound/);
  assert.match(hordeWarningText(lull,'capacity'),/reinforcements resuming/);
});

test('actual pursuit and repeated kills complete directed waves with finite populations and no budget loss',()=>{
  const sim=new Simulation({world,random:()=>.5,directorSeed:17});
  for(const round of [5,6,7,10,25,30]){
    sim.start();sim.round=round-1;sim._nextWave();
    sim.player.maxHealth=sim.player.health=100000;
    const total=sim.unspawned;
    let kills=0;
    for(let step=0;step<5000&&sim.phase==='wave';step++){
      sim.update(.04);
      if(sim.phase!=='wave') break;
      const living=sim.enemies.filter(e=>!e.dead);
      assert.ok(living.length<=ALIVE_CAP);
      assert.equal(sim.waveSlot+sim.unspawned,total);
      assert.equal(sim.remaining,living.length+sim.unspawned);
      if(step%25===0){
        const target=living.find(e=>!e.arrival);
        if(target){
          sim._damageEnemy(target,target.health+1000,{source:'melee',direction:{x:0,y:0,z:-1}});
          kills++;
        }
      }
    }
    assert.equal(sim.phase,'intermission');
    assert.equal(kills,total);
    assert.equal(sim.kills,total);
  }
});
