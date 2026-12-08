import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {getAnatomy} from '../src/infected-anatomy.js';
import {infectedSurfaceTile,infectedSurfaceMaterial} from '../src/infected-damage.js';
import {intersectInfected} from '../src/infected-motion.js';
import {ActorSystem} from '../src/actors.js';

test('shared material classification distinguishes fabric, skin and hard gear',()=>{
  const model=getAnatomy({id:44,type:'shambler'});
  assert.equal(infectedSurfaceMaterial(model,{gore:false,gear:0,color:model.uniform[0],finish:.79}),'fabric');
  assert.equal(infectedSurfaceMaterial(model,{gore:false,gear:1,color:0x444444,finish:.43}),'gear');
  assert.equal(infectedSurfaceTile(model,{gore:false,gear:0,color:model.skin[0],finish:.79}),1+model.rot);
  const enemy={id:44,type:'shambler',x:0,y:0,z:0,yaw:0,height:1.9};
  const hit=intersectInfected(enemy,{x:0,y:1.35,z:4},{x:0,y:0,z:-1},6,new Map());
  assert.ok(hit);assert.ok(['fabric','gear','skin'].includes(hit.material));assert.ok(Number.isInteger(hit.color));
});
test('garment and equipment damage uses the bounded lesion shader without extra texture assets',()=>{
  const actors=new ActorSystem(new THREE.Scene(),{gore:false});
  try{
    const enemy={id:44,type:'shambler',x:0,z:0,yaw:0,health:100};
    actors.update(0,{enemies:[enemy]});
    const actor=actors.actors.get(enemy.id);
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>'};
    actor.mesh.material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('float warp='));
    assert.ok(shader.fragmentShader.includes('float scratch='));
    assert.equal(shader.uniforms.showGore.value,0);
    actors.event({type:'hit',enemy,source:'pistol',position:{x:0,y:1,z:0},direction:{x:0,y:0,z:-1},
      contact:{material:'fabric',color:0x526452,worldNormal:{x:0,y:0,z:1}}});
    assert.ok(actors.particles.some(p=>!p.blood));
  }finally{actors.dispose();}
});
