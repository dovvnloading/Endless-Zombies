import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld, BUNKER_LAYOUT_SEED, createBunkerLayout } from '../src/world.js';
import { Simulation } from '../src/simulation.js';

// Exercise the real station builder, sign canvas drawing and materials without
// needing WebGL. Record text and weathering operations on each canvas.
function withCanvas(run) {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement(tag) {
    assert.equal(tag, 'canvas');
    const text = [], rectangles = [];
    return { text, rectangles, getContext() {
      return { fillRect(...args) { rectangles.push(args); }, strokeRect() {},
        fillText(value) { text.push(value); }, translate() {},
        drawImage(image) { text.push(image.text.at(-1)); } };
    } };
  } };
  try {
    return run();
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

function stationWorld() {
  return withCanvas(() => {
    const world = Object.create(BunkerWorld.prototype);
    world.collision = createBunkerLayout();
    world.mat = { green: new THREE.MeshBasicMaterial({ color: 0x87e8c0 }) };
    world.root = new THREE.Group();
    world.batches = new Map();
    let calls = 0;
    world.random = () => { calls++; return 0.5; };
    world._stations();
    world.randomCalls = () => calls;
    return world;
  });
}

function fixture() {
  const world = stationWorld();
  const sim = new Simulation({ random: () => 0.5 });
  sim.setWorld(world.collision);
  sim.start();
  sim.player.points = 20000;
  const sync = () => world.syncStations(sim.stationStates());
  const sign = id => world.stationSigns.get(id).mesh;
  const subtitle = id => sign(id).material.map.image.text.at(-1);
  const indicator = id => world.stationIndicators.get(id).color.getHex();
  const visit = id => {
    const station = sim.world.stations.find(s => s.id === id);
    Object.assign(sim.player, { x: station.x, z: station.z });
    const nearby = sim.nearestStation();
    const display = sim.stationStates().find(s => s.id === id);
    assert.equal(nearby.id, id);
    assert.deepEqual(nearby, { ...display, distance: 0 });
    return nearby;
  };
  sync();
  return { sim, world, sync, sign, subtitle, indicator, visit };
}

test('static signs retain their seed order and rasterize once on first render', () => {
  const world = stationWorld();
  const seedBeforeSign = world.randomCalls();
  const mesh = world._sign('AUSGANG', '← NOTAUSGANG', 0, 1, 2, 3, 1);
  const map = mesh.material.map;
  assert.equal(map.image, null);
  assert.equal(world.randomCalls(), seedBeforeSign + 160 * 5);
  withCanvas(() => mesh.onBeforeRender());
  assert.deepEqual(map.image.text, ['AUSGANG', '← NOTAUSGANG']);
  const version = map.version;
  mesh.onBeforeRender();
  assert.equal(map.version, version);
  assert.equal(world.randomCalls(), seedBeforeSign + 160 * 5);
});

test('all production station sign fronts face their interaction anchors', () => {
  const { world, sign } = fixture();
  assert.equal(world.stationSigns.size, 11);
  for (const station of world.collision.stations) {
    const mesh = sign(station.id);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
    const toward = new THREE.Vector3(station.x - mesh.position.x, 0, station.z - mesh.position.z).normalize();
    assert.ok(normal.dot(toward) > 0.95, station.id + ' sign is back-facing');
    assert.equal(mesh.material.side, THREE.FrontSide, station.id + ' should never display mirrored text');
  }
  assert.equal(sign('ammo').material.map.image.text.at(-2), 'AMMUNITION');
  assert.equal(sign('health').material.map.image.text.at(-2), 'FIELD MEDIC');
});

test('wall-buy signs share HUD action and prices; unchanged frames do not redraw', () => {
  const { sim, world, sign, subtitle, visit, sync } = fixture();
  const randomCalls = world.randomCalls();
  for (const [id, name, price, refill] of [['smg', 'MP40', '1,200', '400'], ['shotgun', 'M97', '1,800', '600']]) {
    const texture = sign(id).material.map;
    const initialVersion = texture.version;
    const weathering = texture.image.rectangles.slice(-160);
    assert.equal(subtitle(id), `[ E ]  BUY ${name} · ${price} PTS`);
    for (let i = 0; i < 10; i++) sync();
    assert.equal(texture.version, initialVersion);
    visit(id); assert.equal(sim.interact().ok, true);
    sync();
    assert.equal(subtitle(id), `[ E ]  REFILL ${name} AMMO · ${refill} PTS`);
    assert.equal(visit(id).cost, Number(refill));
    assert.equal(sign(id).material.map, texture, 'reuse the same canvas texture');
    assert.equal(texture.version, initialVersion + 1);
    assert.deepEqual(texture.image.rectangles.slice(-160), weathering);
    assert.equal(sim.interact().ok, true);
    sync();
    assert.equal(texture.version, initialVersion + 1, 'refilling does not change the action');
  }
  assert.equal(world.randomCalls(), randomCalls, 'state changes must not advance procedural RNG');
  sim.start(); sync();
  assert.equal(subtitle('smg'), '[ E ]  BUY MP40 · 1,200 PTS');
  assert.equal(subtitle('shotgun'), '[ E ]  BUY M97 · 1,800 PTS');
});

test('a resident station sign only uploads the changed subtitle band', () => {
  const { sim, sign, subtitle, visit, sync } = fixture();
  const mesh = sign('smg'), map = mesh.material.map, fullVersion = map.version;
  map.onUpdate(map);
  visit('smg'); assert.equal(sim.interact().ok, true);
  withCanvas(sync);
  const uploads = [];
  const renderer = { copyTextureToTexture(offset, patch, target) { uploads.push({ offset, patch, target }); } };
  mesh.onBeforeRender(renderer);
  sync();
  mesh.onBeforeRender(renderer);
  assert.equal(subtitle('smg'), '[ E ]  REFILL MP40 AMMO · 400 PTS');
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].target, map);
  assert.equal(uploads[0].patch.image.width, map.image.width);
  assert.equal(uploads[0].patch.image.height, 84);
  assert.equal(uploads[0].offset.y, 74);
  assert.equal(map.version, fullVersion);
});

test('the baked surface tiles preserve the authored layout random stream', () => {
  const grains = 256 * 256, scratches = 80 * 5, cracks = 4 * (2 + 6 * 2);
  let seed = 1945;
  for (let draw = 0; draw < 3 * (grains + scratches) + 2 * cracks; draw++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  }
  assert.equal(BUNKER_LAYOUT_SEED, seed);
});

test('power, upgrade, health and repair signs track availability and reset without recoloring shared props', () => {
  const { sim, world, subtitle, indicator, visit, sync } = fixture();
  const sharedGreen = world.mat.green.color.getHex();
  const offline = indicator('power');
  assert.notEqual(world.stationIndicators.get('power'), world.stationIndicators.get('upgrade'));
  assert.notEqual(world.stationIndicators.get('upgrade'), world.mat.green);
  assert.equal(subtitle('power'), '[ E ]  RESTORE POWER · 1,000 PTS');
  assert.equal(subtitle('upgrade'), 'REQUIRES POWER');
  assert.equal(indicator('upgrade'), offline);
  assert.equal(subtitle('ammo'), '[ E ]  REFILL ALL AMMUNITION · 300 PTS');
  assert.equal(subtitle('health'), 'HEALTH FULL');
  sim.player.health = 50; sync();
  assert.equal(subtitle('health'), '[ E ]  RESTORE HEALTH · 200 PTS');
  visit('health'); assert.equal(sim.interact().ok, true); sync();
  assert.equal(subtitle('health'), 'HEALTH FULL');
  visit('power'); assert.equal(sim.interact().ok, true); sync();
  assert.equal(subtitle('power'), 'POWER RESTORED');
  const online = indicator('power');
  assert.notEqual(online, offline);
  assert.equal(indicator('upgrade'), online);
  assert.equal(subtitle('upgrade'), '[ E ]  UPGRADE M1911 · 2,500 PTS');
  visit('upgrade'); assert.equal(sim.interact().ok, true); sync();
  assert.equal(subtitle('upgrade'), 'WEAPON FULLY UPGRADED');
  const unavailable = indicator('upgrade');
  assert.notEqual(unavailable, online); assert.notEqual(unavailable, offline);
  visit('smg'); assert.equal(sim.interact().ok, true); sync();
  assert.equal(subtitle('upgrade'), '[ E ]  UPGRADE MP40 · 2,500 PTS');
  assert.equal(indicator('upgrade'), online);
  sim.switchWeapon(0); sync();
  assert.equal(subtitle('upgrade'), 'WEAPON FULLY UPGRADED');
  assert.equal(indicator('upgrade'), unavailable);
  visit('repair'); assert.equal(sim.interact().ok, true); sync();
  assert.equal(subtitle('repair'), 'REPAIRING');
  const barrier = sim.barricades[0];
  barrier.cooldown = 0; sync();
  assert.equal(subtitle('repair'), '[ E ]  REPAIR BARRICADE · +25');
  barrier.integrity = barrier.maxIntegrity; sync();
  assert.equal(subtitle('repair'), 'BARRICADE SECURE');
  sim.reset(); sync();
  assert.equal(subtitle('power'), '[ E ]  RESTORE POWER · 1,000 PTS');
  assert.equal(subtitle('upgrade'), 'REQUIRES POWER');
  assert.equal(indicator('power'), offline);
  assert.equal(indicator('upgrade'), offline);
  assert.equal(subtitle('repair'), '[ E ]  REPAIR BARRICADE · +25');
  assert.equal(subtitle('health'), 'HEALTH FULL');
  assert.equal(world.mat.green.color.getHex(), sharedGreen);
});
