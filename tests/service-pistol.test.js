import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { buildServicePistol, disposeServicePistol, samplePistolEjecta } from '../src/service-pistol.js';
import { pistolReloadDetails, sampleReloadPose, sampleShotPose } from '../src/weapon-motion.js';
import { WeaponView } from '../src/actors.js';

test('pistol uses bounded instanced batches, distinct surfaces and articulated geometry', () => {
  const model = buildServicePistol();
  try {
    const rig = model.userData;
    assert.ok(rig.instanceMeshes.length > 8 && rig.instanceMeshes.length <= 30);
    assert.ok(rig.instanceMeshes.every(mesh => mesh.isInstancedMesh && mesh.count > 0));
    assert.ok(rig.ownedMaterials.some(m => m.metalness > .7));
    assert.ok(rig.ownedMaterials.some(m => m.roughness > .9 && m.metalness === 0));
    for (const key of ['body', 'slide', 'magazine', 'hands', 'supportHand', 'cartridge', 'ejecta']) {
      assert.ok(rig[key].isGroup && rig[key].children.length, key);
    }
    assert.equal(rig.cartridge.parent, rig.magazine);
    assert.equal(rig.ejecta.visible, false);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.slide);
    assert.ok(box.min.z < -.29 && box.max.y > .13);
    assert.ok(rig.muzzleZ < box.min.z && rig.muzzleY > 0);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, .151, .18), new THREE.Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(rig.slide, true).length, 0, 'clear sight picture');
  } finally { disposeServicePistol(model); }
});

test('rack and first-person pistol share authored silhouette but not hand effects or material ownership', () => {
  const material = new THREE.MeshStandardMaterial();
  const model = buildServicePistol(material);
  let disposed = false;
  material.addEventListener('dispose', () => { disposed = true; });
  try {
    assert.deepEqual(model.children.map(part => part.name), [
      'M1911 / forged frame', 'M1911 / slide and sight line', 'M1911 / detachable magazine',
    ]);
    assert.ok(model.userData.instanceMeshes.every(mesh => mesh.material === material && mesh.castShadow));
  } finally {
    disposeServicePistol(model);
    assert.equal(disposed, false);
    material.dispose();
  }
});

test('pistol reload exchanges magazines and returns to neutral at authoritative endpoints', () => {
  assert.equal(pistolReloadDetails(.4, 0).cartridgeVisible, false);
  assert.equal(pistolReloadDetails(.4, 3).cartridgeVisible, true);
  assert.equal(pistolReloadDetails(.50, 3).magazineVisible, false);
  assert.equal(pistolReloadDetails(.58, 0).cartridgeVisible, true);
  for (const progress of [0, 1, NaN, Infinity]) {
    assert.deepEqual(pistolReloadDetails(progress), { magazineVisible: true, cartridgeVisible: false });
  }
  assert.ok(sampleReloadPose('pistol', .48).magazineY < -.5);
  assert.equal(sampleReloadPose('pistol', .66).magazineY, 0);
  assert.equal(sampleShotPose('pistol', .25).slide, 0);
});

test('cosmetic ejection is finite, time-bounded, and clears on lifecycle transitions', () => {
  assert.equal(samplePistolEjecta(-1).visible, false);
  assert.equal(samplePistolEjecta(.04).visible, true);
  assert.equal(samplePistolEjecta(.19).visible, false);
  assert.equal(samplePistolEjecta(undefined).visible, false);
  const view = new WeaponView(new THREE.PerspectiveCamera(76, 16/9, .065, 180));
  try {
    const rig = view.models.get('pistol').userData;
    view.event({ type: 'shoot', weaponId: 'pistol', ammo: 7 });
    view.update(.03, { weaponId: 'pistol', ammo: 7 });
    assert.equal(rig.ejecta.visible, true);
    assert.ok(rig.ejecta.position.x > .05);
    view.update(.1, { weaponId: 'pistol', ammo: 7 });
    view.update(.1, { weaponId: 'pistol', ammo: 7 });
    assert.equal(rig.ejecta.visible, false);
    view.event({ type: 'reload', weapon: 'pistol', duration: 1.55 });
    view.update(.01, { weaponId: 'pistol', ammo: 0, reloading: true, reloadProgress: .5 });
    assert.equal(rig.magazine.visible, false);
    view.update(.01, { weaponId: 'pistol', ammo: 0, reloading: true, reloadProgress: .58 });
    assert.equal(rig.cartridge.visible, true);
    view.event({ type: 'switch', weapon: 'smg' });
    assert.equal(rig.magazine.visible, true);
    assert.equal(rig.cartridge.visible, false);
    assert.equal(rig.ejecta.visible, false);
    view.reset();
    view.event({ type: 'shoot', weaponId: 'pistol', ammo: 0 });
    view.update(.03, { weaponId: 'pistol', ammo: 0 });
    view.setReducedMotion(true);
    assert.equal(rig.ejecta.visible, false);
    assert.ok(rig.slide.position.z > 0, 'empty lockback remains authoritative');
  } finally { view.dispose(); }
});

test('pistol disposal releases owned geometry and materials', () => {
  const model = buildServicePistol();
  const resources = [...model.userData.ownedGeometries, ...model.userData.ownedMaterials];
  const disposed = new Set();
  for (const resource of resources) resource.addEventListener('dispose', () => disposed.add(resource));
  disposeServicePistol(model);
  assert.equal(disposed.size, resources.length);
});
