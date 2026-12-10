import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld, BUNKER_LAYOUT_SEED, createBunkerLayout } from '../src/world.js';
import { Simulation } from '../src/simulation.js';
import { signTextureSize } from '../src/procedural-signs.js';

// Exercise the real station builder, sign canvas drawing and materials without
// needing WebGL. Record text and weathering operations on each canvas.
function withCanvas(run) {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement(tag) {
    assert.equal(tag, 'canvas');
    const text = [], rectangles = [], glyphs = [];
    const context = {
      fillRect(...args) { rectangles.push(args); }, strokeRect() {}, clearRect() {},
      createLinearGradient() { return { addColorStop() {} }; },
      beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
      setTransform() {},
      measureText(value) { return { width: value.length * (Number(/(\d+)px/.exec(this.font)?.[1]) || 1) * .6 }; },
      fillText(value, x, y, ...rest) {
        text.push(value); glyphs.push({ value, x, y, font: this.font, rest });
      },
      drawImage(image) { text.push(image.text.at(-1)); },
    };
    return { text, rectangles, glyphs, getContext() { return context; } };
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

test('procedural profiles preserve world-space aspect, fit text, and build opaque hardware only for plates', () => {
  const world = stationWorld();
  const seed = world.randomCalls();
  const wide = world._sign('PATIENT 117', 'PRONOUNCED DEAD  03:11  /  SECOND TAKE  03:19',
    0, 2, 0, 6.8, .48, Math.PI, { style: 'archive' });
  const warn = world._sign('ACHTUNG', 'HOCHSPANNUNG / LEBENSGEFAHR', 0, 2, 0, 2.8, 1.2, 0, { style: 'warning' });
  const painted = world._sign('THE DEAD', 'DO NOT SLEEP.', 0, 2, 0, 3.3, 1.5, 0, { style: 'graffiti' });
  assert.equal(world.randomCalls(), seed + 3 * 160 * 5);
  for (const mesh of [wide, warn, painted]) {
    assert.equal(mesh.material.map.image, null);
    assert.equal(mesh.material.side, THREE.FrontSide);
    assert.equal(mesh.material.map.anisotropy, 4);
    withCanvas(() => mesh.onBeforeRender());
    assert.equal(mesh.material.map.image.glyphs.length, 2);
    for (const line of mesh.material.map.image.glyphs) {
      assert.equal(line.rest.length, 0, 'do not squash the font with Canvas maxWidth');
    }
  }
  const image = wide.material.map.image;
  assert.ok(Math.abs(image.width / image.height - 6.8 / .48) < .02);
  assert.ok(image.width <= 2048);
  assert.deepEqual(signTextureSize(2.55, .75), { width: 1306, height: 384 });
  assert.equal(image.glyphs[0].y, image.glyphs[1].y, 'wide labels use two columns');
  assert.ok(image.glyphs[0].x < image.glyphs[1].x);
  assert.ok(warn.material.map.image.glyphs[0].y < warn.material.map.image.glyphs[1].y);
  assert.equal(wide.children.length, 1);
  assert.equal(wide.children[0].material.vertexColors, true);
  wide.children[0].geometry.computeBoundingBox();
  assert.ok(wide.children[0].geometry.boundingBox.min.z < -.035);
  assert.ok(wide.children[0].geometry.boundingBox.max.z > 0);
  assert.equal(warn.children.length, 1);
  assert.equal(painted.children.length, 0);
  assert.equal(painted.material.transparent, true);
  assert.equal(painted.material.depthWrite, false);
  assert.equal(painted.material.emissiveIntensity, .12);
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
    assert.equal(mesh.userData.signStyle, 'station');
    assert.equal(mesh.children.length, 1, station.id + ' missing physical mount');
  }
  for (const id of ['power', 'ammo', 'health']) {
    const body = sign(id).children[0].geometry;
    body.computeBoundingBox();
    assert.ok(body.boundingBox.min.y < -.375 - .20, id + ' needs legs below the plaque');
  }
  for (const id of ['upgrade', 'repair']) {
    const body = sign(id).children[0].geometry;
    body.computeBoundingBox();
    assert.ok(body.boundingBox.min.z < -.55, id + ' needs rear wall brackets');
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
  assert.equal(uploads[0].patch.colorSpace, map.colorSpace);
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

test('explicit sign wear seeds preserve the map RNG and produce repeatable wear', () => {
  const world = stationWorld();
  const before = world.randomCalls();
  const make = wearSeed => world._sign('ISOLIERZELLE', 'VERSIEGELT', 0, 2, 0, 2.95, .39,
    0, { style: 'warning', wearSeed });
  const a = make(194501), b = make(194501), c = make(194502);
  assert.equal(world.randomCalls(), before);
  withCanvas(() => { a.onBeforeRender(); b.onBeforeRender(); c.onBeforeRender(); });
  assert.deepEqual(a.material.map.image.rectangles, b.material.map.image.rectangles);
  assert.notDeepEqual(a.material.map.image.rectangles, c.material.map.image.rectangles);
  assert.equal(world.randomCalls(), before);
});
