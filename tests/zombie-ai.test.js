import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';

function arena(overrides = {}) {
  const events = [];
  const sim = new Simulation({ random: () => 0.5, onEvent: event => events.push(event), world: {
    bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
    obstacles: [], stations: [], playerStart: { x: 0, z: 4 },
    spawnPoints: [{ x: 6, z: 8 }], ...overrides,
  } });
  sim.start(); sim.phase = 'wave'; sim.round = 1; sim.unspawned = 0;
  return { sim, events };
}

function creature(sim, type, position) {
  const enemy = sim._spawnEnemy();
  assert.ok(enemy, 'fixture must spawn');
  return Object.assign(enemy, SPECIES[type], position, {
    type, y: 0, arrival: 0, health: 500, maxHealth: 500, attackTimer: 0,
  });
}

test('regional spawn preference falls back to connected authored anchors on either side of the vault', () => {
  for (const [playerZ, preferred, alternate, wallZ] of [
    [-55, { x: 0, z: -30 }, { x: 0, z: -70, vault: true }, -45],
    [-75, { x: 0, z: -100, vault: true }, { x: 0, z: -25 }, -90],
  ]) {
    const { sim, events } = arena({
      bounds: { minX: -12, maxX: 12, minZ: -120, maxZ: 12 },
      playerStart: { x: 0, z: playerZ }, spawnPoints: [preferred, alternate],
      obstacles: [{ minX: -12, maxX: 12, minZ: wallZ, maxZ: wallZ + 1 }],
    });
    sim.unspawned = 1; sim.spawnTimer = 0;
    sim.update(0.04);
    assert.equal(sim.unspawned, 0, 'connected alternate must consume exactly one wave slot');
    assert.equal(sim.remaining, 1);
    assert.equal(sim.enemies.length, 1);
    assert.equal(events.find(e => e.type === 'spawn').z, alternate.z);
    assert.equal(sim.waveSlot, 1);
  }
});

test('reachable regional spawn anchors retain priority and disconnected maps retain the wave budget', () => {
  const { sim } = arena({
    bounds: { minX: -12, maxX: 12, minZ: -100, maxZ: 12 },
    playerStart: { x: 0, z: -55 },
    spawnPoints: [{ x: 0, z: -30 }, { x: 0, z: -70, vault: true }],
  });
  assert.equal(sim._spawnEnemy().z, -30);
  const { sim: isolated } = arena({
    obstacles: [{ minX: -12, maxX: 12, minZ: -2, maxZ: -1 }],
    spawnPoints: [{ x: 0, z: -9 }],
  });
  isolated.unspawned = 1; isolated.spawnTimer = 0;
  isolated.update(0.04);
  assert.equal(isolated.enemies.length, 0);
  assert.equal(isolated.unspawned, 1);
  assert.equal(isolated.remaining, 1);
  assert.equal(isolated.waveSlot, 0);
});

test('forward spawn arrival warning is independent of camera pitch', () => {
  for (const pitch of [-1.48, 0, 1.48]) {
    const { sim } = arena({ spawnPoints: [{ x: 0, z: -8 }] });
    sim.player.pitch = pitch;
    const enemy = sim._spawnEnemy();
    assert.equal(enemy.arrival, 0.65);
    assert.ok(enemy.y < 0);
    sim._updateEnemies(0.04);
    assert.ok(enemy.arrival > 0);
    assert.equal(enemy.z, -8, 'arrival cannot pursue before surfacing');
  }
  const { sim } = arena({ spawnPoints: [{ x: 0, z: 11 }] });
  sim.player.pitch = 1.48;
  assert.equal(sim._spawnEnemy().arrival, 0, 'rear arrival remains concealed');
});

test('short-reach infected leave a shared flow root and attack beside a wall', () => {
  for (const type of ['crawler', 'k9']) {
    const { sim } = arena({
      obstacles: [{ minX: -12, maxX: 0, minZ: -12, maxZ: 12 }],
      playerStart: { x: 0.30001, z: 0 },
    });
    const enemy = creature(sim, type, { x: 0.325, z: 1.175 });
    assert.equal(sim._pathOpen(enemy, sim.player, enemy.radius), false);
    assert.ok(Math.hypot(enemy.x - sim.player.x, enemy.z - sim.player.z) > SPECIES[type].reach);
    for (let i = 0; i < 25 && sim.player.health === 100; i++) {
      sim._updateEnemies(0.04);
      assert.ok(sim._walkable(enemy.x, enemy.z, enemy.radius), 'infected must not clip the wall');
    }
    assert.equal(sim.player.health, 100 - SPECIES[type].damage, type + ' must reach melee range');
  }
});

test('hit stagger delays new ordinary melee and barricade strikes until recovery', () => {
  for (const barrier of [false, true]) {
    const { sim, events } = arena({
      stations: barrier ? [{ id: 'window', type: 'repair', x: 0, z: 0, integrity: 3 }] : [],
    });
    const enemy = creature(sim, 'shambler', { x: 0, z: barrier ? 0.5 : 3 });
    sim._damageEnemy(enemy, 1, { source: 'melee' });
    for (let i = 0; i < 4; i++) sim._updateEnemies(0.04);
    assert.equal(sim.player.health, 100);
    if (barrier) assert.equal(sim.barricades[0].integrity, 3);
    assert.equal(events.filter(e => e.type === 'attack' || e.type === 'barricadehit').length, 0);
    for (let i = 0; i < 3; i++) sim._updateEnemies(0.04);
    if (barrier) assert.equal(sim.barricades[0].integrity, 2);
    else assert.equal(sim.player.health, 84);
  }
});
