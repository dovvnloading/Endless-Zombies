import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, WEAPONS } from '../src/simulation.js';

function create(overrides = {}) {
  const events = [];
  const sim = new Simulation({ random: () => 0.5, onEvent: e => events.push(e) });
  sim.setWorld({
    bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
    obstacles: [], stations: [], playerStart: { x: 0, z: 4 },
    spawnPoints: [{ x: 0, z: -9 }], ...overrides,
  });
  sim.start();
  return { sim, events };
}

function advance(sim, seconds, input = {}) {
  for (let t = 0; t < seconds - 1e-8; t += 0.04) sim.update(Math.min(0.04, seconds - t), input);
}

function enemy(sim, overrides = {}) {
  sim.round = 1; sim.phase = 'wave';
  const e = sim._spawnEnemy();
  Object.assign(e, { x: 0, y: 0, z: 0, speed: 0, arrival: 0, ...overrides });
  sim.unspawned = 0;
  return e;
}

const FORWARD = { x: 0, y: 0, z: -1 };

test('night vision is earned on the sixth elimination and resets with the run', () => {
  const { sim, events } = create();
  const goal = sim.snapshot().nightVisionGoal;
  assert.equal(goal, 6);
  for (let count = 0; count < goal; count++) {
    assert.equal(sim.toggleNightVision(), false);
    const target = enemy(sim, { z: 3, health: 1 });
    sim.meleeCooldown = 0;
    sim.melee();
    assert.equal(target.dead, true);
    assert.equal(sim.kills, count + 1);
  }
  assert.equal(sim.nightVisionUnlocked, true);
  assert.equal(sim.nightVisionOn, false);
  assert.equal(sim.toggleNightVision(), true);
  assert.equal(sim.snapshot().nightVisionOn, true);
  sim.pause();
  assert.equal(sim.toggleNightVision(), false);
  assert.equal(sim.nightVisionOn, true);
  sim.pause(false);
  assert.equal(sim.toggleNightVision(), true);
  assert.equal(sim.nightVisionOn, false);
  enemy(sim, { z: 3, health: 1 });
  sim.meleeCooldown = 0;
  sim.melee();
  assert.equal(events.filter(e => e.type === 'nightvisionearned').length, 1);
  sim.toggleNightVision();
  sim.start();
  assert.equal(sim.nightVisionUnlocked, false);
  assert.equal(sim.nightVisionOn, false);
});

test('goggle battery drains only in play, raises once at empty and recovers on the stowed mount', () => {
  const {sim,events}=create({stations:[{id:'bus',type:'power',x:0,z:4}]});
  sim.intermission=400;sim.kills=6;
  assert.equal(sim.snapshot().cellPercent,100);
  sim.toggleNightVision();advance(sim,30);
  assert.equal(sim.snapshot().cellPercent,50);
  sim.pause();advance(sim,10);
  assert.equal(sim.snapshot().cellPercent,50);
  sim.pause(false);advance(sim,30.01);
  assert.equal(sim.nightVisionOn,false);
  assert.equal(events.filter(e=>e.type==='nightvisionempty').length,1);
  assert.equal(sim.toggleNightVision(),false);
  advance(sim,9.1);
  assert.equal(sim.snapshot().cellPercent,10);
  assert.equal(sim.toggleNightVision(),true);
  sim.toggleNightVision();
  sim.power=true;sim.player.x=4;
  assert.equal(sim.snapshot().cellFastCharge,false);
  sim.player.x=0;
  assert.equal(sim.snapshot().cellFastCharge,true);
  advance(sim,7.5);
  assert.equal(sim.snapshot().cellPercent,60);
  advance(sim,10);
  assert.equal(sim.snapshot().cellPercent,100);
  assert.equal(sim.snapshot().cellFastCharge,false);
  assert.equal(events.filter(e=>e.type==='nightvisionempty').length,1);
});

test('new run has predictable economy and waves advance after the preparation timer', () => {
  const { sim, events } = create();
  assert.equal(sim.phase, 'intermission');
  assert.equal(sim.player.points, 500);
  assert.equal(sim.weapons.filter(w => w.owned).length, 1);
  advance(sim, 3.01);
  assert.equal(sim.round, 1);
  assert.equal(sim.phase, 'wave');
  assert.equal(sim.remaining, 12);
  assert.ok(events.some(e => e.type === 'wave' && e.round === 1));
  advance(sim, 0.7);
  assert.equal(sim.enemies.length, 1);
  assert.equal(sim.remaining, 12);
});

test('pause freezes timers, spawns and movement and ignores invalid time input', () => {
  const { sim } = create();
  const before = { elapsed: sim.elapsed, x: sim.player.x, z: sim.player.z, intermission: sim.intermission };
  sim.pause(); advance(sim, 5, { forward: 1 });
  assert.deepEqual({ elapsed: sim.elapsed, x: sim.player.x, z: sim.player.z, intermission: sim.intermission }, before);
  assert.equal(sim.shoot({ direction: FORWARD }), false);
  sim.pause(false); sim.update(NaN); sim.update(-1);
  assert.equal(sim.elapsed, 0);
  sim.update(0.1, { forward: 1 });
  assert.ok(sim.player.z < before.z);
});

test('movement slides along walls, normalizes diagonals and remains within world bounds', () => {
  const { sim } = create({ obstacles: [{ minX: 1, maxX: 2, minZ: -8, maxZ: 8 }] });
  advance(sim, 2, { forward: 1, strafe: 1 });
  assert.ok(sim.player.x <= 0.701, `player crossed a wall: ${sim.player.x}`);
  assert.ok(sim.player.z < 1, 'parallel motion should slide along the wall');
  advance(sim, 10, { forward: 1 });
  assert.ok(sim.player.z >= -11.701);
  const { sim: a } = create(), { sim: b } = create();
  advance(a, 1, { forward: 1 }); advance(b, 1, { forward: 1, strafe: 1 });
  assert.ok(Math.abs(Math.hypot(a.player.x, a.player.z - 4) - Math.hypot(b.player.x, b.player.z - 4)) < 0.01);
});

test('head hits kill, score, and produce events; weapon cooldown prevents extra shots', () => {
  const { sim, events } = create();
  const e = enemy(sim);
  const ammoBefore = sim.weapon.ammo;
  assert.equal(sim.shoot({ direction: FORWARD, aiming: true }), true);
  assert.equal(e.dead, true);
  assert.equal(sim.kills, 1); assert.equal(sim.headshots, 1);
  assert.equal(sim.player.points, 610);
  assert.equal(sim.weapon.ammo, ammoBefore - 1);
  assert.equal(sim.shoot({ direction: FORWARD }), false);
  assert.equal(sim.weapon.ammo, ammoBefore - 1);
  assert.ok(events.some(e => e.type === 'kill' && e.headshot));
  const shot = events.find(e => e.type === 'shoot');
  assert.equal(shot.traces.length, 1); assert.equal(shot.traces[0].hit, true);
});

test('solid geometry occludes bullets while low cover does not block a head-height shot', () => {
  const wall = { minX: -2, maxX: 2, minZ: 1.4, maxZ: 1.8, minY: 0, maxY: 3 };
  const { sim } = create({ obstacles: [wall] });
  const e = enemy(sim);
  sim.shoot({ direction: FORWARD, aiming: true });
  assert.equal(e.health, e.maxHealth, 'cannot shoot through a wall');
  sim.world.obstacles[0].maxY = 0.8;
  advance(sim, 0.3);
  sim.shoot({ direction: FORWARD, aiming: true });
  assert.equal(e.dead, true, 'ray can pass over low cover');
});

test('reload consumes only available reserve and switching cancels without creating ammunition', () => {
  const { sim } = create();
  sim.weapon.ammo = 2; sim.weapon.reserve = 3;
  assert.equal(sim.reload(), true);
  assert.equal(sim.shoot({ direction: FORWARD }), false);
  advance(sim, 1.6);
  assert.equal(sim.weapon.ammo, 5); assert.equal(sim.weapon.reserve, 0);
  assert.equal(sim.reload(), false);
  sim.weapon.reserve = 10;
  sim.weapons[1].owned = true;
  sim.reload(); advance(sim, 0.2); sim.switchWeapon(1);
  advance(sim, 2);
  assert.equal(sim.weapons[0].ammo, 5); assert.equal(sim.weapons[0].reserve, 10);
  assert.equal(sim.reloadTimer, 0);
  assert.equal(sim.switchWeapon(2), false, 'unowned weapons cannot be equipped');
});

test('station purchases check distance, funds, power gating and upgrade idempotence', () => {
  const { sim } = create({ stations: [
    { id: 'rack', type: 'smg', x: 0, z: 4, cost: 900 },
    { id: 'generator', type: 'power', x: 7, z: 4, cost: 1000 },
    { id: 'chamber', type: 'upgrade', x: -7, z: 4, cost: 2500 },
  ] });
  assert.equal(sim.interact().ok, false);
  assert.equal(sim.weapon.id, 'pistol'); assert.equal(sim.player.points, 500);
  sim.player.points = 1000;
  assert.equal(sim.interact().ok, true);
  assert.equal(sim.weapon.id, 'smg'); assert.equal(sim.player.points, 100);
  sim.player.x = -7; sim.player.points = 5000;
  assert.equal(sim.nearestStation().enabled, false);
  assert.equal(sim.interact().ok, false); assert.equal(sim.weapon.upgraded, false);
  sim.player.x = 7; assert.equal(sim.interact().ok, true); assert.equal(sim.power, true);
  assert.equal(sim.interact().ok, false); assert.equal(sim.player.points, 4000);
  sim.player.x = -7;
  assert.equal(sim.interact().ok, true); assert.equal(sim.weapon.upgraded, true);
  assert.equal(sim.weapon.magSize, WEAPONS[1].magSize + 16);
  assert.equal(sim.player.points, 1500);
  assert.equal(sim.interact().ok, false); assert.equal(sim.player.points, 1500);
});

test('melee remains available without ammunition and respects walls', () => {
  const { sim } = create();
  sim.weapon.ammo = 0; sim.weapon.reserve = 0;
  const e = enemy(sim, { z: 2.5 });
  assert.equal(sim.shoot({ direction: FORWARD }), false);
  assert.equal(sim.melee(), true); assert.equal(e.dead, true);
  assert.equal(sim.melee(), false, 'melee has a cooldown');
  advance(sim, 0.8);
  const blocked = enemy(sim, { z: 2.5 });
  sim.world.obstacles.push({ minX: -2, maxX: 2, minZ: 3, maxZ: 3.2 });
  sim.melee(); assert.equal(blocked.health, blocked.maxHealth);
});

test('grenades have a fuse, finite inventory and damage nearby enemies', () => {
  const { sim, events } = create();
  const e = enemy(sim, { z: -2, health: 200, maxHealth: 200 });
  assert.equal(sim.grenade({ direction: FORWARD }), true);
  assert.equal(sim.grenades, 1); assert.equal(sim.projectiles.length, 1);
  assert.equal(sim.grenade({ direction: FORWARD }), false);
  const projectile = sim.projectiles[0];
  Object.assign(projectile, { x: 0, z: -2, y: 0.12, vx: 0, vy: 0, vz: 0 });
  advance(sim, 1.9);
  assert.equal(e.dead, false, 'grenade must wait for its fuse');
  advance(sim, 0.3);
  assert.equal(e.dead, true); assert.equal(sim.projectiles.length, 0);
  assert.equal(events.filter(e => e.type === 'explosion').length, 1);
});

test('enemies navigate around cover instead of walking through it', () => {
  const wall = { minX: -2, maxX: 2, minZ: -1, maxZ: 1 };
  const { sim } = create({ obstacles: [wall] });
  const e = enemy(sim, { x: 0, z: -4, speed: 2.5 });
  let wentAround = false;
  for (let i = 0; i < 250; i++) {
    sim.update(0.04);
    assert.ok(!(e.x > -2.01 && e.x < 2.01 && e.z > -1.01 && e.z < 1.01), 'enemy entered solid cover');
    if (Math.abs(e.x) > 2.3) wentAround = true;
  }
  assert.equal(wentAround, true, 'enemy should find the side of the obstacle');
  assert.ok(Math.hypot(e.x - sim.player.x, e.z - sim.player.z) < 1.7, `enemy failed to reach player: ${e.x}, ${e.z}`);
});

test('barricades repair once per cooldown, cap rewards, and hold enemies while being torn down', () => {
  const { sim } = create({ stations: [{ id: 'window', type: 'repair', x: 0, z: 4, integrity: 2, maxIntegrity: 3 }] });
  assert.equal(sim.interact().ok, true);
  assert.equal(sim.player.points, 525); assert.equal(sim.barricades[0].integrity, 3);
  assert.equal(sim.interact().ok, false); assert.equal(sim.player.points, 525);
  sim.player.z = 9;
  const e = enemy(sim, { z: 4, speed: 2, attackTimer: 0 });
  sim.update(0.04);
  assert.equal(sim.barricades[0].integrity, 2);
  assert.equal(e.z, 4, 'enemy attacks planks before pursuing the player');
});

test('damage uses invulnerability frames, recovery is delayed and death ends the run', () => {
  const { sim } = create();
  enemy(sim, { z: 3, attackTimer: 0 }); enemy(sim, { x: 0.3, z: 3, attackTimer: 0 });
  sim.update(0.04);
  assert.equal(sim.player.health, 84, 'simultaneous attacks must not stack instantly');
  sim.enemies = []; sim.unspawned = 1;
  advance(sim, 3);
  assert.equal(sim.player.health, 84, 'health recovery starts after five seconds');
  advance(sim, 2.5);
  assert.ok(sim.player.health > 84);
  sim.player.health = 10; sim.hurtTimer = 0;
  enemy(sim, { z: 3, attackTimer: 0 });
  sim.update(0.04);
  assert.equal(sim.phase, 'gameover'); assert.equal(sim.player.health, 0);
  assert.equal(sim.shoot({ direction: FORWARD }), false);
  const elapsed = sim.elapsed; advance(sim, 4); assert.equal(sim.elapsed, elapsed);
});

test('clearing a wave awards points, replenishes grenades and begins a finite intermission', () => {
  const { sim, events } = create();
  enemy(sim);
  sim.grenades = 0;
  sim.shoot({ direction: FORWARD, aiming: true });
  sim.update(0.04);
  assert.equal(sim.phase, 'intermission'); assert.equal(sim.grenades, 2);
  assert.equal(sim.player.points, 760);
  assert.ok(events.some(e => e.type === 'roundclear' && e.reward === 150));
  advance(sim, 12.1);
  assert.equal(sim.round, 2); assert.equal(sim.phase, 'wave'); assert.equal(sim.remaining, 16);
});

test('pickups preserve their event discriminator and ammunition never exceeds capacity', () => {
  const { sim, events } = create();
  sim.weapon.reserve = sim.weapon.maxReserve - 1;
  sim.pickups.push({ id: 99, type: 'ammo', x: 0, z: 4, age: 0, life: 10 });
  sim.update(0.04);
  assert.equal(sim.weapon.reserve, sim.weapon.maxReserve);
  assert.equal(sim.pickups.length, 0);
  assert.ok(events.some(e => e.type === 'pickup' && e.pickupType === 'ammo'));
});
