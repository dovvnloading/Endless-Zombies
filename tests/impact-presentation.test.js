import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { ActorSystem } from '../src/actors.js';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';
import { deathOrientation, deathFallProgress } from '../src/impact-physics.js';
import { infectedFloorOffset } from '../src/infected-mesh.js';

test('impact-driven corpse reconstruction follows physical root and respects gore settings',()=>{
  const sim=new Simulation({random:()=>.5});
  sim.start();sim.phase='wave';sim.round=1;sim.unspawned=0;
  const enemy=sim._spawnEnemy();assert.ok(enemy);
  Object.assign(enemy,SPECIES.shambler,{type:'shambler',x:0,z:0,y:0,yaw:0,arrival:0,health:30,maxHealth:30});
  sim._damageEnemy(enemy,240,{source:'grenade',direction:{x:1,y:.4,z:0}});
  sim._updateEnemies(.08);
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim,gore:false});
  try{
    actors.update(0,{enemies:[enemy]});
    const actor=actors.actors.get(enemy.id);
    const progress=deathFallProgress(enemy.deathFall,enemy.impactPhysics.deathForce,enemy.deathAge).fall;
    const expected=new THREE.Quaternion().fromArray(deathOrientation(enemy.deathFall,progress,0,enemy.type));
    assert.ok(Math.abs(actor.group.quaternion.dot(expected))>.999);
    assert.equal(actor.group.position.x,enemy.x);
    assert.ok(actor.group.position.y>=enemy.impactPhysics.lift);
    assert.equal(actor.eyes.visible,false);
    for(let i=0;i<35;i++){
      sim._updateEnemies(.04);actors.update(.04,{enemies:[enemy]});
    }
    assert.equal(actor.group.position.x,enemy.x);
    assert.equal(enemy.impactPhysics.lift,0);
    assert.ok(Number.isFinite(actor.bones.leftArm.rotation.x));
    assert.equal(actors.puddles.length,0);
    actors.setGore(true);actors.setGore(false);
    assert.equal(actors.puddles.length,0);
  }finally{actors.dispose();}
});

test('blood drops leave a bounded floor stamp at actual landing, and gore-off clears it',()=>{
  const actors=new ActorSystem(new THREE.Scene());
  try{
    actors._particle({x:0,y:.4,z:0},{x:1,y:-1,z:0},0x701414,.025,2,{blood:true,gravity:11,stamp:true});
    assert.equal(actors.puddles.length,0);
    for(let i=0;i<20;i++)actors._updateParticles(actors.particles,actors.debrisMesh,.04);
    assert.equal(actors.puddles.length,1);
    assert.ok(actors.puddles[0].x>0);
    actors.setGore(false);
    assert.equal(actors.puddles.length,0);
    assert.equal(actors.particles.length,0);
  }finally{actors.dispose();}
});

test('blood particles attach to real vertical surfaces and are removed by the gore setting',()=>{
  const sim=new Simulation({world:{bounds:{minX:-10,maxX:10,minZ:-10,maxZ:10},obstacles:[
    {minX:.5,maxX:.6,minZ:-3,maxZ:3,minY:0,maxY:3}
  ]}});
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim});
  try{
    actors._particle({x:0,y:1,z:0},{x:6,y:0,z:0},0x701414,.025,2,{blood:true,gravity:0,stamp:true});
    for(let i=0;i<8;i++)actors._updateParticles(actors.particles,actors.debrisMesh,.025);
    assert.equal(actors.puddles.length,1);
    const stain=actors.puddles[0];
    assert.ok(Math.abs(stain.x-.5)<.015);
    assert.equal(stain.normal.x,-1);
    assert.ok(stain.y>.9);
    actors.update(0,{});
    const matrix=new THREE.Matrix4();actors.puddleMesh.getMatrixAt(0,matrix);
    const normal=new THREE.Vector3(0,0,1).transformDirection(matrix);
    assert.ok(normal.x<-.99,'decal must face outward from wall');
    actors.setGore(false);assert.equal(actors.puddles.length,0);
  }finally{actors.dispose();}
});

test('secondary body contacts and corpse blasts respect quality and gore budgets',()=>{
  const actors=new ActorSystem(new THREE.Scene(),{quality:'low',gore:false});
  try{
    for(let i=0;i<100;i++){
      actors.event({type:'bodycontact',kind:'floor',x:0,y:.1,z:0,speed:4,normal:{x:0,y:1,z:0}});
      actors.event({type:'corpseimpact',position:{x:0,y:.25,z:0},direction:{x:1,y:0,z:0},source:'grenade',impactForce:4,exposure:1});
    }
    assert.ok(actors.particles.length<=actors.maxParticles);
    assert.ok(actors.sparks.length<=actors.maxSparks);
    assert.ok(actors.smoke.length<=actors.maxSmoke);
    assert.ok(actors.particles.every(p=>!p.blood));
    assert.equal(actors.puddles.length,0);
  }finally{actors.dispose();}
});

test('fine impact mist shares a bounded tinted smoke buffer and clears when gore is disabled',()=>{
  const actors=new ActorSystem(new THREE.Scene(),{quality:'high'});
  try{
    const pos=new THREE.Vector3(0,1,-2),direction={x:0,y:0,z:1};
    actors._smoke(pos,3);
    for(let i=0;i<50;i++)actors._blood(pos,24,direction,true,'pistol',{x:0,y:0,z:-1},3);
    assert.ok(actors.smoke.filter(p=>p.mist).length<=actors.maxMist);
    assert.equal(actors.smoke.filter(p=>!p.mist).length,3);
    actors.update(.03,{});
    const tint=actors.smokeMesh.geometry.attributes.aTint;
    assert.ok(tint.updateRanges[0].count>0);
    assert.ok(actors.smoke.some(p=>p.mist));
    actors.setQuality('low');
    assert.ok(actors.smoke.filter(p=>p.mist).length<=actors.maxMist);
    actors.setGore(false);
    assert.equal(actors.smoke.filter(p=>p.mist).length,0);
    assert.equal(actors.smoke.filter(p=>!p.mist).length,3);
    assert.equal(actors.smokeMesh.visible,false);
  }finally{actors.dispose();}
});

test('persistent stains dry in color, retain large pools, and respect quality changes',()=>{
  const actors=new ActorSystem(new THREE.Scene(),{quality:'high'});
  try{
    actors._stain({x:0,z:0},.4,true);
    actors.update(.03,{});
    const fresh=new THREE.Color();actors.puddleMesh.getColorAt(0,fresh);
    for(let i=0;i<30;i++)actors.update(.1,{});
    const older=new THREE.Color();actors.puddleMesh.getColorAt(0,older);
    assert.ok(older.r<fresh.r);
    for(let i=0;i<200;i++)actors._stain({x:i*.02,z:1},.04,false);
    assert.equal(actors.puddles.length,actors.maxStains);
    assert.equal(actors.puddles[0].pool,true);
    actors.setQuality('low');
    actors.update(0,{});
    assert.ok(actors.puddleMesh.count<=actors.maxStains);
    actors.reset();assert.equal(actors.puddleMesh.count,0);
  }finally{actors.dispose();}
});

test('rendered streaks follow velocity rather than their initial random orientation',()=>{
  const actors=new ActorSystem(new THREE.Scene());
  try{
    actors._particle({x:0,y:1,z:0},{x:4,y:0,z:0},0x701414,.03,1,
      {blood:true,gravity:0,drag:2,stretch:2.5,alignVelocity:true});
    actors._updateParticles(actors.particles,actors.debrisMesh,.03);
    const matrix=new THREE.Matrix4();actors.debrisMesh.getMatrixAt(0,matrix);
    const direction=new THREE.Vector3(0,0,1).transformDirection(matrix);
    assert.ok(direction.x>.99);
  }finally{actors.dispose();}
});

test('short-lived wound droplets follow the animated bone and stop with gore disabled',()=>{
  const actors=new ActorSystem(new THREE.Scene());
  try{
    const enemy={id:81,type:'shambler',x:0,z:0,y:0,yaw:0,health:100,poseTime:1,wounds:[],woundVersion:0};
    actors.update(0,{enemies:[enemy]});
    const actor=actors.actors.get(enemy.id),bone=actor.model.parts.torso;
    enemy.woundVersion=1;enemy.impactTime=.24;
    enemy.lastImpact={bone,x:0,y:.12,z:.17,nx:0,ny:0,nz:1,impulse:1,region:'torso',side:1};
    for(let i=0;i<4;i++){
      enemy.x+=.15;enemy.poseTime+=.05;actors.update(.05,{enemies:[enemy]});
    }
    assert.ok(actors.particles.some(p=>p.blood&&p.stamp&&p.x>.2&&p.y>.3));
    actors.setGore(false);
    actors.update(.1,{enemies:[enemy]});
    assert.equal(actors.particles.some(p=>p.blood),false);
  }finally{actors.dispose();}
});

test('ground deposits respect recesses and corpse pools follow the final torso',()=>{
  const sim=new Simulation({world:{bounds:{minX:-10,maxX:10,minZ:-10,maxZ:10},floorRecesses:[{minX:-2,maxX:-1,minZ:-2,maxZ:-1}]}});
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim});
  try{
    assert.equal(actors._groundStain({x:-1.5,y:.3,z:-1.5},.2,true),false);
    const enemy={id:82,type:'shambler',x:0,z:0,y:0,yaw:0,height:1.88,health:0,dead:true,deathAge:1,
      deathFall:{yaw:-Math.PI/2,low:false,sign:1,clear:true},impactPhysics:{deathForce:2,deathSource:'pistol',lift:0,age:1,pitch:0,roll:0,twist:0,joints:[]}};
    actors.update(0,{enemies:[enemy]});
    assert.equal(actors.puddles.length,1);
    assert.ok(actors.puddles[0].x>.25);
    assert.equal(actors.puddles[0].pool,true);
  }finally{actors.dispose();}
});

test('corpse rendering uses simulation death age without double-advancing reconstruction',()=>{
  const sim=new Simulation({random:()=>.5});sim.start();sim.round=1;
  const enemy=sim._spawnEnemy();assert.ok(enemy);
  Object.assign(enemy,SPECIES.shambler,{type:'shambler',x:0,z:0,y:0,yaw:0,arrival:0,health:30,maxHealth:30});
  sim._damageEnemy(enemy,80,{source:'pistol',direction:{x:1,y:0,z:0}});
  sim._updateEnemies(.12);
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim});
  try{
    actors.update(.04,{enemies:[enemy]});
    const actor=actors.actors.get(enemy.id);
    assert.equal(actor.deathAge,enemy.deathAge);
    actors.update(.04,{enemies:[enemy]});
    assert.equal(actor.deathAge,enemy.deathAge);
    sim._updateEnemies(.04);actors.update(.04,{enemies:[enemy]});
    assert.equal(actor.deathAge,enemy.deathAge);
  }finally{actors.dispose();}
});

test('spray falls into open recesses instead of painting a nonexistent base plane',()=>{
  const sim=new Simulation({world:{bounds:{minX:-10,maxX:10,minZ:-10,maxZ:10},
    floorRecesses:[{minX:-1,maxX:1,minZ:-1,maxZ:1}],
    shotObstacles:[{minX:-10,maxX:10,minZ:-10,maxZ:10,minY:-.52,maxY:.035}]}});
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim});
  try{
    actors._particle({x:0,y:.3,z:0},{x:0,y:-2,z:0},0x701414,.025,2,{blood:true,gravity:9.8,stamp:true});
    for(let i=0;i<8;i++)actors._updateParticles(actors.particles,actors.debrisMesh,.04);
    assert.equal(actors.puddles.length,0);
    assert.ok(actors.particles[0].y<-.1);
  }finally{actors.dispose();}
});
test('dynamic barricade deposits disappear with their supporting plank',()=>{
  const sim=new Simulation({world:{stations:[{id:'fixture',type:'barricade',x:.5,z:0,integrity:1}],
    shotObstacles:[{barrierId:'fixture',plankIndex:0,minX:.5,maxX:.6,minY:0,maxY:2,minZ:-1,maxZ:1}]}});
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim});
  try{
    actors._particle({x:0,y:1,z:0},{x:6,y:0,z:0},0x701414,.025,2,{blood:true,gravity:0,stamp:true});
    for(let i=0;i<8;i++)actors._updateParticles(actors.particles,actors.debrisMesh,.025);
    assert.equal(actors.puddles.length,1);assert.ok(actors.puddles[0].surface);
    sim.barricades[0].integrity=0;actors.update(0,{});
    assert.equal(actors.puddles.length,0);assert.equal(actors.puddleMesh.count,0);
  }finally{actors.dispose();}
});

test('settled impact deaths preserve visible voxel support and a confined death keeps its scale',()=>{
  for(const type of ['shambler','runner','brute','crawler','k9','mutant']){
    const sim=new Simulation({random:()=>.5});sim.start();sim.round=1;
    const enemy=sim._spawnEnemy();assert.ok(enemy);
    Object.assign(enemy,SPECIES[type],{type,x:0,z:0,y:0,yaw:.8,arrival:0,health:30,maxHealth:30});
    sim._damageEnemy(enemy,300,{source:'pistol',direction:{x:1,y:0,z:0}});
    enemy.deathAge=1.8;
    if(type==='brute')enemy.deathFall.clear=false;
    const actors=new ActorSystem(new THREE.Scene(),{simulation:sim});
    try{
      actors.update(0,{enemies:[enemy]});
      const actor=actors.actors.get(enemy.id);
      assert.ok(Number.isFinite(actor.floorSupport)&&actor.floorSupport>=0);
      assert.ok(Math.abs(actor.group.position.y-infectedFloorOffset(actor))<1e-6);
      const scale=actor.group.scale.x;
      assert.ok(scale>=actor.model.scale*.80);
      for(let i=0;i<5;i++)actors.update(.04,{enemies:[enemy]});
      assert.equal(actor.group.scale.x,scale);
    }finally{actors.dispose();}
  }
});
