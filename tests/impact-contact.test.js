import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';
import { applyInfectedImpact, sweepImpactBody } from '../src/impact-physics.js';

function arena(obstacles=[]){
  const events=[],sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{
    bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12},obstacles,stations:[],
    playerStart:{x:0,z:8},spawnPoints:[{x:0,z:-8}]}});
  sim.start();sim.phase='wave';sim.round=1;sim.unspawned=0;
  return {sim,events};
}
function creature(sim,x,z=0,type='shambler',health=500){
  const e=sim._spawnEnemy();assert.ok(e);
  return Object.assign(e,SPECIES[type],{type,x,y:0,z,yaw:0,arrival:0,health,maxHealth:health,attackTimer:3,speed:0});
}
const dir={x:1,y:0,z:0};
function shove(e){for(let i=0;i<12;i++)applyInfectedImpact(e,40,{source:'shotgun',direction:dir});}
test('swept discs detect a thin contact and ignore separating overlaps',()=>{
  const hit=sweepImpactBody({x:0,z:0},{x:4,z:0},{x:2,z:0},.6);
  assert.ok(Math.abs(hit.t-.35)<1e-9);
  assert.equal(hit.normal.x,-1);
  assert.equal(sweepImpactBody({x:0,z:0},{x:-1,z:0},{x:.2,z:0},.6),null);
});
test('strong impacts transfer momentum to neighbors without awarding damage or points',()=>{
  const {sim,events}=arena(),a=creature(sim,0),b=creature(sim,.76);
  const points=sim.player.points;shove(a);
  sim._updateEnemies(.04);
  assert.ok(b.impactPhysics?.vx>0);
  assert.equal(b.x,.76,'transfer is deferred until after movement');
  assert.equal(a.health,500);assert.equal(b.health,500);
  assert.equal(sim.player.points,points);assert.equal(sim.kills,0);
  assert.equal(events.filter(e=>e.type==='bodycontact'&&e.kind==='body').length,1);
  sim._updateEnemies(.04);assert.ok(b.x>.76);
});
test('a wall contact records a secondary reaction and a bounded physical contact event',()=>{
  const {sim,events}=arena([{minX:.5,maxX:.53,minZ:-4,maxZ:4,maxY:3}]),e=creature(sim,0);
  shove(e);
  for(let i=0;i<40;i++)sim._updateEnemies(.04);
  assert.ok(e.x<=.18+1e-6);assert.equal(e.impactPhysics.vx,0);
  assert.equal(e.impactPhysics.contact.kind,'wall');
  assert.equal(events.filter(e=>e.type==='bodycontact'&&e.kind==='wall').length,1);
});
test('repeated explosions can disturb recent dead bodies but never duplicate kills or loot',()=>{
  const {sim,events}=arena(),e=creature(sim,0,0,'shambler',30);
  sim._damageEnemy(e,100,{source:'pistol',direction:dir});
  for(let i=0;i<30;i++)sim._updateEnemies(.04);
  const x=e.x,points=sim.player.points,loot=sim.pickups.length;
  sim._explode({id:20,x:-2,y:.3,z:0});
  assert.ok(e.impactPhysics.disturbance?.force>0);
  let peak=0;
  for(let i=0;i<30;i++){sim._updateEnemies(.04);peak=Math.max(peak,e.impactPhysics.lift);}
  assert.ok(peak>0);assert.ok(e.x>x);
  assert.equal(sim.kills,1);assert.equal(sim.player.points,points);assert.equal(sim.pickups.length,loot);
  assert.equal(events.filter(e=>e.type==='corpseimpact').length,1);
  assert.ok(events.some(e=>e.type==='bodycontact'&&e.kind==='floor'));
});
test('cover blocks body momentum transfer',()=>{
  const {sim}=arena([{minX:.45,maxX:.50,minZ:-4,maxZ:4,maxY:3}]),a=creature(sim,0),b=creature(sim,.85);
  shove(a);for(let i=0;i<15;i++)sim._updateEnemies(.04);
  assert.equal(b.impactPhysics,undefined);
  assert.ok(a.x<=.13+1e-6);
});

test('cover attenuates a secondary blast on a corpse',()=>{
  function disturb(blocked){
    const {sim}=arena(blocked?[{minX:-.7,maxX:-.6,minZ:-4,maxZ:4,maxY:3}]:[]);
    const e=creature(sim,0,0,'shambler',30);
    sim._damageEnemy(e,100,{source:'pistol',direction:dir});
    for(let i=0;i<30;i++)sim._updateEnemies(.04);
    sim._explode({id:20,x:-2,y:.3,z:0});
    return e.impactPhysics.disturbance?.force||0;
  }
  const clear=disturb(false),blocked=disturb(true);
  assert.ok(clear>1);
  assert.ok(blocked<clear*.2);
});

test('follow-up rounds react with a corpse without counting as hits or giving rewards',()=>{
  const {sim,events}=arena(),e=creature(sim,0,0,'shambler',30);
  sim._damageEnemy(e,100,{source:'pistol',direction:dir});
  for(let i=0;i<25;i++)sim._updateEnemies(.04);
  const points=sim.player.points,hits=sim.shotsHit;
  assert.equal(sim.shoot({origin:{x:e.x+.84,y:.22,z:3},direction:{x:0,y:0,z:-1},aiming:true}),true);
  const trace=events.findLast(ev=>ev.type==='shoot').traces[0];
  assert.equal(trace.impact,'corpse');assert.equal(trace.hit,false);
  assert.equal(trace.corpseId,e.id);
  assert.equal(sim.shotsHit,hits);assert.equal(sim.player.points,points);
  assert.equal(e.impactPhysics.disturbance.source,'pistol');
  assert.equal(e.impactPhysics.lift,0);
});
test('corpse reactions never mask a living target or world cover',()=>{
  for(const cover of [false,true]){
    const {sim,events}=arena(cover?[{minX:-3,maxX:3,minZ:1,maxZ:1.1,maxY:2}]:[]);
    const e=creature(sim,0,0,'shambler',30);
    sim._damageEnemy(e,100,{source:'pistol',direction:dir});
    for(let i=0;i<25;i++)sim._updateEnemies(.04);
    const x=e.x+.84;
    if(!cover)creature(sim,x,-2,'crawler',500);
    sim.shoot({origin:{x,y:.26,z:3},direction:{x:0,y:0,z:-1},aiming:true});
    const trace=events.findLast(ev=>ev.type==='shoot').traces[0];
    assert.equal(trace.impact,cover?'world':'enemy');
    assert.equal(trace.corpseId,null);
    assert.equal(events.filter(ev=>ev.type==='corpseimpact').length,0);
  }
});
