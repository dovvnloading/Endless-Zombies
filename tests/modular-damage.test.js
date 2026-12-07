import test from 'node:test';
import assert from 'node:assert/strict';
import {getAnatomy} from '../src/infected-anatomy.js';
import {applyPartDamage,cellPresent,partMissing,snapshotDamage,limbMovementScale} from '../src/infected-damage.js';
import {intersectInfected} from '../src/infected-motion.js';
function enemy(type='shambler'){return {id:11,type,x:0,y:0,z:0,yaw:0,height:1.88,health:500};}
test('digit geometry is independently removable without removing the palm or neighboring digits',()=>{
  const e=enemy(),m=getAnatomy(e),bone=m.parts.leftFinger1;
  const roots=applyPartDamage(e,m,25,{contact:{bone,region:'leftArm'},source:'pistol',previous:snapshotDamage(e)});
  assert.equal(roots[0],bone);assert.ok(partMissing(m,e,'leftFinger1'));
  assert.equal(partMissing(m,e,'leftFinger2'),false);assert.equal(partMissing(m,e,'leftHand'),false);
  assert.ok(m.bones[bone].cells.every(c=>!cellPresent(c,e)));
  assert.ok(m.bones[m.parts.leftHand].cells.some(c=>c.cap&&cellPresent(c,e,false)));
});
test('joint removal propagates to descendants but not the other side',()=>{
  const e=enemy(),m=getAnatomy(e);
  applyPartDamage(e,m,75,{contact:{bone:m.parts.rightForearm,region:'rightArm'},source:'pistol',previous:snapshotDamage(e)});
  assert.ok(partMissing(m,e,'rightHand'));assert.ok(partMissing(m,e,'rightFinger3'));
  assert.equal(partMissing(m,e,'leftHand'),false);assert.equal(partMissing(m,e,'rightArm'),false);
});
test('loss of a lower leg slows movement, and head loss only occurs on a lethal hit',()=>{
  const e=enemy(),m=getAnatomy(e);
  applyPartDamage(e,m,90,{contact:{bone:m.parts.leftShin,region:'leftLeg'},source:'pistol',previous:snapshotDamage(e)});
  assert.ok(limbMovementScale(m,e)<1);assert.ok(partMissing(m,e,'leftFoot'));
  applyPartDamage(e,m,150,{contact:{bone:m.parts.head,region:'head'},source:'pistol',previous:snapshotDamage(e)});
  assert.equal(partMissing(m,e,'head'),false);
  applyPartDamage(e,m,150,{contact:{bone:m.parts.head,region:'head'},source:'pistol',lethal:true,previous:snapshotDamage(e)});
  assert.ok(partMissing(m,e,'head'));assert.ok(partMissing(m,e,'jaw'));
});
test('close fatal blast disassembles a voxel body, while cover preserves its parts',()=>{
  for(const type of ['shambler','runner','brute','crawler','mutant','k9']){
    const e=enemy(type),m=getAnatomy(e);
    assert.ok(m.bones.length<31);
    const roots=applyPartDamage(e,m,260,{source:'grenade',exposure:1,lethal:true,blastDistance:.5,previous:snapshotDamage(e)});
    assert.ok(e.shattered);assert.ok(roots.length>=10);assert.ok(m.cells.every(c=>!cellPresent(c,e)));
    const blocked=enemy(type),bm=getAnatomy(blocked);
    assert.equal(applyPartDamage(blocked,bm,260,{source:'grenade',exposure:.16,lethal:true,blastDistance:.5}).length,0);
  }
});
test('missing parts no longer intersect rays, including when the entire body breaks apart',()=>{
  const e=enemy(),m=getAnatomy(e),origin={x:0,y:1.35,z:4},ray={x:0,y:0,z:-1};
  assert.ok(intersectInfected(e,origin,ray,8,new Map()));
  applyPartDamage(e,m,260,{source:'grenade',exposure:1,lethal:true,blastDistance:.5,previous:snapshotDamage(e)});
  assert.equal(intersectInfected(e,origin,ray,8,new Map()),null);
});
