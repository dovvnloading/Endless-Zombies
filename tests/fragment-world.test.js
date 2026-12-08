import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
const zero={x:0,y:0,z:0};
test('fragment-only clearance detects and resolves pre-existing overlaps with rotated props',()=>{
  const sim=new Simulation({world:{obstacles:[{minX:-.5,maxX:.5,minY:0,maxY:1,minZ:-.1,maxZ:.1,rotation:Math.PI/4}]}});
  const p={x:0,y:.5,z:0};
  const hit=sim.sweepEnvironment(p,zero,.07,false,true);
  assert.ok(hit?.overlapping);assert.ok(hit.depth>.15&&hit.depth<.18);
  assert.ok(Math.abs(Math.hypot(hit.normal.x,hit.normal.z)-1)<1e-8);
  const clear={x:p.x+hit.normal.x*(hit.depth+.002),y:p.y,z:p.z+hit.normal.z*(hit.depth+.002)};
  assert.equal(sim.sweepEnvironment(clear,zero,.07,false,true),null);
});
test('fragment cylinder sweep ignores departing contacts but reports penetration with a normalized exit normal',()=>{
  const sim=new Simulation({world:{shotObstacles:[{minX:-.4,maxX:.4,minZ:-.4,maxZ:.4,minY:0,maxY:2,radius:.4}]}});
  assert.equal(sim.sweepEnvironment({x:.5,y:1,z:0},{x:.2,y:0,z:0},.1,false,true),null);
  const hit=sim.sweepEnvironment({x:.45,y:1,z:0},zero,.1,false,true);
  assert.ok(hit?.overlapping);assert.ok(Math.abs(hit.depth-.05)<1e-9);assert.equal(hit.normal.x,1);
});
test('fragment floor sweep leaves broad base plane to the exact support solver but ordinary rays and particles keep it',()=>{
  const sim=new Simulation({world:{shotObstacles:[{minX:-10,maxX:10,minZ:-10,maxZ:10,minY:-.52,maxY:.035}]}});
  const p={x:0,y:.3,z:0},d={x:0,y:-.6,z:0};
  assert.ok(sim.sweepEnvironment(p,d,.05));
  assert.equal(sim.sweepEnvironment(p,d,.05,false,true),null);
});
