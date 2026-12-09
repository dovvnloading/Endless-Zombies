import test from 'node:test';
import assert from 'node:assert/strict';
import { ALIVE_CAP, FIRST_DELAY, createWavePlan, encounterForRound, HordeDirector } from '../src/wave-director.js';
import { Simulation } from '../src/simulation.js';

const caps = { k9:3, brute:2, mutant:2 };
const world = { bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12}, obstacles:[], stations:[],
  playerStart:{x:0,z:0}, spawnPoints:[{x:0,z:9},{x:9,z:0},{x:-9,z:0},{x:0,z:-9}] };

function fixture(round, overrides = {}) {
  const events = [];
  const sim = new Simulation({random:()=>.5,world:{...world,...overrides},onEvent:e=>events.push(e)});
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
    assert.equal(sim.director,null);
    assert.equal(sim.spawnTimer,.6);
    assert.equal(sim.unspawned,6+3*(round-1));
    assert.equal(events.at(-1).horde,undefined);
  }
  assert.deepEqual([5,6,7,8].map(r=>encounterForRound(r).id),['hunt','breach','frequency','hunt']);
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
  for(const round of [5,6,7,24,100]){
    const {sim,events}=fixture(round),plan=sim.director.plan;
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
    assert.equal(sim.snapshot().nextEncounter.id,encounterForRound(round+1).id);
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
  const plan=sim.director.plan;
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
  assert.equal(sim.waveSlot,1);
  assert.equal(sim.unspawned,plan.total-1);
  sim._hurt(1000,{x:0,z:0});
  assert.equal(sim.phase,'gameover');
  const afterDeath=events.length; advance(sim,10);
  assert.equal(events.length,afterDeath);
  assert.equal(sim.snapshot().horde,null);
  sim.start();
  assert.equal(sim.director,null);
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
  assert.equal(sim.director.retries,2);
  assert.equal(sim.snapshot().horde.phase,'blocked');
  assert.ok(!events.some(e=>e.type==='spawn'||e.type==='roundclear'));
  sim.world.spawnPoints.push({x:0,z:9});
  advance(sim,.5);
  assert.equal(sim.waveSlot,1);
  assert.equal(sim.unspawned,total-1);
  assert.equal(sim.enemies[0].type,'shambler');
  assert.equal(sim.director.retries,0);
});

test('directed close concealed arrivals receive the normal surfacing warning',()=>{
  const {sim}=fixture(5,{spawnPoints:[{x:0,z:2}]});
  const e=sim._spawnEnemy();
  assert.ok(e);
  assert.equal(e.arrival,.65);
  assert.ok(e.y<0);
});
