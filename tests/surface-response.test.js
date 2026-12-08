import test from 'node:test';
import assert from 'node:assert/strict';
import {describeSurface,impactMark,surfaceProfile,surfaceScatter,fragmentContactResponse} from '../src/surface-response.js';
import {Simulation} from '../src/simulation.js';

const box={minX:-1,maxX:1,minY:0,maxY:2,minZ:-.15,maxZ:.15,soundMaterial:'wood'};
test('world contact normal follows rotated faces and limits marks to the receiver',()=>{
  const c=Math.SQRT1_2,b={...box,rotation:Math.PI/4};
  const hit=describeSurface(b,{x:2*c,y:1,z:2*c},{x:-c,y:0,z:-c},1.85);
  assert.ok(hit);assert.ok(Math.abs(hit.normal.x-c)<1e-8);assert.ok(Math.abs(hit.normal.z-c)<1e-8);
  assert.ok(hit.incidence>.99);assert.ok(impactMark(hit,'pistol').radius<.05);
  const edge=describeSurface(box,{x:.999,y:1,z:2},{x:0,y:0,z:-1},1.85);
  assert.equal(impactMark(edge,'pistol'),null);
});
test('curved surfaces provide normals but skip flat marks on their curved sides',()=>{
  const b={minX:-.4,maxX:.4,minZ:-.4,maxZ:.4,minY:0,maxY:2,radius:.4,soundMaterial:'steel'};
  const hit=describeSurface(b,{x:2,y:1,z:0},{x:-1,y:0,z:0},1.6);
  assert.equal(hit.normal.x,1);assert.equal(impactMark(hit,'pistol'),null);
  const cap=describeSurface(b,{x:0,y:3,z:0},{x:0,y:-1,z:0},1);
  assert.equal(cap.normal.y,1);assert.ok(impactMark(cap,'pistol'));
});
test('material FX have distinct particles and all scatter stays outward',()=>{
  assert.ok(surfaceProfile('steel').sparks>surfaceProfile('masonry').sparks);
  assert.equal(surfaceProfile('wood').sparks,0);assert.equal(surfaceProfile('canvas').sparks,0);
  const hit={normal:{x:0,y:0,z:1},tangent:{x:1,y:0,z:0},incidence:.1};
  for(let i=0;i<100;i++){const v=surfaceScatter(hit,()=>i/100);assert.ok(v.z>0);}
});
test('authoritative world trace carries material, outward normal and dynamic support',()=>{
  const events=[],sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{
    stations:[{id:'fixture',type:'barricade',x:0,z:0,integrity:1}],
    shotObstacles:[{...box,barrierId:'fixture',plankIndex:0}]}});
  sim.start();sim.shoot({origin:{x:0,y:1,z:2},direction:{x:0,y:0,z:-1},aiming:true});
  const trace=events.findLast(e=>e.type==='shoot').traces[0];
  assert.equal(trace.impact,'world');assert.equal(trace.material,'wood');assert.equal(trace.contact.normal.z,1);
  assert.equal(trace.surface.barrierId,'fixture');
  sim.barricades[0].integrity=0;sim.shotCooldown=0;
  sim.shoot({origin:{x:0,y:1,z:2},direction:{x:0,y:0,z:-1},aiming:true});
  const next=events.findLast(e=>e.type==='shoot').traces[0];
  assert.equal(next.impact,'range');assert.equal(next.contact,null);
});

test('fragment contact coefficients respond to surface material and low-speed settling',()=>{
  const steel=fragmentContactResponse('steel',4),canvas=fragmentContactResponse('canvas',4);
  assert.ok(steel.restitution>canvas.restitution);
  assert.ok(steel.friction<canvas.friction);
  assert.equal(fragmentContactResponse('steel',.2).restitution,0);
  assert.equal(fragmentContactResponse('water',4).restitution,0);
  assert.equal(impactMark({material:'water',clearance:1,incidence:1},'pistol'),null);
});
