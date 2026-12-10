import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';
import { InfectedPerception, VISUAL_MEMORY, SOUND_MEMORY, SOUND_LIFETIME, NOISE_RANGE,
  MAX_NOISES, MAX_SEARCH_CHECKS, MAX_MEMORY_FIELDS, MEMORY_ROUTE_INTERVAL } from '../src/infected-perception.js';

const bounds={minX:-16,maxX:16,minZ:-16,maxZ:16};
const wall={minX:-.5,maxX:.5,minZ:-7,maxZ:7,minY:0,maxY:4};
function fixture(){
  const sim=new Simulation({directorSeed:42,random:()=>.5,world:{bounds,obstacles:[wall],stations:[],
    playerStart:{x:-3,z:1.8},spawnPoints:[{x:-3,z:-9},{x:4,z:9}]}});
  sim.start();sim.round=4;sim._nextWave();
  sim.player.health=sim.player.maxHealth=100000;
  sim.spawnTimer=999;
  return sim;
}
function spawn(sim,x,z,type='shambler'){
  const e=sim._spawnEnemy();
  assert.ok(e);
  Object.assign(e,SPECIES[type],{type,x,z,y:0,arrival:0,action:null,stagger:0,attackTimer:0});
  return e;
}
function advance(sim,seconds){
  for(let t=0;t<seconds-1e-8;t+=.04)sim.update(Math.min(.04,seconds-t));
}
const ready=(id,x=0,z=0,type='shambler')=>({id,x,z,type,radius:.32});
const no=()=>false,yes=()=>true;

test('sight loss freezes the copied observation and expires without refreshing from the hidden player',()=>{
  const p=new InfectedPerception(),e=ready(1),player={x:4,z:0};
  p.tick(.04,[e]);assert.equal(p.plan(e,player,true,yes,yes).mode,'track');
  player.x=9;
  p.tick(.04,[e]);
  const goal=p.plan(e,player,false,no,yes);
  assert.equal(goal.mode,'investigate');assert.deepEqual(goal.point,{x:4,z:0});
  assert.equal(p.contacts.get(e).source,'sight');
  p.tick(VISUAL_MEMORY,[e]);
  assert.equal(p.plan(e,player,false,no,yes).mode,'sweep');
  assert.equal(p.contacts.get(e).point,null);
  assert.equal(p.plan(e,player,true,yes,yes).mode,'track');
  assert.deepEqual(p.contacts.get(e).point,{x:9,z:0});
});

test('hearing uses copied sound origins, through-wall attenuation, and at most one conditional query per listener',()=>{
  const p=new InfectedPerception(),a=ready(1),dog=ready(2,0,0,'k9'),far=ready(3,-10,0);
  const point={x:6,z:0};p.sound(point,NOISE_RANGE.pistol,'shot');point.x=12;
  p.tick(.04,[a,dog,far]);
  let calls=0;const blocked=()=>{calls++;return false;};
  assert.equal(p.plan(a,point,false,blocked,yes).mode,'investigate');
  assert.deepEqual(p.contacts.get(a).point,{x:6,z:0});
  assert.equal(p.plan(far,point,false,blocked,yes).mode,'approach');
  assert.equal(p.plan(dog,point,false,blocked,yes).mode,'investigate');
  assert.equal(calls,0,'close attenuated cues need no ray; distant cues need none');
  p.sound({x:13,z:0},15,'shot');
  p.tick(.04,[a,dog,far]);
  const old=p.contacts.get(a).until;
  p.plan(a,point,false,blocked,yes);
  assert.equal(calls,1);assert.equal(p.contacts.get(a).until,old,'blocked new sound must not extend stale memory');
  p.plan(a,point,false,blocked,yes);assert.equal(calls,1,'one batch is consumed once');
  p.sound({x:12,z:0},15,'shot');
  p.tick(.04,[a,dog,far]);
  assert.equal(p.plan(a,point,false,yes,yes).mode,'investigate');
  assert.deepEqual(p.contacts.get(a).point,{x:12,z:0});
  p.tick(SOUND_MEMORY+.01,[a,dog,far]);
  assert.equal(p.plan(a,point,false,no,yes).mode,'sweep');
});

test('real displacement emits bounded footsteps with aim/walk/sprint ranges and silence when blocked',()=>{
  for(const style of ['aim','walk','sprint']){
    const p=new InfectedPerception(),player={x:0,z:0};
    for(let i=0;i<40;i++)p.movement(player,0,0,.04,style);
    assert.equal(p.noises.length,0);
    for(let i=0;i<8;i++){player.x+=.1;p.movement(player,.1,0,.04,style);}
    assert.equal(p.noises.length,1);
    assert.equal(p.noises[0].range,NOISE_RANGE[style]);
    assert.equal(p.noises[0].kind,'step');
    for(let i=0;i<20;i++)p.sound(player,15,'shot');
    assert.equal(p.noises.length,MAX_NOISES);
    p.tick(SOUND_LIFETIME+.01,[]);
    assert.equal(p.noises.length,0);
  }
});

test('sight supersedes sound, held or arriving bodies ignore old noise, and removed contacts release memory',()=>{
  const p=new InfectedPerception(),a=ready(1),b=ready(2),c=ready(3);
  p.sound({x:4,z:0},22,'blast');p.tick(.04,[a,b,c]);
  p.plan(a,{x:0,z:5},true,yes,yes);
  assert.deepEqual(p.contacts.get(a).point,{x:0,z:5});
  p.skip(b,'held');p.skip(c,'arrival');
  p.tick(.04,[a,b,c]);
  assert.equal(p.plan(b,{x:9,z:9},false,no,yes).mode,'approach');
  assert.equal(p.plan(c,{x:9,z:9},false,no,yes).mode,'approach');
  a.dead=true;p.tick(.04,[a,b]);
  assert.equal(p.contacts.has(a),false);assert.equal(p.contacts.has(c),false);
});

test('local search is deterministic, uses remembered position, and respects a shared probe budget',()=>{
  const p=new InfectedPerception(),enemies=Array.from({length:30},(_,i)=>ready(i+1));
  for(const e of enemies)p.sight(e,{x:0,z:0});
  p.tick(.04,enemies);let checks=0;
  for(const e of enemies){
    const goal=p.plan(e,{x:20,z:20},false,no,()=>{checks++;return false;});
    assert.ok(['search','sweep'].includes(goal.mode));
  }
  assert.equal(checks,MAX_SEARCH_CHECKS);
  assert.equal(p.debug().searchChecks,MAX_SEARCH_CHECKS);
  p.tick(VISUAL_MEMORY+.01,enemies);
  for(const e of enemies)assert.equal(p.plan(e,{x:20,z:20},false,no,yes).mode,'sweep');
  const e=ready(7),a=new InfectedPerception(),b=new InfectedPerception();
  for(const q of [a,b]){q.sight(e,{x:0,z:0});q.tick(.04,[e]);}
  const ga=a.plan(e,{x:20,z:20},false,no,yes),gb=b.plan(e,{x:-20,z:-20},false,no,yes);
  assert.equal(ga.mode,'search');assert.deepEqual(ga.point,gb.point);
  assert.ok(Math.abs(Math.hypot(ga.point.x,ga.point.z)-1.8)<1e-8);
});

test('memory field cache shares exact requests, throttles builds and evicts old entries',()=>{
  const p=new InfectedPerception();let builds=0;
  const create=()=>({n:++builds});
  const first=p.flowFor('a',create);assert.equal(p.flowFor('a',create),first);
  assert.equal(p.flowFor('b',create),null);assert.equal(builds,1);
  for(let i=0;i<6;i++){p.tick(MEMORY_ROUTE_INTERVAL,[]);assert.ok(p.flowFor('b'+i,create));}
  assert.equal(builds,7);assert.equal(p.routes.size,MAX_MEMORY_FIELDS);
  assert.ok(!p.routes.has('a'));
  p.clearRoutes();assert.equal(p.routes.size,0);
});

test('real infected investigates a last-seen position, searches, falls back, and reacquires with current sight',()=>{
  const sim=fixture(),e=spawn(sim,-3,-2);
  sim.update(.04);
  assert.equal(sim.perception.contacts.get(e).mode,'track');
  const remembered={...sim.perception.contacts.get(e).point};
  const oldZ=e.z;
  Object.assign(sim.player,{x:3,z:-2});
  assert.equal(sim._lineOpen(e,sim.player,.05),false);
  sim.update(.04);
  assert.equal(sim.perception.contacts.get(e).mode,'investigate');
  assert.deepEqual(sim.perception.contacts.get(e).point,remembered);
  assert.ok(e.z>oldZ,'pursuit advances toward remembered location, not current hidden player');
  const modes=new Set();
  for(let i=0;i<150;i++){
    sim.update(.04);modes.add(sim.perception.contacts.get(e).mode);
    assert.ok(sim._walkable(e.x,e.z,e.radius));
  }
  assert.ok(modes.has('search'),'arriving near memory must search');
  assert.ok(modes.has('sweep'),'memory cannot hold the wave indefinitely');
  Object.assign(sim.player,{x:-4,z:e.z});
  sim.update(.04);
  assert.equal(sim.perception.contacts.get(e).mode,'track');
});

test('actual gunshot investigates a shared sensed point around cover and dry-fire does not emit a cue',()=>{
  const sim=fixture(),a=spawn(sim,-2.5,0),b=spawn(sim,-2.5,-1.4);
  Object.assign(sim.player,{x:2.5,z:0});
  assert.equal(sim.shoot({direction:{x:0,y:0,z:1}}),true);
  Object.assign(sim.player,{x:2.5,z:1});
  sim.update(.04);
  const p=sim.perception;
  for(const e of [a,b]){
    const state=p.contacts.get(e);
    assert.equal(state.mode,'investigate');assert.equal(state.source,'shot');
    assert.deepEqual(state.point,{x:2.5,z:0});
    assert.ok(sim._walkable(e.x,e.z,e.radius));
  }
  assert.equal(p.debug().fieldBuilds,1);
  assert.ok(p.debug().fieldHits>=1);
  assert.equal(p.debug().fields,1);
  const serial=p.serial;sim.shotCooldown=0;sim.weapon.ammo=0;
  assert.equal(sim.shoot({direction:{x:0,y:0,z:1}}),false);
  assert.equal(p.serial,serial);
  sim.setWorld(sim.world);assert.equal(p.routes.size,0);
});

test('explosion emits a cue at its actual origin and perception is scoped to directed simulation time',()=>{
  const sim=fixture();
  sim._explode({id:99,x:10,y:1,z:10});
  assert.equal(sim.perception.noises.at(-1).kind,'blast');
  assert.equal(sim.perception.noises.at(-1).x,10);assert.equal(sim.perception.noises.at(-1).z,10);
  const p=sim.perception,time=p.time;
  sim.pause(true);sim.update(1);assert.equal(p.time,time);
  sim.pause(false);advance(sim,.12);assert.ok(p.time>time);
  sim.start();assert.equal(sim.perception,null);
  sim.round=3;sim._nextWave();assert.equal(sim.perception,null);
  sim._nextWave();assert.ok(sim.perception);assert.notEqual(sim.perception,p);
  assert.equal(sim.perception.noises.length,0);
});
