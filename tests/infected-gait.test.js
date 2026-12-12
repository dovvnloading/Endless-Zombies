import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { getAnatomy } from '../src/infected-anatomy.js';
import { createInfectedActor, poseInfectedActor, finishInfectedPose } from '../src/infected-mesh.js';
import { sampleInfectedPose, HEAVE_TELL } from '../src/infected-motion.js';
import { MELEE_WINDUP } from '../src/enemy-ai.js';
import { Simulation } from '../src/simulation.js';

test('a supporting ankle stays in place in the world and each foot clears the floor during its return',()=>{
  for(const type of ['shambler','brute','runner','mutant']){
    const e={type,id:12,motion:1,poseTime:2};
    const material=new THREE.MeshBasicMaterial();
    const actor=createInfectedActor(e,material);
    const positions=new THREE.Vector3(),sole=new THREE.Vector3();
    const {model}=actor;
    let longest=0,lowest=1,peak=0,previous,travel=0;
    for(let frame=0;frame<170;frame++){
      e.stride=frame*.014*4.2;
      e.poseTime+=.008;
      poseInfectedActor(actor,e);finishInfectedPose(actor);
      const ankle=actor.bones.leftFoot.matrixWorld;
      positions.setFromMatrixPosition(ankle).multiplyScalar(model.scale);
      positions.z+=frame*.014;
      const toe=sole.set(0,-.097,.183).applyMatrix4(ankle).y;
      const heel=sole.set(0,-.097,-.079).applyMatrix4(ankle).y;
      lowest=Math.min(lowest,toe,heel);
      peak=Math.max(peak,Math.min(toe,heel));
      if(previous&&previous.distanceTo(positions)<.0015&&Math.max(toe,heel)<.014){
        travel+=.014;longest=Math.max(longest,travel);
      }else travel=0;
      previous=positions.clone();
    }
    assert.ok(longest>.18,type+' foot slides '+longest);
    assert.ok(lowest>-.018,type+' penetrates floor '+lowest);
    assert.ok(peak>(type==='runner'?.14:.015),type+' never lifts '+peak);
    actor.dispose();material.dispose();
  }
});

test('swipes and the overhead slam meet recovery without a one-frame pose jump',()=>{
  for(const type of ['shambler','runner','brute','crawler','mutant','k9']){
    const e={type,id:11,poseTime:1.31,action:type==='mutant'?'heave':'swipe',
      actionTime:0,actionDuration:type==='mutant'?HEAVE_TELL:MELEE_WINDUP[type]};
    const m=getAnatomy(e);
    const before=structuredClone(sampleInfectedPose(m,e));
    e.action=type==='mutant'?null:'recover';e.attackPose=.38;
    const after=sampleInfectedPose(m,e);
    for(let i=0;i<after.length;i++)for(const channel in before[i]){
      assert.ok(Math.abs(before[i][channel]-after[i][channel])<1e-6,type+' jumps at '+m.bones[i].name+' '+channel);
    }
  }
});

test('opening pursuit telegraphs while advancing, held pose stays stable, next attack alternates hands',()=>{
  const sim=new Simulation({random:()=>.4});
  sim.setWorld({bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12},obstacles:[],stations:[],
    playerStart:{x:0,z:4},spawnPoints:[{x:0,z:-7}]});
  sim.start();sim.phase='wave';sim.round=1;sim.unspawned=0;
  const enemy=sim._spawnEnemy();
  Object.assign(enemy,{type:'shambler',x:0,z:2.43,arrival:0,y:0,attackTimer:0,speed:1.25});
  sim._updateEnemies(.02);
  assert.ok(enemy.attackPrep>0&&enemy.z>2.43);assert.equal(sim.player.health,100);
  for(let i=0;i<20&&!enemy.attackPose;i++)sim._updateEnemies(.02);
  assert.equal(sim.player.health,84);
  const model=getAnatomy(enemy);
  const a=structuredClone(sampleInfectedPose(model,enemy,0));
  assert.deepEqual(a,sampleInfectedPose(model,enemy,10));
  const side=pose=>Math.sign(pose[model.parts.leftArm].rx-pose[model.parts.rightArm].rx);
  for(let i=0;i<75&&sim.player.health===84;i++)sim._updateEnemies(.02);
  assert.ok(sim.player.health<84);
  assert.equal(side(a),-side(sampleInfectedPose(model,enemy)));
});
