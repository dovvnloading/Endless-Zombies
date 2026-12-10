import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { WaveDirector, DIRECTOR_ROUND, DIRECTOR_CAPS, MAX_RELIEF_EXTENSION, encounterPressure } from '../src/wave-director.js';

const seeded=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
function setup(overrides={},options={}){
  const events=[];
  const sim=new Simulation({random:seeded(77),directorSeed:0,authoredEncounters:false,onEvent:e=>events.push(e),world:{
    bounds:{minX:-20,maxX:20,minZ:-20,maxZ:20},obstacles:[],stations:[],playerStart:{x:0,z:0},
    spawnPoints:[{x:-12,z:0},{x:12,z:0},{x:0,z:-12},{x:0,z:12}],...overrides},...options});
  sim.start();sim.round=DIRECTOR_ROUND-1;sim._nextWave();return {sim,events};
}
test('director rotates four distinct encounter identities and produces deterministic slot recipes',()=>{
  const ids=[];
  for(let r=DIRECTOR_ROUND;r<DIRECTOR_ROUND+4;r++){
    const a=new WaveDirector(r,36,123),b=new WaveDirector(r,36,123);
    ids.push(a.profile.id);
    for(let i=0;i<36;i++)assert.equal(a.nextType([],i),b.nextType([],i));
  }
  assert.equal(new Set(ids).size,4);
});
test('species caps include living arrivals and a rejected slot switches to a narrower fallback',()=>{
  const d=new WaveDirector(DIRECTOR_ROUND,36,0);
  for(let i=0;i<d.profile.recipe.length;i++){
    const desired=d.nextType([],i),cap=DIRECTOR_CAPS[desired];
    if(cap)assert.equal(d.nextType(Array.from({length:cap},()=>({type:desired,arrival:.65,dead:false})),i),'shambler');
  }
  const type=d.nextType([],0);
  d.reject();assert.equal(d.nextType([],0),type);assert.equal(d.accepted,0);
  d.reject();assert.equal(d.nextType([],0),'shambler');assert.equal(d.accepted,0);
  d.accept({x:0,z:0});assert.equal(d.consecutiveFailures,0);
});
test('relief extensions are bounded even under permanent extreme pressure',()=>{
  const d=new WaveDirector(DIRECTOR_ROUND,36,0);
  for(let i=0;i<d.profile.size;i++)d.accept({x:0,z:0});
  assert.equal(d.phase,'relief');
  d.tick(3,30);assert.equal(d.highPressure,true);
  let holds=0;
  while(!d.ready(.04)&&holds<100)holds++;
  assert.ok(holds<=Math.ceil(MAX_RELIEF_EXTENSION/.04)+1);
  assert.equal(d.ready(.04),true);
  d.accept({x:3,z:0});assert.equal(d.phase,'surge');
});
test('nearby active pressure excludes dead and frozen enemies and discounts arrivals',()=>{
  const player={x:0,z:0},e={type:'runner',x:1,z:0};
  const active=encounterPressure(player,[e],0);
  assert.ok(active>0);
  assert.equal(encounterPressure(player,[e],0,()=>true),0);
  assert.equal(encounterPressure(player,[{...e,dead:true}],0),0);
  assert.ok(encounterPressure(player,[{...e,arrival:.65}],0)<active);
  assert.ok(encounterPressure(player,[e],5)>active);
});
test('director diversifies similar validated anchors without creating new coordinates',()=>{
  const d=new WaveDirector(DIRECTOR_ROUND,36,0);
  const points=[{x:12,z:0},{x:-12,z:0},{x:0,z:12}];
  d.accept(points[0]);d.accept(points[0]);
  const p=d.selectSpawn(points,{x:0,z:0},0,()=>12);
  assert.ok(points.includes(p));assert.notEqual(p,points[0]);
});
test('director wave accounting and full completion remain correct across a round',()=>{
  const {sim,events}=setup();
  const budget=sim.unspawned;
  assert.equal(sim.snapshot().director.label,events.find(e=>e.type==='wave').encounter);
  sim.player.health=sim.player.maxHealth=100000;
  let maxAlive=0;
  const gaps=[];
  let previous=-1;
  for(let i=0;i<4000&&sim.phase==='wave';i++){
    sim.update(.04);
    const living=sim.enemies.filter(e=>!e.dead);
    maxAlive=Math.max(maxAlive,living.length);
    assert.equal(sim.waveSlot+sim.unspawned,budget);
    assert.equal(sim._director.accepted,sim.waveSlot);
    assert.equal(sim.remaining,sim.unspawned+living.length);
    assert.ok(living.length<=30);
    for(const [type,cap] of Object.entries(DIRECTOR_CAPS))assert.ok(living.filter(e=>e.type===type).length<=cap);
    if(sim.waveSlot!==previous){gaps.push(i);previous=sim.waveSlot;}
    // Deliberate liveness fixture, not a combat bot: release a slot every second.
    if(i%25===0&&living.length)sim._damageEnemy(living[0],10000,{source:'pistol'});
  }
  assert.equal(sim.phase,'intermission');
  assert.equal(sim.waveSlot,budget);
  assert.equal(sim._director.accepted,budget);assert.ok(maxAlive>1);
  assert.equal(events.filter(e=>e.type==='roundclear').length,1);
  assert.equal(sim.intermission,12);assert.ok(gaps.some((g,i)=>i&&g-gaps[i-1]>25));
});
test('impossible spawn geometry retains budget and bounded retries; pause/reset freeze or clear director',()=>{
  const {sim,events}=setup({bounds:{minX:-6,maxX:6,minZ:-6,maxZ:6},obstacles:[{minX:-6,maxX:6,minZ:-.5,maxZ:.5}],
    playerStart:{x:0,z:-3},spawnPoints:[{x:0,z:3}]});
  const budget=sim.unspawned;
  for(let i=0;i<80;i++)sim.update(.04);
  assert.equal(sim.unspawned,budget);assert.equal(sim.waveSlot,0);
  assert.ok(sim._director.rejected>=2&&sim._director.rejected<=7);
  assert.ok(!events.some(e=>e.type==='roundclear'));
  const before=sim._director.snapshot();sim.pause(true);sim.update(.2);
  assert.deepEqual(sim._director.snapshot(),before);
  sim.reset();assert.equal(sim._director,null);assert.equal(sim.snapshot().director,null);
});
test('old rounds and explicit baseline mode preserve the original scheduler',()=>{
  const {sim}=setup({}, {directorEnabled:false});assert.equal(sim._director,null);
  for(let i=0;i<17;i++)sim.update(.04);
  assert.equal(sim.waveSlot,1);assert.ok(sim.spawnTimer>0&&sim.spawnTimer<=.55);
  sim.reset();sim.start();sim.round=9;sim._nextWave();assert.equal(sim._director,null);
});

test('a directed wave prefers a safe connected alternate anchor over a close regional fallback',()=>{
  const {sim}=setup({bounds:{minX:-18,maxX:18,minZ:-90,maxZ:18},playerStart:{x:0,z:-60},
    spawnPoints:[{x:0,z:-58},{x:0,z:-72,vault:true}]});
  sim.spawnTimer=0;sim.update(.04);
  const enemy=sim.enemies.find(e=>!e.dead);assert.ok(enemy);
  assert.ok(Math.hypot(enemy.x-sim.player.x,enemy.z-sim.player.z)>5);
  assert.ok(enemy.z<-65);
});

test('calm encounter cadence remains close to baseline at both early and very late rounds',()=>{
  for(let round=11;round<=45;round++){
    const d=new WaveDirector(round,36,77);
    const baseline=Math.max(.28,1.15-round*.055);
    const mean=(d.interval*(d.profile.size-1)+d.relief)/d.profile.size;
    assert.ok(mean>=baseline*.75&&mean<=baseline*1.4,round+' mean '+mean);
    assert.ok(d.interval>=.20&&d.relief>=.75);
    assert.ok(d.relief>d.interval);
  }
});
test('pressure samples are bounded and cover reduces pressure without making it zero',()=>{
  const p={x:0,z:0},e={x:1,z:0,type:'runner'};
  const open=encounterPressure(p,[e],0),blocked=encounterPressure(p,[e],0,()=>false,()=>true);
  assert.ok(blocked>0&&blocked<open);
  const d=new WaveDirector(11,36,0);let queries=0;
  for(let i=0;i<25;i++)d.tick(.04,()=>{queries++;return 5;});
  assert.ok(queries>=4&&queries<=5,queries);
  assert.ok(d.pressure>0);
});

test('a kill immediately before a fatal attack cannot leave stale remaining contacts',()=>{
  const {sim,events}=setup();
  for(let i=0;i<2;i++){sim.spawnTimer=0;sim.update(.04);}
  const [victim,attacker]=sim.enemies;
  assert.ok(victim&&attacker);
  const budget=sim.unspawned+2;
  sim._damageEnemy(victim,10000,{source:'pistol'});
  assert.equal(sim.remaining,budget-1);
  Object.assign(attacker,{x:0,z:-.8,y:0,yaw:0,arrival:0,action:'swipe',actionTime:.01,stagger:0});
  sim.player.health=1;sim.spawnTimer=10;
  sim.update(.04);
  assert.equal(sim.phase,'gameover');assert.equal(sim.remaining,budget-1);
  assert.equal(events.at(-1).type,'gameover');
});
test('a lethal grenade stops subsequent barricade effects and publishes current wave accounting',()=>{
  const {sim,events}=setup();
  sim.spawnTimer=0;sim.update(.04);
  const enemy=sim.enemies[0];Object.assign(enemy,{x:1,z:0,y:0,arrival:0,health:1});
  sim.player.health=1;
  let barrierEffects=0;
  sim._blastBarricades=()=>{barrierEffects++;sim._emit('barricadehit');};
  sim._explode({id:1000,x:0,y:1.1,z:0});
  assert.equal(sim.phase,'gameover');assert.equal(enemy.dead,true);
  assert.equal(sim.remaining,sim.unspawned);
  assert.equal(barrierEffects,0);assert.equal(events.at(-1).type,'gameover');
});
