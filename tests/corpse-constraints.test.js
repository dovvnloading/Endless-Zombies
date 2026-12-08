import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {ActorSystem} from '../src/actors.js';
import {constrainCorpse} from '../src/corpse-constraints.js';
import {finishInfectedPose} from '../src/infected-mesh.js';
import {Simulation} from '../src/simulation.js';

function setup(){
  const actors=new ActorSystem(new THREE.Scene());
  const enemy={id:123,type:'shambler',x:0,y:0,z:0,yaw:0,health:100};
  actors.update(0,{enemies:[enemy]});
  const actor=actors.actors.get(enemy.id);
  actor.group.updateWorldMatrix(true,false);
  return {actors,actor};
}
test('clear environment leaves the articulated pose unchanged and query count bounded',()=>{
  const {actors,actor}=setup();
  try{
    const before=actor.bones.leftArm.quaternion.clone();
    const out=constrainCorpse(actor,{sweepEnvironment(){return null;}},{budget:9});
    assert.equal(out.corrections,0);assert.ok(out.queries<=9);
    assert.ok(actor.bones.leftArm.quaternion.angleTo(before)<1e-8);
  }finally{actors.dispose();}
});
test('a constrained forearm rotates its parent without changing joint length or exceeding the angular limit',()=>{
  const {actors,actor}=setup();
  try{
    const shoulder=actor.bones.leftArm,fore=actor.bones.leftForearm;
    const before=shoulder.quaternion.clone(),length=fore.position.length();
    // Target just the first forearm proxy. The fake surface gives a finite
    // outward correction perpendicular to the current shoulder-to-proxy axis.
    let call=0;
    const sim={sweepEnvironment(){call++;return call===2?{overlapping:true,depth:.12,normal:{x:1,y:0,z:0}}:null;}};
    const result=constrainCorpse(actor,sim,{iterations:1,budget:34});
    assert.ok(result.corrections>0);
    assert.equal(fore.position.length(),length);
    assert.ok(shoulder.quaternion.angleTo(before)<=.551);
    assert.ok(actor.corpseContactSamples.size>0);
    finishInfectedPose(actor);
  }finally{actors.dispose();}
});
test('missing parts are excluded from constraint proxies',()=>{
  const {actors,actor}=setup();
  try{
    actor.lostParts=1<<actor.model.parts.leftArm;
    constrainCorpse(actor,{sweepEnvironment(){return null;}});
    assert.ok(!actor.contactProxies.some(p=>p.sample.startsWith('leftHand')||p.sample.startsWith('leftForearm')));
  }finally{actors.dispose();}
});

test('angular projection honors the total limit across multiple overlapping passes',()=>{
  const {actors,actor}=setup();
  try{
    const before=new Map(actor.skeletonBones.map(b=>[b.name,b.quaternion.clone()]));
    const sim={sweepEnvironment(){return {overlapping:true,depth:.19,normal:{x:1,y:0,z:0}};}};
    const result=constrainCorpse(actor,sim,{iterations:6,budget:160});
    assert.ok(result.corrections>0);
    for(const p of actor.contactProxies){
      assert.ok(actor.bones[p.control].quaternion.angleTo(before.get(p.control))<=p.limit+.001);
    }
    assert.ok(result.queries<=160);
  }finally{actors.dispose();}
});

test('articulated contact resolves against the real environment overlap query',()=>{
  const {actors,actor}=setup();
  try{
    constrainCorpse(actor,{sweepEnvironment(){return null;}});
    const proxy=actor.contactProxies.find(p=>p.sample==='leftForearm');
    const point=actor.corpseContactSamples.get('leftForearm:0').clone(),radius=proxy.points[0].radius;
    const r=radius;
    const sim=new Simulation({world:{bounds:{minX:-10,maxX:10,minZ:-10,maxZ:10},
      shotObstacles:[{minX:point.x-r-.05,maxX:point.x-r*.25,minY:point.y-r*.6,maxY:point.y+r*.6,
        minZ:point.z-r*.6,maxZ:point.z+r*.6}]}});
    const overlap=sim.sweepEnvironment(point,{x:0,y:0,z:0},r,false,true);
    assert.ok(overlap?.overlapping&&overlap.depth>0);
    const result=constrainCorpse(actor,sim,{iterations:3,budget:90});
    assert.ok(result.corrections>0);assert.ok(result.contacts.length>0);
    const after=actor.corpseContactSamples.get('leftForearm:0');
    assert.ok(after.distanceTo(point)>.0001);
    assert.ok(Number.isFinite(after.x+after.y+after.z));
  }finally{actors.dispose();}
});
