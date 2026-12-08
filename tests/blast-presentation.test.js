import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {ActorSystem} from '../src/actors.js';
test('multiple grenade flashes use one light and reduced motion immediately clears flash layers',()=>{
  const scene=new THREE.Scene(),actors=new ActorSystem(scene);
  try{
    for(let i=0;i<12;i++)actors.event({type:'explosion',x:i*.1,y:.25,z:0,radius:6.2});
    actors.update(0,{});
    assert.ok(actors.blastFlashes.length<=4);assert.ok(actors.explosionLight.intensity>0);
    assert.equal(scene.children.filter(o=>o.isPointLight).length,1);
    assert.ok(actors.smoke.some(p=>p.kind==='core'));assert.ok(actors.smoke.length<=actors.maxSmoke);
    actors.setReducedMotion(true);
    assert.equal(actors.explosionLight.intensity,0);assert.equal(actors.blastFlashes.length,0);
    assert.equal(actors.shockwaves.length,0);assert.ok(actors.smoke.every(p=>p.kind!=='core'));
    actors.event({type:'explosion',x:0,y:.25,z:0,radius:6.2});actors.update(.04,{});
    assert.equal(actors.explosionLight.intensity,0);assert.ok(actors.smoke.every(p=>p.kind!=='core'));
    actors.reset();assert.equal(actors.combatStats().smoke,0);
  }finally{actors.dispose();}
});
