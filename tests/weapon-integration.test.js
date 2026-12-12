import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { WeaponView, mountedWeapon } from '../src/actors.js';
import { AudioEngine } from '../src/audio.js';
import { disposeServicePistol } from '../src/service-pistol.js';
import { disposeMP40 } from '../src/mp40.js';
import { disposeTrenchShotgun } from '../src/trench-shotgun.js';
import { MELEE_CONTACT } from '../src/melee-motion.js';

const weapons = [
  { id: 'pistol', duration: .036, intensity: 12, scale: .74, shape: 0, dispose: disposeServicePistol },
  { id: 'smg', duration: .032, intensity: 9, scale: .64, shape: 1, dispose: disposeMP40 },
  { id: 'shotgun', duration: .052, intensity: 14, scale: 1.28, shape: 2, dispose: disposeTrenchShotgun },
];

test('integrated view routes every weapon to its own model, flash and resource owner', () => {
  const camera = new THREE.PerspectiveCamera(76, 16/9, .065, 180);
  const view = new WeaponView(camera), shared = new THREE.MeshStandardMaterial();
  const resources = [], disposed = new Set();
  let sharedDisposed = false;
  shared.addEventListener('dispose', () => { sharedDisposed = true; });
  try {
    assert.equal(view.models.get('pistol').userData.cartridge.visible, false);
    for (const w of weapons) {
      const model = view.models.get(w.id), rig = model.userData;
      resources.push(...rig.ownedMaterials, ...rig.ownedGeometries, ...rig.instanceMeshes);
      const rack = mountedWeapon(w.id, shared);
      try {
        const prefix = {pistol:'M1911 /', smg:'MP40 /', shotgun:'M97 /'}[w.id];
        assert.ok(rack.children.every(part => part.name.startsWith(prefix)), w.id);
        assert.equal(rack.userData.muzzleZ, rig.muzzleZ);
        assert.equal(rack.userData.muzzleY, rig.muzzleY);
        assert.ok(rack.userData.instanceMeshes.length > 0);
        assert.ok(rack.userData.instanceMeshes.every(mesh => mesh.isInstancedMesh && mesh.count > 0));
        assert.ok(rack.userData.instanceMeshes.every(mesh => mesh.material === shared));
        assert.equal(rack.children.length, 3);
      } finally { w.dispose(rack); }
      assert.equal(sharedDisposed, false);
      view.event({type:'switch', weapon:w.id});
      view.event({type:'shoot', weaponId:w.id, ammo:2});
      view.update(.02, {weaponId:w.id, ammo:2});
      assert.equal(view.flashMaterial.uniforms.uShape.value, w.shape);
      assert.equal(view.flashMaterial.uniforms.uAlpha.value, 1);
      assert.equal(view.muzzleTime, w.duration);
      assert.ok(Math.abs(view.light.intensity - w.intensity) < 1e-10);
      assert.equal(view.flash.scale.x, w.scale);
      assert.equal([...view.models.values()].filter(m => m.visible).length, 1);
    }
    view.setVisible(false);
    view.update(.01, {weaponId:'shotgun', ammo:2});
    assert.equal(view.flash.visible, false);
    assert.equal(view.light.intensity, 0);
    resources.push(...view.meleeView.userData.ownedMaterials, ...view.meleeView.userData.ownedGeometries, ...view.meleeView.userData.instanceMeshes);
    for (const r of resources) r.addEventListener('dispose', () => disposed.add(r));
  } finally { view.dispose(); shared.dispose(); }
  assert.equal(disposed.size, new Set(resources).size);
});

test('melee and rapid switching clear effects across all three dedicated firearms', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    for (const w of weapons) {
      view.reset();
      const state = {weaponId:w.id, ammo:2};
      view.update(0,state);
      const rig = view.models.get(w.id).userData;
      view.event({type:'melee', hit:true});
      view.update(MELEE_CONTACT,state);
      assert.equal(view.meleeView.visible,true);
      assert.equal(rig.supportHand.visible,false);
      view.event({type:'shoot',weaponId:w.id,ammo:1});
      view.update(.03,{...state,ammo:1});
      assert.equal(view.meleeView.visible,false);
      assert.equal(rig.supportHand.visible,true);
      view.event({type:'reload',weapon:w.id,duration:2});
      view.update(.01,{...state,reloading:true,reloadProgress:.5,reloadRounds:1});
      const next = weapons[(weapons.indexOf(w)+1)%weapons.length].id;
      view.event({type:'switch',weapon:next});
      view.update(0,{weaponId:next,ammo:3});
      assert.equal(rig.magazine.visible,true);
      assert.equal(rig.shell.visible,false);
      if(rig.cartridge) assert.equal(rig.cartridge.visible,false);
      if(rig.ejecta) assert.equal(rig.ejecta.visible,false);
      if(rig.cases) assert.ok(rig.cases.every(c=>!c.visible));
    }
  } finally { view.dispose(); }
});

test('combined audio routes all reports and cancels shotgun cues on switch', () => {
  const audio = new AudioEngine(), layers = [], cues = [];
  audio._ready=()=>true; audio._limited=()=>true;
  audio._noise=o=>layers.push(o); audio._tone=(f,o)=>layers.push({frequency:f,...o});
  audio._trenchCue=type=>cues.push(type);
  for (const [id,count] of [['pistol',6],['smg',6],['shotgun',5]]) {
    layers.length=0;
    audio.event({type:'shoot',weaponId:id,ammo:2});
    assert.equal(layers.length,count);
  }
  audio.updateWeapon({weaponId:'shotgun'},.1);
  audio.event({type:'switch',weapon:'smg'});
  for(let i=0;i<9;i++) audio.updateWeapon({weaponId:'smg'},.1);
  assert.deepEqual(cues,[]);
  assert.equal(audio.trenchShot,null);
  for (const [id,count] of [['pistol',7],['smg',7],['shotgun',4]]) {
    layers.length=0;
    for(const cue of id==='shotgun'?['shell','pump']:['remove','seat','action'])audio._weaponCue(cue,id);
    assert.equal(layers.length,count);
    assert.ok(layers.every(layer=>!layer.delay));
  }
  layers.length=0;
  audio.event({type:'melee',hit:true});
  assert.equal(layers.length,4);
});
