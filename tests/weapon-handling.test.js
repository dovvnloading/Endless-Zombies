import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { WeaponView } from '../src/actors.js';
import { WEAPONS } from '../src/simulation.js';
import { getWeaponProfile, sampleReloadPose, sampleShotPose, ShotMotion } from '../src/weapon-motion.js';

const weapons = ['pistol', 'smg', 'shotgun'];
const shotChannels = ['pitch', 'kick', 'roll', 'slide', 'bolt', 'pump'];
const reloadChannels = [
  'x', 'y', 'z', 'pitch', 'yaw', 'roll', 'magazineY', 'magazineZ', 'magazineRoll',
  'handX', 'handY', 'handZ', 'handPitch', 'handRoll', 'slide', 'bolt', 'pump',
];

function assertFinitePose(pose, channels, context) {
  for (const channel of channels) {
    assert.ok(Number.isFinite(pose[channel]), `${context}: ${channel} must be finite`);
    assert.ok(Math.abs(pose[channel]) < 2, `${context}: ${channel} must remain a local hand/weapon movement`);
  }
}

function assertNeutral(pose, channels, context) {
  for (const channel of channels) assert.ok(Math.abs(pose[channel]) < 1e-9, `${context}: ${channel} must return to ready`);
}

function mechanisms(model) {
  return Object.fromEntries(['slide', 'magazine', 'supportHand', 'pump', 'bolt', 'shell'].map(name => {
    const part = model.userData[name];
    assert.ok(part?.isObject3D, `the weapon must expose its ${name} presentation rig`);
    return [name, { position: part.position.toArray(), rotation: part.rotation.toArray(), visible: part.visible }];
  }));
}

test('weapon profiles give each gun a distinct, finite handling response', () => {
  const profiles = weapons.map(id => getWeaponProfile(id));
  for (const [index, profile] of profiles.entries()) {
    assert.ok(Number.isFinite(profile.aimHeight), `${weapons[index]} has a usable sight height`);
    assert.ok(profile.switchDuration > 0 && profile.switchDuration < 1, 'weapon readiness cannot be delayed by a long draw');
    assert.ok(profile.recoil.duration > 0 && profile.recoil.duration <= .82, 'recoil must finish within the slowest firing interval');
    for (const key of ['pitch', 'kick', 'roll']) assert.ok(Number.isFinite(profile.recoil[key]));
  }
  assert.equal(new Set(profiles.map(profile => JSON.stringify(profile.recoil))).size, 3,
    'the three weapons should not share one generic recoil profile');
});

test('reload poses are bounded, deterministic and clamped to neutral endpoints', () => {
  for (const id of weapons) {
    for (const rounds of [1, 3, 6, 10]) {
      for (let step = 0; step <= 100; step++) {
        const progress = step / 100, options = { rounds };
        const pose = sampleReloadPose(id, progress, options);
        assertFinitePose(pose, reloadChannels, `${id} reload at ${progress}`);
        assert.equal(typeof pose.shellVisible, 'boolean');
        assert.deepEqual(sampleReloadPose(id, progress, options), pose, 'pose sampling must not drift or consume random state');
      }
      for (const progress of [0, 1]) {
        const pose = sampleReloadPose(id, progress, { rounds });
        assertNeutral(pose, reloadChannels, `${id} reload endpoint ${progress}`);
        assert.equal(pose.shellVisible, false, 'a loose shell must not remain visible outside a reload');
      }
      assert.deepEqual(sampleReloadPose(id, -1, { rounds }), sampleReloadPose(id, 0, { rounds }));
      assert.deepEqual(sampleReloadPose(id, 2, { rounds }), sampleReloadPose(id, 1, { rounds }));
    }
  }
});

test('reloads contain distinct handling stages and the correct loading mechanism', () => {
  for (const id of weapons) {
    const poses = Array.from({ length: 101 }, (_, i) => sampleReloadPose(id, i / 100));
    const moving = poses.filter(pose => reloadChannels.some(channel => Math.abs(pose[channel]) > .001));
    assert.ok(moving.length > 40, `${id}: handling should occupy the reload rather than a single-frame snap`);
    assert.notDeepEqual(sampleReloadPose(id, .2), sampleReloadPose(id, .5));
    assert.notDeepEqual(sampleReloadPose(id, .5), sampleReloadPose(id, .8));
    if (id === 'shotgun') {
      assert.ok(poses.some(pose => pose.shellVisible), 'the loading hand should present a shell');
      assert.ok(poses.some(pose => Math.abs(pose.handZ) + Math.abs(pose.handY) > .03), 'shell loading needs visible hand travel');
    } else {
      assert.ok(poses.some(pose => pose.magazineY < -.08), `${id}: the magazine must visibly leave the well`);
      assert.ok(poses.every(pose => !pose.shellVisible), `${id}: magazine weapons should not display a shotgun shell`);
    }
  }
});

test('shots respond immediately and all motion has settled by the next shotgun shot', () => {
  for (const id of weapons) {
    const immediate = sampleShotPose(id, 0);
    assert.ok(Math.abs(immediate.pitch) + Math.abs(immediate.kick) > 0, `${id} must react on the firing frame`);
    assert.deepEqual(sampleShotPose(id, -1), immediate);
    for (let step = 0; step <= 100; step++) assertFinitePose(sampleShotPose(id, step / 100), shotChannels, `${id} shot at ${step / 100}`);
    for (const age of [.82, 1, 10]) assertNeutral(sampleShotPose(id, age), shotChannels, `${id} recovered shot`);
  }
});

test('shotgun pumps after the firing impulse and closes before its fire interval ends', () => {
  const poses = Array.from({ length: 83 }, (_, i) => ({ age: i / 100, ...sampleShotPose('shotgun', i / 100) }));
  const peakPump = poses.reduce((peak, pose) => Math.abs(pose.pump) > Math.abs(peak.pump) ? pose : peak);
  const peakKick = poses.reduce((peak, pose) => Math.abs(pose.kick) > Math.abs(peak.kick) ? pose : peak);
  assert.ok(Math.abs(peakPump.pump) > .05, 'the fore-end must visibly cycle');
  assert.ok(peakPump.age > peakKick.age, 'pumping follows the recoil impulse');
  assert.ok(Math.abs(poses.at(-1).pump) < 1e-9, 'the action must be closed when the shotgun can fire again');
  for (const id of ['pistol', 'smg']) {
    for (const age of [.1, .25, .4, .6]) assert.equal(sampleShotPose(id, age).pump, 0, `${id} has no pump action`);
  }
});

test('each mechanical action is closed when the simulation permits another shot', () => {
  for (const weapon of WEAPONS) {
    const pose = sampleShotPose(weapon.id, weapon.interval);
    assertNeutral(pose, ['slide', 'bolt', 'pump'], `${weapon.id} next-shot readiness`);
  }
});

test('long game frames advance the shotgun action in step with simulation time', () => {
  const motion = new ShotMotion(), view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    motion.fire('shotgun');
    view.event({ type: 'shoot', weaponId: 'shotgun', ammo: 5 });
    // main.js advances the simulation by up to .1 s per rendered frame.
    // Dropping half of that time leaves the old action open on the next shot.
    for (let frame = 0; frame < 9; frame++) {
      motion.update(.1);
      view.update(.1, { weaponId: 'shotgun', ammo: 5 });
    }
    assertNeutral(motion.pose, shotChannels, 'shot controller after .9 simulated seconds');
    const rig = view.models.get('shotgun').userData;
    assert.equal(rig.pump.position.z, 0, 'viewmodel must not discard time before updating the pump');
    assert.equal(rig.bolt.position.z, 0, 'the action must be closed before another permitted shot');
    assert.equal(rig.supportHand.position.z, 0, 'the support hand must finish its stroke with the pump');
  } finally { view.dispose(); }
});

test('a new shot renders its muzzle flash once even when the first frame exceeds its lifetime', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    for (const weaponId of weapons) {
      for (const dt of [.05, .1]) {
        view.reset();
        view.event({ type: 'shoot', weaponId, ammo: 3 });
        view.update(dt, { weaponId, ammo: 3 });
        assert.equal(view.flash.visible, true, `${weaponId}: the firing frame must retain a visible flash at dt=${dt}`);
        assert.ok(view.light.intensity > 0, 'the world muzzle light must accompany the visible flash');
        view.update(.1, { weaponId, ammo: 3 });
        assert.equal(view.flash.visible, false, 'the flash must expire after its first visible frame');
        assert.equal(view.light.intensity, 0);
      }
    }
  } finally { view.dispose(); }
});

test('automatic fire has bounded motion and reset immediately clears pending mechanical cycles', () => {
  const motion = new ShotMotion();
  for (let shot = 0; shot < 200; shot++) {
    const pose = motion.fire('smg');
    assertFinitePose(pose, shotChannels, `automatic burst shot ${shot}`);
    assert.ok(motion.shots.length <= 6, 'the shot history must remain bounded');
    for (let frame = 0; frame < 6; frame++) assertFinitePose(motion.update(1 / 60), shotChannels, 'automatic recovery');
  }
  motion.fire('shotgun');
  for (let frame = 0; frame < 24; frame++) motion.update(1 / 60);
  assert.ok(Math.abs(motion.pose.pump) > 0, 'test reset while the shotgun action is open');
  motion.reset();
  assert.equal(motion.shots.length, 0);
  assertNeutral(motion.update(0), shotChannels, 'reset shot controller');
});

test('shot controller remains finite and does not advance on invalid or negative time', () => {
  const motion = new ShotMotion();
  motion.fire('pistol');
  const initial = { ...motion.pose };
  for (const dt of [-1, NaN, Infinity, undefined]) {
    assert.deepEqual(motion.update(dt), initial, `invalid timestep ${dt} should not advance a shot`);
  }
  for (let frame = 0; frame < 80; frame++) assertFinitePose(motion.update(.025), shotChannels, 'recovery after invalid time');
  assertNeutral(motion.pose, shotChannels, 'finished shot');
});

test('shot timing remains consistent at 30 and 60 frames per second', () => {
  for (const id of weapons) {
    const slower = new ShotMotion(), faster = new ShotMotion();
    slower.fire(id); faster.fire(id);
    for (let frame = 0; frame < 21; frame++) {
      const a = slower.update(1 / 30);
      faster.update(1 / 60);
      const b = faster.update(1 / 60);
      for (const channel of shotChannels) assert.ok(Math.abs(a[channel] - b[channel]) < 1e-8,
        `${id}: ${channel} should be determined by elapsed time, not frame count`);
    }
  }
});

test('an empty pistol holds its slide open and an authoritative refill releases it', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    view.update(0, { weaponId: 'pistol', ammo: 8 });
    const slide = view.models.get('pistol').userData.slide, ready = slide.position.z;
    view.event({ type: 'shoot', weaponId: 'pistol', ammo: 0 });
    for (let frame = 0; frame < 60; frame++) view.update(1 / 60, { weaponId: 'pistol', ammo: 0 });
    assert.ok(slide.position.z > ready + .01, 'the empty slide must remain visibly locked after recoil settles');
    view.event({ type: 'reload', weapon: 'pistol', duration: 1.55 });
    view.update(.04, { weaponId: 'pistol', ammo: 0, reloading: true, reloadProgress: .5 });
    view.update(0, { weaponId: 'pistol', ammo: 0, reloading: false });
    assert.ok(slide.position.z > ready + .01, 'canceling an empty reload cannot imply that a round was chambered');
    view.event({ type: 'reloaded', weapon: 'pistol', ammo: 8 });
    view.update(0, { weaponId: 'pistol', ammo: 8 });
    assert.ok(Math.abs(slide.position.z - ready) < 1e-9, 'refilling releases the slide without stale cycling motion');
  } finally { view.dispose(); }
});

test('canceling a reload returns every loading part to its ready state', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    for (const weaponId of weapons) {
      view.update(0, { weaponId, ammo: 3 });
      const model = view.models.get(weaponId), ready = mechanisms(model);
      view.event({ type: 'reload', weapon: weaponId, duration: 2 });
      view.update(.04, { weaponId, ammo: 3, reloading: true, reloadProgress: .5 });
      assert.notDeepEqual(mechanisms(model), ready, `${weaponId} must animate its loading parts`);
      view.update(0, { weaponId, ammo: 3, reloading: false });
      assert.equal(view.reloadTime, 0);
      assert.deepEqual(mechanisms(model), ready, `${weaponId} canceled loading cannot leave detached parts or a loose shell`);
    }
  } finally { view.dispose(); }
});

test('switching during a reload and restarting clear presentation state on hidden guns', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    const ready = new Map();
    for (const weaponId of weapons) {
      view.update(0, { weaponId, ammo: 3 });
      ready.set(weaponId, mechanisms(view.models.get(weaponId)));
    }
    for (const weaponId of weapons) {
      view.update(0, { weaponId, ammo: 3 });
      view.event({ type: 'reload', weapon: weaponId, duration: 2 });
      view.update(.04, { weaponId, ammo: 3, reloading: true, reloadProgress: .5 });
      const next = weapons[(weapons.indexOf(weaponId) + 1) % weapons.length];
      view.event({ type: 'switch', weapon: next });
      assert.deepEqual(mechanisms(view.models.get(weaponId)), ready.get(weaponId), `${weaponId} must reset when hidden`);
    }
    view.event({ type: 'shoot', weaponId: 'shotgun', ammo: 0 });
    view.update(.04, { weaponId: 'shotgun', ammo: 0 });
    view.reset();
    assert.equal(view.current, 'pistol');
    assert.equal(view.recoil, 0);
    assert.equal(view.flash.visible, false);
    assert.equal(view.light.intensity, 0);
    for (const weaponId of weapons) assert.deepEqual(mechanisms(view.models.get(weaponId)), ready.get(weaponId));
  } finally { view.dispose(); }
});

test('enabling reduced motion during recoil immediately suppresses weapon impulse and muzzle flashes', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    view.event({ type: 'shoot', weaponId: 'shotgun', ammo: 5 });
    view.update(.01, { weaponId: 'shotgun', ammo: 5 });
    assert.ok(view.recoil > 0 && view.flash.visible);
    view.setReducedMotion(true);
    assert.equal(view.recoil, 0);
    assert.equal(view.flash.visible, false);
    assert.equal(view.light.intensity, 0);
    for (const weaponId of weapons) {
      view.event({ type: 'shoot', weaponId, ammo: 3 });
      view.update(.01, { weaponId, ammo: 3, moving: true, sprinting: true, time: 10 });
      assert.equal(view.recoil, 0);
      assert.equal(view.flash.visible, false);
      assert.equal(view.light.intensity, 0);
    }
  } finally { view.dispose(); }
});

test('reduced motion suppresses look inertia without modifying the camera aim', () => {
  const camera = new THREE.PerspectiveCamera(), view = new WeaponView(camera);
  try {
    view.setReducedMotion(true);
    view.update(.02, { weaponId: 'pistol', ammo: 8, yaw: 0, pitch: 0 });
    const readyPosition = view.root.position.toArray(), readyRotation = view.root.rotation.toArray();
    camera.rotation.set(.3, 1.2, 0, 'YXZ');
    const cameraRotation = camera.rotation.toArray();
    for (let frame = 0; frame < 30; frame++) {
      view.update(1 / 60, { weaponId: 'pistol', ammo: 8, yaw: frame * .2, pitch: Math.sin(frame), time: frame / 60 });
      assert.deepEqual(view.root.position.toArray(), readyPosition, 'look changes cannot sway the reduced-motion viewmodel');
      assert.deepEqual(view.root.rotation.toArray(), readyRotation);
      assert.deepEqual(camera.rotation.toArray(), cameraRotation, 'presentation must not change authoritative camera aim');
    }
  } finally { view.dispose(); }
});


test('a slow firing frame retains a readable impulse without delaying the action clock', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  try {
    view.update(0, { weaponId: 'smg', ammo: 32 });
    for (let i = 0; i < 20; i++) view.update(.02, { weaponId: 'smg', ammo: 32 });
    const readyZ = view.root.position.z;
    view.event({ type: 'shoot', weaponId: 'smg', ammo: 31 });
    view.update(.1, { weaponId: 'smg', ammo: 31 });
    assert.ok(view.root.position.z - readyZ > getWeaponProfile('smg').recoil.kick * .5);
    assert.ok(Math.abs(view.shotMotion.shots[0].age - .1) < 1e-9);
    for (let i = 0; i < 3; i++) view.update(.1, { weaponId: 'smg', ammo: 31 });
    assert.ok(Math.abs(view.root.position.z - readyZ) < 1e-9);
  } finally { view.dispose(); }
});

test('reload working parts remain inside the desktop view at full withdrawal', () => {
  const camera = new THREE.PerspectiveCamera(76, 16 / 9, .065, 180);
  const view = new WeaponView(camera);
  try {
    for (const weaponId of weapons) {
      view.reset(); view.event({ type: 'reload', weapon: weaponId, duration: 2.6 });
      view.update(0, { weaponId, ammo: 3, reloading: true, reloadProgress: .4 });
      camera.updateMatrixWorld(true);
      const rig = view.models.get(weaponId).userData;
      const workingPart = weaponId === 'shotgun' ? rig.supportHand : rig.magazine;
      const center = new THREE.Box3().setFromObject(workingPart).getCenter(new THREE.Vector3()).project(camera);
      assert.ok(Math.abs(center.x) < .9 && Math.abs(center.y) < .9,
        `${weaponId}: the reload's working area must not disappear below or beside the viewport`);
      assert.ok(center.z > -1 && center.z < 1, 'working parts stay between the camera clipping planes');
    }
  } finally { view.dispose(); }
});

test('SMG sights leave a clear aperture above the front blade', () => {
  const camera = new THREE.PerspectiveCamera(), view = new WeaponView(camera);
  try {
    view.root.position.set(0, 0, 0); view.root.rotation.set(0, 0, 0); camera.updateMatrixWorld(true);
    const intersections = height => {
      const ray = new THREE.Raycaster(new THREE.Vector3(0, height, .4), new THREE.Vector3(0, 0, -1), 0, 2);
      ray.layers.set(1);
      return ray.intersectObject(view.models.get('smg'), true);
    };
    assert.ok(intersections(.142).length > 0, 'the front blade still gives the player an aiming reference');
    assert.equal(intersections(.150).length, 0, 'rear notch and front hood must not block the sight picture');
    assert.ok(intersections(.170).length > 0, 'the protective front hood remains present');
  } finally { view.dispose(); }
});
