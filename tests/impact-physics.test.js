import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES, getAnatomy } from '../src/infected-anatomy.js';
import { sampleInfectedPose } from '../src/infected-motion.js';
import { applyInfectedImpact, advanceInfectedImpact, deathFallClear, MAX_IMPACT_JOINTS, deathOrientation } from '../src/impact-physics.js';

function arena(obstacles=[]){
  const events=[],sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{
    bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12},obstacles,stations:[],
    playerStart:{x:0,z:4},spawnPoints:[{x:0,z:-8}]}});
  sim.start();sim.phase='wave';sim.round=1;sim.unspawned=0;
  return {sim,events};
}
function creature(sim,type='shambler',position={}){
  const e=sim._spawnEnemy();assert.ok(e);
  return Object.assign(e,SPECIES[type],{type,x:0,y:0,z:0,yaw:0,arrival:0,health:500,maxHealth:500,attackTimer:3},position);
}
const dir={x:1,y:0,z:0};
function advance(e,dt,sim){
  advanceInfectedImpact(e,dt,(dx,dz)=>{
    if(sim)sim._moveImpact(e,dx,dz);
    else {e.x+=dx;e.z+=dz;}
  });
}

test('impact strength depends on weapon and species mass, and follows the incoming direction',()=>{
  const make=type=>({type,x:0,z:0,yaw:0});
  const runner=make('runner'),brute=make('brute'),smg=make('runner'),pistol=make('runner');
  for(const e of [runner,brute])applyInfectedImpact(e,38,{source:'pistol',direction:dir});
  applyInfectedImpact(smg,24,{source:'smg',direction:dir});
  applyInfectedImpact(pistol,38,{source:'pistol',direction:dir});
  assert.ok(runner.impactPhysics.vx>brute.impactPhysics.vx);
  assert.ok(pistol.impactPhysics.vx>smg.impactPhysics.vx);
  for(let i=0;i<60;i++)advance(runner,.02);
  assert.ok(runner.x>0&&runner.x<1);
  assert.equal(runner.z,0);assert.equal(runner.impactPhysics.vx,0);
});

test('pellet accumulation, recoil angles and tracked joints have hard limits',()=>{
  const e={type:'runner',x:0,z:0,yaw:0};
  for(let i=0;i<200;i++)applyInfectedImpact(e,35,{source:'shotgun',direction:dir,contact:{bone:i%20,side:1}});
  assert.ok(Math.hypot(e.impactPhysics.vx,e.impactPhysics.vz)<=8.500001);
  assert.ok(e.impactPhysics.joints.length<=MAX_IMPACT_JOINTS);
  assert.ok(Math.abs(e.impactPhysics.roll)<=.62);
  for(let i=0;i<50;i++)advance(e,.02);
  assert.equal(e.impactPhysics.joints.length,0);
});

test('impulse travel is stable at different step sizes',()=>{
  const a={type:'shambler',x:0,z:0,yaw:0},b={...a};
  for(const e of [a,b])applyInfectedImpact(e,38,{source:'pistol',direction:dir});
  for(let i=0;i<10;i++)advance(a,.04);
  for(let i=0;i<20;i++)advance(b,.02);
  assert.ok(Math.abs(a.x-b.x)<1e-6);
});

test('authoritative bullet hit applies impulse and shared articulated recoil',()=>{
  const {sim,events}=arena(),e=creature(sim,'mutant');
  const model=getAnatomy(e);
  const before=sampleInfectedPose(model,e).map(p=>({...p}));
  assert.equal(sim.shoot({origin:{x:0,y:1.35,z:4},direction:{x:0,y:0,z:-1},aiming:true}),true);
  const hit=events.find(ev=>ev.type==='hit');
  assert.ok(hit?.contact);assert.ok(hit.impactForce>0);
  assert.ok(e.impactPhysics.vz<0);
  assert.notDeepEqual(sampleInfectedPose(model,e),before);
  sim._updateEnemies(.04);
  assert.ok(e.z<0);
});

test('blast cover attenuates momentum as well as damage, with three-dimensional radial falloff',()=>{
  function blast(wall,z){
    const {sim}=arena(wall?[{minX:-2,maxX:2,minZ:.8,maxZ:1.2,minY:0,maxY:3}]:[]);
    const e=creature(sim,'shambler',{z});
    sim._explode({id:1,x:0,y:.3,z:0});
    return {damage:500-e.health,force:e.impactPhysics?.force||0,vz:e.impactPhysics?.vz||0};
  }
  const near=blast(false,2),blocked=blast(true,2),far=blast(false,5.5);
  assert.ok(near.force>far.force&&far.force>0);
  assert.ok(blocked.force<near.force*.2);
  assert.ok(Math.abs(blocked.damage/near.damage-.16)<1e-8);
  assert.ok(near.vz>0);
  assert.equal(blast(false,7).force,0);
});

test('impact displacement stops at thin walls and dissipates instead of building up',()=>{
  const {sim}=arena([{minX:.5,maxX:.53,minZ:-4,maxZ:4,minY:0,maxY:3}]);
  const e=creature(sim,'runner');
  for(let i=0;i<12;i++)applyInfectedImpact(e,40,{source:'shotgun',direction:dir});
  for(let i=0;i<35;i++){
    advance(e,.04,sim);
    assert.ok(sim._walkable(e.x,e.z,e.radius));
    assert.ok(e.x<=.18+1e-6);
  }
  assert.ok(e.x>0);assert.equal(e.impactPhysics.vx,0);
});

test('fatal explosions loft and slide corpses, then settle without duplicate rewards',()=>{
  const {sim,events}=arena(),e=creature(sim,'shambler',{health:30,maxHealth:30});
  sim._damageEnemy(e,240,{source:'grenade',direction:{x:1,y:.4,z:0}});
  assert.equal(e.dead,true);assert.equal(sim.kills,1);
  assert.ok(e.deathFall.clear);
  assert.ok(Math.abs(e.deathFall.yaw+Math.PI/2)<1e-6);
  const points=sim.player.points;
  let peak=0;
  for(let i=0;i<65;i++){
    sim._updateEnemies(.04);
    peak=Math.max(peak,e.impactPhysics.lift);
    assert.ok(deathFallClear(e,e.deathFall,(a,b,r)=>sim._pathOpen(a,b,r)));
  }
  assert.ok(peak>.05);assert.ok(e.x>0);
  assert.equal(e.impactPhysics.lift,0);assert.equal(e.impactPhysics.vy,0);
  sim._damageEnemy(e,100,{source:'pistol',direction:dir});
  assert.equal(sim.kills,1);assert.equal(sim.player.points,points);
  assert.equal(events.filter(ev=>ev.type==='kill').length,1);
});

test('committed lunges keep their heading after ordinary hits but strong clear blasts interrupt',()=>{
  const {sim}=arena(),e=creature(sim,'k9',{action:'bound',actionTime:.3,boundSpeed:4});
  sim._damageEnemy(e,10,{source:'smg',direction:dir});
  sim._updateEnemies(.04);
  assert.equal(e.x,0);assert.ok(e.z>0);assert.equal(e.action,'bound');
  sim._damageEnemy(e,200,{source:'grenade',direction:dir,exposure:1});
  assert.equal(e.action,'recover');
});

test('death orientation starts at the original heading and tips along the checked corridor',()=>{
  const f={yaw:-Math.PI/2,startYaw:.6,clear:true,low:false,sign:1};
  const start=deathOrientation(f,0,0);
  assert.ok(Math.abs(start[1]-Math.sin(.3))<1e-9);
  const q=deathOrientation(f,1,0);
  // Rotate local up by q. It should point along +X regardless of startYaw.
  const [x,y,z,w]=q;
  const up={x:2*(x*y-w*z),y:1-2*(x*x+z*z),z:2*(y*z+w*x)};
  assert.ok(up.x>.999&&Math.abs(up.y)<1e-9&&Math.abs(up.z)<1e-9);
  assert.ok(Math.abs(Math.hypot(...q)-1)<1e-9);
});
