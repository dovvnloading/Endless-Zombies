import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {ActorSystem} from '../src/actors.js';
import {Simulation} from '../src/simulation.js';

const trace=(material,x=0)=>({impact:'world',end:{x,y:1,z:0},contact:{material,normal:{x:0,y:0,z:1},tangent:{x:1,y:0,z:0},incidence:1,clearance:.5}});
test('surface FX distinguish metal, wood, masonry and stay independent of the gore toggle',()=>{
  const actors=new ActorSystem(new THREE.Scene(),{gore:false});
  try{
    actors._surfaceStrike(trace('wood'),'pistol');
    assert.equal(actors.sparks.length,0);assert.ok(actors.particles.length>0);
    actors._surfaceStrike(trace('steel',1),'pistol');
    assert.ok(actors.sparks.length>0);assert.ok(actors.smoke.some(p=>p.surfaceDust));
    actors.update(0,{});
    assert.equal(actors.surfaceMarks.mesh.count,2);
    const matrix=new THREE.Matrix4();actors.surfaceMarks.mesh.getMatrixAt(0,matrix);
    assert.ok(new THREE.Vector3(0,0,1).transformDirection(matrix).z>.99);
    const version=actors.surfaceMarks.mesh.instanceMatrix.version;
    actors.update(0,{});assert.equal(actors.surfaceMarks.mesh.instanceMatrix.version,version);
    actors.reset();assert.equal(actors.surfaceMarks.mesh.count,0);
  }finally{actors.dispose();}
});
test('surface marks obey quality caps, deduplicate bursts and disappear with destroyed supports',()=>{
  const sim=new Simulation({world:{stations:[{id:'fixture',type:'barricade',x:0,z:0,integrity:1}]}});
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim,quality:'low'});
  try{
    const mark=trace('wood');mark.surface={barrierId:'fixture',plankIndex:0};
    assert.equal(actors.surfaceMarks.add(mark,'pistol'),true);
    assert.equal(actors.surfaceMarks.add(mark,'pistol'),false);
    actors.update(0,{});assert.equal(actors.surfaceMarks.mesh.count,1);
    sim.barricades[0].integrity=0;actors.update(0,{});
    assert.equal(actors.surfaceMarks.mesh.count,0);
    for(let i=0;i<200;i++)actors.surfaceMarks.add(trace('masonry',i*.1),'pistol');
    actors.update(0,{});assert.equal(actors.surfaceMarks.mesh.count,actors.surfaceMarks.limit);
  }finally{actors.dispose();}
});

test('water strikes leave a transient ripple but no permanent surface mark',()=>{
  const events=[],actors=new ActorSystem(new THREE.Scene(),{gore:false,onContact:e=>events.push(e)});
  try{
    actors._surfaceStrike({...trace('water'),end:{x:0,y:-.95,z:0}},'pistol');
    assert.equal(actors.surfaceMarks.marks.length,0);
    assert.ok(actors.shockwaves.some(s=>s.water));
    actors._fragmentContact({type:'fragmentcontact',material:'water',speed:3,x:0,y:-.95,z:0});
    assert.equal(events.length,1);
    for(let i=0;i<8;i++)actors.update(.1,{});
    assert.equal(actors.shockwaves.length,0);
  }finally{actors.dispose();}
});
