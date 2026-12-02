import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { BunkerWorld, createBunkerLayout } from '../src/world.js';

// Use the production builders, including their original movement footprints.
function fixture() {
  const world = Object.create(BunkerWorld.prototype);
  world.collision = createBunkerLayout();
  world.mat = {}; world.random = () => 0.5; world.root = { add() {} };
  world._box = world._pipe = world._sign = world._stationMarker = () => {};
  world._mesh = () => ({ rotation: {} });
  for (const build of ['_architecture', '_furnace', '_industrial', '_props', '_stations']) world[build]();
  const events = [];
  const sim = new Simulation({ random: () => 0.5, onEvent: e => events.push(e) });
  sim.setWorld(world.collision);
  sim.start();
  return { sim, events };
}

function shot({ sim, events }, origin, direction) {
  sim.shotCooldown = 0;
  sim.weapon.ammo = sim.weapon.magSize;
  assert.equal(sim.shoot({ origin, direction, aiming: true }), true);
  return events.filter(e => e.type === 'shoot').at(-1).traces[0];
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `expected ${expected}, got ${actual}`);
}

function grenade(sim, overrides) {
  const g = { id: 99, x: 0, y: 1.5, z: 0, vx: 0, vy: 0, vz: 0, life: 2.1, age: 0, ...overrides };
  sim.projectiles = [g];
  return g;
}

test('all four columns have accurate shaft, plinth and capital impacts without shrinking actor clearance', () => {
  const f = fixture();
  for (const x of [-10.5, 10.5]) for (const z of [-12, 7]) {
    const aim = { x: 0, y: 0, z: -1 };
    const side = shot(f, { x: x + 0.7, y: 1.7, z: z + 2.5 }, aim);
    assert.ok(side.end.z < z - 1, 'side ray must clear the entire shaft');

    const shaft = shot(f, { x, y: 1.7, z: z + 2.5 }, aim);
    assert.equal(shaft.impact, 'world');
    close(shaft.end.z, z + 0.525);

    const plinth = shot(f, { x: x + 0.7, y: 0.25, z: z + 2.5 }, aim);
    assert.equal(plinth.impact, 'world');
    close(plinth.end.z, z + 0.825);

    const capital = shot(f, { x: x + 0.7, y: 8.45, z: z + 2.5 }, aim);
    assert.equal(capital.impact, 'world');
    close(capital.end.z, z + 0.85);

    for (const radius of [0.3, 0.32, 0.47]) {
      assert.equal(f.sim._walkable(x + 0.7, z, radius), false);
      assert.equal(f.sim._walkable(x + 0.825 + radius + 0.02, z, radius), true);
    }
  }
});

test('column projectile geometry is shared by grenade sweeps and blast occlusion', () => {
  const { sim } = fixture();
  const x = -10.5, z = -12;
  const side = grenade(sim, { x: x + 0.7, y: 1.7, z: z + 1.4, vz: -30 });
  sim._updateGrenades(0.04); sim._updateGrenades(0.04);
  assert.ok(side.z < z - 0.8 && side.vz < 0, 'grenade must pass beside shaft');
  const center = grenade(sim, { x, y: 1.7, z: z + 1.4, vz: -30 });
  sim._updateGrenades(0.04);
  assert.ok(center.z >= z + 0.645 && center.vz > 0, 'grenade must rebound from shaft');

  for (const [offset, y, clear] of [[0.7, 1.7, true], [0, 1.7, false], [0.7, 0.25, false]]) {
    assert.equal(sim._blastClear({ x: x + offset, y, z: z + 2 }, { x: x + offset, y, z: z - 2 }), clear);
  }
});

test('gurney under-bed ray passes while deck and four legs stop rays at their actual surfaces', () => {
  const f = fixture();
  const under = shot(f, { x: 7, y: 1.7, z: 19.5 }, { x: -3.7, y: -1.25, z: 0 });
  assert.ok(under.end.x < 2.8, 'ray must pass through open frame');
  const deck = shot(f, { x: 5, y: 0.85, z: 19.5 }, { x: -1, y: 0, z: 0 });
  assert.equal(deck.impact, 'world');
  close(deck.end.x, 3.725);
  for (const z of [18.65, 20.35]) {
    for (const [x, sign] of [[3.7, -1], [2.9, 1]]) {
      const leg = shot(f, { x: x - sign * 0.5, y: 0.45, z }, { x: sign, y: 0, z: 0 });
      assert.equal(leg.impact, 'world');
      close(leg.end.x, x - sign * 0.0325);
      const wheel = shot(f, { x, y: 0.1, z: z + 0.5 }, { x: 0, y: 0, z: -1 });
      assert.equal(wheel.impact, 'world');
      close(wheel.end.z, z + 0.11);
    }
  }
});

test('gurney supports grenade impacts without blocking its open underside; navigation and medic access remain intact', () => {
  const { sim } = fixture();
  const under = grenade(sim, { x: 4.1, y: 0.42, z: 19.5, vx: -20 });
  for (let i = 0; i < 3; i++) sim._updateGrenades(0.04);
  assert.ok(under.x < 2.8 && under.vx < 0, 'grenade must travel through the frame');
  const leg = grenade(sim, { x: 4.1, y: 0.45, z: 18.65, vx: -20 });
  sim._updateGrenades(0.04);
  assert.ok(leg.x >= 3.8525 && leg.vx > 0, 'grenade must rebound from the leg');
  const deck = grenade(sim, { x: 3.3, y: 1.2, z: 19.5, vy: -10 });
  sim._updateGrenades(0.04);
  assert.ok(deck.y >= 1.045 && deck.vy > 0, 'grenade must rebound above the deck');

  assert.equal(sim._blastClear({ x: 5, y: 0.4, z: 19.5 }, { x: 2, y: 0.4, z: 19.5 }), true);
  assert.equal(sim._blastClear({ x: 5, y: 0.85, z: 19.5 }, { x: 2, y: 0.85, z: 19.5 }), false);
  for (const radius of [0.3, 0.32, 0.47]) {
    assert.equal(sim._walkable(3.3, 19.5, radius), false);
    assert.equal(sim._pathOpen({ x: 5, z: 19.5 }, { x: 1.5, z: 19.5 }, radius), false);
  }
  Object.assign(sim.player, { x: 0, z: 19.3 });
  assert.equal(sim.nearestStation()?.id, 'health');
});
