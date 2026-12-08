import test from 'node:test';
import assert from 'node:assert/strict';
import {fragmentMass,contactImpulse,segmentSphere,clusterBounds,voxelProjection,allocateFragmentCells,prioritizeFragmentCells} from '../src/fragment-dynamics.js';

test('fragment mass and contact impulses are bounded and conserve pair momentum',()=>{
  assert.ok(fragmentMass(.01)<fragmentMass(.08));
  const m1=.2,m2=1.2,v1=3,v2=0;
  const impulse=contactImpulse(v2-v1,1/m1,1/m2,.24);
  const a=v1-impulse/m1,b=v2+impulse/m2;
  assert.ok(Math.abs(m1*a+m2*b-(m1*v1+m2*v2))<1e-9);
  assert.ok(b>a);assert.equal(contactImpulse(2,1,1),0);
});
test('fragment collision proxies follow long cell geometry rather than a tiny root sphere',()=>{
  const matrix=(x,sx,sy,sz)=>({elements:[sx,0,0,0,0,sy,0,0,0,0,sz,0,x,0,0,1]});
  const shape=clusterBounds([{matrix:matrix(-.28,.19,.1,.12)},{matrix:matrix(.28,.19,.1,.12)}]);
  assert.equal(shape.proxies.length,3);
  assert.ok(shape.proxies[0].offset[0]<-.2);
  assert.ok(shape.proxies[2].offset[0]>.2);
  assert.ok(shape.radius>.3);
});
test('cosmetic fragment strikes are limited to the authoritative segment',()=>{
  const a={x:0,y:0,z:0},b={x:2,y:0,z:0};
  assert.ok(Math.abs(segmentSphere(a,b,{x:1,y:0,z:0},.2)-.4)<1e-9);
  assert.equal(segmentSphere(a,b,{x:3,y:0,z:0},.2),null);
  assert.equal(segmentSphere(a,b,{x:1,y:1,z:0},.2),null);
});

test('long proxy chain covers the complete bounding envelope without longitudinal gaps',()=>{
  const matrix={elements:[.8,0,0,0,0,.06,0,0,0,0,.08,0,0,0,0,1]};
  const shape=clusterBounds([{matrix}]);
  assert.equal(shape.proxies.length,3);
  for(let i=0;i<=80;i++){
    const x=-.4+i*.01;
    assert.ok(shape.proxies.some(p=>Math.hypot(x-p.offset[0],.03,.04)<=p.radius+1e-9));
  }
});
test('actual voxel projection avoids inflated support on sparse diagonal clusters',()=>{
  const matrix=(x,y)=>({elements:[.1,0,0,0,0,.1,0,0,0,0,.1,0,x,y,0,1]});
  const cells=[{matrix:matrix(-.3,-.3)},{matrix:matrix(.3,.3)}],k=Math.SQRT1_2;
  const proj=voxelProjection(cells,k,-k,0);
  assert.ok(Math.abs(proj.max-.1*k)<1e-9);
  assert.ok(Math.abs(proj.min+.1*k)<1e-9);
});

test('fragment allocations stay bounded and every active cluster gets representation',()=>{
  const counts=Array.from({length:38},()=>42);
  const out=allocateFragmentCells(counts,960,42);
  assert.equal(out.reduce((a,b)=>a+b,0),960);
  assert.ok(out.every(n=>n>=25&&n<=26));
  const small=allocateFragmentCells([2,42,3],20,15);
  assert.equal(small.reduce((a,b)=>a+b,0),20);assert.equal(small[0],2);assert.equal(small[2],3);
});
test('silhouette extrema survive the cell budget before volume-ranked interior details',()=>{
  const cells=Array.from({length:12},(_,i)=>({id:i,matrix:{elements:[.1,0,0,0,0,.1,0,0,0,0,.1,0,i*.1,0,0,1]}}));
  const ordered=prioritizeFragmentCells(cells);
  assert.ok(ordered.slice(0,6).some(c=>c.id===0));
  assert.ok(ordered.slice(0,6).some(c=>c.id===11));
  assert.equal(new Set(ordered).size,cells.length);
});
