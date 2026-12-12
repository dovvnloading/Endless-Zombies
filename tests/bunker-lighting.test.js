import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld } from '../src/world.js';
import { BunkerVisibility, bunkerFog, fogEnd } from '../src/bunker-visibility.js';
import { createAir, setIlluminator, airborneDust } from '../src/bunker-air.js';
import { groundShadows } from '../src/ground-shadows.js';
import { WELLS } from '../src/waterworks.js';
import { createInfectedActor, poseInfectedActor, finishInfectedPose } from '../src/infected-mesh.js';
import { infectedEyeMaterial } from '../src/infected-eyes.js';
import { impactBearing } from '../src/renderer.js';

test('the edge darkens on the side of the last hit, even after turning',()=>{
  const v=new THREE.Vector2(),delta=new THREE.Vector2(2,0);
  assert.deepEqual(impactBearing(v,delta,0).toArray(),[1,-0]);
  assert.ok(impactBearing(v,delta,-Math.PI/2).distanceTo(new THREE.Vector2(0,1))<1e-6);
  assert.ok(impactBearing(v,delta,Math.PI/2).distanceTo(new THREE.Vector2(0,-1))<1e-6);
  assert.ok(impactBearing(v,delta,Math.PI).x<-.99);
  assert.equal(impactBearing(v,delta.set(0,0),0).length(),0);
});

test('contact shading follows the posed feet and releases the same slots at distance or in the air',()=>{
  const {mesh,update}=groundShadows(WELLS), camera=new THREE.PerspectiveCamera();
  const eyes=infectedEyeMaterial(),enemy={type:'shambler',id:13};
  const actor=createInfectedActor(enemy,eyes),actors=new Map([[actor.id,actor]]);
  poseInfectedActor(actor,enemy,0);finishInfectedPose(actor);
  const {geometry}=mesh, buffer=geometry.attributes.contact;
  const count=(low=false)=>{update(camera,actors,low);return geometry.instanceCount;};
  actor.group.position.set(1,0,-3);actor.group.rotation.y=Math.PI/2;
  assert.equal(count(),3);
  const foot=new THREE.Vector3().setFromMatrixPosition(actor.bones.leftFoot.matrixWorld);
  actor.group.localToWorld(foot);
  assert.ok(Math.abs(foot.x-buffer.getX(1))<1e-6&&Math.abs(foot.z-buffer.getY(1))<1e-6);
  actor.lostParts=1<<actor.model.parts.leftFoot;
  assert.equal(count(),2);
  assert.equal(count(true),1);
  actor.group.position.y=2;
  assert.equal(count(),0);
  actor.group.position.set(0,0,-19);
  assert.equal(count(),0);
  assert.equal(mesh.visible,false);
  actor.group.position.z=-4;
  assert.equal(count(),2);
  assert.equal(buffer,geometry.attributes.contact);
  actor.dispose();eyes.dispose();geometry.dispose();mesh.material.dispose();
});

function batch(z){
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),2);
  mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(-1,0,z));
  mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(1,0,z));
  mesh.layers.enable(2);
  return mesh;
}

test('batched wall and trim bounds match the geometry after nonuniform scale and rotation',()=>{
  const world=Object.assign(Object.create(BunkerWorld.prototype),{root:new THREE.Group(),batches:new Map()});
  const iron=new THREE.MeshStandardMaterial();
  world._box(-10,.18,-5,.3,.46,3.8,iron,1,.32);
  world._box(17.64,1.242,-19.83,4.78,3.52,.89,iron,1,-1.27);
  world._flushBatches();
  const [mesh]=world.instances,expected=mesh.boundingBox.clone();
  mesh.computeBoundingBox();
  assert.ok(mesh.boundingBox.min.distanceTo(expected.min)<1e-7);
  assert.ok(mesh.boundingBox.max.distanceTo(expected.max)<1e-7);
  for(const p of [expected.min,expected.max])assert.ok(mesh.boundingSphere.distanceToPoint(p)<1e-7);
  mesh.dispose();mesh.geometry.dispose();iron.dispose();
});

test('fog culling only affects the view layer and respects the actual camera direction',()=>{
  assert.ok(bunkerFog.includes(fogEnd.toFixed(1)));
  const close=batch(-8),far=batch(-fogEnd-2),behind=batch(4),edge=batch(-fogEnd);
  close.visible=false;
  const set=new BunkerVisibility([close,far,behind,edge]);
  const camera=new THREE.PerspectiveCamera(76,1,.065,180);
  set.update(camera);
  assert.equal(close.visible,false);
  assert.ok(close.layers.isEnabled(0));
  assert.equal(far.layers.isEnabled(0),false);
  assert.ok(edge.layers.isEnabled(0));
  assert.equal(behind.layers.isEnabled(0),false);
  assert.ok(behind.layers.isEnabled(2));
  set.update(camera,new THREE.Box3(new THREE.Vector3(-3,-1,3),new THREE.Vector3(3,1,6)));
  assert.ok(behind.layers.isEnabled(0),'preserve casters for a dynamic moon shadow');
  camera.rotation.y=Math.PI;
  set.update(camera);
  assert.ok(behind.layers.isEnabled(0));
  assert.equal(close.layers.isEnabled(0),false);
  camera.position.z=-7;camera.rotation.y=0;
  set.update(camera);
  assert.ok(far.layers.isEnabled(0));
});

test('moon shadow updates on occupation, clears once on departure and then rests',()=>{
  const world=Object.assign(Object.create(BunkerWorld.prototype),{
    moon:new THREE.SpotLight(),moonVolume:new THREE.Box3(new THREE.Vector3(-1,-1,-1),new THREE.Vector3(1,1,1)),
    visibility:new BunkerVisibility([]),
  });
  world.moon.castShadow=true;
  const camera=new THREE.PerspectiveCamera(),actors={actors:new Map(),grenades:new Map()};
  const refresh=()=>{world.prepareView(camera,actors);return world.moon.shadow.autoUpdate;};
  assert.equal(refresh(),false);
  const group=new THREE.Group();
  actors.actors.set(1,{group});
  assert.ok(refresh());
  group.position.z=4;
  assert.ok(refresh());
  assert.equal(refresh(),false);
  actors.grenades.set(1,new THREE.Object3D());
  assert.ok(refresh());
  world.moon.castShadow=false;
  assert.equal(refresh(),false);
});

test('torch, IR and darkness share a spot and stable dust buffers',()=>{
  const light=new THREE.SpotLight(),air=createAir();
  const dust=airborneDust(air,new Float32Array(3),new Float32Array([.06]));
  setIlluminator(light,air,true,false);
  const {data,width}=light.map.image;
  const sample=x=>data[(width*width/2+Math.floor((1+x)*width/2))*4];
  assert.ok(sample(0)>sample(.3)&&sample(.3)>sample(.6)&&sample(.6)>0);
  assert.equal(air.lamp.value,1);
  setIlluminator(light,air,false,true);
  assert.equal(light.map,air.infrared);
  assert.equal(light.map.image.data[0],255);
  setIlluminator(light,air,false,false);
  assert.equal(light.intensity,0);
  assert.equal(air.lamp.value,0);
  setIlluminator(light,air,true,false);
  assert.equal(light.map,air.white);
  assert.equal(dust.material.uniforms.lamp,air.lamp);
  assert.equal(dust.material.uniforms.elapsed,air.time);
  assert.equal(dust.geometry.attributes.position.usage,THREE.StaticDrawUsage);
});
