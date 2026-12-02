import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { BunkerWorld } from '../src/world.js';

function create(world = {}, random = () => 0.5) {
  const events = [];
  const sim = new Simulation({ random, onEvent: event => events.push(event) });
  sim.setWorld({
    bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
    obstacles: [], stations: [], playerStart: { x: 0, z: 4 },
    spawnPoints: [{ x: 0, z: -9 }], ...world,
  });
  sim.start();
  return { sim, events };
}

// Run the production map builders without a canvas, renderer, textures or WebGL.
function headlessWorld() {
  const world = Object.create(BunkerWorld.prototype);
  world.mat = {};
  world.random = () => 0.5;
  world.root = { add() {} };
  world.collision = { obstacles: [], stations: Array.from({ length: 7 }, () => ({})) };
  world._box = world._pipe = world._sign = world._stationMarker = () => {};
  world._mesh = () => ({ rotation: {} });
  return world;
}

test('stacked crates stop head-height shots, while a shot above the stack remains clear', () => {
  const world = headlessWorld();
  world._crate(0, 0);
  world._crate(0, 0, 1.25, 0.95, 1.2, 1.35);
  const { sim, events } = create({ obstacles: world.collision.obstacles });
  assert.ok(world.collision.obstacles.some(o => o.minY === 1.35 && o.maxY > 2.3));
  sim.shoot({ origin: { x: 0, y: 1.7, z: 4 }, direction: { x: 0, y: 0, z: -1 }, aiming: true });
  assert.ok(events.find(e => e.type === 'shoot').endPoint.z > 0, 'upper crate should stop the ray');
  sim.shotCooldown = 0;
  sim.shoot({ origin: { x: 0, y: 2.6, z: 4 }, direction: { x: 0, y: 0, z: -1 }, aiming: true });
  assert.ok(events.filter(e => e.type === 'shoot').at(-1).endPoint.z < -1, 'ray above cover should pass');
});

test('production furnace plinth and ammunition boxes register their visible collision heights', () => {
  const world = headlessWorld();
  world._furnace();
  world._stations();
  const obstacles = world.collision.obstacles;
  assert.ok(obstacles.some(o => o.minX === 3.9 && Math.abs(o.maxZ - (-14.15)) < 1e-8 && o.maxY === 0.48));
  for (const x of [13.6, 14.3, 15]) {
    assert.ok(obstacles.some(o => o.minX < x && o.maxX > x && o.minZ < 18.35 && o.maxZ > 18.35 && o.minY === 0.67 && Math.abs(o.maxY - 1.22) < 1e-8));
  }
  const { sim } = create({ bounds: { minX: -17.6, maxX: 17.6, minZ: -21.5, maxZ: 21.4 }, obstacles });
  assert.equal(sim._walkable(7, -14.4, 0.3), false, 'cannot step through furnace plinth');
});

test('brute spawn relocation uses its full radius, not a smaller navigation cell clearance', () => {
  const { sim } = create({ spawnPoints: [{ x: -11.9, z: 0 }] }, () => 0.01);
  sim.round = 4;
  const enemy = sim._spawnEnemy();
  assert.equal(enemy.type, 'brute');
  assert.ok(sim._walkable(enemy.x, enemy.z, enemy.radius));
  assert.ok(enemy.x >= sim.world.bounds.minX + enemy.radius);
});

test('spawn distance is checked after relocation, not at a buried spawn anchor', () => {
  const { sim } = create({
    obstacles: [{ minX: -5, maxX: 5, minZ: -10, maxZ: 1 }],
    spawnPoints: [{ x: 0, z: -2 }, { x: 9, z: 4 }],
  }, () => 0.01);
  sim.round = 1;
  const enemy = sim._spawnEnemy();
  assert.equal(enemy.x, 9);
  assert.equal(enemy.z, 4);
});

test('invalid brute spawn does not consume the wave budget or emit a spawn', () => {
  const { sim, events } = create({
    bounds: { minX: 0, maxX: 0.7, minZ: 0, maxZ: 0.7 },
    playerStart: { x: 0.35, z: 0.35 }, spawnPoints: [{ x: 0.35, z: 0.35 }],
  }, () => 0);
  sim.phase = 'wave'; sim.round = 4; sim.unspawned = 1; sim.spawnTimer = 0;
  sim.update(0.04);
  assert.equal(sim.unspawned, 1);
  assert.equal(sim.remaining, 1);
  assert.equal(sim.enemies.length, 0);
  assert.equal(sim.spawnTimer, 0.5);
  assert.ok(!events.some(e => e.type === 'spawn' || e.type === 'roundclear'));
});

test('flow field seeds a walkable grid cell when the player is near a blocked cell center', () => {
  const { sim } = create({ obstacles: [{ minX: 0.6, maxX: 0.8, minZ: 3.4, maxZ: 3.8 }] });
  const cell = sim._cell(sim.player.x, sim.player.z);
  assert.equal(sim._grid[cell], 0);
  assert.ok(sim._walkable(sim.player.x, sim.player.z, 0.49));
  sim._updateFlow(cell);
  assert.equal(sim._flow[cell], -1);
  const seed = sim._flow.findIndex(n => n === 0);
  assert.ok(seed >= 0 && sim._grid[seed] === 1);
});

test('station selection and pickups respect solid cover; a reachable station is not masked', () => {
  const { sim, events } = create({
    obstacles: [{ minX: -0.5, maxX: 0.5, minZ: 3.1, maxZ: 3.2 }],
    stations: [{ id: 'blocked', type: 'ammo', x: 0, z: 2.3, cost: 100 },
      { id: 'reachable', type: 'ammo', x: 1.8, z: 4, cost: 200 }],
  });
  sim.pickups.push({ id: 99, type: 'points', x: 0, z: 2.95, age: 0, life: 10 });
  assert.equal(sim.nearestStation().id, 'reachable');
  assert.equal(sim.interact().ok, true);
  assert.equal(sim.player.points, 300);
  sim.world.stations.pop();
  assert.equal(sim.nearestStation(), null);
  assert.equal(sim.interact(), false);
  sim.update(0.04);
  assert.equal(sim.pickups.length, 1);
  assert.equal(sim.player.points, 300);
  assert.ok(!events.some(e => e.type === 'pickup'));
  sim.world.obstacles = [];
  assert.equal(sim.nearestStation().id, 'blocked');
  sim.update(0.04);
  assert.equal(sim.pickups.length, 0);
  assert.equal(sim.player.points, 600);
  assert.equal(events.filter(e => e.type === 'pickup').length, 1);
});

test('a pickup that expires during a tick cannot still grant a reward', () => {
  const { sim } = create();
  sim.pickups.push({ id: 99, type: 'points', x: 0, z: 4, age: 0, life: 0.01 });
  sim.update(0.04);
  assert.equal(sim.player.points, 500);
  assert.equal(sim.pickups.length, 0);
});
