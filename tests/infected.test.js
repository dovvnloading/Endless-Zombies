import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { ActorSystem } from '../src/actors.js';
import { Simulation } from '../src/simulation.js';
import { getAnatomy, SPECIES } from '../src/infected-anatomy.js';
import { WARDEN_ARMOR } from '../src/horde-tactics.js';
import { intersectInfected, MAX_WOUNDS, recordGunWound } from '../src/infected-motion.js';

function arena() {
  const events=[],sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e)});
  sim.setWorld({bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12},obstacles:[],stations:[],
    playerStart:{x:0,z:4},spawnPoints:[{x:0,z:-8}]});
  sim.start();sim.phase='wave';sim.round=1;sim.unspawned=0;
  return {sim,events};
}
function creature(sim,type,z=0) {
  const e=sim._spawnEnemy();
  return Object.assign(e,SPECIES[type],{type,z,x:0,y:0,yaw:0,arrival:0,health:500,maxHealth:500,attackTimer:0});
}
function fire(sim,origin,direction) {
  sim.weapon.ammo=sim.weapon.magSize;sim.shotCooldown=0;
  return sim.shoot({origin,direction,aiming:true});
}

test('waves introduce all new threats and cycle distinct first-wave walker occupations and decay',()=>{
  const {sim}=arena();
  for(const [round,slot,type] of [[1,2,'crawler'],[2,2,'k9'],[3,1,'mutant']]){
    sim.enemies.length=0;sim.round=round;sim.waveSlot=0;
    const group=Array.from({length:round===1?12:6},()=>sim._spawnEnemy());
    assert.equal(group[slot].type,type);
    if(round===1) {
      const walkers=group.filter(e=>e.type==='shambler');
      assert.deepEqual(group.flatMap((e,i)=>e.type==='runner'?[i]:[]),[1,6,11]);
      assert.equal(walkers.length,8);
      assert.equal(new Set(walkers.map(e=>getAnatomy(e).role)).size,6);
      assert.equal(new Set(walkers.map(e=>getAnatomy(e).rot)).size,4);
    }
  }
});

test('changing the effects budget keeps live infected meshes and trims only excess particles',()=>{
  const {sim}=arena(), actors=new ActorSystem(new THREE.Scene(),{quality:'low'});
  const infected=creature(sim,'mutant');
  actors.update(.02,{enemies:[infected]});
  const model=actors.actors.get(infected.id), texture=actors.infectedSurfaces;
  actors.setQuality('ultra');
  assert.ok(actors.debrisMesh.instanceMatrix.count>=actors.maxParticles);
  assert.ok(actors.smokeMesh.geometry.attributes.center.count>=actors.maxSmoke);
  actors.particles=Array.from({length:actors.maxParticles},(_,i)=>i);
  actors.setQuality('low');
  assert.equal(actors.particles.length,180);
  assert.equal(actors.particles.at(-1),339);
  assert.equal(actors.actors.get(infected.id),model);
  assert.equal(actors.infectedSurfaces,texture);
  actors.dispose();
});

test('rendered silhouettes and analytic rays agree for moving, turning and airborne threats',()=>{
  const {sim}=arena(), actors=new ActorSystem(new THREE.Scene());
  const raycaster=new THREE.Raycaster();
  for(const type of Object.keys(SPECIES)){
    sim.enemies.length=0;
    const e=creature(sim,type);
    Object.assign(e,{yaw:.81,stride:1.21,motion:.9,poseTime:1.8});
    if(type==='k9') Object.assign(e,{action:'bound',actionTime:.19});
    if(type==='mutant') Object.assign(e,{action:'heave',actionTime:.33});
    actors.update(.02,{enemies:[e]});
    const actor=actors.actors.get(e.id);actor.group.updateMatrixWorld(true);
    for(const bone of ['head','torso','leftForearm','rightShin']){
      const part=actor.model.bones[actor.model.parts[bone]];
      const c=part.cells.find(cell=>!cell.gore && !cell.stump);
      if(!c) continue;
      const target=new THREE.Vector3(c.x,c.y,c.z).applyMatrix4(actor.bones[bone].matrixWorld).applyMatrix4(actor.group.matrixWorld);
      const origin=target.clone().add(new THREE.Vector3(.63,.28,3)), dir=target.clone().sub(origin).normalize();
      raycaster.set(origin,dir);
      const gpuShape=raycaster.intersectObject(actor.mesh,false)[0], bullet=intersectInfected(e,origin,dir,10,new Map());
      assert.ok(gpuShape && bullet,type+' '+bone);
      // A model bevel is at most 8 mm; old surface dressing has no hit advantage.
      assert.ok(Math.abs(gpuShape.distance-bullet.distance)<.065,type+' '+bone+' surface error');
    }
    if(type==='k9' || type==='crawler') {
      assert.equal(intersectInfected(e,{x:0,y:1.72,z:4},{x:0,y:0,z:-1},10,new Map()),null);
      if(type==='crawler'){
        actor.mesh.computeBoundingBox();
        assert.ok(actor.mesh.boundingBox.min.y>-.045 && actor.mesh.boundingBox.max.y<.91);
      }
    }
    actors.reset();
  }
  actors.dispose();
});

test('rigid bone textures update only for changed poses and stay shared across render passes',()=>{
  const {sim}=arena(),actors=new ActorSystem(new THREE.Scene());
  const e=creature(sim,'mutant');
  const frame=()=>actors.update(.02,{enemies:[e],time:1});
  frame();
  const actor=actors.actors.get(e.id), skeleton=actor.mesh.skeleton;
  const initialEyes=actor.eyes.instanceMatrix.version;
  skeleton.computeBoneTexture();
  const texture=skeleton.boneTexture;
  skeleton.update();
  const first=texture.version;
  const expected=Float32Array.from(actor.bones.head.matrixWorld.elements);
  const offset=actor.model.parts.head*16;
  assert.deepEqual(skeleton.boneMatrices.slice(offset,offset+16),expected);
  skeleton.update();
  frame();
  skeleton.update();
  assert.equal(texture.version,first,'same pose across shadow and color passes and subsequent frames');
  assert.equal(actor.eyes.instanceMatrix.version,initialEyes);
  e.action='heave';e.actionTime=.3;
  frame();
  skeleton.update();
  assert.equal(texture.version,first+1);
  assert.equal(actor.eyes.instanceMatrix.version,initialEyes+1);
  assert.ok(actor.eyes.frustumCulled);
  const transform=new THREE.Matrix4();
  for(let i=0;i<actor.eyes.count;i++){
    actor.eyes.getMatrixAt(i,transform);
    const localEye=actor.eyes.geometry.boundingSphere.clone().applyMatrix4(transform);
    const bound=actor.eyes.boundingSphere;
    assert.ok(localEye.center.distanceTo(bound.center)+localEye.radius<=bound.radius+1e-7);
  }
  actors.dispose();
});

test('gore-off spawn leaves gore geometry unallocated and preserves the pose when enabled',()=>{
  const {sim}=arena(),actors=new ActorSystem(new THREE.Scene(),{gore:false});
  const e=creature(sim,'mutant');
  assert.ok(getAnatomy(e).cells.some(cell=>cell.gore));
  actors.update(0,{enemies:[e]});
  const actor=actors.actors.get(e.id),mesh=actor.mesh,compact=mesh.geometry;
  const count=compact.attributes.position.count;
  const bone=actor.bones.head.matrixWorld.clone();
  let disposed=0;
  compact.addEventListener('dispose',()=>disposed++);
  assert.equal(compact.attributes.skinIndex.itemSize,1);
  assert.equal(compact.attributes.skinWeight,undefined);
  actors.setGore(true);
  actors.update(0,{enemies:[e]});
  const full=mesh.geometry;
  assert.ok(full.attributes.position.count>count);
  assert.equal(disposed,1);
  assert.ok(actor.bones.head.matrixWorld.equals(bone));
  actors.setGore(false);
  const visibleWithoutGore=full.drawRange.count;
  actors.setGore(true);
  assert.equal(mesh.geometry,full);
  assert.ok(full.drawRange.count>visibleWithoutGore);
  actors.dispose();
});

test('wounds open at the impact, merge only on the same facing surface, and survive actor reconstruction',()=>{
  const {sim,events}=arena(),e=creature(sim,'mutant');
  fire(sim,{x:0,y:1.35,z:4},{x:0,y:0,z:-1});
  const hit=events.find(ev=>ev.type==='hit');assert.ok(hit.contact);
  assert.equal(e.wounds.length,1);const first=e.wounds[0], radius=first.radius;
  recordGunWound(e,hit.contact,38,'pistol');
  assert.equal(e.wounds.length,1);assert.ok(first.radius>radius);
  recordGunWound(e,{...hit.contact,nx:-first.nx,ny:-first.ny,nz:-first.nz},22,'shotgun');
  assert.equal(e.wounds.length,2);
  const actors=new ActorSystem(new THREE.Scene());
  for(const gore of [true,false,true]){
    actors.reset();actors.setGore(gore);actors.update(.02,{enemies:[e]});
    const actor=actors.actors.get(e.id);
    assert.deepEqual(actor.uniforms.lesionData.value.slice(0,8),
      new Float32Array([first.x,first.y,first.z,first.radius,first.nx,first.ny,first.nz,first.bone+first.depth*.1]));
    assert.equal(actor.uniforms.showGore.value,Number(gore));
    assert.equal(actor.uniforms.lesionCount.value,2);
    assert.equal(actor.uniforms.lesionData.value.length,16);
  }
  for(let j=0;j<MAX_WOUNDS+5;j++) recordGunWound(e,{...hit.contact,x:j*.3},22,'shotgun');
  assert.equal(e.wounds.length,MAX_WOUNDS);
  actors.update(0,{enemies:[e]});
  const actor=actors.actors.get(e.id);
  const storage=actor.uniforms.lesionData.value.buffer;
  assert.equal(actor.uniforms.lesionData.value.length,MAX_WOUNDS*8);
  e.wounds.length=0;e.woundVersion++;
  actors.update(0,{enemies:[e]});
  assert.equal(actor.uniforms.lesionData.value.length,0);
  assert.equal(actor.uniforms.lesionData.needsUpdate,false);
  recordGunWound(e,hit.contact,22,'pistol');
  actors.update(0,{enemies:[e]});
  assert.equal(actor.uniforms.lesionData.value.length,8);
  assert.equal(actor.uniforms.lesionData.value.buffer,storage);
  actors.dispose();
});

test('a torn-away hand leaves both the mesh and the projectile silhouette, including with gore disabled',()=>{
  const {sim}=arena(),e=creature(sim,'shambler'),actors=new ActorSystem(new THREE.Scene());
  actors.update(0,{enemies:[e]});
  const actor=actors.actors.get(e.id);actor.group.updateMatrixWorld(true);
  const palm=new THREE.Vector3(0,-.055,.009).applyMatrix4(actor.bones.leftHand.matrixWorld).applyMatrix4(actor.group.matrixWorld);
  // Approach the palm from its local front, rather than through the now independently targetable thumb.
  const origin=new THREE.Vector3(0,-.055,.25).applyMatrix4(actor.bones.leftHand.matrixWorld).applyMatrix4(actor.group.matrixWorld);
  const ray=palm.clone().sub(origin).normalize();
  const intact=actor.mesh.geometry.drawRange.count, hit=intersectInfected(e,origin,ray,2,new Map());
  assert.equal(actor.model.bones[hit.bone].name,'leftHand');
  for(let j=0;j<2;j++) recordGunWound(e,{...hit},34,'pistol');
  assert.equal(e.lostHands,1);
  e.impactTime=0;
  const next=intersectInfected(e,origin,ray,2,new Map());
  assert.ok(!next || actor.model.bones[next.bone].name!=='leftHand');
  for(const gore of [true,false]){
    actors.setGore(gore);actors.update(0,{enemies:[e]});
    assert.ok(actor.mesh.geometry.drawRange.count<intact);
  }
  actors.dispose();
});

test('K9 telegraphs, commits to its heading, and cannot bite through cover',()=>{
  for(const scenario of ['contact','sidestep','cover']){
    const {sim,events}=arena(),e=creature(sim,'k9',1);
    sim._updateEnemies(.04);assert.equal(e.action,'coil');assert.equal(events.at(-1).type,'creaturetell');
    for(let i=0;i<14;i++) sim._updateEnemies(.04);
    assert.equal(e.action,'bound');assert.equal(sim.player.health,100);
    if(scenario==='sidestep') sim.player.x=1.7;
    if(scenario==='cover') sim.world.obstacles.push({minX:-2,maxX:2,minZ:1.8,maxZ:2.0,maxY:2});
    for(let i=0;i<11;i++) sim._updateEnemies(.04);
    assert.equal(sim.player.health,scenario==='contact'?80:100);
    assert.equal(events.filter(event=>event.type==='creaturelunge' && event.enemyId===e.id).length,1);
    assert.equal(events.filter(event=>event.type==='attack' && event.pounce).length,scenario==='contact'?1:0);
    assert.equal(e.action,'recover');assert.equal(e.x,0);
    if(scenario==='cover') assert.ok(e.z<1.8-e.radius);
  }
});

test('mutant wind-up allows escape or an aimed interruption before damage',()=>{
  for(const response of ['stay','leave','interrupt']){
    const {sim,events}=arena(),e=creature(sim,'mutant',2.5);
    sim._updateEnemies(.04);assert.equal(e.action,'heave');
    assert.equal(events.at(-1).creature,'mutant');assert.equal(sim.player.health,100);
    if(response==='leave') sim.player.x=2.0;
    if(response==='interrupt'){
      const contact={bone:getAnatomy(e).parts.rightArm,region:'rightArm',x:0,y:0,z:.12,nx:0,ny:0,nz:1,side:1,gear:0};
      sim._damageEnemy(e,34,{contact,source:'pistol'});assert.equal(e.action,'recover');
    }
    for(let i=0;i<22;i++) sim._updateEnemies(.04);
    assert.equal(sim.player.health,response==='stay'?71:100);
  }
});


test('a real shot into the raised Warden mesh interrupts the signal with gore disabled',()=>{
  const {sim,events}=arena(),actors=new ActorSystem(new THREE.Scene(),{simulation:sim,gore:false});
  try{
    sim.start();sim.round=9;sim._nextWave();
    const warden=sim._spawnEnemy();
    assert.equal(warden.warden,true);
    Object.assign(warden,{x:0,z:0,y:0,yaw:0,arrival:0,speed:0,stagger:0});
    sim.waveSlot=sim._director.plan.groups[0].end;
    sim.unspawned=sim._director.plan.total-sim.waveSlot;
    sim.spawnTimer=4;
    for(let i=0;i<8&&!warden.action;i++)sim._updateEnemies(.04);
    assert.equal(warden.action,'reinforce');
    for(let i=0;i<9;i++)sim._updateEnemies(.04);
    actors.update(.02,{enemies:[warden]});
    const actor=actors.actors.get(warden.id);actor.group.updateMatrixWorld(true);
    const part=actor.model.bones[actor.model.parts.torso];
    const plate=part.cells.find(c=>c.color===WARDEN_ARMOR&&!c.gore);
    assert.ok(plate);
    const target=new THREE.Vector3(plate.x,plate.y,plate.z).applyMatrix4(actor.bones.torso.matrixWorld).applyMatrix4(actor.group.matrixWorld);
    const origin=new THREE.Vector3(sim.player.x,sim.player.y,sim.player.z);
    const direction=target.clone().sub(origin).normalize(),raycaster=new THREE.Raycaster(origin,direction);
    const meshHit=raycaster.intersectObject(actor.mesh,false)[0];
    const bullet=intersectInfected(warden,origin,direction,10,new Map());
    assert.ok(meshHit&&bullet);
    assert.ok(Math.abs(meshHit.distance-bullet.distance)<.065);
    const health=warden.health,timer=sim.spawnTimer;
    assert.ok(fire(sim,origin,direction));
    assert.ok(warden.health<health);
    assert.equal(sim._director.horde.warden,'jammed');
    assert.equal(sim.spawnTimer,timer);
    assert.equal(events.find(e=>e.type==='wardenjam').reason,'hit');
    assert.equal(actor.uniforms.showGore.value,0);
  }finally{actors.dispose();}
});
