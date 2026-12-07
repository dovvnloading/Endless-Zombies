import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {ActorSystem} from '../src/actors.js';
import {Simulation} from '../src/simulation.js';
import {getAnatomy} from '../src/infected-anatomy.js';
import {partMissing} from '../src/infected-damage.js';

function setup(quality='high'){
  const scene=new THREE.Scene(),sim=new Simulation({random:()=>.5});
  const actors=new ActorSystem(scene,{simulation:sim,quality});
  sim.onEvent=e=>actors.event(e);
  sim.start();sim.round=1;
  const enemy=sim._spawnEnemy();assert.ok(enemy);
  Object.assign(enemy,{type:'shambler',x:0,z:0,y:0,yaw:0,arrival:0,health:500,maxHealth:500});
  actors.update(0,{enemies:[enemy]});
  return {actors,sim,enemy,scene};
}
test('independent digit and limb removal updates the mesh, emits original voxels and respects gore',()=>{
  const {actors,sim,enemy}=setup();
  try{
    const actor=actors.actors.get(enemy.id),model=getAnatomy(enemy),initial=actor.mesh.geometry.drawRange.count;
    const contact=bone=>({bone,region:'leftArm',gear:0,x:0,y:-.03,z:0,nx:0,ny:0,nz:1,side:-1});
    sim._damageEnemy(enemy,25,{source:'pistol',direction:{x:0,y:0,z:-1},contact:contact(model.parts.leftFinger0)});
    actors.update(0,{enemies:[enemy]});
    assert.ok(partMissing(model,enemy,'leftFinger0'));
    assert.equal(actors.fragments.pieces[0].name,'leftFinger0');
    assert.ok(actors.fragments.mesh.count>0);
    // A conditional small cap can add triangles; check a major removal as well.
    sim._damageEnemy(enemy,100,{source:'pistol',direction:{x:0,y:0,z:-1},contact:contact(model.parts.leftForearm)});
    actors.update(.04,{enemies:[enemy]});
    assert.ok(actor.mesh.geometry.drawRange.count<initial);
    assert.ok(actors.fragments.pieces.some(p=>p.name==='leftForearm'));
    actors.setGore(false);actors.update(0,{enemies:[enemy]});
    assert.equal(actors.fragments.mesh.count,0);
    assert.ok(partMissing(model,enemy,'leftHand'));
    assert.ok(actor.mesh.geometry.drawRange.count<initial);
  }finally{actors.dispose();}
});
test('close blast replaces intact corpse with bounded moving voxel clusters',()=>{
  const {actors,sim,enemy}=setup('low');
  try{
    enemy.health=25;
    sim._explode({id:91,x:0,y:.6,z:0});
    actors.update(0,{enemies:[enemy]});
    assert.ok(enemy.shattered);assert.equal(actors.actors.has(enemy.id),false);
    assert.ok(actors.fragments.pieces.length>5&&actors.fragments.pieces.length<=actors.fragments.limit);
    assert.ok(actors.fragments.mesh.count>0&&actors.fragments.mesh.count<=actors.fragments.renderLimit);
    const p=actors.fragments.pieces[0],before=p.position.clone();
    for(let i=0;i<5;i++)actors.update(.04,{enemies:[enemy]});
    assert.ok(p.position.distanceTo(before)>.02);
    for(let i=0;i<90;i++)actors.update(.1,{enemies:[enemy]});
    assert.equal(actors.fragments.mesh.count,0);
    assert.equal(actors.actors.has(enemy.id),false);
    actors.reset();assert.equal(actors.fragments.pieces.length,0);
  }finally{actors.dispose();}
});

test('a follow-up blast captures detached clusters from the fallen render pose',()=>{
  const {actors,sim,enemy}=setup();
  try{
    sim._damageEnemy(enemy,600,{source:'pistol',direction:{x:1,y:0,z:0}});
    for(let i=0;i<25;i++){sim._updateEnemies(.04);actors.update(.04,{enemies:[enemy]});}
    const actor=actors.actors.get(enemy.id);assert.ok(actor);
    actor.group.updateWorldMatrix(true,false);
    const torso=new THREE.Vector3().setFromMatrixPosition(actor.bones.torso.matrixWorld).applyMatrix4(actor.group.matrixWorld);
    sim._explode({id:92,x:torso.x,y:.3,z:torso.z});
    assert.ok(enemy.shattered);
    const core=actors.fragments.pieces.filter(p=>p.name.startsWith('torso-'));
    assert.equal(core.length,3);
    assert.ok(core.every(p=>p.position.distanceTo(torso)<.65));
    assert.ok(core.every(p=>p.position.y<.8));
  }finally{actors.dispose();}
});

test('low-pose damaged actor and authoritative rays agree after a mobility transition',()=>{
  const {actors,sim,enemy}=setup();
  try{
    const model=getAnatomy(enemy);
    for(const side of ['left','right'])sim._damageEnemy(enemy,90,{source:'pistol',direction:{x:0,y:0,z:1},
      contact:{bone:model.parts[side+'Shin'],region:side+'Leg',gear:0,x:0,y:-.15,z:0,nx:0,ny:0,nz:1,side:side==='left'?-1:1}});
    for(let i=0;i<15;i++){sim._updateEnemies(.04);actors.update(.04,{enemies:[enemy]});}
    const actor=actors.actors.get(enemy.id);actor.group.updateWorldMatrix(true,false);
    assert.ok(actor.bones.pelvis.position.y<.4);
    assert.ok(actor.bones.torso.rotation.x>.75);
    assert.ok(actor.mesh.geometry.drawRange.count>0);
  }finally{actors.dispose();}
});
