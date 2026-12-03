import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';

function create(world = {}) {
  const sim = new Simulation({ random: () => .5 });
  sim.setWorld({ bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
    obstacles: [], stations: [], playerStart: { x: 0, z: 4 },
    spawnPoints: [{ x: 0, z: -9 }], ...world });
  sim.start(); sim.round = 1; return sim;
}

test('flow fields reuse stationary targets, refresh for sub-cell movement and validate fresh spawns', () => {
  const sim = create();
  let builds = 0;
  const updateFlow = sim._updateFlow.bind(sim);
  sim._updateFlow = cell => { builds++; return updateFlow(cell); };
  for (let i = 0; i < 30; i++) sim._updateEnemies(.04);
  assert.equal(builds, 0, 'idle arena should not build unused fields');
  const enemy = sim._spawnEnemy(); assert.ok(enemy); enemy.speed = 0;
  assert.equal(builds, 1);
  for (let i = 0; i < 30; i++) sim._updateEnemies(.04);
  assert.equal(builds, 1, 'stationary player should not rebuild fields');
  const cell = sim._cell(sim.player.x, sim.player.z);
  sim.player.x += .02;
  assert.equal(sim._cell(sim.player.x, sim.player.z), cell);
  sim._updateEnemies(.04);
  assert.equal(builds, 2, 'sub-cell movement changes attack-accessible seeds');
  sim._spawnEnemy(); assert.equal(builds, 2, 'fresh field should be reused at spawn');
  sim.player.x += .02;
  sim._spawnEnemy();
  assert.equal(builds, 3, 'spawn must force refresh for changed target inside the throttle interval');
  assert.deepEqual(sim._flowPosition, { x: sim.player.x, z: sim.player.z });
  sim.start(); sim.round = 1;
  assert.ok(sim._spawnEnemy()); assert.equal(builds, 4, 'restart invalidates field cache');
});

test('moving within the same attack roots reuses both pursuit fields', () => {
  const sim = create();
  Object.assign(sim.player, sim._cellCenter(sim._cell(sim.player.x, sim.player.z)));
  sim._ensureFlow(true);
  const before = sim._navigation.map(nav => ({ seeds: nav.seeds, flow: nav.flow.slice() }));
  sim.player.x += 0.0001;
  sim._ensureFlow(true);
  sim._navigation.forEach((nav, i) => {
    assert.strictEqual(nav.seeds, before[i].seeds);
    assert.deepEqual(nav.flow, before[i].flow);
  });
  sim.player.x += sim._cellSize;
  sim._ensureFlow(true);
  sim._navigation.forEach((nav, i) => {
    assert.notStrictEqual(nav.seeds, before[i].seeds);
    assert.notDeepEqual(nav.flow, before[i].flow);
  });
});

test('flow recovery can choose a higher-cost neighbor when the current cell center is obstructed', () => {
  const sim = create({ obstacles: [{ minX: .375, maxX: .385, minZ: .655, maxZ: .665 }] });
  const enemy = { x: .72, z: .72, radius: .32 };
  const cell = sim._cell(enemy.x, enemy.z), center = sim._cellCenter(cell);
  const next = cell + sim._gridWidth + 1, destination = sim._cellCenter(next);
  assert.ok(sim._walkable(enemy.x, enemy.z, enemy.radius));
  assert.ok(sim._walkable(center.x, center.z, enemy.radius));
  assert.equal(sim._pathOpen(enemy, center, enemy.radius), false);
  assert.equal(sim._pathOpen(enemy, destination, enemy.radius), true);
  // Isolate local route selection from field construction: the nominal center
  // has a better distance but is not physically reachable from this body.
  sim._flow.fill(-1); sim._flow[cell] = 1; sim._flow[next] = 2;
  assert.deepEqual(sim._flowTarget(enemy), destination);
});
