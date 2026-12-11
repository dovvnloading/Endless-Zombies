import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { buildTrenchShotgun, disposeTrenchShotgun } from '../src/trench-shotgun.js';
import { TRENCH_TIMING, trenchReloadCues, sampleShotPose, sampleReloadPose, sampleTrenchEjecta } from '../src/weapon-motion.js';
import { WeaponView } from '../src/actors.js';
import { AudioEngine } from '../src/audio.js';

test('M97 has a distinct authored silhouette, open muzzle and bounded instanced materials',()=>{
  const model=buildTrenchShotgun();
  try {
    const rig=model.userData;
    assert.ok(rig.instanceMeshes.length>10&&rig.instanceMeshes.length<=36);
    assert.ok(rig.instanceMeshes.every(mesh=>mesh.isInstancedMesh&&mesh.count>0));
    assert.ok(rig.ownedMaterials.some(m=>m.metalness>.7));
    assert.ok(rig.ownedMaterials.some(m=>m.roughness>.9&&m.metalness===0));
    for(const name of ['body','bolt','pump','hands','supportHand','shell','ejecta'])
      assert.ok(rig[name].isGroup&&rig[name].children.length,name);
    assert.equal(rig.shell.parent,rig.supportHand);
    model.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(rig.body);
    assert.ok(bounds.min.z<-.95&&bounds.max.z>.35);
    assert.ok(rig.muzzleZ<bounds.min.z);
    const rim=rig.body.children.find(mesh=>mesh.geometry===rig.ownedGeometries[2]);
    assert.ok(rim);
    const hit=x=>new THREE.Raycaster(new THREE.Vector3(x,rig.muzzleY,-1.03),
      new THREE.Vector3(0,0,1),0,.15).intersectObject(rim).length;
    assert.equal(hit(0),0,'central muzzle aperture remains open');
    assert.ok(hit(.033)>0,'faceted muzzle rim remains visible');
  }finally{disposeTrenchShotgun(model);}
});

test('M97 rack reuses the authored exterior and preserves caller material ownership',()=>{
  const material=new THREE.MeshStandardMaterial(),model=buildTrenchShotgun(material);
  let released=false;material.addEventListener('dispose',()=>{released=true;});
  try {
    assert.equal(model.children.length,3);
    assert.ok(model.userData.instanceMeshes.every(m=>m.material===material&&m.castShadow));
  }finally{disposeTrenchShotgun(model);assert.equal(released,false);material.dispose();}
});

test('shell insertion contacts, visual visibility and audio share one phase schedule',()=>{
  for(const rounds of [1,2,3,6,10]){
    const cues=trenchReloadCues(rounds);
    assert.equal(cues.length,rounds+1);
    assert.equal(cues.at(-1).progress,TRENCH_TIMING.reloadPump);
    const interval=(TRENCH_TIMING.shellEnd-TRENCH_TIMING.shellStart)/rounds;
    for(const cue of cues.slice(0,-1)){
      const before=sampleReloadPose('shotgun',cue.progress-.10*interval,{rounds});
      const after=sampleReloadPose('shotgun',cue.progress+.025*interval,{rounds});
      assert.equal(before.shellVisible,true);
      assert.equal(after.shellVisible,false);
      assert.ok(before.handZ>.33);
    }
    const endpoint=sampleReloadPose('shotgun',1,{rounds});
    assert.equal(endpoint.shellVisible,false);
    assert.equal(endpoint.pump,0);
  }
});

test('spent shell is presented only during the pump and expires before next shot',()=>{
  const t=TRENCH_TIMING;
  assert.equal(sampleTrenchEjecta(t.eject-.001).visible,false);
  assert.equal(sampleTrenchEjecta(t.eject).visible,true);
  assert.ok(sampleShotPose('shotgun',t.eject).pump>.06);
  assert.equal(sampleShotPose('shotgun',t.pumpLock).pump,0);
  assert.equal(sampleTrenchEjecta(.82).visible,false);
  assert.equal(sampleTrenchEjecta(undefined).visible,false);
  for(let i=0;i<=82;i++)assert.ok(Object.values(sampleTrenchEjecta(i/100))
    .every(v=>typeof v==='boolean'||Number.isFinite(v)));
});

test('pump, supporting hand, ejection, cancellation and reduced motion stay synchronized',()=>{
  const view=new WeaponView(new THREE.PerspectiveCamera(76,16/9,.065,180));
  try{
    view.update(0,{weaponId:'shotgun',ammo:6});
    const rig=view.models.get('shotgun').userData;
    view.event({type:'shoot',weaponId:'shotgun',ammo:5});
    view.update(.1,{weaponId:'shotgun',ammo:5});
    assert.equal(rig.ejecta.visible,false);
    for(let i=0;i<3;i++)view.update(.1,{weaponId:'shotgun',ammo:5});
    assert.ok(rig.ejecta.visible&&rig.pump.position.z>.1);
    assert.equal(rig.supportHand.position.z,rig.pump.position.z);
    assert.ok(rig.bolt.position.z>0);
    view.update(.1,{weaponId:'shotgun',ammo:5});
    view.update(.1,{weaponId:'shotgun',ammo:5});
    view.update(.1,{weaponId:'shotgun',ammo:5});
    assert.equal(rig.ejecta.visible,false);
    assert.equal(rig.pump.position.z,0);
    view.event({type:'reload',weapon:'shotgun',duration:2.6});
    view.update(.01,{weaponId:'shotgun',ammo:5,reloading:true,reloadProgress:.51,reloadRounds:1});
    assert.equal(rig.shell.visible,true);
    view.update(0,{weaponId:'shotgun',ammo:5,reloading:false});
    assert.equal(rig.shell.visible,false);
    assert.equal(rig.supportHand.position.z,0);
    view.event({type:'shoot',weaponId:'shotgun',ammo:4});
    for(let i=0;i<4;i++)view.update(.1,{weaponId:'shotgun',ammo:4});
    assert.equal(rig.ejecta.visible,true);
    view.setReducedMotion(true);
    assert.equal(rig.ejecta.visible,false);
    assert.equal(rig.pump.position.z,0);
    view.event({type:'switch',weapon:'smg'});
    assert.equal(rig.shell.visible,false);
    assert.equal(rig.ejecta.visible,false);
  }finally{view.dispose();}
});

test('M97 audio uses phase crossings, never queues delayed mechanical layers',()=>{
  const audio=new AudioEngine(),layers=[],cues=[];
  let ready=true;
  audio._ready=()=>ready;
  audio._limited=()=>true;
  audio._noise=o=>layers.push(o);
  audio._tone=(frequency,o)=>layers.push({frequency,...o});
  const renderCue=audio._trenchCue.bind(audio);
  audio._trenchCue=type=>{cues.push(type);renderCue(type);};
  audio.event({type:'shoot',weaponId:'shotgun',ammo:5});
  assert.equal(layers.length,5);
  assert.ok(layers.every(layer=>!layer.delay));
  for(let i=0;i<9;i++)audio.updateWeapon({weaponId:'shotgun'},.1);
  assert.deepEqual(cues,['open','eject','lock']);
  assert.equal(audio.trenchShot,null);
  assert.ok(layers.every(layer=>!layer.delay));
  cues.length=0;
  audio.event({type:'shoot',weaponId:'shotgun',ammo:4});
  audio.updateWeapon({weaponId:'shotgun'},.1);
  audio.event({type:'reload',weapon:'shotgun'});
  for(let i=0;i<9;i++)audio.updateWeapon({weaponId:'shotgun'},.1);
  assert.deepEqual(cues,[]);
  audio.event({type:'shoot',weaponId:'shotgun',ammo:3});
  ready=false;
  for(let i=0;i<6;i++)audio.updateWeapon({weaponId:'shotgun'},.1);
  ready=true;audio.updateWeapon({weaponId:'shotgun'},.1);
  assert.deepEqual(cues,[]);
  audio.event({type:'shoot',weaponId:'shotgun',ammo:2});
  audio.event({type:'switch',weapon:'pistol'});
  assert.equal(audio.trenchShot,null);
});

test('M97 disposal releases all owned resources',()=>{
  const model=buildTrenchShotgun(),released=new Set();
  const resources=[...model.userData.ownedGeometries,...model.userData.ownedMaterials];
  for(const resource of resources)resource.addEventListener('dispose',()=>released.add(resource));
  disposeTrenchShotgun(model);
  assert.equal(released.size,resources.length);
});
