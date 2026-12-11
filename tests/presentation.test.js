import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Simulation } from '../src/simulation.js';
import { BunkerWorld, createBunkerLayout } from '../src/world.js';
import { ActorSystem, WeaponView } from '../src/actors.js';
import { PointerOwners } from '../src/input-state.js';
import { GoggleMount } from '../src/goggles.js';
import { GoggleHardware } from '../src/goggle-hardware.js';
import { VaultParticles } from '../src/vault-particles.js';
import { RenderEngine } from '../src/renderer.js';

test('distant surfaces initialize one at a time on approach and can replay after context loss', () => {
  const world = Object.assign(Object.create(BunkerWorld.prototype), {
    distantSurfaces: [{ image: 'wax' }, { image: 'traces' }],
    nextDistantSurface: 0,
  });
  const uploads = [];
  const renderer = { initTexture(texture) { uploads.push(texture.image); } };
  world.prepareNextDistantSurface(renderer, 12);
  assert.deepEqual(uploads, []);
  world.prepareNextDistantSurface(renderer, -25);
  assert.deepEqual(uploads, ['wax']);
  world.prepareNextDistantSurface(renderer, -25);
  world.prepareNextDistantSurface(renderer, -25);
  assert.deepEqual(uploads, ['wax', 'traces']);
  world.prepareNextDistantSurface(renderer, -45);
  world.prepareNextDistantSurface(renderer, -45);
  assert.deepEqual(uploads, ['wax', 'traces']);
  world.resetDistantSurfacePreparation();
  world.prepareNextDistantSurface(renderer, -45);
  assert.deepEqual(uploads, ['wax', 'traces', 'wax']);
});

test('smoke outside the camera is still aged and can reappear after turning', () => {
  const actors = new ActorSystem(new THREE.Scene());
  const camera = new THREE.PerspectiveCamera(60, 1, .05, 30);
  const puff = (x, z) => ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, size: 1, life: 1, maxLife: 1.5 });
  actors.smoke.push(puff(0, -3), puff(1.95, -3), puff(0, 4));
  actors.update(.1, {}, camera);
  const { geometry } = actors.smokeMesh;
  assert.equal(actors.smoke.length, 3);
  assert.equal(geometry.instanceCount, 2);
  assert.equal(geometry.attributes.center.updateRanges[0].count, 6);
  assert.equal(actors.smoke[2].life, .9);

  camera.rotation.y = Math.PI;
  actors.update(.1, {}, camera);
  assert.equal(geometry.instanceCount, 1);
  assert.equal(geometry.attributes.center.getZ(0), 4);
  assert.equal(geometry.attributes.aAlpha.getX(0), Math.fround(Math.sin(Math.PI * .8 / 1.5) * .25));

  camera.rotation.y = Math.PI / 2;
  const version = geometry.attributes.center.version;
  actors.update(0, {}, camera);
  assert.equal(geometry.instanceCount, 0);
  assert.equal(actors.smokeMesh.visible, false);
  assert.equal(geometry.attributes.center.version, version);
});

test('smoke visibility uses the capped quad at the camera plane and viewport edge', () => {
  const actors = new ActorSystem(new THREE.Scene());
  const camera = new THREE.PerspectiveCamera(60, 1, .05, 30);
  const puff = (x, z) => ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, size: 2, life: 1, maxLife: 1.5 });
  actors.smoke.push(puff(.19, -.25), puff(.23, -.25), puff(0, -.01), puff(0, .01));
  actors.update(0, {}, camera);
  assert.equal(actors.smokeMesh.geometry.instanceCount, 1);
  assert.equal(actors.smoke.length, 4);
  camera.fov = 76;
  camera.updateProjectionMatrix();
  actors.update(0, {}, camera);
  assert.equal(actors.smokeMesh.geometry.instanceCount, 2);
});

test('combat particles recycle on expiry, capacity, gore changes, and reset', () => {
  const actors = new ActorSystem(new THREE.Scene(), { quality: 'low' });
  const position = { x: 0, y: 1, z: 0 }, velocity = { x: 0, y: 0, z: 0 };
  const emit = (life, options) => actors._particle(position, velocity, 0xffffff, .03, life, options);
  emit(.02, { blood: true });
  const expired = actors.particles[0];
  actors.update(.05);
  assert.equal(actors.particles.length, 0);
  emit(1, { spark: true });
  assert.equal(actors.sparks[0], expired);
  assert.equal(expired.blood, false);

  for (let i = 1; i < actors.maxSparks; i++) emit(1, { spark: true });
  emit(1, { spark: true });
  assert.equal(actors.sparks.length, actors.maxSparks);
  assert.equal(actors.sparks.at(-1), expired);
  assert.equal(new Set(actors.sparks).size, actors.maxSparks);

  emit(1, { blood: true });
  const removed = actors.particles[0];
  actors.setGore(false);
  assert.equal(actors.particles.length, 0);
  emit(1, {});
  assert.equal(actors.particles[0], removed);
  assert.equal(removed.blood, false);
  actors.reset();
  assert.equal(actors.particlePool.length, actors.maxSparks + 1);
  assert.equal(actors.sparks.length + actors.particles.length, 0);
  actors.dispose();
  assert.equal(actors.particlePool.length, 0);
});

test('a multisample world pass defers its resolve only when a weapon pass follows', () => {
  for (const [samples, showWeapon, expected] of [
    [4, true, [['world', true], 'clear depth', ['weapon', false], 'present']],
    [4, false, [['world', false], 'present']],
    [0, true, [['world', false], 'clear depth', ['weapon', false], 'present']],
  ]) {
    const calls = [], camera = new THREE.PerspectiveCamera();
    camera.layers.enable(1);
    camera.userData.viewModelRoot = { visible: showWeapon };
    const target = { texture: {}, samples };
    const engine = Object.assign(Object.create(RenderEngine.prototype), {
      camera, scene: 'world', viewScene: 'weapon', viewCamera: new THREE.PerspectiveCamera(),
      quality: 'low', sceneTarget: target, goggles: { position: 0 },
      finalMaterial: { uniforms: { bloom: {}, bloomStrength: {} } },
      renderer: {
        autoClear: true, shadowMap: { enabled: samples > 0 },
        setRenderTarget(value) { assert.equal(value, target); },
        clearDepth() { calls.push('clear depth'); },
        render(scene, camera, options) { calls.push([scene, options?.deferTargetResolve === true]); },
      },
      present() { calls.push('present'); },
    });
    engine.render(0);
    assert.deepEqual(calls, expected);
    assert.equal(camera.layers.mask, 3);
    assert.equal(engine.renderer.shadowMap.enabled, samples > 0);
  }
});

test('the archive preserves its patient impression and timing with reduced motion', () => {
  const art=new VaultParticles(new THREE.Group(),new THREE.Texture());
  art.quality('low');
  art.update(.1,false,{westCut:true});
  assert.equal(art.impression.visible,false);
  assert.equal(art.points.geometry.drawRange.count,300);
  art.update(.1,true,{pulse:3.4});
  assert.equal(art.points.geometry.drawRange.count,450);
  assert.equal(art.impression.visible,true);
  assert.equal(art.impression.material.uniforms.remaining.value,3.4);
  assert.equal(art.uniforms.still.value,1);
  assert.equal(art.uniforms.clock.value,.1);
  art.update(.1,true,{pulse:0});
  assert.equal(art.impression.visible,false);
  assert.equal(art.points.geometry.drawRange.count,300);
});

test('the goggle mount reverses in place and powers the tube only at the eye', () => {
  const mount=new GoggleMount();
  mount.setWorn(true);
  assert.equal(mount.advance(.18),false);
  assert.equal(mount.position,0);
  mount.advance(.29);
  const halfway=mount.position;
  assert.ok(Math.abs(halfway-.5)<1e-8);
  mount.setWorn(false);
  assert.equal(mount.position,halfway);
  mount.advance(.07);
  assert.ok(mount.position<halfway);
  mount.setWorn(true);
  assert.equal(mount.advance(.38),true);
  assert.equal(mount.infrared,true);
  assert.equal(mount.advance(.2),false);
  assert.equal(mount.position,1);
  mount.setWorn(false);
  assert.equal(mount.advance(.16),false);
  assert.equal(mount.position,1);
  assert.equal(mount.advance(.14),true);
  assert.equal(mount.infrared,false);
  mount.advance(.65);
  assert.equal(mount.position,0);
  mount.reducedMotion=true;
  mount.setWorn(true);
  assert.equal(mount.position,1);
  mount.setWorn(false,true);
  assert.equal(mount.position,0);
});

test('the goggle overlay renders only mount hardware throughout both directions of travel', () => {
  const hardware=new GoggleHardware(), mount=new GoggleMount();
  for(const aspect of [9/16,16/9]){
    const layout=new THREE.Vector2();
    hardware.resize(aspect,layout);
    assert.ok(layout.x>0 && layout.y>0);
    for(const worn of [true,false]){
      mount.setWorn(worn);
      for(let i=0;i<12;i++){
        mount.advance(.08);
        hardware.pose(mount);
        assert.equal(hardware.pieces.length,20);
        assert.equal(hardware.mesh.count,20);
        assert.equal(hardware.scene.children.filter(node=>node.isMesh).length,1);
      }
    }
  }
});

test('night vision no longer changes the weapon pose or hides either glove', () => {
  const view=new WeaponView(new THREE.PerspectiveCamera());
  for(const [weaponId,model] of view.models){
    for(const reloading of [false,true]){
      const state={weaponId,reloading,reloadProgress:.35};
      view.update(.02,state);
      const position=view.root.position.clone(), rotation=view.root.rotation.clone();
      const support=model.userData.supportHand.position.clone();
      for(const [gogglePosition,goggleGrip] of [[0,1],[.5,1],[1,1],[0,0]]){
        // Former handling inputs must have no effect, even during reloading.
        view.update(0,{...state,gogglePosition,goggleGrip});
        assert.equal(model.userData.supportHand.visible,true);
        assert.equal(model.userData.hands.visible,true);
        assert.ok(view.root.position.distanceTo(position)<1e-8);
        assert.ok(Math.abs(view.root.rotation.x-rotation.x)<1e-8);
        assert.ok(Math.abs(view.root.rotation.y-rotation.y)<1e-8);
        assert.ok(Math.abs(view.root.rotation.z-rotation.z)<1e-8);
        assert.ok(model.userData.supportHand.position.distanceTo(support)<1e-8);
      }
    }
  }
});

function create(world = {}) {
  const events = [];
  const sim = new Simulation({ random: () => .5, onEvent: e => events.push(e) });
  sim.setWorld({ bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
    playerStart: { x: 0, z: 4 }, spawnPoints: [{ x: 0, z: -9 }],
    obstacles: [], stations: [], ...world });
  sim.start();
  return { sim, events };
}
function fire(sim, events, direction) {
  sim.shotCooldown = 0;
  assert.equal(sim.shoot({ direction, aiming: true }), true);
  return events.filter(e => e.type === 'shoot').at(-1).traces[0];
}

test('production perimeter and floor stop bullet traces without blocking navigation inside the arena', () => {
  const { sim, events } = create(createBunkerLayout());
  const wall = fire(sim, events, { x: 1, y: 0, z: 0 });
  assert.equal(wall.impact, 'world');
  assert.ok(Math.abs(wall.end.x - 17.69) < 1e-8);
  const floor = fire(sim, events, { x: 0, y: -1, z: 0 });
  assert.equal(floor.impact, 'world');
  assert.ok(Math.abs(floor.end.y - .035) < 1e-8);
  const sky = fire(sim, events, { x: 0, y: 1, z: 0 });
  assert.equal(sky.impact, 'range', 'no universal ceiling over roof openings');
  assert.ok(sim._walkable(17, 12, .3));
});

test('trace impact distinguishes enemy, cover and maximum range', () => {
  const { sim, events } = create();
  assert.equal(fire(sim, events, { x: 0, y: 0, z: -1 }).impact, 'range');
  const enemy = sim._spawnEnemy();
  Object.assign(enemy, { x: 0, z: 0, health: 500, maxHealth: 500 });
  const hit = fire(sim, events, { x: 0, y: 0, z: -1 });
  assert.equal(hit.impact, 'enemy'); assert.equal(hit.enemyId, enemy.id);
  sim.world.obstacles.push({ minX: -1, maxX: 1, minZ: 1, maxZ: 2, maxY: 3 });
  const blocked = fire(sim, events, { x: 0, y: 0, z: -1 });
  assert.equal(blocked.impact, 'world'); assert.equal(blocked.hit, false);
});

test('melee uses horizontal facing even when looking steeply up or down', () => {
  for (const pitch of [-1.42, 1.42]) {
    const { sim } = create();
    const enemy = sim._spawnEnemy();
    Object.assign(enemy, { x: 0, z: 2.6 });
    sim.player.pitch = pitch; assert.equal(sim.melee(), true);
    assert.ok(enemy.dead, 'camera pitch should not shrink melee cone');
  }
  const { sim } = create();
  const enemy = sim._spawnEnemy();
  Object.assign(enemy, { x: 0, z: 5.4 });
  sim.melee(); assert.equal(enemy.dead, false, 'cannot hit behind the player');
});

test('repairable window mesh tracks actual plank integrity and resets without rebuilding the world', () => {
  const world = Object.create(BunkerWorld.prototype);
  world.collision = createBunkerLayout();
  world.mat = { wood: new THREE.MeshBasicMaterial() }; world.root = new THREE.Group();
  world._buildBarricadePlanks();
  const { sim } = create(world.collision);
  const barrier = sim.barricades[0], mesh = world.barricadePlanks.get(barrier.id).mesh;
  assert.equal(mesh.count, 3);
  sim.player.x = barrier.x; sim.player.z = barrier.z;
  assert.equal(sim.interact().ok, true);
  world.syncBarricades(sim.barricades); assert.equal(mesh.count, 4);
  assert.ok(sim.nearestStation().repairCooldown > 0);
  sim.player.x = 0; sim.player.z = 12;
  const enemy = sim._spawnEnemy(); Object.assign(enemy, { x: barrier.x, z: barrier.z + 1, attackTimer: 0 });
  sim._updateEnemies(.04); world.syncBarricades(sim.barricades);
  assert.equal(mesh.count, 3); assert.ok(enemy.attackPose > 0);
  barrier.integrity = 0; world.syncBarricades(sim.barricades); assert.equal(mesh.count, 0);
  sim.reset(); world.syncBarricades(sim.barricades); assert.equal(mesh.count, 3);
  mesh.dispose(); world.mat.wood.dispose();
});

test('a zombie cannot attack a repair station through intervening solid cover', () => {
  const { sim, events } = create({ stations: [{ id: 'window', type: 'repair', x: 0, z: 0 }],
    obstacles: [{ minX: -.5, maxX: .5, minZ: -.6, maxZ: -.4, maxY: 3 }] });
  const enemy = sim._spawnEnemy(); Object.assign(enemy, { x: 0, z: -1.2, attackTimer: 0 });
  sim._updateEnemies(.04);
  assert.equal(sim.barricades[0].integrity, 3);
  assert.ok(!events.some(e => e.type === 'barricadehit'));
  sim.world.obstacles = [];
  Object.assign(enemy, { x: 0, z: -1.2, attackTimer: 0 });
  sim._updateEnemies(.04);
  assert.equal(sim.barricades[0].integrity, 2);
  assert.ok(enemy.attackPose > 0);
  assert.equal(events.find(e => e.type === 'barricadehit').enemyId, enemy.id);
});

test('reconstructed dead actor retains death location, facing and headshot state across gore settings', () => {
  const scene = new THREE.Scene(), actors = new ActorSystem(scene, { quality: 'low' });
  const enemy = { id: 9, x: 7, z: -3, yaw: 1.2, type: 'shambler', dead: true, health: 0, headshot: true, deathAge: 1 };
  actors.update(0, { enemies: [enemy], time: 1 });
  const actor = actors.actors.get(9);
  assert.equal(actor.group.position.x, 7); assert.equal(actor.group.position.z, -3);
  assert.equal(actor.group.rotation.y, 1.2);
  assert.equal(actor.deathAge, 1); assert.equal(actor.bones.head.scale.x, .48);
  actors.setGore(false); assert.equal(actor.bones.head.scale.x, 1);
  actors.setGore(true); assert.equal(actor.bones.head.scale.x, .48);
  actors.dispose();
});

test('enemy arm pose is strongest at damage time and recovers instead of peaking after the hit', () => {
  const actors = new ActorSystem(new THREE.Scene(), { quality: 'low' });
  const enemy = { id: 1, x: 0, z: 0, yaw: 0, type: 'shambler', health: 100, attackPose: 0 };
  const player = { x: 0, z: 1 };
  actors.update(0, { enemies: [enemy], player, time: 1 });
  const actor = actors.actors.get(1), idle = actor.bones.leftArm.rotation.x;
  enemy.attackPose = .38; actors.update(0, { enemies: [enemy], player, time: 1 });
  const impact = actor.bones.leftArm.rotation.x;
  assert.ok(impact < idle - .8, 'full extension must coincide with damage');
  enemy.attackPose = .19; actors.update(0, { enemies: [enemy], player, time: 1 });
  assert.ok(actor.bones.leftArm.rotation.x > impact && actor.bones.leftArm.rotation.x < idle);
  enemy.attackPose = 0; actors.update(0, { enemies: [enemy], player, time: 1 });
  assert.equal(actor.bones.leftArm.rotation.x, idle); actors.dispose();
});

test('pickup types have distinct silhouettes and floor-anchored halos; reduced motion stops bob and rotation', () => {
  const actors = new ActorSystem(new THREE.Scene(), { quality: 'low' });
  const pickups = ['ammo', 'health', 'points'].map((type, i) => ({ id: i, type, x: i, z: 2 }));
  actors.update(0, { pickups, time: 1 });
  assert.deepEqual([...actors.pickups.values()].map(g => g.children[0].children.length), [3, 2, 1]);
  for (const group of actors.pickups.values()) assert.ok(Math.abs(group.position.y + group.children[1].position.y - .065) < 1e-8);
  actors.setReducedMotion(true); actors.update(0, { pickups, time: 3 });
  for (const group of actors.pickups.values()) { assert.equal(group.position.y, .35); assert.equal(group.children[0].rotation.y, 0); }
  actors.update(0, { pickups: [], time: 3 }); assert.equal(actors.pickups.size, 0); actors.dispose();
});

test('only genuine world impacts create surface sparks', () => {
  const actors = new ActorSystem(new THREE.Scene(), { quality: 'low' });
  const camera = new THREE.PerspectiveCamera();
  const shoot = impact => actors.event({ type: 'shoot', traces: [{ end: { x: 0, y: 0, z: -30 }, impact, hit: impact === 'enemy' }] }, camera);
  shoot('range'); assert.equal(actors.sparks.length, 0);
  shoot('enemy'); assert.equal(actors.sparks.length, 0);
  shoot('world'); assert.equal(actors.sparks.length, 4);
  actors.dispose();
});

test('weapon presentation follows canceled reload, and restart clears recoil, muzzle flash and equipped model', () => {
  const camera = new THREE.PerspectiveCamera(), view = new WeaponView(camera);
  view.update(.04, { weaponId: 'smg' });
  view.event({ type: 'reload', duration: 2 });
  view.update(.04, { weaponId: 'smg', reloading: true, reloadProgress: .5 });
  assert.ok(view.models.get('smg').userData.magazine.position.y < 0);
  view.update(.04, { weaponId: 'smg', reloading: false });
  assert.equal(view.reloadTime, 0); assert.ok(Math.abs(view.models.get('smg').userData.magazine.position.y) < 1e-8);
  view.event({ type: 'shoot', weaponId: 'smg' });
  view.update(.01, { weaponId: 'smg', aiming: true });
  assert.ok(view.flash.visible);
  view.reset();
  assert.equal(view.current, 'pistol'); assert.equal(view.recoil, 0); assert.equal(view.aim, 0);
  assert.equal(view.flash.visible, false); assert.equal(view.light.intensity, 0);
  assert.equal(view.models.get('pistol').visible, true); assert.equal(view.models.get('smg').visible, false);
  view.dispose();
});

test('touch controls retain independent pointer ownership and ignore unrelated release or capture loss', () => {
  const pointers = new PointerOwners();
  assert.equal(pointers.claim('move-pad', 1), true);
  assert.equal(pointers.claim('look-pad', 2), true);
  assert.equal(pointers.claim('touch-fire', 3), true);
  assert.equal(pointers.claim('touch-fire', 4), false);
  assert.equal(pointers.claim('another', 1), false);
  assert.equal(pointers.release('touch-fire', 4), false);
  assert.equal(pointers.owns('touch-fire', 3), true);
  assert.equal(pointers.release('touch-fire', 3), true);
  assert.equal(pointers.owns('move-pad', 1), true);
  assert.deepEqual(pointers.reset(), [['move-pad', 1], ['look-pad', 2]]);
  assert.equal(pointers.owns('look-pad', 2), false);
  assert.equal(pointers.claim('touch-fire', 4), true);
});

test('repair plank ray bounds match rendered instances and disappear with integrity', () => {
  const world = Object.create(BunkerWorld.prototype);
  world.collision = createBunkerLayout();
  world.mat = { wood: new THREE.MeshBasicMaterial() }; world.root = new THREE.Group();
  world._buildBarricadePlanks();
  const mesh = world.barricadePlanks.get('repair').mesh;
  const planks = world.collision.shotObstacles.filter(o => o.barrierId === 'repair');
  assert.equal(planks.length, 6);
  const matrix = new THREE.Matrix4();
  // InstancedMesh#getMatrixAt can read all capacity slots, including hidden ones.
  for (const plank of planks) {
    mesh.getMatrixAt(plank.plankIndex, matrix);
    const box = new THREE.Box3(new THREE.Vector3(-.5,-.5,-.5), new THREE.Vector3(.5,.5,.5)).applyMatrix4(matrix);
    for (const axis of ['x','y','z']) {
      const cap = axis.toUpperCase();
      assert.ok(Math.abs(box.min[axis] - plank['min' + cap]) < 1e-5);
      assert.ok(Math.abs(box.max[axis] - plank['max' + cap]) < 1e-5);
    }
  }
  const { sim, events } = create(world.collision);
  const aimAt = plank => {
    sim.shotCooldown = 0;
    assert.ok(sim.shoot({ origin: { x: -14, y: (plank.minY + plank.maxY) / 2, z: 7 },
      direction: { x: -1, y: 0, z: 0 }, aiming: true }));
    return events.filter(e => e.type === 'shoot').at(-1).traces[0];
  };
  assert.ok(Math.abs(aimAt(planks[0]).end.x - planks[0].maxX) < 1e-8);
  assert.ok(Math.abs(aimAt(planks[3]).end.x - (-17.69)) < 1e-8, 'absent plank cannot block ray');
  sim.barricades[0].integrity = 0; world.syncBarricades(sim.barricades);
  assert.equal(mesh.count, 0);
  assert.ok(Math.abs(aimAt(planks[0]).end.x - (-17.69)) < 1e-8);
  sim.reset(); sim.start(); world.syncBarricades(sim.barricades);
  assert.equal(mesh.count, 3);
  assert.ok(Math.abs(aimAt(planks[0]).end.x - planks[0].maxX) < 1e-8);
  mesh.dispose(); world.mat.wood.dispose();
});

test('near-wall tracers remain on the forward hit segment instead of starting behind cover', () => {
  const actors = new ActorSystem(new THREE.Scene(), { quality: 'low' });
  const camera = new THREE.PerspectiveCamera();
  const origin = { x: 0, y: 0, z: 0 }, end = { x: 0, y: 0, z: -.2 };
  actors.event({ type: 'shoot', traces: [{ origin, end, impact: 'world', hit: false }] }, camera);
  const tracer = actors.tracers.at(-1);
  assert.ok(tracer.direction.z < 0);
  assert.ok(tracer.position.z < 0 && tracer.position.z > end.z);
  assert.ok(Math.abs(tracer.position.x) < 1e-8 && Math.abs(tracer.position.y) < 1e-8);
  const endpoint = tracer.position.clone().addScaledVector(tracer.direction, tracer.length);
  assert.ok(endpoint.distanceTo(new THREE.Vector3(end.x, end.y, end.z)) < 1e-8);
  actors.dispose();
});

test('same-frame weapon switch and shot retain the new weapon recoil and clear stale flash', () => {
  const view = new WeaponView(new THREE.PerspectiveCamera());
  view.event({ type: 'shoot', weaponId: 'shotgun' });
  assert.equal(view.current, 'shotgun'); assert.equal(view.recoil, 1.5);
  view.update(0, { weaponId: 'shotgun' });
  assert.equal(view.recoil, 1.5); assert.ok(view.flash.visible);
  view.event({ type: 'switch', weapon: 'pistol' });
  assert.equal(view.current, 'pistol'); assert.equal(view.muzzleTime, 0); assert.equal(view.flash.visible, false);
  view.event({ type: 'shoot', weaponId: 'pistol' });
  view.update(0, { weaponId: 'pistol' });
  assert.equal(view.recoil, 1);
  view.dispose();
});

test('capture failure rolls back ownership, preserving other held touch controls', () => {
  const pointers = new PointerOwners();
  const good = { setPointerCapture() {} };
  const bad = { setPointerCapture() { throw new Error('pointer disappeared'); } };
  assert.ok(pointers.capture('move-pad', 1, good));
  assert.equal(pointers.capture('touch-fire', 2, bad), false);
  assert.equal(pointers.held('touch-fire'), false);
  assert.ok(pointers.held('move-pad'));
  assert.ok(pointers.capture('touch-fire', 3, good));
  assert.equal(pointers.release('touch-fire', 2), false);
  assert.ok(pointers.held('touch-fire'));
  assert.ok(pointers.release('touch-fire', 3));
  assert.equal(pointers.held('touch-fire'), false);
});
