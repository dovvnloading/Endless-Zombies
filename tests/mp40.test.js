import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { buildMP40, disposeMP40, sampleMP40Case } from '../src/mp40.js';
import { mp40ReloadDetails, sampleShotPose, sampleReloadPose } from '../src/weapon-motion.js';
import { WeaponView } from '../src/actors.js';
import { AudioEngine } from '../src/audio.js';

test('MP40 model uses bounded authored batches and distinct surface response', () => {
  const model=buildMP40();
  try {
    const rig=model.userData;
    assert.ok(rig.instanceMeshes.length>10 && rig.instanceMeshes.length<=35);
    assert.ok(rig.instanceMeshes.every(mesh=>mesh.isInstancedMesh && mesh.count>0));
    assert.ok(rig.ownedMaterials.some(material=>material.metalness>.7));
    assert.ok(rig.ownedMaterials.some(material=>material.roughness>.9 && material.metalness===0));
    for(const key of ['body','bolt','magazine','hands','supportHand','cartridge'])
      assert.ok(rig[key].isGroup && rig[key].children.length,key);
    assert.equal(rig.cartridge.parent,rig.magazine);
    assert.equal(rig.cases.length,3);
    assert.ok(rig.cases.every(item=>!item.visible));
    model.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(rig.body);
    assert.ok(bounds.min.z<-.79 && bounds.max.y>.17);
    assert.ok(rig.muzzleZ<bounds.min.z);
    const hits=y=>new THREE.Raycaster(new THREE.Vector3(0,y,.4),new THREE.Vector3(0,0,-1),0,2)
      .intersectObject(model,true).length;
    assert.ok(hits(.142)>0);
    assert.equal(hits(.150),0);
    assert.ok(hits(.170)>0);
  } finally {disposeMP40(model);}
});

test('rack shares the authored weapon but does not own the caller material',()=>{
  const material=new THREE.MeshStandardMaterial();
  const model=buildMP40(material);
  let released=false;
  material.addEventListener('dispose',()=>{released=true;});
  try {
    assert.equal(model.children.length,3);
    assert.equal(model.userData.cases.length,0);
    assert.ok(model.userData.instanceMeshes.every(mesh=>mesh.material===material&&mesh.castShadow));
  } finally {disposeMP40(model);assert.equal(released,false);material.dispose();}
});

test('MP40 presentation remains in sync with automatic cadence and reload progress',()=>{
  assert.equal(sampleShotPose('smg',.095).bolt,0);
  assert.ok(sampleShotPose('smg',.02).bolt>.05);
  assert.equal(mp40ReloadDetails(.5,8).magazineVisible,false);
  assert.equal(mp40ReloadDetails(.4,0).cartridgeVisible,false);
  assert.equal(mp40ReloadDetails(.4,8).cartridgeVisible,true);
  assert.equal(mp40ReloadDetails(.58,0).cartridgeVisible,true);
  assert.equal(sampleReloadPose('smg',.66).magazineY,0);
  for(const p of [0,1,NaN,Infinity])
    assert.deepEqual(mp40ReloadDetails(p),{magazineVisible:true,cartridgeVisible:false});
  assert.equal(sampleMP40Case(undefined).visible,false);
  assert.equal(sampleMP40Case(.195).visible,false);
});

test('sustained fire has overlapping but bounded cases and reset clears them',()=>{
  const view=new WeaponView(new THREE.PerspectiveCamera(76,16/9,.065,180));
  try {
    view.update(0,{weaponId:'smg',ammo:32});
    const rig=view.models.get('smg').userData;
    for(let i=0;i<32;i++){
      view.event({type:'shoot',weaponId:'smg',ammo:31-i});
      view.update(.02,{weaponId:'smg',ammo:31-i});
      assert.ok(rig.cases[0].visible);
      if(i>0){
        assert.ok(rig.cases[1].visible);
        const prior=sampleMP40Case(view.shotMotion.shots.at(-2).age);
        assert.deepEqual(rig.cases[1].position.toArray(),[prior.x,prior.y,prior.z]);
      }
      view.update(.075,{weaponId:'smg',ammo:31-i});
      assert.ok(view.shotMotion.shots.length<=6);
      assert.ok(rig.cases.filter(item=>item.visible).length<=3);
    }
    view.update(.1,{weaponId:'smg',ammo:0});
    view.update(.1,{weaponId:'smg',ammo:0});
    assert.ok(rig.cases.every(item=>!item.visible));
    view.event({type:'reload',weapon:'smg',duration:2.15});
    view.update(.01,{weaponId:'smg',ammo:0,reloading:true,reloadProgress:.50});
    assert.equal(rig.magazine.visible,false);
    view.update(.01,{weaponId:'smg',ammo:0,reloading:true,reloadProgress:.58});
    assert.equal(rig.cartridge.visible,true);
    view.update(0,{weaponId:'smg',ammo:0,reloading:false});
    assert.equal(rig.magazine.visible,true);
    assert.equal(rig.cartridge.visible,false);
    view.event({type:'shoot',weaponId:'smg',ammo:7});
    view.update(.02,{weaponId:'smg',ammo:7});
    view.setReducedMotion(true);
    assert.ok(rig.cases.every(item=>!item.visible));
    assert.equal(view.flash.visible,false);
    view.setReducedMotion(false);
    view.event({type:'switch',weapon:'pistol'});
    assert.ok(rig.cases.every(item=>!item.visible));
  } finally {view.dispose();}
});

test('MP40 foley is phase-local and shot layers have compact envelopes',()=>{
  const audio=new AudioEngine(),layers=[];
  audio._limited=()=>true;
  audio._noise=options=>layers.push(options);
  audio._tone=(frequency,options)=>layers.push({frequency,...options});
  audio._shot('smg');
  assert.equal(layers.length,6);
  assert.ok(layers.every(layer=>layer.volume>0&&layer.volume<=.2&&layer.duration<=.12));
  layers.length=0;
  for(const cue of ['remove','seat','action'])audio._weaponCue(cue,'smg');
  assert.equal(layers.length,7);
  assert.ok(layers.every(layer=>!layer.delay&&layer.volume>0&&layer.volume<.08&&layer.duration<=.1));
});

test('MP40 disposal releases the complete set of owned resources',()=>{
  const model=buildMP40(),released=new Set();
  const resources=[...model.userData.ownedGeometries,...model.userData.ownedMaterials];
  for(const resource of resources)resource.addEventListener('dispose',()=>released.add(resource));
  disposeMP40(model);
  assert.equal(released.size,resources.length);
});
