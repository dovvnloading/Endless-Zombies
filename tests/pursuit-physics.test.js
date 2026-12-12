import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { ActorSystem } from '../src/actors.js';
import { Simulation } from '../src/simulation.js';
import { BunkerWorld } from '../src/world.js';
import { seededRandom } from '../scripts/ai-lab-core.mjs';
import { productionMap as bunker } from '../scripts/bunker-fixture.mjs';
// Geometry and late-wave fixtures exercise both sides of every route.
const productionMap=()=>bunker({open:true});

function create(world = {}, random = () => 0.5) {
  const events = [];
  const sim = new Simulation({ random, onEvent: e => events.push(e) });
  sim.setWorld({ bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
    obstacles: [], stations: [], playerStart: { x: 0, z: 4 },
    spawnPoints: [{ x: 0, z: -9 }], ...world });
  sim.start();
  return { sim, events };
}
function advance(sim, seconds) {
  for (let t = 0; t < seconds - 1e-8; t += 0.04) sim.update(Math.min(0.04, seconds - t));
}
function projectile(sim, overrides) {
  const g = { id: 99, x: 0, y: 1.5, z: 0, vx: 0, vy: 0, vz: 0, life: 2.1, age: 0, ...overrides };
  sim.projectiles.push(g); return g;
}

test('all authored bunker spawn anchors have brute clearance and a pursuit route; every station is reachable', () => {
  const { sim } = create(productionMap());
  sim._updateFlow(sim._cell(sim.player.x, sim.player.z));
  for (const p of sim.world.spawnPoints) {
    assert.ok(sim._walkable(p.x, p.z, 0.47), 'spawn embedded at ' + JSON.stringify(p));
    for (const radius of [0.32, 0.47]) {
      assert.ok(sim._pathOpen(p, sim.player, radius) || sim._flowTarget({ ...p, radius }), 'unreachable spawn: ' + JSON.stringify(p));
    }
  }
  for (const station of sim.world.stations) {
    const reachable = sim._flow.some((v, i) => {
      const p = sim._cellCenter(i);
      return v >= 0 && Math.hypot(p.x - station.x, p.z - station.z) < 2.5 && sim._lineOpen(p, station);
    });
    assert.ok(reachable, 'inaccessible station: ' + station.id);
  }
});

test('opening packs reach the player from multiple aisles before the first wave can go quiet', () => {
  const {sim,events}=create(bunker(),seededRandom(77));
  sim._nextWave();
  // Sample the actual approach. Hidden origins behind the winch and dispatch
  // booth can sit outside the viewing cone until the pack rounds cover.
  let peakFront=0;
  const watch=seconds=>{
    for(let i=0;i<Math.round(seconds/.04)&&sim.phase==='wave';i++){
      sim.update(.04);
      const front=sim.enemies.filter(e=>{
        const depth=sim.player.z-e.z;
        return !e.dead&&!e.arrival&&depth>Math.abs(e.x-sim.player.x)&&depth<15&&sim._lineOpen(e,sim.player,.05);
      });
      peakFront=Math.max(peakFront,front.length);
    }
  };
  watch(5);
  const close=()=>sim.enemies.filter(e=>!e.arrival&&Math.hypot(e.x-sim.player.x,e.z-sim.player.z)<=5&&sim._lineOpen(e,sim.player,.05));
  assert.ok(close().some(e=>e.type==='runner'));
  watch(4);
  assert.equal(sim.remaining,12);
  assert.equal(sim.unspawned,0);
  const arrivals=events.filter(e=>e.type==='spawn');
  assert.equal(arrivals.length,12);
  assert.ok(arrivals.every(p=>Math.hypot(p.x-sim.player.x,p.z-sim.player.z)>5));
  for(const sign of [-1,1])assert.ok(arrivals.some(p=>sign*(p.x-sim.player.x)>0));
  assert.ok(arrivals.some(p=>p.z>sim.player.z),'leave a flank live');
  assert.ok(close().length>1);
  assert.ok(sim.player.health>0&&sim.player.health<100);
  watch(3);
  assert.ok(peakFront>=6,`expected a pack in clear sight in front of the player, saw ${peakFront}`);
});

test('receiving hall keeps freight and flank lanes open and intercepts shots at visible cover', () => {
  const { sim } = create(productionMap());
  for (const x of [-9.08, 0]) {
    assert.ok(sim._pathOpen({x,z:9}, {x,z:-.7}, .47), 'full-width approach at '+x);
  }
  const east = [{x:12,z:9},{x:12,z:5.7},{x:10.85,z:3.7},{x:10.85,z:-.7}];
  for (let i=1;i<east.length;i++) assert.ok(sim._pathOpen(east[i-1],east[i],.47),'east route past pier and sandbags');
  for (const [x,z] of [[-5.9,3.26],[7.64,3.26],[-7.15,14.8]]) {
    assert.equal(sim._walkable(x,z,.34),false,'solid equipment at '+x);
  }
  const across = (x,y,z,dz) => sim.sweepEnvironment({x,y,z},{x:0,y:0,z:dz},.015);
  assert.ok(across(-5.9,2.1,6,-4),'drum and axle stop a projectile');
  assert.equal(across(-5.9,3.82,6,-2.5),null,'air above the wheel is clear');
  assert.ok(across(7.65,2.17,5.8,-1.3),'dispatch glazing stops a projectile');
  assert.equal(across(1.0,2.2,5.8,-7),null,'the rail approach has an open firing lane');
  assert.ok(sim.sweepEnvironment({x:0,y:4.7,z:2.35},{x:0,y:2,z:0},.06),'bridge lower chord catches a rising grenade');
});

test('service bench, issue counters and raised gantry preserve the outer circulation', () => {
  const { sim } = create(productionMap());
  for (const [x,z,endX,endZ] of [[-10.5,-23,-10.5,-37],[-10.5,-37,-3.6,-37],[4.6,-26,4.6,-38]]) {
    assert.ok(sim._pathOpen({x,z},{x:endX,z:endZ},.47), 'clear two-way route at '+x+','+z);
  }
  assert.equal(sim._walkable(-7.02,-30.16,.32),false,'solid reel bench');
  assert.equal(sim._walkable(7.12,-30.6,.32),true,'walk beneath the overhead staging');
  const overhead=sim.sweepEnvironment({x:7.12,y:1.72,z:-30.6},{x:0,y:2,z:0},.015);
  assert.ok(overhead && Math.abs(1.72 + 2 * overhead.t - 2.864) < .002,'underside of the deck');
  for(const station of sim.world.stations) {
    assert.ok(sim._walkable(station.x,station.z,.28),'clear interaction mark '+station.id);
  }
});

test('waterworks doors, apron and bridge carry player and brute bodies in either direction', () => {
  const {sim}=create(productionMap());
  const loop=[[6.12,-38],[6.12,-44],[3.80,-46],[3.80,-52],[-10,-52],[-10,-60],
    [4.04,-60.64],[4.35,-45.0],[-6.7,-43.4],[-6.7,-38]];
  for(const radius of [.3,.47]) {
    for(let i=1;i<loop.length;i++){
      const [x,z]=loop[i-1], [nx,nz]=loop[i];
      assert.ok(sim._pathOpen({x,z},{x:nx,z:nz},radius),'blocked leg '+i);
    }
    for(const [x,z] of [[-3,-48],[-3,-55],[-15.4,-54],[10.1,-56],[-4.33,-63.22]])
      assert.equal(sim._walkable(x,z,radius),false,JSON.stringify([x,z,radius]));
  }
  for(const x of [6.12,-6.7]){
    assert.equal(sim.sweepEnvironment({x,y:1.65,z:-38.7},{x:0,y:0,z:-3.2},.07),null);
    assert.ok(sim.sweepEnvironment({x,y:3.72,z:-38.7},{x:0,y:0,z:-3.2},.07));
  }
  sim.player.points=620;Object.assign(sim.player,{x:4.04,z:-60.64});
  const oldReserve=sim.weapon.reserve;sim.weapon.reserve=0;
  assert.equal(sim.nearestStation().id,'pumpStores');
  sim.interact();assert.equal(sim.player.points,320);assert.ok(sim.weapon.reserve>=oldReserve);
});

test('archive thresholds, cross aisles and listening room admit a brute with matching projectile openings', () => {
  const {sim}=create(productionMap());
  for(const x of [-10,0]){
    assert.ok(sim._pathOpen({x,z:-60},{x,z:-66},.47));
    assert.equal(sim.sweepEnvironment({x,y:1.7,z:-61},{x:0,y:0,z:-4},.07),null);
    assert.ok(sim.sweepEnvironment({x,y:3.7,z:-61},{x:0,y:0,z:-4},.07));
  }
  const loop=[[1,12],[0,9],[0,-19],[0,-25.8],[4.6,-28.1],[4.6,-37.1],[6.12,-38.5],[6.12,-44],[3.8,-46],[3.8,-59.4],[0,-60],[0,-66],[0,-73],[-5.9,-80],[-9.1,-80],[-9.1,-76.5],[-12,-77],[-9.1,-76.5],[-9.1,-81],[10,-81],[12,-88.6],[12,-90],[11,-88],[10,-84],[5.6,-82],[0,-80.4],[5.6,-82],[5.8,-93],[0,-99],[6.6,-98],[5.6,-84],[4.2,-80],[0,-80],[-9.1,-80.5],[-9.1,-69],[-10,-66],[-10,-60]];
  for(let i=1;i<loop.length;i++){
    const [x,z]=loop[i-1],[nx,nz]=loop[i];
    assert.ok(sim._pathOpen({x,z},{x:nx,z:nz},.47),'blocked archive leg '+i+' to '+loop[i]);
  }
  for(const [x,z] of [[-13,-72],[0,-87.8],[12,-91.64],[7.9,-92]]){
    assert.equal(sim._walkable(x,z,.3),false);
    assert.ok(sim.sweepEnvironment({x,y:.85,z:z+6},{x:0,y:0,z:-6},.025));
  }
});

test('the master needle needs both different cylinders, freezes local attacks, and rewinds next round', () => {
  const {sim,events}=create(productionMap());
  function visit(id){
    const {x,z}=sim.world.stations.find(s=>s.id===id);
    Object.assign(sim.player,{x,z});
    return sim.interact();
  }
  assert.equal(visit('playback').ok,false);
  assert.equal(visit('eastCut').ok,true);
  const sector=()=>BunkerWorld.prototype.locationLabel(sim.player.z,sim.vault);
  assert.match(sector(),/FIND WEST LATHE/);
  assert.equal(visit('eastCut').ok,false);
  assert.equal(visit('playback').ok,false);
  assert.equal(visit('westCut').ok,true);
  assert.match(sector(),/RELEASE MASTER NEEDLE/);
  assert.equal(visit('playback').ok,true);
  assert.match(sector(),/DEAD HELD · 5s/);
  assert.equal(sim.nearestStation().prompt,'PLAYING · PATIENT 117');
  assert.equal(visit('playback').ok,false);
  assert.equal(events.filter(e=>e.type==='vaultact').length,3);
  const local=sim._spawnEnemy(),outside=sim._spawnEnemy();
  Object.assign(local,{x:sim.player.x+.3,z:sim.player.z,y:0,arrival:0,attackTimer:0,motion:.81});
  Object.assign(outside,{x:-10,z:-60,y:0,arrival:0});
  const pose=local.poseTime,outerPose=outside.poseTime;
  sim.pause(true);sim.update(.25);assert.equal(sim.vault.pulse,5);
  sim.pause(false);sim.update(.25);
  assert.equal(local.poseTime,pose);assert.ok(outside.poseTime>outerPose);
  assert.equal(local.motion,.81);assert.equal(local.listening,true);assert.equal(outside.listening,false);
  assert.equal(sim.player.health,100);
  advance(sim,4.76);assert.ok(sim.vault.pulse===0);
  sim.round=2;assert.equal(visit('westCut').ok,true);
  sim.start();assert.equal(sim.vault.westCut,false);assert.equal(sim.vault.playedRound,-1);
});

test('waterworks rails, bridge grating and recessed water stop projectiles at their visible heights', () => {
  const {sim}=create(productionMap());
  const across=y=>sim.sweepEnvironment({x:-6.6,y,z:-45},{x:0,y:0,z:-2},.018);
  assert.ok(across(1.02),'top rail');
  assert.equal(across(.78),null,'space between rails');
  const down=z=>sim.sweepEnvironment({x:.67,y:1.5,z},{x:0,y:-3,z:0},.01);
  assert.ok(Math.abs(1.5-3*down(-52).t-.079)<.01,'bridge deck');
  assert.ok(Math.abs(1.5-3*down(-48.3).t+.94)<.01,'water below grade');
  const wet=projectile(sim,{x:.67,y:.35,z:-48.3,vy:-2}),dry=projectile(sim,{x:.67,y:.35,z:-52,vy:-2});
  for(let i=0;i<65;i++)sim._updateGrenades(.016);
  assert.ok(wet.y<-.55 && wet.y>-.96,'grenade settles in the well');
  assert.ok(dry.y>.06 && dry.y<.25,'grenade rests on the bridge');
});

test('normal and brute flow fields distinguish a narrow doorway and choose legal detours', () => {
  // A gap centered on the grid column x=0.325 is 0.82 wide: passable
  // by a shambler but not a brute. Both ends of the wall are open.
  const obstacles = [
    { minX: -6, maxX: -0.085, minZ: -0.15, maxZ: 0.15 },
    { minX: 0.735, maxX: 6, minZ: -0.15, maxZ: 0.15 },
  ];
  const { sim } = create({ obstacles, playerStart: { x: 0.325, z: 4 } });
  const gap = { x: 0.325, z: 0 };
  assert.equal(sim._walkable(gap.x, gap.z, 0.32), true);
  assert.equal(sim._walkable(gap.x, gap.z, 0.47), false);
  sim._updateFlow(sim._cell(sim.player.x, sim.player.z));
  const from = { x: 0.325, z: -3.5 };
  assert.equal(sim._pathOpen(from, sim.player, 0.32), true);
  assert.equal(sim._pathOpen(from, sim.player, 0.47), false);
  const cell = sim._cell(from.x, from.z);
  assert.ok(sim._navigation[1].flow[cell] > sim._navigation[0].flow[cell]);
  sim.round = 4;
  const brute = sim._spawnEnemy();
  Object.assign(brute, from, { type: 'brute', radius: 0.47, speed: 2.5, health: 500, maxHealth: 500 });
  sim.phase = 'wave'; sim.unspawned = 0; sim.player.health = 10000; sim.player.maxHealth = 10000;
  let wentAround = false;
  for (let i = 0; i < 500; i++) {
    sim.update(0.04);
    assert.ok(sim._walkable(brute.x, brute.z, brute.radius), 'brute clipped cover');
    if (Math.abs(brute.x) > 6.35) wentAround = true;
  }
  assert.ok(wentAround, 'brute should take the long route around the wall');
  assert.ok(Math.hypot(brute.x - sim.player.x, brute.z - sim.player.z) < 1.6, 'brute failed to reach player');
});

test('both transmitter flanks, the rear crossover and the gallery return form a swept loop', () => {
  const {sim} = create(productionMap());
  for (const radius of [.3,.32,.47]) for (const flank of [-4.1,4.1]) {
    const route = [[0,-19],[0,-25.8],[flank,-28.1],[flank,-37.1],[-10.5,-37.1],[-10.5,-19],[0,-19]];
    for (let i = 1; i < route.length; i++) {
      const [x,z] = route[i-1], [nextX,nextZ] = route[i];
      assert.ok(sim._pathOpen({x,z},{x:nextX,z:nextZ},radius), JSON.stringify({radius,from:route[i-1],to:route[i]}));
    }
  }
  for (const [x,z] of [[-15.2,-28],[12,-23],[0,-32.5],[-6,-28],[-5.7,-21.9]]) {
    assert.equal(sim._walkable(x,z,.3),false, JSON.stringify({x,z}));
  }
  const sweep = (x,y,z,dx,dy,dz) => sim.sweepEnvironment({x,y,z},{x:dx,y:dy,z:dz},.12);
  for (const x of [0,-10.5]) assert.equal(sweep(x,1.7,-20,0,0,-5),null);
  assert.ok(sweep(0,4.4,-20,0,0,-5));
  assert.ok(sweep(-10.5,3.23,-20,0,0,-5));
  assert.ok(sweep(-8,1.7,-20,0,0,-5));
  assert.ok(sweep(0,1.7,-27,0,0,-8));
  assert.equal(sweep(4.2,1.7,-27,0,0,-8),null);
  assert.ok(sweep(-10.5,3.0,-30,0,2,0));
  assert.equal(sweep(0,3.0,-27,0,2,0),null);
});

test('shamblers and brutes can pursue through either north doorway when the other is closed', () => {
  for (const [open,closed] of [[0,-10.5],[-10.5,0]]) for (const round of [1,4]) {
    const map=productionMap();
    map.obstacles.push({minX:closed-3.6,maxX:closed+3.6,minZ:-22.6,maxZ:-21.5,maxY:5});
    const {sim}=create({...map,spawnPoints:[{x:5,z:-38.1}]},()=>.01);
    Object.assign(sim.player,{x:open,z:-16});
    sim.round=round;
    const enemy=sim._spawnEnemy();
    assert.ok(enemy); assert.equal(enemy.type,round===4?'brute':'shambler');
    let crossed=false;
    for (let i=0;i<1300 && sim.player.health===100;i++) {
      sim._updateEnemies(.04);
      if (Math.abs(enemy.z+22)<.45 && Math.abs(enemy.x-open)<3.4) crossed=true;
    }
    assert.ok(crossed && sim.player.health<100, JSON.stringify({open,round,x:enemy.x,z:enemy.z}));
  }
});

test('swept navigation rejects a thin solid between open grid centers', () => {
  const { sim } = create({ obstacles: [{ minX: 0.73, maxX: 0.76, minZ: -1, maxZ: 1 }] });
  const a = { x: 0.325, z: 0.325 }, b = { x: 1.175, z: 0.325 };
  assert.ok(sim._walkable(a.x, a.z, 0.32) && sim._walkable(b.x, b.z, 0.32));
  assert.equal(sim._pathOpen(a, b, 0.32), false);
  const index = sim._cell(a.x, a.z);
  assert.equal(sim._navigation[0].links[index] & 1, 0);
});

test('repeated deterministic spawns spread out, rather than sharing one occupied anchor', () => {
  const { sim } = create({}, () => 0.5);
  sim.round = 1;
  const enemies = Array.from({ length: 6 }, () => sim._spawnEnemy());
  assert.ok(enemies.every(Boolean));
  for (let i = 0; i < enemies.length; i++) for (let j = 0; j < i; j++) {
    const a = enemies[i], b = enemies[j];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= a.radius + b.radius + 0.13 - 1e-8);
  }
});

test('spawning avoids disconnected pockets and retries when the only anchor is isolated', () => {
  const { sim } = create({
    obstacles: [{ minX: -12, maxX: 12, minZ: -2, maxZ: -1 }],
    spawnPoints: [{ x: 0, z: -9 }],
  });
  sim.round = 1;
  assert.equal(sim._spawnEnemy(), null);
  sim.world.spawnPoints.push({ x: 8, z: 4 });
  const e = sim._spawnEnemy();
  assert.ok(e && e.x === 8 && e.z === 4);
});

test('grenades bounce from the top of cover instead of entering it while descending', () => {
  const { sim } = create({ obstacles: [{ minX: -1, maxX: 1, minZ: -1, maxZ: 1, minY: 0, maxY: 1.4 }] });
  const g = projectile(sim, { y: 1.7, vy: -9 });
  sim.update(0.04);
  assert.ok(g.y >= 1.52 && g.vy > 0, 'grenade must rebound from the upper surface');
  advance(sim, 0.8);
  assert.ok(g.y >= 1.52, 'grenade must remain above the cover');
});

test('swept grenade collision catches a thin wall even when one tick crosses it completely', () => {
  const { sim } = create({ obstacles: [{ minX: 0.2, maxX: 0.21, minZ: -1, maxZ: 1, maxY: 3 }] });
  const g = projectile(sim, { x: -0.1, vx: 30 });
  sim.update(0.04);
  assert.ok(g.x <= 0.08 && g.vx < 0, 'grenade tunneled through a thin wall');
});

test('blast occlusion uses actual height: high wall attenuates but low cover does not block an aerial blast', () => {
  const obstacle = { minX: -2, maxX: 2, minZ: 0.8, maxZ: 1.2, minY: 0, maxY: 0.6 };
  function damage(height) {
    const { sim } = create({ obstacles: [{ ...obstacle, maxY: height }] });
    sim.round = 1;
    const e = sim._spawnEnemy();
    Object.assign(e, { x: 0, z: 2, health: 500, maxHealth: 500 });
    sim._explode({ id: 1, x: 0, y: 2, z: 0 });
    return 500 - e.health;
  }
  const clear = damage(0.6), blocked = damage(3);
  assert.ok(clear > 100);
  assert.ok(Math.abs(blocked / clear - 0.16) < 1e-8);
});

test('a high-altitude explosion cannot damage targets outside its 3D radius', () => {
  const { sim } = create();
  sim.round = 1;
  const e = sim._spawnEnemy();
  Object.assign(e, { x: 0, z: 4 });
  sim._explode({ id: 1, x: 0, y: 10, z: 4 });
  assert.equal(e.health, e.maxHealth);
  assert.equal(sim.player.health, 100);
});

test('upgrading a weapon cancels its in-flight reload and allows immediate fire', () => {
  const { sim, events } = create({ stations: [{ id: 'upgrade', type: 'upgrade', x: 0, z: 4, cost: 2500 }] });
  sim.power = true; sim.player.points = 3000; sim.weapon.ammo = 1;
  assert.equal(sim.reload(), true);
  assert.equal(sim.interact().ok, true);
  assert.equal(sim.reloadTimer, 0); assert.equal(sim.reloadWeaponIndex, -1);
  assert.equal(sim.weapon.ammo, sim.weapon.magSize);
  assert.equal(sim.shoot(), true);
  advance(sim, 1.7);
  assert.equal(sim.weapon.ammo, sim.weapon.magSize - 1);
  assert.ok(!events.some(e => e.type === 'reloaded'));
});

test('fatal attack ends the simulation event stream for that tick', () => {
  const { sim, events } = create();
  const a = sim._spawnEnemy(), b = sim._spawnEnemy();
  Object.assign(a, { x: 0, z: 3, attackTimer: 0 });
  Object.assign(b, { x: 0.5, z: 3, attackTimer: 0 });
  sim.phase = 'wave'; sim.unspawned = 0; sim.player.health = 1;
  sim.update(0.04);
  assert.equal(sim.phase, 'gameover');
  assert.equal(events.filter(e => e.type === 'attack').length, 1);
  assert.equal(events.at(-1).type, 'gameover');
});

test('bunker projectiles follow the visible silhouettes of overhead, floor and wall fixtures', () => {
  const { sim, events } = create(productionMap());
  function fire(x,y,z,dx,dy,dz) {
    sim.weapon.ammo = sim.weapon.magSize; sim.shotCooldown = 0;
    assert.ok(sim.shoot({ origin:{x,y,z}, direction:{x:dx,y:dy,z:dz} }));
    return events.at(-1).traces[0];
  }
  const close = (actual,expected) => assert.ok(Math.abs(actual-expected)<.001, actual+' vs '+expected);
  assert.ok(fire(1,1.7,13,0,1,0).end.y > 8.6);
  assert.equal(fire(1,1.7,-7,0,1,0).impact,'range');
  close(fire(1,1.7,10,0,1,0).end.y,7.95);
  close(fire(2.4,1,0,0,-1,0).end.y,.165);
  close(fire(0,1,-1,0,-1,0).end.y,.0625);
  close(fire(1,1,-2,0,-1,0).end.y,.035);
  close(fire(0,1.7,-18,0,0,-1).end.z,-30.5005);
  close(fire(-16.1,1.7,-20.2,0,0,1).end.z,-19.22);
  assert.equal(sim._walkable(-16.1,-19,.3),false);
  close(fire(14,3.4,-8.25,1,0,0).end.x,17.415);
  close(fire(14,1.85,-8.25,1,0,0).end.x,17.27);
  for (const x of [-10.5,10.5]) for (const z of [-12,7]) {
    assert.ok(fire(x+.7,1.7,z+2,0,0,-1).end.z < z-1);
    close(fire(x,1.7,z+2,0,0,-1).end.z,z+.525);
    close(fire(x+.7,.25,z+2,0,0,-1).end.z,z+.825);
  }
  assert.ok(fire(16.6,.7,12.3,-1,0,1).end.z > 13);
  close(fire(16.6,.7,12.3,-1,0,0).end.x,16.19);
  assert.ok(fire(7,1.7,19.5,-3.7,-1.25,0).end.x < 3);
  close(fire(7,.85,19.5,-1,0,0).end.x,3.725);
  assert.ok(fire(-12,1.7,3.36,-4.1,1.35,0).end.x > -16.1);
  assert.ok(fire(-12,3.05,2.8,-1,0,0).end.x < -16.5);
  close(fire(15,2.3,-5,1,0,0).end.x,16.461);
  close(fire(-15,2.1,15,-1,0,0).end.x,-17.111);
  assert.equal(sim._walkable(16.9,-5,.3),false);
});

test('swept contacts respect intact roof, track tops, and current barricade integrity', () => {
  const { sim } = create(productionMap());
  const sweep = (x,y,z,dx,dy,dz) => sim.sweepEnvironment({x,y,z},{x:dx,y:dy,z:dz},.12);
  assert.equal(sweep(1,7.6,13,0,2,0).sign,-1);
  assert.equal(sweep(1,7.6,-7,0,2,0),null);
  assert.ok(Math.abs(1-sweep(2.4,1,0,0,-1,0).t - (.165+.12))<1e-6);
  const intact = sweep(-16,1.64,7,-2,0,0);
  sim.barricades[0].integrity = 0;
  const broken = sweep(-16,1.64,7,-2,0,0);
  assert.ok(intact.t < broken.t);
});

test('spawns favor offscreen anchors and visibly arriving enemies reserve one slot before acting', () => {
  const { sim } = create({spawnPoints:[{x:0,z:-8},{x:0,z:11}]},()=>0);
  sim.phase = 'wave'; sim.round = 4;
  assert.equal(sim._spawnEnemy().z,11);
  const visible = sim._spawnEnemy();
  assert.ok(visible.arrival > 0);
  const start = {x:visible.x,z:visible.z};
  for (let i=0;i<18;i++) sim._updateEnemies(.04);
  assert.equal(visible.arrival,0);
  assert.ok(Math.hypot(visible.x-start.x,visible.z-start.z)>0);
});

test('shambler and brute falls stay in the arena and clear the furnace, columns and crates', () => {
  const { sim } = create(productionMap());
  const actors = new ActorSystem(new THREE.Scene(), { simulation:sim });
  let id = 0;
  for (const type of ['shambler','brute']) {
    for (const [x,z,yaw] of [[-5,-21,0],[7,-13.6,0],[-10.5,-10.6,0],[12.1,11.5,-Math.PI/2]]) {
      const enemy = { id:++id,x,z,yaw,type,dead:true,deathAge:.65 };
      actors.update(0,{enemies:[enemy]});
      const actor = actors.actors.get(id);
      actor.mesh.computeBoundingBox();
      actor.group.updateMatrixWorld(true);
      const bounds = actor.mesh.boundingBox.clone().applyMatrix4(actor.mesh.matrixWorld);
      assert.ok(bounds.min.z >= -21.7);
      for (const o of sim.world.obstacles) {
        if (o.minY > bounds.max.y || o.maxY < bounds.min.y) continue;
        assert.ok(bounds.max.x <= o.minX || bounds.min.x >= o.maxX ||
          bounds.max.z <= o.minZ || bounds.min.z >= o.maxZ, JSON.stringify({type,x,z,o,bounds,yaw:actor.group.rotation.y}));
      }
    }
  }
  actors.dispose();
});

test('cosmetic fragments settle above the floor, stay on crates and retire on impact faces', () => {
  const { sim } = create(productionMap());
  const actors = new ActorSystem(new THREE.Scene(), {simulation:sim});
  for (const [x,z,top] of [[14.4,-10,1.425],[5,5,.035]]) {
    actors._particle({x,y:top+.5,z},{x:0,y:-2,z:0},0xffffff,.026,3,{stretch:2});
    const p = actors.particles.at(-1);
    for (let i=0;i<40;i++) actors._updateParticles(actors.particles,actors.debrisMesh,.025);
    assert.ok(actors.particles.includes(p));
    assert.ok(p.y >= top+.02 && p.y < top+.06);
  }
  actors._particle({x:14.4,y:.9,z:-9.23},{x:0,y:0,z:-12},0xffffff,.02,1,{spark:true});
  actors._updateParticles(actors.sparks,actors.sparkMesh,.05);
  assert.equal(actors.sparks.length,0);
  actors.dispose();
});


test('round-nine sensory hordes make legal progress in all four authored bunker sectors', () => {
  let seed=0x5eed1234;
  const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const {sim}=create(productionMap(),rng);
  for(const [name,x,z] of [['Receiving Hall',0,12],['North Wing',0,-36],['Waterworks',0,-54],['Listening Vault',0,-80]]){
    sim.reset();
    const start=sim._closestOpen(x,z,.47);
    assert.ok(start&&Math.hypot(start.x-x,start.z-z)<5,name+' fixture clearance');
    Object.assign(sim.player,start,{health:100000,maxHealth:100000});
    sim.round=8;sim._nextWave();
    const budget=sim.unspawned;
    for(let tick=0;tick<125;tick++){
      if(tick%25===0)sim._recordNoise(sim.player,'pistol');
      sim.update(.04);
      const living=sim.enemies.filter(e=>!e.dead);
      assert.equal(sim.waveSlot+sim.unspawned,budget,name+' spawn accounting');
      assert.equal(sim.remaining,sim.unspawned+living.length,name+' remaining count');
      assert.ok(sim._tacticalRoutes.size<=4,name+' tactical cap');
      for(const e of living){
        assert.ok(sim._walkable(e.x,e.z,e.radius),name+' enemy clearance');
        assert.ok(Number.isFinite(e.x+e.z+e.yaw+e.motion),name+' finite movement');
      }
    }
    assert.ok(sim.waveSlot>=3,name+' must produce a real wave');
    assert.ok(sim.enemies.some(e=>e.awareness&&e.stride>0),name+' must exercise active sensory pursuit');
  }
});


test('round-eleven director preserves actual bunker wave accounting in all sectors', () => {
  const {sim}=create(productionMap(),()=>.47);
  for(const [name,x,z] of [['Receiving Hall',0,12],['North Wing',0,-36],['Waterworks',0,-54],['Listening Vault',0,-80]]){
    sim.reset();
    const start=sim._closestOpen(x,z,.47);assert.ok(start&&Math.hypot(start.x-x,start.z-z)<5,name);
    Object.assign(sim.player,start,{health:100000,maxHealth:100000});
    sim.round=10;sim._nextWave();
    assert.ok(sim._director,name+' director enabled');
    const budget=sim.unspawned;
    for(let tick=0;tick<225;tick++){
      if(tick%25===0)sim._recordNoise(sim.player,'pistol');
      sim.update(.04);
      const living=sim.enemies.filter(e=>!e.dead);
      assert.equal(sim.waveSlot+sim.unspawned,budget,name+' wave budget');
      assert.equal(sim._director.accepted,sim.waveSlot,name+' accepted');
      assert.equal(sim.remaining,sim.unspawned+living.length,name+' remaining');
      assert.ok(living.length<=30&&sim._tacticalRoutes.size<=4,name+' bounds');
      for(const e of living)assert.ok(sim._walkable(e.x,e.z,e.radius),name+' clearance');
    }
    assert.ok(sim.waveSlot>=5,name+' spawn progress');
    assert.ok(sim._director.group>=1,name+' group delivery');
    assert.ok(sim.enemies.some(e=>e.awareness&&e.stride>0),name+' movement');
  }
});


test('round-fifteen elite director preserves authored sector collision and resource bounds',()=>{
  for(const [name,x,z] of [['Receiving Hall',0,12],['North Wing',0,-36],['Waterworks',0,-54],['Listening Vault',0,-80]]){
    const {sim}=create(productionMap(),()=>.47);
    const start=sim._closestOpen(x,z,.47);assert.ok(start&&Math.hypot(start.x-x,start.z-z)<5,name);
    Object.assign(sim.player,start,{health:100000,maxHealth:100000});
    sim.round=14;sim._nextWave();const budget=sim.unspawned;
    let sawElite=false;
    for(let tick=0;tick<300;tick++){
      if(tick%25===0)sim._recordNoise(sim.player,'pistol');
      sim.update(.04);
      const living=sim.enemies.filter(e=>!e.dead),ai=sim.aiSnapshot();
      sawElite ||= living.some(e=>e.variant);
      assert.equal(sim.waveSlot+sim.unspawned,budget,name+' wave budget');
      assert.equal(sim.remaining,sim.unspawned+living.length,name+' remaining');
      assert.ok(living.length<=30&&ai.routes.length<=4,name+' bounds');
      assert.ok(ai.routes.filter(r=>r.role==='cutoff'||r.role==='conceal').length<=2);
      assert.ok(ai.enemies.every(e=>e.observations<=24));
      for(const e of living)assert.ok(sim._walkable(e.x,e.z,e.radius),name+' clearance');
      for(const v of ['stalker','warden'])assert.ok(living.filter(e=>e.variant===v).length<=1);
    }
    assert.ok(sawElite,name+' elite introduced');assert.ok(sim.waveSlot>=5,name+' spawn progress');
  }
});


test('directed rounds deliver their full budget using production bunker collision and spawn anchors', () => {
  const {sim}=create(productionMap());
  // Station approach in the Listening Vault exercises regional filtering as
  // well as the initial receiving hall. Remove spawned enemies here only to
  // isolate scheduling and map connectivity from combat and player skill.
  const start={x:sim.player.x,z:sim.player.z};
  const vault=sim.world.stations.find(station=>station.id==='playback');
  const pump=sim.world.stations.find(station=>station.id==='pumpStores');
  const transmitter={x:0,z:-32};
  for(const [round,position] of [[5,start],[6,start],[7,vault],[24,vault],
    [10,start],[10,transmitter],[10,pump],[10,vault]]){
    sim.start();
    Object.assign(sim.player,sim._closestOpen(position.x,position.z,.3));
    sim.round=round-1;sim._nextWave();sim._updateEnemies=()=>{};
    const total=sim.unspawned;
    let spawned=0,wardens=0;
    for(let step=0;step<4000&&sim.phase==='wave';step++){
      sim.update(.04);
      for(const enemy of sim.enemies){
        assert.ok(sim._walkable(enemy.x,enemy.z,enemy.radius));
        assert.ok(sim._pathOpen(enemy,sim.player,enemy.radius)||
          sim._attackApproach(enemy,enemy.radius,1.72)||sim._flowTarget(enemy));
        spawned++;
        if(enemy.warden){
          wardens++;
          assert.equal(enemy.type,'brute');
        }
      }
      sim.enemies=[];
    }
    assert.equal(spawned,total,'all slots must find a connected production anchor');
    assert.equal(wardens,round%10===0?1:0,'one Warden from each real sector on milestone waves');
    assert.equal(sim.phase,'intermission');
  }
});
