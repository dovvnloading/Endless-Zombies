import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { ActorSystem } from '../src/actors.js';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';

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
    assert.equal(actor.group.rotation.y,enemy.deathFall.yaw);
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
