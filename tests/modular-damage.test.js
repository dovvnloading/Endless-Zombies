import test from 'node:test';
import assert from 'node:assert/strict';
import {getAnatomy} from '../src/infected-anatomy.js';
import {applyPartDamage,cellPresent,partMissing,snapshotDamage,limbMovementScale,damageGait,canUseCreatureSpecial,stanceHeight} from '../src/infected-damage.js';
import {intersectInfected,captureDetachedParts,sampleInfectedPose} from '../src/infected-motion.js';
import {Simulation} from '../src/simulation.js';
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

test('detached voxel clusters retain the original pose, scale and palette',()=>{
  const e=enemy(),m=getAnatomy(e),previous=snapshotDamage(e);
  const roots=applyPartDamage(e,m,75,{source:'pistol',contact:{bone:m.parts.leftForearm,region:'leftArm'},previous});
  const pieces=captureDetachedParts(e,m,roots,previous);
  assert.equal(pieces.length,1);assert.equal(pieces[0].name,'leftForearm');
  assert.ok(pieces[0].cells.length>4&&pieces[0].cells.length<=42);
  assert.ok(Number.isFinite(pieces[0].position.y));
  assert.ok(pieces[0].cells.every(c=>c.basis.length===9&&c.size.every(x=>x>0)));
});
test('simulation emits part events on damage and close blasts, with no duplicate kill or loot',()=>{
  const events=[],sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e)});
  sim.start();sim.round=1;
  const e=sim._spawnEnemy();assert.ok(e);
  Object.assign(e,{type:'shambler',x:0,z:0,y:0,yaw:0,arrival:0,health:500,maxHealth:500});
  const m=getAnatomy(e);
  sim._damageEnemy(e,28,{source:'pistol',direction:{x:0,y:0,z:-1},contact:{bone:m.parts.leftFinger0,region:'leftArm',gear:0,x:0,y:-.03,z:0,nx:0,ny:0,nz:1,side:-1}});
  assert.ok(partMissing(m,e,'leftFinger0'));
  assert.equal(events.filter(x=>x.type==='partbreak').length,1);
  e.health=25;
  sim._explode({id:91,x:0,y:.6,z:0});
  assert.ok(e.shattered);assert.equal(sim.kills,1);
  const blast=events.filter(x=>x.type==='partbreak').at(-1);
  assert.ok(blast.pieces.length>=10);
  const points=sim.player.points,loot=sim.pickups.length;
  sim._explode({id:92,x:0,y:.6,z:0});
  assert.equal(sim.kills,1);assert.equal(sim.player.points,points);assert.equal(sim.pickups.length,loot);
  assert.equal(events.filter(x=>x.type==='partbreak').length,2);
});

test('a shattered core is broken into multiple independently moving voxel clusters',()=>{
  const e=enemy(),m=getAnatomy(e),previous=snapshotDamage(e);
  const roots=applyPartDamage(e,m,260,{source:'grenade',exposure:1,lethal:true,blastDistance:.5,previous});
  const pieces=captureDetachedParts(e,m,roots,previous);
  assert.equal(pieces.filter(p=>p.name.startsWith('torso-')).length,3);
  assert.equal(pieces.filter(p=>p.name.startsWith('head-')).length,2);
  assert.ok(pieces.every(p=>p.cells.length<=42));
  assert.ok(pieces.every(p=>p.cells.every(c=>c.localPosition.length===3&&c.localBasis.length===9)));
});

test('bilateral lower limb loss changes the shared gait to ground-level arm propulsion',()=>{
  const e=enemy('runner'),m=getAnatomy(e);
  const before=sampleInfectedPose(m,e).map(p=>({...p}));
  for(const side of ['left','right']){
    applyPartDamage(e,m,100,{source:'pistol',contact:{bone:m.parts[side+'Shin'],region:side+'Leg'},previous:snapshotDamage(e)});
  }
  assert.equal(damageGait(m,e).mode,'crawl');
  const pose=sampleInfectedPose(m,e);
  assert.ok(pose[m.parts.pelvis].y<.32);
  assert.ok(pose[m.parts.torso].rx>.9);
  assert.ok(pose[m.parts.pelvis].y<before[m.parts.pelvis].y-.4);
  assert.ok(limbMovementScale(m,e)<.4);
  assert.equal(intersectInfected(e,{x:0,y:1.6,z:4},{x:0,y:0,z:-1},8,new Map()),null);
  applyPartDamage(e,m,110,{source:'pistol',contact:{bone:m.parts.leftForearm,region:'leftArm'},previous:snapshotDamage(e)});
  assert.ok(limbMovementScale(m,e)<.23);
});
test('loss of required support disables special attacks without changing enemy identity',()=>{
  const e=enemy('mutant'),m=getAnatomy(e);
  assert.ok(canUseCreatureSpecial(m,e));
  for(const side of ['left','right'])applyPartDamage(e,m,140,{source:'pistol',contact:{bone:m.parts[side+'Shin'],region:side+'Leg'},previous:snapshotDamage(e)});
  assert.equal(canUseCreatureSpecial(m,e),false);
  assert.equal(e.type,'mutant');
});
test('simulation transitions to the damaged pose, then keeps a legless survivor pursuing slowly',()=>{
  const sim=new Simulation({random:()=>.5});sim.start();sim.round=1;
  const e=sim._spawnEnemy();assert.ok(e);
  Object.assign(e,{type:'shambler',x:0,z:0,y:0,yaw:0,arrival:0,health:500,maxHealth:500,attackTimer:3});
  const m=getAnatomy(e);
  for(const side of ['left','right'])sim._damageEnemy(e,90,{source:'pistol',direction:{x:0,y:0,z:1},contact:{bone:m.parts[side+'Shin'],region:side+'Leg',gear:0,x:0,y:-.15,z:0,nx:0,ny:0,nz:1,side:side==='left'?-1:1}});
  assert.equal(damageGait(m,e).mode,'crawl');assert.equal(e.damagePoseBlend,0);
  for(let i=0;i<12;i++)sim._updateEnemies(.04);
  assert.equal(e.damagePoseBlend,1);
  assert.equal(e.dead,false);assert.ok(e.z>0&&e.z<2);
  assert.ok(sampleInfectedPose(m,e)[m.parts.pelvis].y<.4);
});

test('a legless survivor retains its low stance when dying',()=>{
  const sim=new Simulation({random:()=>.5});sim.start();sim.round=1;
  const e=sim._spawnEnemy();assert.ok(e);
  Object.assign(e,{type:'shambler',x:0,z:0,y:0,yaw:0,arrival:0,health:500,maxHealth:500});
  const m=getAnatomy(e);
  for(const side of ['left','right'])sim._damageEnemy(e,90,{source:'pistol',direction:{x:0,y:0,z:1},contact:{bone:m.parts[side+'Shin'],region:side+'Leg',gear:0,x:0,y:-.15,z:0,nx:0,ny:0,nz:1,side:side==='left'?-1:1}});
  for(let i=0;i<12;i++)sim._updateEnemies(.04);
  sim._damageEnemy(e,500,{source:'pistol',direction:{x:1,y:0,z:0}});
  assert.equal(e.dead,true);
  assert.equal(e.deathFall.low,true);
});

test('second mobility injury starts from the current kneeling pose instead of jumping upright',()=>{
  const sim=new Simulation({random:()=>.5});sim.start();sim.round=1;
  const e=sim._spawnEnemy();assert.ok(e);
  Object.assign(e,{type:'shambler',x:0,z:0,y:0,yaw:0,arrival:0,health:500,maxHealth:500});
  const m=getAnatomy(e),hit=side=>sim._damageEnemy(e,90,{source:'pistol',direction:{x:0,y:0,z:1},contact:{bone:m.parts[side+'Shin'],region:side+'Leg',gear:0,x:0,y:-.15,z:0,nx:0,ny:0,nz:1,side:side==='left'?-1:1}});
  hit('left');
  for(let i=0;i<12;i++)sim._updateEnemies(.04);
  const before=sampleInfectedPose(m,e,e.poseTime,false)[m.parts.pelvis].y,oldHeight=stanceHeight(e);
  assert.equal(damageGait(m,e).mode,'kneel');
  hit('right');
  const after=sampleInfectedPose(m,e,e.poseTime,false)[m.parts.pelvis].y;
  assert.ok(Math.abs(before-after)<1e-8);
  assert.ok(Math.abs(oldHeight-stanceHeight(e))<1e-8);
  for(let i=0;i<12;i++)sim._updateEnemies(.04);
  assert.ok(stanceHeight(e)<oldHeight);assert.equal(e.damagePoseFrom,null);
});
