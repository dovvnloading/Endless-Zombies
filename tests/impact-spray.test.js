import test from 'node:test';
import assert from 'node:assert/strict';
import { sprayFrame, sampleSpray, integrateDroplet, depositShape } from '../src/impact-spray.js';
import { getAnatomy } from '../src/infected-anatomy.js';
import { intersectInfected } from '../src/infected-motion.js';

const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
function seeded(){let n=1;return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);}

test('surface-directed spray stays outside the contact face at varied angles',()=>{
  const rng=seeded(),normal={x:1,y:0,z:0};
  for(const direction of [{x:-1,y:0,z:0},{x:-.1,y:0,z:1},{x:0,y:-1,z:0}]){
    const frame=sprayFrame(direction,normal,'pistol');
    for(let i=0;i<120;i++){
      const drop=sampleSpray(frame,'pistol',i,rng,true,3);
      assert.ok(dot(drop.velocity,normal)>0);
      assert.ok(Number.isFinite(drop.velocity.y)&&drop.size>0&&drop.life>0);
    }
  }
});
test('spray has bounded distinct droplet classes and source-specific spread',()=>{
  const frame=sprayFrame({x:0,y:0,z:1},null,'grenade'),rng=seeded();
  const drops=Array.from({length:30},(_,i)=>sampleSpray(frame,'grenade',i,rng));
  assert.equal(new Set(drops.map(d=>d.kind)).size,3);
  const fine=drops.find(d=>d.kind==='fine'),bead=drops.find(d=>d.kind==='bead');
  assert.ok(fine.size<bead.size);assert.ok(fine.drag>bead.drag);
  assert.ok(drops.some(d=>d.stamp));
  assert.ok(drops.every(d=>Math.hypot(d.velocity.x,d.velocity.y,d.velocity.z)<9));
});
test('droplet integration is timestep invariant and fine droplets slow more quickly',()=>{
  const base={vx:3,vy:1,vz:2,gravity:9.8,drag:2},a={...base},b={...base};
  const da=integrateDroplet(a,.2),d1=integrateDroplet(b,.1),d2=integrateDroplet(b,.1);
  for(const k of ['x','y','z'])assert.ok(Math.abs(da[k]-d1[k]-d2[k])<1e-9);
  const fine={...base,drag:4},bead={...base,drag:.75};
  assert.ok(integrateDroplet(fine,.2).x<integrateDroplet(bead,.2).x);
});
test('deposit geometry elongates along the surface at grazing incidence',()=>{
  const n={x:0,y:1,z:0},direct=depositShape({x:0,y:-3,z:0},n,.03),glancing=depositShape({x:3,y:-.15,z:0},n,.03);
  assert.ok(glancing.stretch>direct.stretch);
  assert.ok(Math.abs(dot(glancing.tangent,n))<1e-9);
  assert.ok(glancing.stretch<=3.3);
});
test('voxel hit exports a unit-length world normal on a rotated infected',()=>{
  const e={id:9,type:'shambler',x:0,y:0,z:0,yaw:Math.PI/2,height:1.88,poseTime:0};
  getAnatomy(e);
  let hit=null;
  for(let y=.6;y<1.8&&!hit;y+=.04)hit=intersectInfected(e,{x:3,y,z:0},{x:-1,y:0,z:0},5,new Map());
  assert.ok(hit?.worldNormal);
  const n=hit.worldNormal;
  assert.ok(Math.abs(Math.hypot(n.x,n.y,n.z)-1)<1e-6);
  assert.ok(n.x>.2);
});
