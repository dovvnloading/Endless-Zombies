import test from 'node:test';
import assert from 'node:assert/strict';
import {blastFlash,selectBlastFlash,createBlastLayers,blastPuffAppearance} from '../src/blast-effects.js';
test('flash has a bounded hot onset and a warm fading tail',()=>{
  const a=blastFlash(0),b=blastFlash(.10),c=blastFlash(.30);
  assert.ok(a.intensity>b.intensity&&b.intensity>c.intensity);
  assert.ok(a.color[1]>c.color[1]);assert.equal(blastFlash(.36).intensity,0);
});
test('overlapping blasts prioritize proximity and energy instead of last event',()=>{
  const near={x:1,y:0,z:0,age:.02,energy:1},far={x:30,y:0,z:0,age:0,energy:1};
  assert.equal(selectBlastFlash([near,far],{x:0,y:0,z:0}).flash,near);assert.equal(selectBlastFlash([]),null);
});
test('blast layers have distinct motion, bounded counts and reduced-motion behavior',()=>{
  const p={x:0,y:.25,z:0},high=createBlastLayers(p,'high',false,()=>.5),low=createBlastLayers(p,'low',false,()=>.5);
  const reduced=createBlastLayers(p,'high',true,()=>.5);
  assert.equal(high.length,20);assert.ok(low.length<high.length);assert.ok(reduced.every(p=>p.kind!=='core'));
  const core=high.find(p=>p.kind==='core'),soot=high.find(p=>p.kind==='soot');
  assert.ok(core.life<soot.life);assert.ok(blastPuffAppearance(core).alpha>0);assert.equal(blastPuffAppearance({...core,life:0}).alpha,0);
});
