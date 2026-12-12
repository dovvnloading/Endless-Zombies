/* ENDLESS / DEAD SIGNAL — original game systems, AGPL-3.0. */
import { VAULT } from './vault-layout.js';
import { action, advanceRoute, alarmSector, newRoute, objective, operate, sectorAt } from './signal-route.js';
import { waveBudget, ALIVE_CAP } from './horde-plan.js';
import { INTELLIGENCE_ROUND, MAX_CUTOFFS, SIGNAL_TELL, eliteForSlot, cutoffForecast, routeLength, commitmentValid, anticipateSwipe, concealGoal, signalRecipients, receiveSignal } from './advanced-infected.js';
import { DIRECTOR_ROUND, AUTHORED_DIRECTOR_ROUND, WaveDirector, AuthoredWaveDirector, FIRST_DELAY, encounterForRound, encounterPressure, rankIngress } from './wave-director.js';
import { HordeTactics, WARDEN_SIGNAL_TIME, WARDEN_RANGE } from './horde-tactics.js';
import { PERCEPTION_ROUND, NOISE_LIMIT, NOISE_LIFE, NOISE_RADIUS, personalityProfile, canSeePlayer, advanceAwareness, turnToward, movementPace } from './enemy-perception.js';
import { TACTICAL_ROUND, MAX_TACTICAL_ROUTES, planGridRoute, flankGoal, routeWaypoint, sidestepTarget } from './tactical-navigation.js';
import { ADVANCED_AI_ROUND, MELEE_WINDUP, MELEE_RECOVERY, updateObservedVelocity, selectInterceptors, interceptTarget, houndFlankSign, attackWithinArc, pounceContact } from './enemy-ai.js';
import { describeSurface } from './surface-response.js';
import { SPECIES, getAnatomy } from './infected-anatomy.js';
import { snapshotDamage, applyPartDamage, partMissing, limbMovementScale, limbAttackScale, damageGait, canUseCreatureSpecial, stanceHeight } from './infected-damage.js';
import { intersectInfected, recordGunWound, captureDetachedParts, sampleInfectedPose, HEAVE_TELL, POUNCE_TELL, POUNCE_TIME } from './infected-motion.js';
import { applyInfectedImpact, advanceInfectedImpact, chooseDeathFall, deathFallClear, impactMass, sweepImpactBody, recordBodyContact, disturbCorpse, corpseContactPoint, intersectCorpse } from './impact-physics.js';

export const WEAPONS = Object.freeze([
  Object.freeze({ id: 'pistol', name: 'M1911', subtitle: 'SERVICE PISTOL', magSize: 8, reserve: 64, maxReserve: 112, damage: 38, interval: 0.25, reload: 1.55, pellets: 1, spread: 0.014, aimSpread: 0.0025, range: 65, cost: 0, automatic: false }),
  Object.freeze({ id: 'smg', name: 'MP40', subtitle: 'SUBMACHINE GUN', magSize: 32, reserve: 192, maxReserve: 256, damage: 24, interval: 0.095, reload: 2.15, pellets: 1, spread: 0.026, aimSpread: 0.007, range: 55, cost: 900, automatic: true }),
  Object.freeze({ id: 'shotgun', name: 'M97', subtitle: 'TRENCH SHOTGUN', magSize: 6, reserve: 42, maxReserve: 60, damage: 22, interval: 0.82, reload: 2.6, pellets: 9, spread: 0.1, aimSpread: 0.055, range: 35, cost: 1400, automatic: false }),
]);

const NIGHT_VISION_KILLS = 6;
const CELL_SECONDS = 60;
const heldInVault=(sim,e)=>sim.vault.pulse>0&&e.z<VAULT.join&&sectorAt(e.x,e.z)===3;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;
const DEFAULT_WORLD = {
  bounds: { minX: -19, maxX: 19, minZ: -25, maxZ: 15 },
  obstacles: [], stations: [], playerStart: { x: 0, z: 8, yaw: 0 },
  spawnPoints: [{ x: -17, z: -22 }, { x: 17, z: -22 }, { x: -17, z: 10 }, { x: 17, z: 10 }],
};

function rayBox(origin, direction, box, maxDistance = Infinity) {
  let near = 0, far = maxDistance;
  for (const axis of ['x', 'y', 'z']) {
    const cap = axis.toUpperCase();
    const lo = box[`min${cap}`] ?? (axis === 'y' ? 0 : -Infinity);
    const hi = box[`max${cap}`] ?? (axis === 'y' ? 4 : Infinity);
    const d = direction[axis] || 0, o = origin[axis] || 0;
    if (Math.abs(d) < 1e-8) { if (o < lo || o > hi) return Infinity; continue; }
    let t1 = (lo - o) / d, t2 = (hi - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    near = Math.max(near, t1); far = Math.min(far, t2);
    if (near > far) return Infinity;
  }
  return near >= 0 && near <= maxDistance ? near : Infinity;
}

// Intersect a finite upright cylinder, including its end caps.
function cylinderHit(p, d, box, clearance, limit) {
  const cx = (box.minX + box.maxX) / 2, cz = (box.minZ + box.maxZ) / 2;
  const x = p.x - cx, z = p.z - cz, r = box.radius + clearance;
  const a = d.x * d.x + d.z * d.z, b = x * d.x + z * d.z, c = x*x + z*z - r*r;
  let enter = -Infinity, exit = Infinity, cap = false;
  if (a > 1e-12) {
    const disc = b*b - a*c;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    enter = (-b - root) / a; exit = (-b + root) / a;
  } else if (c > 0) return null;
  const lo = box.minY - clearance, hi = box.maxY + clearance;
  if (Math.abs(d.y) > 1e-9) {
    const t1 = (lo - p.y) / d.y, t2 = (hi - p.y) / d.y;
    if (Math.min(t1,t2) > enter) { enter = Math.min(t1,t2); cap = true; }
    exit = Math.min(exit, Math.max(t1,t2));
  } else if (p.y < lo || p.y > hi) return null;
  if (exit < Math.max(0, enter) || enter > limit) return null;
  const t = Math.max(0, enter);
  return { t, normal: cap ? { x:0, y:-Math.sign(d.y), z:0 } :
    { x:(x + d.x*t)/r, y:0, z:(z + d.z*t)/r } };
}

function localRay(p, d, box) {
  const cx = (box.minX + box.maxX)/2, cz = (box.minZ + box.maxZ)/2;
  const c = Math.cos(box.rotation), s = Math.sin(box.rotation);
  return [{ x:cx + c*(p.x-cx)-s*(p.z-cz), y:p.y, z:cz+s*(p.x-cx)+c*(p.z-cz) },
    { x:c*d.x-s*d.z, y:d.y, z:s*d.x+c*d.z }];
}

function surfaceRay(p, d, box, limit) {
  if (box.radius) return cylinderHit(p, d, box, 0, limit)?.t ?? Infinity;
  if (box.rotation) [p,d] = localRay(p,d,box);
  return rayBox(p, d, box, limit);
}

function waveSpecies(round, slot, roll, enemies) {
  if (round <= 1) {
    if (slot === 2) return 'crawler';
    return slot === 1 || slot === 6 || slot === 11 ? 'runner' : 'shambler';
  }
  const living = type => enemies.filter(e => !e.dead && e.type === type).length;
  if (round === 2 && slot === 2) return 'k9';
  if (round === 3 && slot === 1) return 'mutant';
  if (round <= 4 && slot % 6 === 5) return 'runner';
  if (round >= 4 && roll < .12 && living('brute') < 2) return 'brute';
  if (round >= 3 && roll >= .12 && roll < .23 && living('mutant') < 2) return 'mutant';
  if (roll >= .23 && roll < .35 && living('k9') < 3) return 'k9';
  if (roll >= .35 && roll < .49) return 'crawler';
  if ((round < 4 && roll < .12) || (roll >= .49 && roll < .66)) return 'runner';
  return 'shambler';
}

// Exact swept horizontal circle vs. rectangle. Unlike an expanded AABB, this
// permits travel around rounded corners while rejecting crossings of thin solids.
function footprintBlocked(a, b, box, radius) {
  if (Math.max(a.x, b.x) < box.minX - radius || Math.min(a.x, b.x) > box.maxX + radius ||
      Math.max(a.z, b.z) < box.minZ - radius || Math.min(a.z, b.z) > box.maxZ + radius) return false;
  const dx = b.x - a.x, dz = b.z - a.z, r2 = radius * radius - 1e-9;
  let near = 0, far = 1;
  for (const [p, d, lo, hi] of [[a.x, dx, box.minX, box.maxX], [a.z, dz, box.minZ, box.maxZ]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { near = 2; break; } continue; }
    const t1 = (lo - p) / d, t2 = (hi - p) / d;
    near = Math.max(near, Math.min(t1, t2)); far = Math.min(far, Math.max(t1, t2));
  }
  if (near <= far) return true;
  for (const p of [a, b]) {
    if ((p.x - clamp(p.x, box.minX, box.maxX)) ** 2 + (p.z - clamp(p.z, box.minZ, box.maxZ)) ** 2 < r2) return true;
  }
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-12) return false;
  for (const x of [box.minX, box.maxX]) for (const z of [box.minZ, box.maxZ]) {
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / lengthSq, 0, 1);
    if ((x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2 < r2) return true;
  }
  return false;
}

const NAV_STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const ENEMY_RADII = [0.32, 0.47];
const GRENADE_RADIUS = 0.12;
const COLLISION_CELL_SIZE = 4;

function* cellsIn(minX, maxX, minZ, maxZ) {
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite)) return;
  for (let x = Math.floor(minX / COLLISION_CELL_SIZE); x <= Math.floor(maxX / COLLISION_CELL_SIZE); x++)
    for (let z = Math.floor(minZ / COLLISION_CELL_SIZE); z <= Math.floor(maxZ / COLLISION_CELL_SIZE); z++) {
      const key = x + ',' + z;
      yield key;
    }
}

function indexBox(cells, box, pad = 0) {
  for (const key of cellsIn(box.minX - pad, box.maxX + pad, box.minZ - pad, box.maxZ + pad)) {
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(box);
  }
}

function* nearbyBoxes(cells, a, b, radius = 0) {
  const minX = Math.min(a.x, b.x) - radius, maxX = Math.max(a.x, b.x) + radius;
  const minZ = Math.min(a.z, b.z) - radius, maxZ = Math.max(a.z, b.z) + radius;
  const seen = Math.floor(minX / COLLISION_CELL_SIZE) === Math.floor(maxX / COLLISION_CELL_SIZE) &&
    Math.floor(minZ / COLLISION_CELL_SIZE) === Math.floor(maxZ / COLLISION_CELL_SIZE) ? null : new Set();
  for (const key of cellsIn(minX, maxX, minZ, maxZ))
    for (const box of cells.get(key) || []) {
      if (seen?.has(box)) continue;
      seen?.add(box);
      yield box;
    }
}

// Sweep the grenade's conservative box-shaped clearance envelope through
// static geometry. Return the entering face and normalized impact time.
function sweepBox(origin, delta, box, radius, detectOverlap = false) {
  if (box.rotation) [origin,delta] = localRay(origin,delta,box);
  let near = -Infinity, far = Infinity, axis = null, sign = 0;
  for (const key of ['x', 'y', 'z']) {
    const cap = key.toUpperCase(), d = delta[key], p = origin[key];
    const lo = (box['min' + cap] ?? 0) - radius, hi = (box['max' + cap] ?? 4) + radius;
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return null; continue; }
    const t1 = (lo - p) / d, t2 = (hi - p) / d, entry = Math.min(t1, t2);
    if (entry > near) { near = entry; axis = key; sign = d > 0 ? -1 : 1; }
    far = Math.min(far, Math.max(t1, t2));
    if (near > far) return null;
  }
  // Effects can originate on a hit face with their clearance already inside it.
  if (detectOverlap && near < 0 && far > 0) return { t:0, overlapping:true };
  if (!axis || near < -1e-8 || near > 1) return null;
  const t = Math.max(0, near);
  if (!box.rotation || axis === 'y') return { t, axis, sign };
  const c = Math.cos(box.rotation), s = Math.sin(box.rotation);
  return { t, normal: axis === 'x' ? { x:c*sign,y:0,z:-s*sign } : { x:s*sign,y:0,z:c*sign } };
}

// Fragment-only overlap recovery. The normal is outward and the depth is the
// shortest separation from the same conservative clearance envelope used by
// the sweep. In contrast to ordinary particle queries this is also useful
// when a rotating piece starts a tick already embedded.
function fragmentPenetration(p,box,radius){
  const loY=(box.minY??0)-radius,hiY=(box.maxY??4)+radius;
  if(p.y<=loY+1e-6||p.y>=hiY-1e-6)return null;
  const up=hiY-p.y,down=p.y-loY;
  let depth=Math.min(up,down),normal={x:0,y:up<down?1:-1,z:0};
  if(box.radius){
    const dx=p.x-(box.minX+box.maxX)*.5,dz=p.z-(box.minZ+box.maxZ)*.5;
    const r=box.radius+radius,d=Math.hypot(dx,dz),side=r-d;
    if(side<=1e-6)return null;
    if(side<depth){depth=side;normal=d>1e-7?{x:dx/d,y:0,z:dz/d}:{x:1,y:0,z:0};}
  }else{
    const local=box.rotation?localRay(p,{x:0,y:0,z:0},box)[0]:p;
    const loX=box.minX-radius,hiX=box.maxX+radius,loZ=box.minZ-radius,hiZ=box.maxZ+radius;
    if(local.x<=loX+1e-6||local.x>=hiX-1e-6||local.z<=loZ+1e-6||local.z>=hiZ-1e-6)return null;
    for(const [d,axis,sign] of [[local.x-loX,'x',-1],[hiX-local.x,'x',1],[local.z-loZ,'z',-1],[hiZ-local.z,'z',1]]){
      if(d<depth){depth=d;normal={x:0,y:0,z:0};normal[axis]=sign;}
    }
    if(box.rotation&&normal.y===0){
      const c=Math.cos(box.rotation),s=Math.sin(box.rotation);
      normal={x:c*normal.x+s*normal.z,y:0,z:-s*normal.x+c*normal.z};
    }
  }
  return {t:0,overlapping:true,depth,normal};
}
function baseFloor(box){
  return !box.rotation&&!box.radius&&(box.minY??0)<-.15&&(box.maxY??4)<=.045&&
    box.maxX-box.minX>3&&box.maxZ-box.minZ>3;
}

export class Simulation {
  constructor({ random = Math.random, onEvent = () => {}, world = DEFAULT_WORLD, directorEnabled = true, directorSeed = null, intelligenceEnabled = true, authoredEncounters = true } = {}) {
    this.random = random;
    this.directorEnabled = directorEnabled; this.directorSeed = directorSeed;this.intelligenceEnabled=intelligenceEnabled;this.authoredEncounters=authoredEncounters;
    this.onEvent = onEvent;
    this._serial = 0;
    this.setWorld(world);
    this.reset();
  }

  setWorld(world = {}) {
    const bounds = { ...DEFAULT_WORLD.bounds, ...(world.bounds || {}) };
    this.world = {
      bounds,
      shutters: world.shutters || [],
      floorRecesses: (world.floorRecesses || []).map(r => ({ ...r })),
      obstacles: (world.obstacles || []).map(o => ({ ...o })),
      // Decorative perimeter surfaces stop rays without changing walking bounds.
      shotObstacles: (world.shotObstacles || []).map(o => ({ ...o })),
      stations: (world.stations || []).map(s => ({ ...s })),
      spawnPoints: (world.spawnPoints?.length ? world.spawnPoints : DEFAULT_WORLD.spawnPoints).map(p => ({ ...p })),
      playerStart: { x: (bounds.minX + bounds.maxX) / 2, z: bounds.maxZ - 4, yaw: 0, ...(world.playerStart || {}) },
    };
    this.generators = this.world.stations.filter(s => s.type === 'generator' || s.type === 'power');
    this.closedDoors=[];
    this._indexCollision();
    this._buildNavigation();
    this.route=this.world.shutters.length?newRoute():null;
    this._syncDoors();
    this._tacticalRoutes?.clear(); this._roleTimer = 0;this._attackCursorId=null;
    this._noises?.splice(0); this._senseTime=0; this._noiseSerial=0; this._callGap=0;this._footstepDistance=0;
    for(const e of this.enemies||[]){
      delete e.awareness;delete e.aiRecoveryTarget;e.aiRecoveryTime=0;e.aiReplanDelay=0;
      if(e.action==='reinforce')this._interruptReinforce(e,'world');
      if(e.action==='signal'||e.action==='stalkhold'){e.action=null;e.actionTime=0;e.signalPoint=null;}
    }
    this._resetBarricades();
    if (this.player && this.phase === 'menu') this._placePlayer();
    return this;
  }

  _syncDoors(){
    if(!this.route)return;
    this.closedDoors=this.world.shutters.filter(d=>d.unlock>this.route.stage);
    this._indexCollision();
    // Build the expensive open graph just once. A shutter can only remove
    // edges at the threshold. Restore the original graph, then clip its
    // affected cells and swept edges, including diagonals at each jamb.
    for(const nav of this._navigation){
      nav.openGrid??=nav.grid.slice();
      nav.openLinks??=nav.links.slice();
      nav.grid.set(nav.openGrid);nav.links.set(nav.openLinks);
      for(const door of this.closedDoors){
        const pad=nav.radius+this._cellSize;
        const first=this._cell(door.minX-pad,door.minZ-pad);
        const last=this._cell(door.maxX+pad,door.maxZ+pad);
        const width=this._gridWidth;
        for(let row=Math.floor(first/width);row<=Math.floor(last/width);row++){
          for(let col=first%width;col<=last%width;col++){
            const i=row*width+col,p=this._cellCenter(i);
            if(!nav.grid[i])continue;
            if(!this._walkable(p.x,p.z,nav.radius))nav.grid[i]=0;
            for(let k=0;k<NAV_STEPS.length;k++){
              if(!(nav.links[i]&(1<<k)))continue;
              const [dx,dz]=NAV_STEPS[k],to=i+dx+dz*width;
              if(!nav.grid[i]||footprintBlocked(p,this._cellCenter(to),door,nav.radius)){
                nav.links[i]&=~(1<<k);nav.links[to]&=~(1<<(k^1));
              }
            }
          }
        }
      }
      nav.flow.fill(-1);nav.seeds.length=0;
    }
    this._flowCell=-1;this._flowTimer=0;
    this._tacticalRoutes?.clear();
  }

  _indexCollision() {
    const { obstacles, shotObstacles } = this.world;
    this.indexedObstacles = obstacles;
    this.indexedShotObstacles = shotObstacles;
    this.indexedObstacleCount = obstacles.length;
    this.indexedShotObstacleCount = shotObstacles.length;
    this.movementCells = new Map();
    for (const box of [...obstacles,...this.closedDoors]) indexBox(this.movementCells, box);
    this.surfaceCells = new Map();
    this.surfaceOrder = new Map();
    for (const box of [...obstacles, ...shotObstacles,...this.closedDoors]) {
      if (box.movementOnly) continue;
      const rotationPad = box.rotation ? Math.max(box.maxX-box.minX, box.maxZ-box.minZ)*Math.abs(Math.sin(box.rotation)) : 0;
      const radiusPad = box.radius ? Math.max(0, box.radius - Math.min(box.maxX-box.minX, box.maxZ-box.minZ) / 2) : 0;
      this.surfaceOrder.set(box, this.surfaceOrder.size);
      indexBox(this.surfaceCells, box, Math.max(rotationPad, radiusPad));
    }
  }

  _ensureCollisionIndex() {
    const { obstacles, shotObstacles } = this.world;
    if (obstacles !== this.indexedObstacles || obstacles.length !== this.indexedObstacleCount ||
        shotObstacles !== this.indexedShotObstacles || shotObstacles.length !== this.indexedShotObstacleCount) this._indexCollision();
  }

  _surfaceActive(box) {
    return !box.movementOnly && (box.barrierId == null ||
      this.barricades.some(b => b.id === box.barrierId && box.plankIndex < b.integrity));
  }

  _raycastWorld(origin, ray, range) {
    const size = COLLISION_CELL_SIZE;
    let x = Math.floor(origin.x / size), z = Math.floor(origin.z / size);
    const stepX = Math.sign(ray.x), stepZ = Math.sign(ray.z);
    const strideX = stepX ? size / Math.abs(ray.x) : Infinity;
    const strideZ = stepZ ? size / Math.abs(ray.z) : Infinity;
    let crossX = stepX ? ((x + Number(stepX > 0)) * size - origin.x) / ray.x : Infinity;
    let crossZ = stepZ ? ((z + Number(stepZ > 0)) * size - origin.z) / ray.z : Infinity;
    let nearest = range, obstacle = null;
    const seen = new Set();
    const visit = (ix, iz) => {
      for (const box of this.surfaceCells.get(ix + ',' + iz) || []) {
        if (seen.has(box)) continue;
        seen.add(box);
        if (!this._surfaceActive(box)) continue;
        const hit = surfaceRay(origin, ray, box, nearest);
        if (hit < nearest || (obstacle && hit === nearest && this.surfaceOrder.get(box) < this.surfaceOrder.get(obstacle))) {
          nearest = hit; obstacle = box;
        }
      }
    };
    visit(x, z);
    while (Math.min(crossX, crossZ) <= nearest) {
      if (crossX === crossZ) {
        // The exact corner may belong to a third cell on a mixed-sign ray.
        visit(x + Number(stepX > 0), z + Number(stepZ > 0));
        x += stepX; z += stepZ; crossX += strideX; crossZ += strideZ;
      } else if (crossX < crossZ) {
        x += stepX; crossX += strideX;
      } else {
        z += stepZ; crossZ += strideZ;
      }
      visit(x, z);
    }
    return { nearest, obstacle };
  }

  sweepEnvironment(p, d, radius, detectOverlap = false, fragment = false, cosmeticFloor = false) {
    this._ensureCollisionIndex();
    let first = null;
    const end = { x:p.x+d.x, z:p.z+d.z };
    // A rotated box expands along its local axes for the swept sphere.
    for (const box of nearbyBoxes(this.surfaceCells, p, end, radius * Math.SQRT2)) {
      if (p.y + Math.max(0,d.y) + radius < (box.minY ?? 0) ||
          p.y + Math.min(0,d.y) - radius > (box.maxY ?? 4) || !this._surfaceActive(box)) continue;
      // Broad tiled floor is handled by the fragment's actual oriented voxel
      // support, not by an oversized collision proxy; this also respects wells.
      if((fragment||cosmeticFloor)&&baseFloor(box))continue;
      const hit=(fragment?fragmentPenetration(p,box,radius):null) ||
        (box.radius ? cylinderHit(p,d,box,radius,1) : sweepBox(p,d,box,radius,detectOverlap));
      if(fragment&&hit&&!hit.overlapping&&hit.t<=1e-7){
        const n=hit.normal||{x:hit.axis==='x'?hit.sign:0,y:hit.axis==='y'?hit.sign:0,z:hit.axis==='z'?hit.sign:0};
        if(n.x*d.x+n.y*d.y+n.z*d.z>=-1e-8)continue;
      }
      if(hit&&(!first||hit.t<first.t||fragment&&hit.t===first.t&&(hit.depth||0)>(first.depth||0)))first={...hit,surface:box};
    }
    return first;
  }

  _resetBarricades() {
    this.barricades = this.world.stations.filter(s => ['repair', 'barricade'].includes(s.type)).map(s => ({ id: s.id, x: s.x, z: s.z, integrity: s.integrity ?? 3, maxIntegrity: s.maxIntegrity ?? 6, cooldown: 0 }));
  }

  _placePlayer() {
    const p = this.world.playerStart;
    const safe = this._closestOpen(p.x, p.z, 0.3);
    if (!safe) throw new Error('No walkable player start in world');
    this.player.x = safe.x; this.player.z = safe.z; this.player.yaw = p.yaw || 0;
  }

  reset() {
    if(this.route){
      const relock=this.route.stage!==0;
      this.route=newRoute();
      if(relock)this._syncDoors();
    }
    this.vault = { westCut:false, eastCut:false, playedRound:-1, pulse:0 };
    this.player = { x: 0, z: 8, y: 1.7, yaw: 0, pitch: 0, health: 100, maxHealth: 100, stamina: 100, points: 500, weaponIndex: 0, moving: false, sprinting: false };
    this._placePlayer();
    this.weapons = WEAPONS.map((w, i) => ({ ...w, owned: i === 0, ammo: w.magSize, reserve: w.reserve, upgraded: false }));
    this.enemies = []; this.projectiles = []; this.pickups = [];
    this._director=null;this._specials=null;this._runDirectorSeed=this.directorSeed;
    this.waveSlot = 0; this.walkerCount = 0; this.wardrobeOffset = null;
    this._ingress = [];
    this._playerVelocity = {x:0,z:0}; this._interceptors = new Set(); this._roleTimer = 0;
    this._tacticalRoutes = new Map(); this._attackStartGap = 0;this._attackCursorId=null;
    this._noises=[];this._senseTime=0;this._noiseSerial=0;this._footstepDistance=0;this._callGap=0;
    this.round = 0; this.kills = 0; this.headshots = 0; this.elapsed = 0;
    this.nightVisionOn = false;
    this._restoreCell();
    this.phase = 'menu'; this.paused = false; this.intermission = 0;
    this.remaining = 0; this.unspawned = 0; this.power = false; this.grenades = 2;
    this.shotCooldown = 0; this.reloadTimer = 0; this.reloadDuration = 0; this.reloadWeaponIndex = -1;
    this.meleeCooldown = 0; this.grenadeCooldown = 0; this.hurtTimer = 0; this.regenDelay = 0;
    this.spawnTimer = 0; this._flowTimer = 0; this._flowCell = -1; this._flowPosition = null;
    this.lastNotice = ''; this.noticeTimer = 0; this._dryTimer = 0;
    this.shotsFired = 0; this.shotsHit = 0; this._resetBarricades();
    return this;
  }

  get weapon() { return this.weapons[this.player.weaponIndex]; }
  get nightVisionUnlocked() { return this.kills >= NIGHT_VISION_KILLS; }
  get atCharger() {
    return this.power && this.generators.some(s => distance(s, this.player) <= 2.5 && this._lineOpen(this.player, s));
  }

  _restoreCell() {
    this.cellSeconds = CELL_SECONDS;
    this.cellRecovering = false;
  }

  _advanceCell(dt) {
    if (!this.nightVisionUnlocked) return;
    if (this.nightVisionOn) {
      this.cellSeconds = Math.max(0, this.cellSeconds - dt);
      if (this.cellSeconds < .000001) {
        this.cellSeconds = 0;
        this.nightVisionOn = false;
        this.cellRecovering = true;
        this._emit('nightvisionempty');
      }
    } else if (this.cellSeconds < CELL_SECONDS) {
      const chargeTime = this.atCharger ? 15 : 90;
      this.cellSeconds = Math.min(CELL_SECONDS, this.cellSeconds + dt * CELL_SECONDS / chargeTime);
      if (this.cellSeconds >= CELL_SECONDS * .10) this.cellRecovering = false;
    }
  }
  toggleNightVision() {
    if (!this.active) return false;
    if (!this.nightVisionUnlocked) {
      this._notice(`NIGHT VISION · ${this.kills}/${NIGHT_VISION_KILLS} ELIMINATIONS`);
      return false;
    }
    if (this.cellRecovering) {
      this._notice('CELL RECOVERING · 10% TO RESTART');
      return false;
    }
    this.nightVisionOn = !this.nightVisionOn;
    return true;
  }
  get active() { return !this.paused && (this.phase === 'wave' || this.phase === 'intermission'); }

  start() {
    this.reset();
    this.phase = 'intermission'; this.intermission = 3;
    this._emit('start');
    return this;
  }

  pause(value = true) { this.paused = Boolean(value); return this.paused; }

  _emit(type, detail = {}) {
    if(this.round>=PERCEPTION_ROUND&&this.phase==='wave'){
      if(type==='shoot')this._recordNoise(detail.origin||this.player,detail.weapon||'pistol');
      else if(type==='explosion')this._recordNoise(detail,'explosion');
      else if(type==='melee')this._recordNoise(this.player,'melee');
      else if(type==='repair')this._recordNoise(detail,'repair');
      else if(type==='infectedcall'||type==='routedisturbance')this._recordNoise(detail,'call',detail.enemyId);
    }
    this.onEvent({ ...detail, type });
  }

  _recordNoise(source,kind,emitter=null){
    if(!Number.isFinite(source?.x)||!Number.isFinite(source?.z)||!NOISE_RADIUS[kind])return;
    this._noises.push({x:source.x,z:source.z,radius:NOISE_RADIUS[kind],kind,emitter,id:++this._noiseSerial,time:this._senseTime});
    if(this._noises.length>NOISE_LIMIT)this._noises.shift();
  }
  _notice(message, quiet=false) { this.lastNotice = message; this.noticeTimer = 3; this._emit('notice', { message, quiet }); return { ok: false, message }; }

  update(delta, input = {}) {
    if (!this.active || !Number.isFinite(delta) || delta <= 0) return;
    let remaining = Math.min(delta, 0.25);
    while (remaining > 0.000001 && this.active) {
      const dt = Math.min(remaining, 0.04);
      this._step(dt, input); remaining -= dt;
    }
  }

  _step(dt, input) {
    this.elapsed += dt;
    advanceRoute(this,dt);
    this._advanceCell(dt);
    this.shotCooldown = Math.max(0, this.shotCooldown - dt);
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.grenadeCooldown = Math.max(0, this.grenadeCooldown - dt);
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this._dryTimer = Math.max(0, this._dryTimer - dt);
    this.regenDelay = Math.max(0, this.regenDelay - dt);
    this.vault.pulse = Math.max(0, this.vault.pulse - dt);
    this.noticeTimer = Math.max(0, this.noticeTimer - dt);
    if (!this.noticeTimer) this.lastNotice = '';
    for (const barrier of this.barricades) barrier.cooldown = Math.max(0, barrier.cooldown - dt);

    if (Number.isFinite(input.yaw)) this.player.yaw = input.yaw;
    if (Number.isFinite(input.pitch)) this.player.pitch = clamp(input.pitch, -1.48, 1.48);
    const forward = clamp(finite(input.forward), -1, 1), strafe = clamp(finite(input.strafe), -1, 1);
    const magnitude = Math.hypot(forward, strafe);
    this.player.moving = magnitude > 0.01;
    this.player.sprinting = !!input.sprint && forward > 0 && magnitude > 0 && this.player.stamina > 1 && !input.aim && !this.reloadTimer;
    const speed = this.player.sprinting ? 6.3 : input.aim ? 2.4 : 3.9;
    const oldPlayerX = this.player.x, oldPlayerZ = this.player.z;
    if (magnitude) {
      const scale = speed * dt / Math.max(1, magnitude), yaw = this.player.yaw;
      this._move(this.player, (-Math.sin(yaw) * forward + Math.cos(yaw) * strafe) * scale, (-Math.cos(yaw) * forward - Math.sin(yaw) * strafe) * scale, 0.3);
    }
    this._playerVelocity = updateObservedVelocity(this._playerVelocity, this.player.x-oldPlayerX, this.player.z-oldPlayerZ, dt);
    if(this.round>=PERCEPTION_ROUND&&this.phase==='wave'){
      this._footstepDistance+=Math.hypot(this.player.x-oldPlayerX,this.player.z-oldPlayerZ);
      if(this._footstepDistance>=(this.player.sprinting?1.6:1.2)){
        this._footstepDistance=0;this._recordNoise(this.player,this.player.sprinting?'sprint':input.aim?'aim':'walk');
      }
    }
    this.player.stamina = clamp(this.player.stamina + (this.player.sprinting ? -24 : 18) * dt, 0, 100);
    if (!this.regenDelay) this.player.health = Math.min(this.player.maxHealth, this.player.health + 9 * dt);

    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      if (!this.reloadTimer) {
        const weapon = this.weapons[this.reloadWeaponIndex];
        const count = Math.min(weapon.magSize - weapon.ammo, weapon.reserve);
        weapon.ammo += count; weapon.reserve -= count;
        this._emit('reloaded', { weapon: weapon.id, ammo: weapon.ammo, reserve: weapon.reserve });
        this.reloadWeaponIndex = -1;
      }
    }

    if (this.phase === 'intermission') {
      this.intermission = Math.max(0, this.intermission - dt);
      if (!this.intermission) this._nextWave();
    }
    if (this.phase === 'wave') {
      const aliveCount = this.enemies.reduce((n, e) => n + (!e.dead ? 1 : 0), 0);
      const director=this._director;
      if(director)director.tick(dt,()=>encounterPressure(this.player,this.enemies,this.regenDelay,
        e=>heldInVault(this,e),e=>!this._lineOpen(e,this.player,.05)));
      if(director instanceof AuthoredWaveDirector){
        const schedule=director.advance(this.waveSlot,this.spawnTimer,dt,aliveCount);
        this.spawnTimer=schedule.timer;
        if(this.unspawned>0&&schedule.warning)this._emit('hordewarning',{round:this.round,horde:director.view(this.waveSlot,this.spawnTimer,aliveCount),reason:schedule.warning});
      }else this.spawnTimer-=dt;
      if (this.unspawned > 0 && aliveCount < ALIVE_CAP && this.spawnTimer <= 0 && (!director||director.ready(dt))) {
        if (!this._spawnEnemy(true)) {
          // Never count a rejected spawn as a defeated enemy. Retry without a tight loop.
          this.spawnTimer = director?director.reject():0.5;
        }
      }
    }
    this._updateEnemies(dt);
    if (this.phase === 'gameover') return;
    this._updateGrenades(dt);
    if (this.phase === 'gameover') return;
    this._updatePickups(dt);
    this._syncRemaining();
    if (this.phase === 'wave' && this.remaining === 0) this._clearWave();
  }

  _syncRemaining() {
    this.remaining=this.unspawned+this.enemies.filter(e=>!e.dead).length;
  }

  _nextWave() {
    this.round++;
    this.waveSlot = 0;
    this._interceptors.clear(); this._roleTimer = 0;
    this._tacticalRoutes.clear(); this._attackStartGap = 0;this._attackCursorId=null;
    this._noises.length=0;this._footstepDistance=0;this._callGap=0;
    this._ingress.length = 0;
    this.phase = 'wave'; this.unspawned = waveBudget(this.round);
    this.remaining = this.unspawned; this.spawnTimer = 0.6;
    const authored=this.directorEnabled&&this.authoredEncounters&&this.round>=AUTHORED_DIRECTOR_ROUND;
    if(authored&&this._runDirectorSeed==null)this._runDirectorSeed=(this.random()*4294967296)>>>0;
    this._director=authored?new AuthoredWaveDirector(this.round,this.unspawned,this._runDirectorSeed??0):
      this.directorEnabled&&this.round>=DIRECTOR_ROUND?new WaveDirector(this.round,this.unspawned,this._runDirectorSeed??0):null;
    this._specials=authored?new HordeTactics():null;
    if(authored)this.spawnTimer=FIRST_DELAY;
    this._emit('wave', { round: this.round, count: this.remaining, ...(this._director?{encounter:this._director.profile.label}: {}),
      ...(authored?{horde:this._director.plan.encounter}:{}) });
  }

  _clearWave() {
    this.phase = 'intermission'; this.intermission = 12;
    const reward = 100 + this.round * 50;
    this.player.points += reward; this.grenades = Math.min(4, this.grenades + 2);
    this._emit('roundclear', { round: this.round, reward });
  }

  _spawnEnemy(scheduled=false) {
    const spawnRoll = this.random(), roll = this.random();
    const milestone=this._director instanceof AuthoredWaveDirector&&this._director.plan.encounter.id==='containment';
    let elite=this.intelligenceEnabled&&this._director?eliteForSlot(this.round,this.waveSlot,this.enemies,this._director.consecutiveFailures):null;
    // One Warden type per wave: the authored brute replaces the local-report
    // mutant on containment milestones; preserve Stalker slots otherwise.
    if(milestone&&elite?.variant==='warden')elite=null;
    const type = elite?.type||(this._director?this._director.nextType(this.enemies,this.waveSlot):waveSpecies(this.round, this.waveSlot, roll, this.enemies));
    const profile = SPECIES[type], radius = profile.radius;
    // Resolve collision clearance before measuring spawn distance, using the actual enemy radius.
    // Keep distant archive arrivals from diluting the early bunker waves.
    const area=sectorAt(this.player.x,this.player.z);
    const focused=alarmSector(this.route)===area;
    const origins=this.world.spawnPoints.filter(p=>!this.route||sectorAt(p.x,p.z)<=this.route.stage);
    const nearby=origins.filter(p=>{
      if(focused)return sectorAt(p.x,p.z)===area;
      if(p.district||area>=4)return !!p.district&&Math.abs(p.z-this.player.z)<31;
      return area===3?(p.vault||Math.abs(p.z-this.player.z)<32):!p.vault;
    });
    // Spawn connectivity must use the current player position, even if they
    // moved within one grid cell since the last throttled pursuit refresh.
    this._ensureFlow(true);
    const available = p => distance(p, this.player) >= radius + 0.3 + 0.13 &&
      !this.enemies.some(e => !e.dead && distance(e, p) < e.radius + radius + 0.13) &&
      (this._pathOpen(p, this.player, radius) || this._attackApproach(p, radius, profile.reach) ||
        this._flowTarget({ ...p, radius }) !== null);
    const candidates = spawnPoints => {
      const anchors = spawnPoints.map(p => this._closestOpen(p.x, p.z, radius)).filter(Boolean);
      const clearAnchors = anchors.filter(available);
      // Prefer authored anchors, then local positions around them. Never stack
      // new enemies on occupied points or teleport through a wall to an offset.
      let points = clearAnchors.filter(p => distance(p, this.player) > 5);
      if (!points.length) {
        const offsets = [];
        for (const anchor of anchors) for (const ring of [0.85, 1.7]) for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4;
          const p = { x: anchor.x + Math.cos(angle) * ring, z: anchor.z + Math.sin(angle) * ring };
          if (this._pathOpen(anchor, p, radius) && available(p)) offsets.push(p);
        }
        points = offsets.filter(p => distance(p, this.player) > 5);
        if (!points.length) points = [...clearAnchors, ...offsets];
      }
      return points;
    };
    // Regional preference is not a connectivity constraint. If the preferred
    // anchors and their offsets are exhausted, try the other authored anchors.
    let points = candidates(nearby.length ? nearby : origins);
    if (!points.length && nearby.length && nearby.length < origins.length)
      points = candidates(origins);
    // Late directed encounters prefer a legal non-close arrival elsewhere
    // over a cramped regional fallback. If none exists, retain the warned
    // fallback instead of losing the wave slot.
    if(this._director&&points.length&&!points.some(p=>distance(p,this.player)>5)&&nearby.length<origins.length){
      const alternate=candidates(origins).filter(p=>distance(p,this.player)>5);
      if(alternate.length)points=alternate;
    }
    if (!points.length) return null;
    if(this._director instanceof AuthoredWaveDirector&&points.every(p=>distance(p,this.player)<=5)){
      const farthest=Math.max(...points.map(p=>distance(p,this.player)));
      points=points.filter(p=>distance(p,this.player)>=farthest-.25);
    }
    // The concealment cone is horizontal; looking up or down must not turn
    // a forward arrival into an instantaneous offscreen spawn.
    const facing = { x: -Math.sin(this.player.yaw), z: -Math.cos(this.player.yaw) };
    const concealed = points.filter(p => {
      const dx = p.x-this.player.x, dz = p.z-this.player.z;
      return dx*facing.x + dz*facing.z < 0.3*Math.hypot(dx,dz) ||
        !this._blastClear(this.player, { ...p, y:profile.height*.82 });
    });
    if (concealed.length) points = concealed;
    const routeDistance=p=>{
      if(this._pathOpen(p,this.player,radius))return distance(p,this.player);
      const nav=this._navigation[radius>.32?1:0],value=nav.flow[this._cell(p.x,p.z)];
      return value>=0?Math.max(distance(p,this.player),value*this._cellSize):distance(p,this.player)*1.5;
    };
    // A pair comes round cover into view before a flanker closes in.
    // Never force this staging at the expense of concealment or travel time.
    if(this.round<AUTHORED_DIRECTOR_ROUND && this.waveSlot%3!==2 && concealed.length){
      const approach=points.filter(p=>{
        const d=distance(p,this.player);
        return d>5 && d<17 && (p.x-this.player.x)*facing.x+(p.z-this.player.z)*facing.z>.56*d &&
          routeDistance(p)<18;
      });
      if(approach.length)points=approach;
    }
    const safe = this._director ? this._director.selectSpawn(points,this.player,spawnRoll,routeDistance)
      : rankIngress(points,this.player,spawnRoll,routeDistance,this._ingress,profile.speed>2?13:9);
    if(!this._director){
      this._ingress.push({x:safe.x,z:safe.z});
      if(this._ingress.length>3)this._ingress.shift();
    }
    const maxHealth = Math.round(profile.health * (1 + Math.min(20, this.round - 1) * 0.12));
    const id = ++this._serial, appearanceSeed = (this.random()*4294967296)^Math.imul(id,0x9e3779b1);
    this._runDirectorSeed??=appearanceSeed>>>0;
    const enemy = { id, type, x:safe.x, z:safe.z, y:0, yaw:Math.atan2(this.player.x-safe.x,this.player.z-safe.z),
      health:maxHealth, maxHealth, speed:profile.speed*(1+Math.min(15,this.round-1)*.035), radius, height:profile.height,
      appearanceSeed, phase:this.random()*Math.PI*2, poseTime:this.elapsed, stride:0, motion:0,
      attackTimer:.6+this.random()*.4, attackPose:0, action:null, actionTime:0, specialCooldown:0,
      hitFlash:0, impactTime:0, stagger:0, dead:false, deathTime:0, deathAge:0, wounds:[], woundVersion:0 };
    if(elite){enemy.variant=elite.variant;enemy.aiPersonality=elite.variant==='stalker'?'stalker':'caller';enemy.eliteCooldown=0;}
    if (type==='shambler') {
      this.wardrobeOffset ??= appearanceSeed>>>0;
      enemy.occupation=(this.wardrobeOffset+this.walkerCount*5)%6;
      enemy.decay=((this.wardrobeOffset>>>8)+this.walkerCount)%4;
      this.walkerCount++;
    }
    if(milestone){this._director.horde.assignWarden(this.waveSlot,enemy);if(enemy.warden)enemy.variant='warden';}
    this.waveSlot++;
    const closeArrival=this.phase==='wave'&&distance(safe,this.player)<=5;
    enemy.arrival = this.phase === 'wave' && (!concealed.length ||closeArrival) ? 0.65 : 0;
    enemy.y = enemy.arrival ? -enemy.height-.2 : 0;
    if(closeArrival&&type==='k9')enemy.specialCooldown=1.4;
    this.enemies.push(enemy);
    if(scheduled){
      this.unspawned--;this._syncRemaining();
      if(this._director) this.spawnTimer=this._director.accept(enemy,this.enemies,this.player,
        e=>!(heldInVault(this,e))&&this._lineOpen(e,this.player,.05));
      else if(this.round<AUTHORED_DIRECTOR_ROUND)
        this.spawnTimer=this.waveSlot%6===0 ? FIRST_DELAY : .58-.04*this.round;
      else this.spawnTimer=Math.max(.28,1.15-this.round*.055);
    }
    this._emit('spawn', { enemy, id: enemy.id, x: enemy.x, z: enemy.z,closeArrival });
    return enemy;
  }

  _moveImpact(enemy,dx,dz) {
    const oldX=enemy.x,oldZ=enemy.z, state=enemy.impactPhysics;
    const origin={x:oldX,z:oldZ};
    this._move(enemy,dx,dz,enemy.radius || .32);
    // A falling body's full projected silhouette cannot slide into cover.
    if(enemy.dead && !deathFallClear(enemy,enemy.deathFall,(a,b,r)=>this._pathOpen(a,b,r))){
      enemy.x=oldX;enemy.z=oldZ;
    }
    const delta={x:enemy.x-oldX,z:enemy.z-oldZ};
    if(!state)return;
    const speed=Math.hypot(state.vx,state.vz);
    // Transfer only a bounded portion of strong impact momentum. Resolve at
    // most one swept body contact per moving actor and never push through cover.
    let nearest=null;
    if(speed>1.15 && Math.hypot(delta.x,delta.z)>.0001){
      for(const other of this.enemies){
        if(other===enemy||other.dead||other.arrival>0||other.listening||other.action&&other.action!=='recover')continue;
        const combined=(enemy.radius||.32)+(other.radius||.32);
        if(distance(origin,other)>combined+Math.hypot(delta.x,delta.z))continue;
        const hit=sweepImpactBody(origin,delta,other,combined);
        if(hit&&!this._lineOpen(origin,other,.02))continue;
        if(hit&&(!nearest||hit.t<nearest.t||hit.t===nearest.t&&other.id<nearest.other.id))nearest={...hit,other};
      }
    }
    if(nearest){
      const {normal,other}=nearest;
      const t=Math.max(0,nearest.t-.002);
      enemy.x=oldX+delta.x*t;enemy.z=oldZ+delta.z*t;
      if(!this._walkable(enemy.x,enemy.z,enemy.radius||.32) ||
          enemy.dead&&!deathFallClear(enemy,enemy.deathFall,(a,b,r)=>this._pathOpen(a,b,r))){
        enemy.x=oldX;enemy.z=oldZ;
      }
      const into=Math.max(0,-state.vx*normal.x-state.vz*normal.z);
      const direction={x:-normal.x,y:0,z:-normal.z};
      const impulse=Math.min(3.2,into*impactMass(enemy)*.38);
      if(impulse>.24 && recordBodyContact(enemy,normal,into,'body')){
        // Deferred so a chain cannot propagate recursively in the same tick.
        const queued={other,direction,impulse};
        if(this._impactTransfers)this._impactTransfers.push(queued);
        else this._transferBodyImpact(queued);
        this._emit('bodycontact',{id:enemy.id,enemyId:enemy.id,kind:'body',speed:into,
          x:(enemy.x+other.x)*.5,y:Math.min(stanceHeight(enemy),stanceHeight(other))*.55,z:(enemy.z+other.z)*.5,normal});
      }
      return {normal};
    }
    const missedX=dx-delta.x,missedZ=dz-delta.z;
    if(Math.hypot(missedX,missedZ)>.0001){
      const len=Math.hypot(missedX,missedZ),normal={x:-missedX/len,z:-missedZ/len};
      const into=Math.max(0,-state.vx*normal.x-state.vz*normal.z);
      if(recordBodyContact(enemy,normal,into,'wall')){
        const radius=enemy.radius||.32;
        this._emit('bodycontact',{id:enemy.id,enemyId:enemy.id,kind:'wall',speed:into,
          x:enemy.x-normal.x*radius,y:enemy.dead?.35:stanceHeight(enemy)*.55,z:enemy.z-normal.z*radius,normal});
      }
      return {normal};
    }
  }

  _transferBodyImpact({other,direction,impulse}){
    if(other.dead||other.arrival>0||other.listening||other.action&&other.action!=='recover')return;
    const state=applyInfectedImpact(other,1,{source:'body',direction,bodyImpulse:impulse});
    if(!state)return;
    other.stagger=Math.max(other.stagger||0,Math.min(.22,.04+state.force*.045));
    // A transferred shove cannot immediately transmit again at the same contact.
    state.contactCooldown=Math.max(state.contactCooldown||0,.12);
  }

  _updateEnemies(dt) {
    this._impactTransfers=[];
    this._flowTimer = Math.max(0, this._flowTimer - dt);
    if (this.enemies.some(enemy => !enemy.dead)) this._ensureFlow();
    const advancedAI = this.round >= ADVANCED_AI_ROUND;
    const tacticalAI = this.round >= TACTICAL_ROUND;
    const sensoryAI = this.round >= PERCEPTION_ROUND;
    const intelligent=this.intelligenceEnabled&&this.round>=INTELLIGENCE_ROUND;
    if(sensoryAI)this._updatePerception(dt);
    // Score special requests against one snapshot; execution below still
    // revalidates geometry, facing, injury, cooldowns and attack budgets.
    const specials=this._specials;
    if(specials){
      specials.tick(dt);
      for(const e of this.enemies)if(!e.dead)e.listening=heldInVault(this,e);
    }
    const selection=specials?.selectSpecial(this.enemies,e=>this._specialOpportunity(e,dt));
    const claim=(e,kind)=>!specials||specials.claimSpecial(e,kind,this.enemies,selection);
    this._attackStartGap = Math.max(0,this._attackStartGap-dt);
    if (advancedAI) {
      this._roleTimer -= dt;
      if (this._roleTimer <= 0) {
        this._roleTimer = .4;
        this._interceptors = selectInterceptors(this.enemies, this.player,
          e => !(heldInVault(this,e))&&(!sensoryAI||this._isTracking(e)));
        if(tacticalAI)this._refreshTacticalRoutes();
      }
    }
    // Start after the last successful attacker, so low array indices cannot
    // repeatedly consume every available attack slot in a dense horde.
    const count=this.enemies.length;
    const first=tacticalAI&&this._attackCursorId!=null?(this.enemies.findIndex(e=>e.id===this._attackCursorId)+1)%Math.max(1,count):0;
    // A selected special gets the first opportunity to commit; the rest
    // retain rotating melee priority. Otherwise an earlier swipe can
    // repeatedly consume the attack-start gap before the selected creature.
    const chosen=selection?.winner;
    for(let i=chosen?-1:0;i<count;i++){
      const enemy=i===-1?chosen:this.enemies[(first+i)%count];
      if(i>=0&&enemy===chosen)continue;
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      if (enemy.dead) {
        enemy.deathAge+=dt;
        if(enemy.shattered)continue;
        const state=enemy.impactPhysics, before=state?.landing?.sequence||0;
        advanceInfectedImpact(enemy,dt,(dx,dz)=>this._moveImpact(enemy,dx,dz),enemy.deathAge<.85||(state?.slideTime||0)>0);
        if((state?.landing?.sequence||0)>before){
          const point=corpseContactPoint(enemy);
          this._emit('bodycontact',{id:enemy.id,enemyId:enemy.id,kind:'floor',speed:state.landing.speed,x:point.x,y:.08,z:point.z,normal:{x:0,y:1,z:0}});
        }
        continue;
      }
      // Hold the stride weight as well as its clock so a raised leg stays raised.
      enemy.listening = heldInVault(this,enemy);
      if (enemy.listening) {if(enemy.action==='reinforce')this._interruptReinforce(enemy,'vault');continue;}
      if(intelligent)enemy.eliteCooldown=Math.max(0,(enemy.eliteCooldown||0)-dt);
      enemy.poseTime = (enemy.poseTime || 0)+dt;
      if(tacticalAI){
        enemy.aiRecoveryTime=Math.max(0,(enemy.aiRecoveryTime||0)-dt);
        enemy.aiReplanDelay=Math.max(0,(enemy.aiReplanDelay||0)-dt);
      }
      enemy.impactTime = Math.max(0,(enemy.impactTime || 0)-dt);
      enemy.specialCooldown = Math.max(0,(enemy.specialCooldown || 0)-dt);
      const settling=Math.exp(-dt*12);
      enemy.motion = (enemy.motion || 0)*settling;
      enemy.turnLean = (enemy.turnLean||0)*settling;
      if(enemy.lostParts){
        enemy.damagePoseBlend=Math.min(1,(enemy.damagePoseBlend??1)+dt*4.5);
        if(enemy.damagePoseBlend===1){enemy.damagePoseFrom=null;enemy.damageHeightFrom=undefined;}
      }
      if (enemy.arrival > 0) {
        enemy.arrival = Math.max(0, enemy.arrival-dt);
        enemy.y = -(enemy.height+.2)*enemy.arrival/.65;
        continue;
      }
      // A committed attack retains its authored heading unless a hit explicitly interrupts it.
      advanceInfectedImpact(enemy,dt,(dx,dz)=>this._moveImpact(enemy,dx,dz),!enemy.action || enemy.action==='recover');
      enemy.attackTimer -= dt; enemy.stagger = Math.max(0, enemy.stagger - dt);
      if(enemy.attackPose>0&&enemy.attackPose<=dt)enemy.strikeIndex=(enemy.strikeIndex||0)+1;
      enemy.attackPose = Math.max(0, (enemy.attackPose || 0) - dt);
      enemy.attackPrep=0;
      const toPlayer = distance(enemy, this.player);
      const profile = SPECIES[enemy.type] || SPECIES.shambler;
      const damageModel=enemy.lostParts?getAnatomy(enemy):null;
      const gait=damageModel?damageGait(damageModel,enemy):null;
      const crawl=gait?.mode==='crawl'&&enemy.type!=='crawler';
      const reach=crawl?Math.min(profile.reach,1.08):profile.reach;
      if (enemy.action) {
        if(sensoryAI&&enemy.awareness)enemy.awareness.pace=0;
        if(tacticalAI)enemy.aiStall=0;
        this._advanceCreatureAttack(enemy, dt);
        if (this.phase === 'gameover') break;
        continue;
      }
      // A hit stagger interrupts new ordinary actions, not an already
      // committed creature attack (which has its own targeted interrupts).
      if (enemy.stagger > 0) { if(tacticalAI)enemy.aiStall=0;if(sensoryAI&&enemy.awareness)enemy.awareness.pace=0;continue; }
      const sense=enemy.awareness;
      const sees=!sensoryAI||this._isTracking(enemy);
      const rally=sensoryAI&&sense?.state==='rally';
      const closeContact=toPlayer<reach&&this._lineOpen(enemy,this.player,.05);
      let turned=false,facingReady=true;
      const face=angle=>{
        const delta=Math.sin(angle-(enemy.yaw||0));
        enemy.turnLean+=Math.max(-1,Math.min(1,delta*2.5))*(1-settling);
        enemy.yaw=turnToward(enemy.yaw||0,angle,personalityProfile(enemy).turn*dt);
        turned=true;return Math.cos(angle-enemy.yaw)>.86;
      };
      if(!sensoryAI)enemy.yaw=Math.atan2(this.player.x-enemy.x,this.player.z-enemy.z);
      else if(closeContact||(sees&&enemy.type==='k9'&&!enemy.specialCooldown&&toPlayer>=2.05&&toPlayer<=4.30&&
        (!damageModel||canUseCreatureSpecial(damageModel,enemy))&&this._pathOpen(enemy,this.player,enemy.radius)))
        facingReady=face(Math.atan2(this.player.x-enemy.x,this.player.z-enemy.z));
      // Waiting crawlers are released by contact, a fresh stimulus or timeout.
      if(sensoryAI&&sense?.state==='ambush'&&!closeContact){
        if(sense.lastKnown)face(Math.atan2(sense.lastKnown.x-enemy.x,sense.lastKnown.z-enemy.z));
        sense.pace=0;enemy.aiStall=0;continue;
      }
      const barrier = enemy.type!=='k9' && (!sensoryAI||sees||rally||sense?.state==='investigate') && this.barricades.find(b => b.integrity > 0 && distance(enemy, b) < 2.1 &&
        (sensoryAI&&!sees&&!rally?!sense.lastKnown||distance(sense.lastKnown,b)>2.8:distance(this.player, b)>2.8) && this._lineOpen(enemy, b, 0.05));
      if (barrier) {
        if(tacticalAI)enemy.aiStall=0;
        const barrierYaw=Math.atan2(barrier.x-enemy.x,barrier.z-enemy.z);
        if(sensoryAI){sense.pace=0;if(!face(barrierYaw))continue;}else enemy.yaw=barrierYaw;
        enemy.attackPrep=Math.max(0,1-enemy.attackTimer/.36);
        if (enemy.attackTimer <= 0) {
          this._breakBarricade(barrier,'enemy',enemy);
          enemy.attackTimer = enemy.type === 'brute' ? 0.65 : 1.2; enemy.attackPose = 0.38;
        }
        continue;
      }
      if(enemy.warden&&selection?.winner===enemy&&selection.kind==='reinforce'&&this._specialOpportunity(enemy)?.kind==='reinforce'&&claim(enemy,'reinforce')){
        enemy.action='reinforce';enemy.actionTime=enemy.actionDuration=WARDEN_SIGNAL_TIME;
        this._director.horde.beginSignal(this.waveSlot);if(sense)sense.pace=0;
        this._emit('wardensignal',{enemyId:enemy.id,x:enemy.x,z:enemy.z});continue;
      }
      if(intelligent&&sees&&!closeContact&&!enemy.lostParts&&enemy.variant==='warden'&&!enemy.warden&&!enemy.eliteCooldown&&
        !this.enemies.some(e=>!e.dead&&e.action==='signal')&&this._signalRecipients(enemy).length&&claim(enemy,'signal')){
        enemy.action='signal';enemy.actionTime=SIGNAL_TELL;enemy.actionDuration=SIGNAL_TELL;
        enemy.signalPoint={x:this.player.x,z:this.player.z};enemy.eliteCooldown=10;
        sense.pace=0;this._emit('elitetell',{enemyId:enemy.id,creature:enemy.type,variant:enemy.variant,x:enemy.x,z:enemy.z});continue;
      }
      if(intelligent&&sees&&!closeContact&&enemy.type==='runner'&&!enemy.lameSide&&!enemy.lostParts&&enemy.attackTimer<=0){
        const forecast=anticipateSwipe(enemy,reach,MELEE_WINDUP.runner,(a,b,r)=>this._pathOpen(a,b,r));
        if(forecast){
          const heading=Math.atan2(forecast.x-enemy.x,forecast.z-enemy.z);
          if(!turned)face(heading);
          if(Math.cos(heading-enemy.yaw)>.96&&this._canStartTacticalAttack()){
            this._attackStartGap=.18;this._attackCursorId=enemy.id;enemy.action='swipe';
            enemy.actionTime=enemy.actionDuration=MELEE_WINDUP.runner;sense.pace=0;
            this._emit('meleetell',{enemyId:enemy.id,creature:enemy.type,anticipated:true,x:enemy.x,z:enemy.z});continue;
          }
        }
      }
      // In the opening rounds attacks connect on arrival. Start the pose
      // on the approach without pausing pursuit or changing damage timing.
      if(!advancedAI&&enemy.type!=='mutant'&&toPlayer<reach+enemy.speed*.65){
        const remaining=Math.max(0,enemy.attackTimer,(toPlayer-reach)/Math.max(.1,enemy.speed));
        if(remaining<MELEE_WINDUP[enemy.type]&&(closeContact||this._lineOpen(enemy,this.player,.05)))
          enemy.attackPrep=1-remaining/MELEE_WINDUP[enemy.type];
      }
      const pounceReady=(!sensoryAI||Math.cos(Math.atan2(this.player.x-enemy.x,this.player.z-enemy.z)-enemy.yaw)>.985);
      if (enemy.type==='k9' && sees && facingReady && pounceReady && (!damageModel||canUseCreatureSpecial(damageModel,enemy)) && !enemy.specialCooldown && !enemy.stagger && toPlayer>=2.05 && toPlayer<=(advancedAI?4.30:4.65) &&
          this._pathOpen(enemy,this.player,enemy.radius) &&
          (!advancedAI || !this.enemies.some(other => other !== enemy && !other.dead &&
            other.type === 'k9' && (other.action === 'coil' || other.action === 'bound') &&
            (!sensoryAI||!(heldInVault(this,other))))) &&
          (!tacticalAI || this._canStartTacticalAttack()) && claim(enemy,'coil')) {
        if(tacticalAI){this._attackStartGap=.18;this._attackCursorId=enemy.id;}
        enemy.action='coil'; enemy.actionTime=POUNCE_TELL;
        enemy.boundSpeed=Math.min(9,(toPlayer-.54)/POUNCE_TIME);
        this._emit('creaturetell',{enemyId:enemy.id,creature:'k9',x:enemy.x,z:enemy.z});
        continue;
      }
      if (closeContact) {
        if(sensoryAI&&sense){sense.pace=0;sense.state='track';sense.lastKnown={x:this.player.x,z:this.player.z};sense.goal={...sense.lastKnown};sense.blind=0;sense.everDetected=true;}
        if(tacticalAI)enemy.aiStall=0;
        if (facingReady && enemy.attackTimer <= 0 && (!tacticalAI || this._canStartTacticalAttack())) {
          if(tacticalAI){this._attackStartGap=.18;this._attackCursorId=enemy.id;}
          if(enemy.type==='mutant' && (!damageModel||canUseCreatureSpecial(damageModel,enemy)) && claim(enemy,'heave')) {
            if(!enemy.stagger) {
              enemy.action='heave';enemy.actionTime=HEAVE_TELL;
              this._emit('creaturetell',{enemyId:enemy.id,creature:'mutant',x:enemy.x,z:enemy.z});
            }
            continue;
          }
          if (advancedAI) {
            enemy.action = 'swipe'; enemy.actionTime = MELEE_WINDUP[enemy.type] ?? MELEE_WINDUP.shambler;
            enemy.actionDuration = enemy.actionTime;
            this._emit('meleetell', {enemyId:enemy.id, creature:enemy.type, x:enemy.x, z:enemy.z});
            continue;
          }
          enemy.attackTimer = profile.interval; enemy.attackPose = .38;
          this._emit('attack', { id: enemy.id, creature:enemy.type, x: enemy.x, z: enemy.z });
          this._hurt(Math.ceil(profile.damage*(damageModel?limbAttackScale(damageModel,enemy):1)*(crawl?.78:1)), enemy);
          if (this.phase === 'gameover') break;
        }
        continue;
      }
      const informed=!sensoryAI||sees||rally;
      const direct=informed&&this._pathOpen(enemy,this.player,enemy.radius);
      let target=informed?(direct?this.player:this._attackApproach(enemy,enemy.radius,reach)||this._flowTarget(enemy)):
        this._investigationTarget(enemy);
      if (advancedAI && sees && enemy.type === 'runner' && this._interceptors.has(enemy.id) && !enemy.lameSide && !crawl &&
          (!tacticalAI || (!enemy.aiReplanDelay&&!enemy.lostParts))) {
        target = interceptTarget(enemy, this.player, sensoryAI?sense.observedVelocity:this._playerVelocity, (a,b,r) => this._pathOpen(a,b,r)) || target;
      }
      // The hound circles across open ground before lining up its committed jump.
      if (direct && sees && enemy.type==='k9' && toPlayer>4.6 && toPlayer<10.5) {
        const side=advancedAI?houndFlankSign(this.enemies,enemy):(enemy.id%2?1:-1);
        const arc=side*Math.min(2.1,toPlayer*.30)/toPlayer;
        const flank={x:this.player.x+(this.player.z-enemy.z)*arc,z:this.player.z-(this.player.x-enemy.x)*arc};
        if(this._pathOpen(enemy,flank,enemy.radius)) target=flank;
      }
      if(tacticalAI){
        const route=this._tacticalRoutes.get(enemy.id);
        if(intelligent&&route&&['cutoff','conceal'].includes(route.role)){
          if(!commitmentValid(route,enemy,this._senseTime,sees)){this._tacticalRoutes.delete(enemy.id);}
          else if(route.role==='conceal'&&sees&&!this._lineOpen(enemy,route.goal,.05)){this._tacticalRoutes.delete(enemy.id);}
          else if(distance(enemy,route.goal)<.4){
            if(route.role==='conceal'){
              this._tacticalRoutes.delete(enemy.id);enemy.action='stalkhold';enemy.actionTime=enemy.actionDuration=.75;
              enemy.eliteCooldown=7;sense.pace=0;enemy.aiStall=0;continue;
            }
            const known=sees?this.player:route.origin;
            if(!turned)face(Math.atan2(known.x-enemy.x,known.z-enemy.z));
            sense.pace=0;enemy.aiStall=0;continue;
          }else{
            const waypoint=routeWaypoint(route,enemy,(a,b,r)=>this._pathOpen(a,b,r));
            if(waypoint)target=waypoint;else this._tacticalRoutes.delete(enemy.id);
          }
        }else if(route&&route.role!=='investigate'&&sees&&distance(route.player,this.player)<2&&!enemy.aiReplanDelay&&!enemy.lostParts&&!enemy.lameSide){
          const waypoint=routeWaypoint(route,enemy,(a,b,r)=>this._pathOpen(a,b,r));
          if(waypoint)target=waypoint;else this._tacticalRoutes.delete(enemy.id);
        }
        if((!sensoryAI||informed||sense?.state==='investigate'||sense?.state==='search')&&enemy.aiRecoveryTime>0&&enemy.aiRecoveryTarget&&distance(enemy,enemy.aiRecoveryTarget)>.16&&
          this._pathOpen(enemy,enemy.aiRecoveryTarget,enemy.radius))target=enemy.aiRecoveryTarget;
      }
      if(!target){
        if(tacticalAI)enemy.aiStall=0;
        if(sensoryAI&&sense){sense.pace=0;if(!turned)face(enemy.yaw+((enemy.id%2)?1:-1)*dt*1.6);}
        continue;
      }
      let dx = target.x - enemy.x, dz = target.z - enemy.z;
      const length = Math.hypot(dx, dz);
      let pace=1,moveX=0,moveZ=0;
      if (length > 0.01) {
        dx /= length; dz /= length;
        const heading=Math.atan2(dx,dz);
        if(sensoryAI){
          if(!turned)face(heading);
          const alignment=Math.cos(heading-enemy.yaw);
          // Turn before translating; never slide backward at pursuit speed.
          pace=movementPace(enemy,dt,alignment>.94)*(alignment>.94?alignment:0);
          moveX=Math.sin(enemy.yaw);moveZ=Math.cos(enemy.yaw);
        }else {enemy.yaw=heading;moveX=dx;moveZ=dz;}
      } else {dx=0;dz=0;if(sensoryAI)movementPace(enemy,dt,false);}
      let separationX = 0, separationZ = 0;
      for (const other of this.enemies) {
        if (other === enemy || other.dead) continue;
        const ox = enemy.x - other.x, oz = enemy.z - other.z, d = Math.hypot(ox, oz);
        const desired = enemy.radius + other.radius + 0.13;
        if (d > 0.001 && d < desired) { separationX += ox / d * (desired - d) * 1.4; separationZ += oz / d * (desired - d) * 1.4; }
        else if (d <= 0.001) {
          // Stable opposite impulses also separate legacy/external exact overlaps.
          const sign = enemy.id < other.id ? -1 : 1;
          separationX += sign * desired * 1.4;
        }
      }
      const pull = enemy.type==='crawler'||crawl ? .82+.44*Math.sin(enemy.stride*2+enemy.phase) : 1;
      if(this.route?.purge>0&&enemy.x>-8&&enemy.x<2&&Math.abs(enemy.z+52)<1.23)pace*=.36;
      const step = Math.min(length, enemy.speed * (enemy.lameSide && !crawl ? .64 : 1) * (damageModel?limbMovementScale(damageModel,enemy):1) * pull * pace * dt);
      // Keep crowd steering bounded so it cannot overpower pursuit.
      const separationLength = Math.hypot(separationX, separationZ);
      const scale = separationLength > enemy.speed * 0.55 ? enemy.speed * 0.55 / separationLength : 1;
      const oldX=enemy.x, oldZ=enemy.z;
      // If a slight turn offset would collide with cover, follow the exact
      // legal steering vector only once nearly aligned, otherwise turn in place.
      if(sensoryAI&&step>0&&!this._pathOpen(enemy,{x:enemy.x+moveX*step,z:enemy.z+moveZ*step},enemy.radius)){
        if(Math.cos(Math.atan2(dx,dz)-enemy.yaw)>.99){moveX=dx;moveZ=dz;}else {moveX=0;moveZ=0;}
      }
      this._move(enemy, moveX * step + separationX * scale * dt, moveZ * step + separationZ * scale * dt, enemy.radius);
      const travelled=Math.hypot(enemy.x-oldX,enemy.z-oldZ);
      if(tacticalAI){
        const progress=(enemy.x-oldX)*dx+(enemy.z-oldZ)*dz;
        enemy.aiStall=step>.002&&Math.hypot(moveX,moveZ)>.5&&progress<step*.2&&!enemy.aiRecoveryTime?(enemy.aiStall||0)+dt:0;
        if(enemy.aiStall>=.60){
          this._tacticalRoutes.delete(enemy.id);enemy.aiStall=0;enemy.aiReplanDelay=1.2;
          enemy.aiRecoveryTarget=sidestepTarget(enemy,target,(a,b,r)=>this._pathOpen(a,b,r),p=>
            this.enemies.some(other=>other!==enemy&&!other.dead&&distance(p,other)<enemy.radius+other.radius+.08));
          enemy.aiRecoveryTime=enemy.aiRecoveryTarget ? .65 : 0;
        }
      }
      enemy.stride=(enemy.stride||0)+travelled*(enemy.type==='crawler'||crawl?5.5:enemy.type==='k9'?5.9:4.2);
      enemy.motion+=Math.min(1,travelled/Math.max(.0001,dt*.75))*(1-settling);
    }
    if(this.phase!=='gameover')for(const transfer of this._impactTransfers)this._transferBodyImpact(transfer);
    this._impactTransfers=null;
    this.enemies = this.enemies.filter(e => !e.dead || e.deathAge < 3.2);
  }

  _visionClear(enemy,player){
    const eye={x:enemy.x,y:Math.max(.35,stanceHeight(enemy)*.85),z:enemy.z};
    return this._blastClear(eye,{x:player.x,y:1.2,z:player.z});
  }

  _isTracking(enemy){
    // A low obstacle can block movement while leaving a valid sight ray.
    // Recheck range and cone as well as sight before using live coordinates.
    return enemy.awareness?.state==='track'&&canSeePlayer(enemy,this.player,this.power,(a,b)=>this._visionClear(a,b));
  }

  _updatePerception(dt){
    this._senseTime+=dt;this._callGap=Math.max(0,this._callGap-dt);
    while(this._noises.length&&this._senseTime-this._noises[0].time>NOISE_LIFE)this._noises.shift();
    const cleanup=this.unspawned===0&&this.enemies.filter(e=>!e.dead).length<=2;
    const intelligent=this.intelligenceEnabled&&this.round>=INTELLIGENCE_ROUND;
    for(const e of this.enemies){
      if(e.dead||e.arrival>0)continue;
      if(heldInVault(this,e)){if(intelligent)e.aiWasFrozen=true;continue;}
      if(intelligent&&e.aiWasFrozen){
        e.aiWasFrozen=false;this._tacticalRoutes.delete(e.id);
        // A signal already begun before the Vault pulse describes an old
        // encounter, not a fresh observation. Do not deliver it on thaw.
        if(e.action==='signal'){e.action='recover';e.actionTime=.35;e.signalPoint=null;e.eliteCooldown=8;}
        if(e.awareness){e.awareness.lastSeen=null;e.awareness.observedVelocity={x:0,z:0};e.awareness.observations=[];e.awareness.scan=0;}
      }
      const oldState=e.awareness?.state;
      const acquired=advanceAwareness(e,dt,{player:this.player,powered:this.power,now:this._senseTime,noises:this._noises,
        visionClear:(a,b)=>this._visionClear(a,b),hearingClear:(a,b)=>this._lineOpen(a,b,.04),
        pathOpen:(a,b,r)=>this._pathOpen(a,b,r),cleanup,intelligence:intelligent,
        coverNearby:a=>[[1,0],[-1,0],[0,1],[0,-1]].some(([x,z])=>!this._pathOpen(a,{x:a.x+x*.9,z:a.z+z*.9},a.radius))});
      if(oldState&&oldState!==e.awareness.state){e.aiRecoveryTarget=null;e.aiRecoveryTime=0;e.aiStall=0;}
      // A mutant's call is a real sound source, not a broadcast of the
      // player's position. Hearing another call never triggers a call chain.
      if(acquired&&!e.action&&!e.stagger&&!e.lostParts&&e.type==='mutant'&&e.variant!=='warden'&&e.aiPersonality==='caller'&&!e.awareness.callCooldown&&!this._callGap){
        e.awareness.callCooldown=9;e.awareness.callPose=.65;this._callGap=2.5;
        this._emit('infectedcall',{enemyId:e.id,creature:e.type,x:e.x,z:e.z});
      }
    }
  }

  _specialOpportunity(enemy,dt=0){
    if(enemy.dead||enemy.action||enemy.arrival>0||(enemy.stagger||0)>dt||enemy.listening)return null;
    if(!enemy.warden&&enemy.type!=='k9'&&enemy.type!=='mutant')return null;
    const d=distance(enemy,this.player),profile=SPECIES[enemy.type];if(!profile)return null;
    const model=enemy.lostParts?getAnatomy(enemy):null,gait=model?damageGait(model,enemy):null;
    const reach=gait?.mode==='crawl'&&enemy.type!=='crawler'?Math.min(profile.reach,1.08):profile.reach;
    const visible=this.round<PERCEPTION_ROUND?this._lineOpen(enemy,this.player,.05):this._isTracking(enemy);
    if(!visible)return null;
    if(enemy.type!=='k9'&&this.barricades.some(b=>b.integrity>0&&distance(enemy,b)<2.1&&distance(this.player,b)>2.8&&this._lineOpen(enemy,b,.05)))return null;
    if(enemy.warden&&d>=reach+.3&&d<=WARDEN_RANGE&&(!model||(!partMissing(model,enemy,'head')&&
      (!partMissing(model,enemy,'leftForearm')||!partMissing(model,enemy,'rightForearm'))&&gait?.mode!=='crawl'))&&
      this._lineOpen(enemy,this.player,.05)&&this._director?.horde?.canSignal(this.waveSlot,this.spawnTimer,this.enemies.filter(e=>!e.dead).length))
      return {kind:'reinforce',utility:2+clamp((4.5-this.spawnTimer)/1.7,0,1)};
    if(enemy.variant==='warden'&&!enemy.warden&&this.intelligenceEnabled&&this.round>=INTELLIGENCE_ROUND&&
      !enemy.lostParts&&!(enemy.eliteCooldown>dt)&&d>=reach&&this._signalRecipients(enemy).length)return {kind:'signal',utility:2};
    if(this.round>=PERCEPTION_ROUND&&Math.cos(Math.atan2(this.player.x-enemy.x,this.player.z-enemy.z)-enemy.yaw)<(enemy.type==='k9'?.96:.80))return null;
    if(enemy.type==='k9'&&(!model||canUseCreatureSpecial(model,enemy))&&(enemy.specialCooldown||0)<=dt&&d>=2.05&&d<=4.30&&
      this._pathOpen(enemy,this.player,enemy.radius))return {kind:'coil',utility:1+clamp(1-Math.abs(d-3.1)/1.55,0,1)*.6};
    if(enemy.type==='mutant'&&(!model||canUseCreatureSpecial(model,enemy))&&enemy.attackTimer<=dt&&d<reach&&this._lineOpen(enemy,this.player,.05))
      return {kind:'heave',utility:1+clamp(1-d/reach,0,1)*.6};
    return null;
  }

  _interruptReinforce(enemy,reason){
    if(enemy.action!=='reinforce'||!this._director?.horde?.cancelSignal())return false;
    enemy.action='recover';enemy.actionTime=.64;enemy.attackTimer=1.15;
    this._emit('wardenjam',{enemyId:enemy.id,x:enemy.x,z:enemy.z,reason});return true;
  }

  _signalRecipients(enemy){
    return signalRecipients(enemy,this.enemies,(a,b)=>!(heldInVault(this,a))&&
      (this._lineOpen(a,b,.05)||distance(a,b)<5),this.unspawned===0&&this.enemies.filter(e=>!e.dead).length<=2);
  }

  aiSnapshot(){
    return {round:this.round,intelligence:this.intelligenceEnabled&&this.round>=INTELLIGENCE_ROUND,
      routes:[...this._tacticalRoutes].map(([id,r])=>({id,role:r.role,goal:{...r.goal},expires:r.expires??null})),
      enemies:this.enemies.filter(e=>!e.dead).map(e=>({id:e.id,type:e.type,variant:e.variant??null,state:e.awareness?.state??null,
        observations:e.awareness?.observations?.length||0,action:e.action??null}))};
  }

  _investigationTarget(enemy){
    const s=enemy.awareness,goal=s?.goal;
    if(!goal||s.state==='ambush'||s.state==='listen')return null;
    if(this._pathOpen(enemy,goal,enemy.radius))return goal;
    const route=this._tacticalRoutes.get(enemy.id);
    if(route?.role==='investigate'&&distance(route.stimulus,goal)<.3&&!enemy.aiReplanDelay){
      const target=routeWaypoint(route,enemy,(a,b,r)=>this._pathOpen(a,b,r));
      if(target)return target;
      this._tacticalRoutes.delete(enemy.id);
    }
    return null;
  }

  _canStartTacticalAttack(){
    if(this._attackStartGap>0)return false;
    // Limit new simultaneous tells, not damage. Existing commitments are never
    // cancelled just to make room. Vault-frozen or distant threats do not
    // reserve the general attack-start budget in another room.
    let committed=0;
    for(const e of this.enemies){
      if(e.dead||e.arrival>0||(heldInVault(this,e))||distance(e,this.player)>8)continue;
      if(e.action==='swipe'||e.action==='heave'||e.action==='coil'||e.action==='bound')committed++;
    }
    return committed<2;
  }

  _planTacticalRoute(enemy,goal){
    const nav=this._navigation[enemy.radius>.32?1:0];
    return planGridRoute({from:enemy,goal,radius:enemy.radius,grid:nav.grid,links:nav.links,
      width:this._gridWidth,height:this._gridHeight,cell:(x,z)=>this._cell(x,z),center:i=>this._cellCenter(i),
      steps:NAV_STEPS,pathOpen:(a,b,r)=>this._pathOpen(a,b,r)});
  }

  _refreshTacticalRoutes(){
    const prior=this._tacticalRoutes;this._tacticalRoutes=new Map();
    const player={x:this.player.x,z:this.player.z},reserved=[];
    const sensoryAI=this.round>=PERCEPTION_ROUND;
    let attempted=0;
    const intelligent=this.intelligenceEnabled&&this.round>=INTELLIGENCE_ROUND;
    let cutoffs=0;
    if(intelligent){
      const legal=(a,b,r)=>this._pathOpen(a,b,r);
      const live=this.enemies.filter(e=>!e.dead&&!e.arrival&&!e.action&&!e.stagger&&!e.lameSide&&!e.lostParts&&!e.aiReplanDelay&&
        !(heldInVault(this,e)));
      for(const e of live){
        const route=prior.get(e.id);
        if(!route||!['cutoff','conceal'].includes(route.role)||!commitmentValid(route,e,this._senseTime,this._isTracking(e))||
          reserved.some(p=>distance(p,route.goal)<1.35)||this._tacticalRoutes.size>=MAX_CUTOFFS||
          (distance(e,route.goal)>=.4&&!routeWaypoint(route,e,legal)))continue;
        this._tacticalRoutes.set(e.id,route);reserved.push(route.goal);if(route.role==='cutoff')cutoffs++;
      }
      const runners=live.filter(e=>e.type==='runner'&&this._isTracking(e)&&!this._tacticalRoutes.has(e.id))
        .sort((a,b)=>Number(b.variant==='stalker')-Number(a.variant==='stalker')||distance(a,player)-distance(b,player)||a.id-b.id).slice(0,6);
      for(const e of runners){
        if(this._tacticalRoutes.size>=MAX_CUTOFFS||attempted>=2)break;
        const trait=personalityProfile(e);
        const forecast=cutoffForecast(e,SPECIES.runner.reach,trait.turn,legal,reserved,trait.pace);
        if(forecast){
          attempted++;const points=this._planTacticalRoute(e,forecast.goal);
          if(points&&routeLength(e,points)<=e.speed*forecast.pace*Math.max(0,forecast.horizon+.25-forecast.rotation*.7)+SPECIES.runner.reach*.45){
            const r={role:'cutoff',...forecast,points,cursor:0,player:{...forecast.origin},expires:this._senseTime+Math.min(2.8,forecast.horizon+1),sampleClock:e.awareness.lastSeenClock};
            this._tacticalRoutes.set(e.id,r);reserved.push(r.goal);cutoffs++;continue;
          }
        }
        if(e.variant==='stalker'&&!e.eliteCooldown&&this._tacticalRoutes.size<MAX_CUTOFFS){
          const goal=concealGoal(e,e.awareness.lastSeen,legal,(a,b)=>!this._lineOpen(a,b,.05),reserved);
          if(goal){this._tacticalRoutes.set(e.id,{role:'conceal',goal,origin:{...e.awareness.lastSeen},points:[goal],cursor:0,expires:this._senseTime+2.4});reserved.push(goal);e.eliteCooldown=6;}
        }
      }
    }
    if(sensoryAI){
      // Share the same four-search budget with tactical flanking. Preserve
      // successful investigation routes and rotate failed requests fairly.
      const investigators=this.enemies.filter(e=>!e.dead&&!e.arrival&&!e.action&&!e.stagger&&!e.aiReplanDelay&&
        !(heldInVault(this,e))&&e.awareness?.goal&&
        !this._tacticalRoutes.has(e.id)&&['track','investigate','search'].includes(e.awareness.state)&&
        !this._pathOpen(e,e.awareness.goal,e.radius)&&
        !this._isTracking(e))
        .sort((a,b)=>a.id-b.id);
      // First preserve active valid investigations; a new low-ID request must
      // not evict a moving investigator and waste its already-computed route.
      for(const e of investigators){
        e.awareness.planAge+=.4;
        const old=prior.get(e.id),goal=e.awareness.goal;
        if(this._tacticalRoutes.size<2&&old?.role==='investigate'&&distance(old.stimulus,goal)<.3&&
          routeWaypoint(old,e,(a,b,r)=>this._pathOpen(a,b,r))){this._tacticalRoutes.set(e.id,old);e.awareness.planAge=0;}
      }
      investigators.sort((a,b)=>b.awareness.planAge-a.awareness.planAge||a.id-b.id);
      for(const e of investigators){
        const goal=e.awareness.goal;
        if(this._tacticalRoutes.size>=2)break;
        if(this._tacticalRoutes.has(e.id)||e.awareness.planWait>0||attempted>=2)continue;
        attempted++;e.awareness.planWait=1.2;e.awareness.planAge=0;
        let destination=goal;
        if(!this._walkable(goal.x,goal.z,e.radius)){
          destination=null;
          for(let i=0;i<8;i++){const a=i*Math.PI/4,p={x:goal.x+Math.cos(a),z:goal.z+Math.sin(a)};
            if(this._walkable(p.x,p.z,e.radius)&&this._lineOpen(p,goal,.05)){destination=p;break;}}
        }
        if(!destination)continue;
        const points=this._planTacticalRoute(e,destination);
        if(points)this._tacticalRoutes.set(e.id,{role:'investigate',stimulus:{...goal},goal:destination,points,cursor:0,player});
      }
    }
    const eligible=e=>!e.dead&&!e.arrival&&!e.action&&!e.stagger&&!e.lameSide&&!e.lostParts&&!e.aiReplanDelay&&
      !(heldInVault(this,e))&&distance(e,player)>2.8&&distance(e,player)<12&&
      (!sensoryAI||(this._isTracking(e)&&!this._tacticalRoutes.has(e.id)));
    const candidates=this.enemies.filter(eligible).sort((a,b)=>a.id-b.id);
    const keep=(enemy,role,forecast)=>{
      const old=prior.get(enemy.id);
      if(!old||old.role!==role||distance(old.player,player)>=1.2||
        (role==='intercept'&&(!forecast||distance(old.goal,forecast)>1.2))||
        reserved.some(p=>distance(p,old.goal)<1.35)||this._tacticalRoutes.size>=MAX_TACTICAL_ROUTES||
        !routeWaypoint(old,enemy,(a,b,r)=>this._pathOpen(a,b,r)))return false;
      reserved.push(old.goal);this._tacticalRoutes.set(enemy.id,old);return true;
    };
    const assign=(enemy,goal,role)=>{
      if(!goal||attempted>=MAX_TACTICAL_ROUTES||this._tacticalRoutes.size>=MAX_TACTICAL_ROUTES||reserved.some(p=>distance(p,goal)<1.35))return false;
      attempted++;
      const points=this._planTacticalRoute(enemy,goal);
      if(!points)return false;
      reserved.push(goal);this._tacticalRoutes.set(enemy.id,{role,goal,points,cursor:0,player});return true;
    };
    for(const enemy of candidates){
      if(!this._interceptors.has(enemy.id)||this._tacticalRoutes.has(enemy.id))continue;
      if(intelligent&&cutoffs>=MAX_CUTOFFS)continue;
      const forecast=interceptTarget(enemy,player,sensoryAI?enemy.awareness.observedVelocity:this._playerVelocity,(a,b,r)=>this._pathOpen(a,b,r),false);
      if(!keep(enemy,'intercept',forecast))assign(enemy,forecast,'intercept');
    }
    // Leave most of the horde on relentless ordinary pursuit. Only a small
    // detachment spreads around cover, and every detour has a cost bound.
    if(candidates.length<3)return;
    let flankers=0;
    const flankOrder=sensoryAI?[...candidates].sort((a,b)=>
      Number(['stalker','ambusher'].includes(b.aiPersonality))-Number(['stalker','ambusher'].includes(a.aiPersonality))||a.id-b.id):candidates;
    for(const enemy of flankOrder){
      if(attempted>=MAX_TACTICAL_ROUTES||flankers>=2)break;
      if(this._interceptors.has(enemy.id)||!['runner','crawler','shambler'].includes(enemy.type))continue;
      if(keep(enemy,'flank')){flankers++;continue;}
      const goal=flankGoal(enemy,player,flankers%2?-1:1,reserved,p=>
        this._walkable(p.x,p.z,enemy.radius)&&this._lineOpen(player,p,.05));
      if(assign(enemy,goal,'flank'))flankers++;
    }
  }

  _advanceCreatureAttack(enemy, dt) {
    const action=enemy.action, stepTime=Math.min(dt,enemy.actionTime);
    if(action==='reinforce'){
      const visible=distance(enemy,this.player)<=WARDEN_RANGE&&this._lineOpen(enemy,this.player,.05),count=this.enemies.filter(e=>!e.dead).length;
      if(!this._director?.horde?.signalValid(this.waveSlot,this.spawnTimer,count,visible)){this._interruptReinforce(enemy,visible?'schedule':'sight');return;}
      enemy.actionTime=Math.max(0,enemy.actionTime-dt);
      if(!enemy.actionTime){
        const result=this._director.horde.finishSignal(this.waveSlot,this.spawnTimer,count,visible);
        enemy.action='recover';enemy.actionTime=.64;enemy.attackTimer=1.15;this.spawnTimer=result.timer;
        this._emit(result.rallied?'wardenrally':'wardenjam',{enemyId:enemy.id,x:enemy.x,z:enemy.z});
      }
      return;
    }
    enemy.actionTime=Math.max(0,enemy.actionTime-dt);
    if(action==='signal'){
      if(!enemy.actionTime){
        const report=enemy.signalPoint;enemy.signalPoint=null;enemy.action='recover';enemy.actionTime=.35;
        let delivered=0;for(const e of this._signalRecipients(enemy))if(receiveSignal(e,report)){this._tacticalRoutes.delete(e.id);delivered++;}
        this._emit('elitecall',{enemyId:enemy.id,creature:enemy.type,variant:enemy.variant,x:enemy.x,z:enemy.z,delivered});
      }
    }else if(action==='stalkhold'){
      if(!enemy.actionTime||distance(enemy,this.player)<1.25&&this._lineOpen(enemy,this.player,.05)){
        enemy.action=null;enemy.actionTime=0;this._emit('elitecall',{enemyId:enemy.id,creature:enemy.type,variant:enemy.variant,x:enemy.x,z:enemy.z,delivered:0});
      }
    }else if(action==='coil' && !enemy.actionTime) {
      enemy.action='bound'; enemy.actionTime=POUNCE_TIME;
      this._emit('creaturelunge', { enemyId: enemy.id, creature: 'k9', x: enemy.x, z: enemy.z });
    } else if(action==='bound') {
      const step=enemy.boundSpeed*stepTime, dx=Math.sin(enemy.yaw), dz=Math.cos(enemy.yaw);
      const next={x:enemy.x+dx*step,z:enemy.z+dz*step};
      const from={x:enemy.x,z:enemy.z};
      const clear=this._pathOpen(enemy,next,enemy.radius);
      if(clear) this._move(enemy,dx*step,dz*step,enemy.radius);
      const contact=this.round>=ADVANCED_AI_ROUND?pounceContact(from,enemy,this.player,enemy.yaw):enemy;
      const touch=contact&&distance(contact,this.player)<.94&&this._lineOpen(contact,this.player,.06);
      if(touch || !clear || !enemy.actionTime) {
        enemy.action='recover';enemy.actionTime=.64;enemy.specialCooldown=3.6;
        if(touch) {
          enemy.attackPose=.38;enemy.attackTimer=1.0;
          this._emit('attack',{id:enemy.id,creature:'k9',x:enemy.x,z:enemy.z,pounce:true});
          this._hurt(20,enemy);
        }
      }
    } else if(action==='heave' && !enemy.actionTime) {
      const x=this.player.x-enemy.x,z=this.player.z-enemy.z,d=Math.hypot(x,z);
      enemy.attackPose=.38;enemy.attackTimer=SPECIES.mutant.interval;enemy.action=null;
      this._emit('attack',{id:enemy.id,creature:'mutant',x:enemy.x,z:enemy.z});
      if(d<SPECIES.mutant.reach+.10 && (d<.05 || (x*Math.sin(enemy.yaw)+z*Math.cos(enemy.yaw))/d>.57) && this._lineOpen(enemy,this.player,.06))
        this._hurt(enemy.weakArm===1?21:SPECIES.mutant.damage,enemy);
    } else if(action==='swipe' && !enemy.actionTime) {
      const profile = SPECIES[enemy.type] || SPECIES.shambler;
      const damageModel = enemy.lostParts ? getAnatomy(enemy) : null;
      const crawl = damageModel && damageGait(damageModel,enemy).mode==='crawl' && enemy.type!=='crawler';
      const reach = crawl ? Math.min(profile.reach,1.08) : profile.reach;
      enemy.action='recover'; enemy.actionTime=MELEE_RECOVERY;
      enemy.attackTimer=profile.interval; enemy.attackPose=.38;
      this._emit('attack', {id:enemy.id,creature:enemy.type,x:enemy.x,z:enemy.z});
      if (attackWithinArc(enemy,this.player,reach) && this._lineOpen(enemy,this.player,.05))
        this._hurt(Math.ceil(profile.damage*(damageModel?limbAttackScale(damageModel,enemy):1)*(crawl?.78:1)),enemy);
    } else if(action==='recover' && !enemy.actionTime) enemy.action=null;
  }

  _hurt(amount, source) {
    if (this.hurtTimer || this.phase === 'gameover') return false;
    this.player.health = Math.max(0, this.player.health - amount);
    this.hurtTimer = 0.65; this.regenDelay = 5;
    this._emit('damage', { amount, health: this.player.health, x: source?.x ?? this.player.x, z: source?.z ?? this.player.z });
    if (this.player.health <= 0) {
      this.phase = 'gameover'; this.reloadTimer = 0;
      // The fatal tick exits before ordinary end-of-step accounting.
      this._syncRemaining();
      this._emit('gameover', { round: this.round, kills: this.kills, headshots: this.headshots, elapsed: this.elapsed, points: this.player.points });
    }
    return true;
  }

  shoot({ origin, direction, aiming = false } = {}) {
    if (!this.active || this.reloadTimer > 0 || this.shotCooldown > 0) return false;
    const weapon = this.weapon;
    if (weapon.ammo <= 0) {
      if (!this._dryTimer) { this._emit('dryfire'); this._dryTimer = 0.3; }
      return false;
    }
    origin = origin || { x: this.player.x, y: this.player.y, z: this.player.z };
    direction = this._normal(direction || this._lookDirection());
    if (!direction) return false;
    this._ensureCollisionIndex();
    weapon.ammo--; this.shotCooldown = weapon.interval; this.shotsFired++;
    const spread = aiming ? weapon.aimSpread : weapon.spread;
    const traces = [], shotCache = new Map(); let shotConnected = false;
    for (let pellet = 0; pellet < weapon.pellets; pellet++) {
      const ray = this._spread(direction, spread);
      const worldHit = this._raycastWorld(origin, ray, weapon.range);
      let nearest = worldHit.nearest, hitEnemy = null, contact = null;
      for (const enemy of this.enemies) {
        if (enemy.dead) continue;
        const hit = intersectInfected(enemy,origin,ray,nearest,shotCache);
        if (hit) { nearest=hit.distance; hitEnemy=enemy; contact=hit; }
      }
      let corpse=null;
      if(!hitEnemy){
        for(const enemy of this.enemies){
          if(!enemy.dead)continue;
          const hit=intersectCorpse(enemy,origin,ray,nearest);
          if(hit){nearest=hit.distance;corpse=enemy;}
        }
      }
      const headshot = contact?.region === 'head';
      const position = { x: origin.x + ray.x * nearest, y: origin.y + ray.y * nearest, z: origin.z + ray.z * nearest };
      if (hitEnemy) {
        shotConnected = true;
        const falloff = weapon.id === 'shotgun' ? clamp(1 - nearest / 55, 0.35, 1) : 1;
        const locationScale=headshot?2.65:contact.region.endsWith('Leg')?.80:contact.region.endsWith('Arm')?.88:1;
        this._damageEnemy(hitEnemy, weapon.damage * (weapon.upgraded ? 1.85 : 1) * locationScale * falloff, { headshot, position, direction: ray, source: weapon.id, contact });
      }else if(corpse){
        const state=disturbCorpse(corpse,weapon.damage*(weapon.upgraded?1.85:1)*.6,ray,1,weapon.id);
        if(state)this._emit('corpseimpact',{id:corpse.id,enemyId:corpse.id,position,direction:ray,source:weapon.id,impactForce:state.force});
      }
      const surface=!hitEnemy&&!corpse?worldHit.obstacle:null;
      const worldContact=surface?describeSurface(surface,origin,ray,nearest):null;
      traces.push({ origin: { ...origin }, end: position, hit: !!hitEnemy, headshot,
        impact: hitEnemy ? 'enemy' : corpse ? 'corpse' : surface ? 'world' : 'range', material: surface?surface.soundMaterial||'masonry':null,
        contact:worldContact,surface:surface?.barrierId!=null?surface:null,
        enemyId: hitEnemy?.id ?? null, corpseId:corpse?.id??null, region:contact?.region });
    }
    if (shotConnected) this.shotsHit++;
    this._emit('shoot', { weapon: weapon.id, weaponId: weapon.id, upgraded: weapon.upgraded, origin: { ...origin }, direction: { ...direction }, aiming, traces, hits: traces.filter(t => t.hit), endPoint: traces[0].end, ammo: weapon.ammo });
    return true;
  }

  _detachEnemyParts(enemy,amount,options,previous=snapshotDamage(enemy)){
    const model=getAnatomy(enemy), before=damageGait(model,enemy).mode;
    const roots=applyPartDamage(enemy,model,amount,{...options,previous});
    if(!roots.length)return;
    const pieces=captureDetachedParts(enemy,model,roots,previous);
    const after=damageGait(model,enemy).mode;
    if(before!==after){
      const old={...enemy,...previous};
      enemy.damagePoseFrom=sampleInfectedPose(model,old,enemy.poseTime,false).map(p=>({...p}));
      enemy.damageHeightFrom=stanceHeight(old);
      enemy.damagePoseBlend=0;
    }
    enemy.damageGaitMode=after;
    if(!enemy.dead&&enemy.action&&enemy.action!=='recover'&&!canUseCreatureSpecial(model,enemy)){
      enemy.action='recover';enemy.actionTime=.64;enemy.specialCooldown=2.4;enemy.attackTimer=1.15;
    }
    if(pieces.length)this._emit('partbreak',{id:enemy.id,enemyId:enemy.id,enemy,pieces,source:options.source,direction:options.direction,
      origin:options.blastOrigin,shattered:!!enemy.shattered});
  }

  _damageEnemy(enemy, amount, { headshot = false, position, direction, source, contact, exposure = 1, blastDistance = Infinity, blastOrigin } = {}) {
    if (enemy.dead) return;
    enemy.health = Math.max(0, enemy.health - amount); enemy.hitFlash = 0.14;
    enemy.stagger = Math.max(enemy.stagger, source === 'shotgun' || source === 'melee' ? 0.2 : 0.06);
    const previous=snapshotDamage(enemy);
    if(amount>0&&enemy.action==='reinforce')this._interruptReinforce(enemy,'hit');
    if(amount>0&&enemy.variant){
      const route=this._tacticalRoutes.get(enemy.id);if(route&&['cutoff','conceal'].includes(route.role))this._tacticalRoutes.delete(enemy.id);
      if(enemy.action==='signal'||enemy.action==='stalkhold'){
        enemy.action='recover';enemy.actionTime=.38;enemy.signalPoint=null;enemy.eliteCooldown=8;
        this._emit('eliteinterrupt',{enemyId:enemy.id,creature:enemy.type,variant:enemy.variant,x:enemy.x,z:enemy.z});
      }
    }
    if (enemy.action === 'swipe' && (source === 'shotgun' || source === 'melee' || headshot)) {
      enemy.action = 'recover'; enemy.actionTime = .38; enemy.attackTimer = .65;
    }
    if(contact) {
      recordGunWound(enemy,contact,amount,source);
      const stopBound=enemy.action==='coil' && (contact.region.endsWith('Leg') || contact.region.endsWith('Arm'));
      const stopHeave=enemy.action==='heave' && (contact.region==='rightArm' || headshot);
      if(stopBound || stopHeave) {
        enemy.action='recover';enemy.actionTime=.58;enemy.specialCooldown=2.4;enemy.attackTimer=1.15;
      }
    }
    if(contact||source==='grenade'&&Number.isFinite(blastDistance))this._detachEnemyParts(enemy,amount,{contact,source,direction,exposure,lethal:enemy.health<=0,blastDistance,blastOrigin},previous);
    const physics=applyInfectedImpact(enemy,amount,{source,contact,direction,headshot,exposure,lethal:enemy.health<=0});
    if(source==='grenade' && physics){
      enemy.stagger=Math.max(enemy.stagger,Math.min(.48,.06+physics.force*.065));
      if(exposure===1 && physics.force>2.6 && enemy.action && enemy.action!=='recover'){
        enemy.action='recover';enemy.actionTime=.64;enemy.specialCooldown=2.4;enemy.attackTimer=1.15;
      }
    }
    const hitPosition = position || { x: enemy.x, y: Math.max(.1,(enemy.y||0)+stanceHeight(enemy)*.6), z: enemy.z };
    this._emit('hit', { id: enemy.id, enemyId: enemy.id, enemy, amount, headshot, contact, position: hitPosition, x: hitPosition.x, y: hitPosition.y, z: hitPosition.z, direction, source, exposure, impactForce:physics?.force||0 });
    if (enemy.health > 0) { this.player.points += 10; return; }
    enemy.dead = true; enemy.deathTime = this.elapsed; enemy.deathAge = 0;
    this._syncRemaining();
    if(enemy.warden&&this._director?.horde){this._director.horde.warden='eliminated';this._emit('wardendown',{enemyId:enemy.id,x:enemy.x,z:enemy.z});}
    enemy.headshot = headshot; enemy.deathDirection = direction || { x: 0, y: 0, z: -1 };
    if(physics)enemy.deathFall=chooseDeathFall(enemy,(a,b,r)=>this._pathOpen(a,b,r));
    this.kills++; if (headshot) this.headshots++;
    const reward = headshot ? 110 : enemy.type === 'brute' || enemy.type === 'mutant' ? 130 : 70;
    this.player.points += reward;
    this._emit('kill', { id: enemy.id, enemyId: enemy.id, enemy, headshot, reward, position: hitPosition, x: enemy.x, y: hitPosition.y, z: enemy.z, direction, source, exposure, impactForce:physics?.force||0 });
    if (this.kills === NIGHT_VISION_KILLS) this._emit('nightvisionearned');
    if (this.random() < 0.16) {
      const roll = this.random(), type = roll < 0.55 ? 'ammo' : roll < 0.8 ? 'health' : 'points';
      this.pickups.push({ id: ++this._serial, type, x: enemy.x, y: 0.35, z: enemy.z, age: 0, life: 22 });
      this._emit('pickupdrop', { pickupType: type, x: enemy.x, z: enemy.z });
    }
  }

  reload() {
    const weapon = this.weapon;
    if (!this.active || this.reloadTimer > 0 || weapon.ammo >= weapon.magSize || weapon.reserve <= 0) return false;
    this.reloadWeaponIndex = this.player.weaponIndex;
    this.reloadDuration = weapon.reload; this.reloadTimer = weapon.reload;
    this._emit('reload', { weapon: weapon.id, duration: weapon.reload });
    return true;
  }

  switchWeapon(index) {
    if (!this.active) return false;
    if (index === undefined) {
      for (let i = 1; i <= this.weapons.length; i++) {
        const candidate = (this.player.weaponIndex + i) % this.weapons.length;
        if (this.weapons[candidate].owned) { index = candidate; break; }
      }
    }
    if (!Number.isInteger(index) || !this.weapons[index]?.owned || index === this.player.weaponIndex) return false;
    this.player.weaponIndex = index; this.reloadTimer = 0; this.reloadWeaponIndex = -1;
    this.shotCooldown = Math.max(this.shotCooldown, 0.24);
    this._emit('switch', { weapon: this.weapon.id, index });
    return true;
  }

  melee() {
    if (!this.active || this.meleeCooldown > 0) return false;
    this.meleeCooldown = 0.72;
    // Melee uses horizontal facing: camera pitch must not shrink its cone.
    const direction = { x: -Math.sin(this.player.yaw), y: 0, z: -Math.cos(this.player.yaw) };
    let closest = null, nearest = 2.0;
    for (const enemy of this.enemies) {
      if (enemy.dead || (enemy.y || 0) + enemy.height < .35) continue;
      const dx = enemy.x - this.player.x, dz = enemy.z - this.player.z, d = Math.hypot(dx, dz);
      if (d < nearest && (d < 0.01 || (dx * direction.x + dz * direction.z) / d > 0.35) && this._lineOpen(this.player, enemy, 0.04)) { closest = enemy; nearest = d; }
    }
    this._emit('melee', { hit: !!closest, id: closest?.id, direction });
    if (closest) this._damageEnemy(closest, 100, { direction, source: 'melee' });
    return true;
  }

  grenade({ direction } = {}) {
    if (!this.active || this.grenades <= 0 || this.grenadeCooldown > 0) return false;
    direction = this._normal(direction || this._lookDirection());
    if (!direction) return false;
    this.grenades--; this.grenadeCooldown = 0.65;
    const grenade = { id: ++this._serial, x: this.player.x, y: 1.5, z: this.player.z, vx: direction.x * 9.5, vy: direction.y * 9.5 + 3.5, vz: direction.z * 9.5, life: 2.1, age: 0 };
    this.projectiles.push(grenade);
    this._emit('grenade', { ...grenade });
    return true;
  }

  _updateGrenades(dt) {
    for (const grenade of this.projectiles) {
      const step = Math.min(dt, Math.max(0, grenade.life));
      grenade.life -= step; grenade.age += step;
      grenade.vy -= 11 * step;
      let remaining = step;
      // Resolve the earliest collision, then advance the remaining time with
      // reflected velocity. The bounded iteration count prevents corner loops.
      for (let impact = 0; impact < 4 && remaining > 1e-7; impact++) {
        const delta = { x: grenade.vx * remaining, y: grenade.vy * remaining, z: grenade.vz * remaining };
        const b = this.world.bounds, r = GRENADE_RADIUS;
        let hit = null;
        const consider = candidate => { if (candidate && (!hit || candidate.t < hit.t)) hit = candidate; };
        for (const [axis, boundary, sign] of [['x', b.minX + r, 1], ['x', b.maxX - r, -1],
          ['z', b.minZ + r, 1], ['z', b.maxZ - r, -1], ['y', r, 1]]) {
          if (delta[axis] * sign >= -1e-9) continue;
          const t = (boundary - grenade[axis]) / delta[axis];
          if (t < -1e-8 || t > 1) continue;
          if (axis === 'y' && this.world.floorRecesses.some(well => {
            const x = grenade.x + delta.x*t, z = grenade.z + delta.z*t;
            return x > well.minX && x < well.maxX && z > well.minZ && z < well.maxZ;
          })) continue;
          consider({ t: Math.max(0, t), axis, sign });
        }
        consider(this.sweepEnvironment(grenade, delta, r));
        const t = hit ? hit.t : 1;
        grenade.x += delta.x * t; grenade.y += delta.y * t; grenade.z += delta.z * t;
        if (!hit) break;
        const normalSpeed = hit.normal
          ? Math.abs(grenade.vx*hit.normal.x + grenade.vy*hit.normal.y + grenade.vz*hit.normal.z)
          : Math.abs(grenade['v' + hit.axis]);
        if (normalSpeed > 1.5) this._emit('grenadebounce', { id: grenade.id, x: grenade.x, z: grenade.z, speed: normalSpeed });
        if (hit.normal) {
          const n = hit.normal;
          if (n.y) { hit.axis = 'y'; hit.sign = n.y; }
          else {
            const dot = grenade.vx*n.x + grenade.vz*n.z;
            grenade.vx -= 1.55*dot*n.x; grenade.vz -= 1.55*dot*n.z;
            grenade.x += n.x*1e-5; grenade.z += n.z*1e-5;
            remaining *= 1-t;
            continue;
          }
        }
        grenade[hit.axis] += hit.sign * 1e-5;
        const velocity = 'v' + hit.axis;
        if (hit.axis === 'y' && hit.sign === 1) {
          grenade.vy = Math.abs(grenade.vy) > 1 ? Math.abs(grenade.vy) * 0.36 : 0;
          grenade.vx *= 0.8; grenade.vz *= 0.8;
        } else grenade[velocity] *= -0.55;
        remaining *= 1 - t;
      }
      if (grenade.life <= 1e-8) {
        grenade.life = 0;
        this._explode(grenade);
        if (this.phase === 'gameover') break;
      }
    }
    this.projectiles = this.projectiles.filter(g => g.life > 0);
  }

  _blastClear(origin, target) {
    this._ensureCollisionIndex();
    const direction = { x: target.x - origin.x, y: target.y - origin.y, z: target.z - origin.z };
    return !this._raycastWorld(origin, direction, 1).obstacle;
  }

  _barricadeSurface(barrier){
    const index=barrier.integrity-1;
    return this.world.shotObstacles.find(b=>b.barrierId===barrier.id&&b.plankIndex===index);
  }

  _breakBarricade(barrier,source,enemy=null,origin=null){
    if(barrier.integrity<=0)return false;
    const surface=this._barricadeSurface(barrier);
    barrier.integrity--;
    this._emit('barricadehit',{id:barrier.id,enemyId:enemy?.id,enemy,source,origin,
      integrity:barrier.integrity,x:barrier.x,z:barrier.z,y:surface?(surface.minY+surface.maxY)*.5:1.5,surface});
    return true;
  }

  _blastBarricades(grenade){
    // One exposed plank per nearby board bank. Resolve after enemy/player
    // damage so the same blast cannot retroactively ignore its own cover.
    this._ensureCollisionIndex();
    for(const barrier of this.barricades){
      if(barrier.integrity<=0)continue;
      const surface=this._barricadeSurface(barrier);
      if(!surface||surface.soundMaterial!=='wood')continue;
      const target={x:(surface.minX+surface.maxX)*.5,y:(surface.minY+surface.maxY)*.5,z:(surface.minZ+surface.maxZ)*.5};
      const delta={x:target.x-grenade.x,y:target.y-grenade.y,z:target.z-grenade.z};
      if(Math.hypot(delta.x,delta.y,delta.z)>2.6)continue;
      const hit=this._raycastWorld(grenade,delta,1);
      if(hit.obstacle&&hit.obstacle!==surface)continue;
      this._breakBarricade(barrier,'grenade',null,{x:grenade.x,y:grenade.y,z:grenade.z});
    }
  }

  _explode(grenade) {
    this._emit('explosion', { id: grenade.id, x: grenade.x, y: grenade.y, z: grenade.z, radius: 6.2 });
    for (const enemy of this.enemies) {
      if (enemy.dead) {
        if(enemy.shattered||!enemy.deathFall || !enemy.impactPhysics || enemy.deathAge>2.8)continue;
        const target=corpseContactPoint(enemy), d=Math.hypot(grenade.x-target.x,grenade.y-target.y,grenade.z-target.z);
        if(d>6.2)continue;
        const exposure=this._blastClear(grenade,target)?1:.16;
        const direction=this._normal({x:target.x-grenade.x,y:target.y-grenade.y,z:target.z-grenade.z})||{x:0,y:1,z:0};
        const amount=260*(1-d/7.2)*exposure;
        this._detachEnemyParts(enemy,amount,{source:'grenade',direction,exposure,lethal:true,blastDistance:d,blastOrigin:grenade});
        const state=enemy.shattered?null:disturbCorpse(enemy,amount,direction,exposure);
        if(state&&state.force>.35)this._emit('corpseimpact',{id:enemy.id,enemyId:enemy.id,position:target,direction,source:'grenade',exposure,impactForce:state.force});
        continue;
      }
      if ((enemy.y || 0) + enemy.height < .35) continue;
      const target = { x: enemy.x, y: Math.max(.15,(enemy.y || 0) + stanceHeight(enemy)*.55), z: enemy.z };
      const d = Math.hypot(grenade.x - target.x, grenade.y - target.y, grenade.z - target.z);
      if (d > 6.2) continue;
      const blocked = !this._blastClear(grenade, target);
      const damage = 260 * (1 - d / 7.2) * (blocked ? 0.16 : 1);
      this._damageEnemy(enemy, damage, { position:target, direction: this._normal({x:target.x-grenade.x,y:target.y-grenade.y,z:target.z-grenade.z}) || {x:0,y:1,z:0}, source: 'grenade', exposure:blocked?.16:1, blastDistance:d, blastOrigin:grenade });
    }
    const target = { x: this.player.x, y: this.player.y * 0.65, z: this.player.z };
    const d = Math.hypot(grenade.x - target.x, grenade.y - target.y, grenade.z - target.z);
    if (d < 3.6 && this._blastClear(grenade, target)) this._hurt(Math.ceil(48 * (1 - d / 3.6)), grenade);
    if(this.phase!=='gameover')this._blastBarricades(grenade);
  }

  _updatePickups(dt) {
    for (const pickup of this.pickups) {
      const previousLife = pickup.life;
      pickup.age += dt; pickup.life -= dt;
      if (previousLife > 2 && pickup.life <= 2 && distance(pickup, this.player) < 5) {
        this._emit('pickupfade', { pickupType: pickup.type, x: pickup.x, z: pickup.z });
      }
      if (pickup.life > 0 && distance(pickup, this.player) < 1.15 && this._lineOpen(this.player, pickup)) {
        if (pickup.type === 'ammo') {
          for (const weapon of this.weapons) if (weapon.owned) weapon.reserve = Math.min(weapon.maxReserve, weapon.reserve + weapon.magSize * 2);
        } else if (pickup.type === 'health') this.player.health = Math.min(this.player.maxHealth, this.player.health + 45);
        else this.player.points += 300;
        pickup.life = 0; this._emit('pickup', { type: pickup.type, pickupType: pickup.type, x: pickup.x, z: pickup.z, message: pickup.type === 'ammo' ? 'AMMUNITION RECOVERED' : pickup.type === 'health' ? 'VITAL SIGNS RESTORED' : '+300 SALVAGE' });
      }
    }
    this.pickups = this.pickups.filter(p => p.life > 0);
  }

  nearestStation() {
    let nearest = null, range = 2.5;
    for (const station of this.world.stations) {
      const d = distance(station, this.player);
      if (d < range && this._lineOpen(this.player, station)) { nearest = station; range = d; }
    }
    return nearest ? { ...this.stationState(nearest), distance: range } : null;
  }

  // One authoritative action description for both the HUD and world-space signs.
  // Unlike nearestStation(), this does not depend on player position or line of sight.
  stationState(s) {
    const type = s.type;
    if(type==='operation')return {...s,...action(s,this.route||{stage:7,done:{}}),affordable:true};
    const weaponId = s.weaponId || (type === 'weapon' ? s.weapon : type);
    const weapon = this.weapons.find(w => w.id === weaponId);
    const barrier = this.barricades.find(b => b.id === s.id);
    const cost = s.cost ?? weapon?.cost ?? (type === 'power' || type === 'generator' ? 1000 : type === 'upgrade' ? 2500 : type === 'armor' ? 1500 : type === 'health' ? 300 : 250);
    let prompt = s.label || 'INTERACT', enabled = true, actionCost = cost, status;
    if (type === 'cutter' || type === 'playback') {
      const spent = this.vault.playedRound === Math.max(1,this.round);
      const count = Number(this.vault.westCut) + Number(this.vault.eastCut);
      enabled = !spent && this.vault.pulse<=0 && (type === 'cutter' ? !this.vault[s.id] : count === 2);
      prompt = spent ? 'REWINDS NEXT ROUND' : type === 'playback' ? (enabled ? 'RELEASE MASTER NEEDLE' : `WIND BOTH LATHES · ${count}/2`) : enabled ? 'WIND WAX CYLINDER' : 'CYLINDER WOUND';
      status = spent ? 'unavailable' : (type === 'cutter' ? this.vault[s.id] : enabled) ? 'online' : 'offline';
      if(this.vault.pulse>0){prompt='PLAYING · PATIENT 117';status='online';}
    } else if (weapon) {
      if (weapon.owned) { prompt = `REFILL ${weapon.name} AMMO`; actionCost = Math.ceil(((s.cost ?? weapon.cost) || 500) / 3); }
      else prompt = `BUY ${weapon.name}`;
    } else if (type === 'ammo') prompt = 'REFILL ALL AMMUNITION';
    else if (type === 'power' || type === 'generator') {
      prompt = this.power ? 'POWER RESTORED' : 'RESTORE POWER'; enabled = !this.power;
      status = this.power ? 'online' : 'offline';
    } else if (type === 'upgrade') {
      prompt = !this.power ? 'REQUIRES POWER' : this.weapon.upgraded ? 'WEAPON FULLY UPGRADED' : `UPGRADE ${this.weapon.name}`;
      enabled = this.power && !this.weapon.upgraded;
      status = !this.power ? 'offline' : enabled ? 'online' : 'unavailable';
    }
    else if (barrier) { prompt = barrier.integrity >= barrier.maxIntegrity ? 'BARRICADE SECURE' : 'REPAIR BARRICADE · +25'; enabled = barrier.integrity < barrier.maxIntegrity; actionCost = 0; }
    else if (type === 'health' || type === 'medic') { prompt = 'RESTORE HEALTH'; enabled = this.player.health < this.player.maxHealth; }
    else if (type === 'armor') { prompt = this.player.maxHealth >= 150 ? 'ARMOR EQUIPPED' : 'BUY TRAUMA ARMOR'; enabled = this.player.maxHealth < 150; }
    return { ...s, cost: actionCost, prompt, enabled, status, affordable: this.player.points >= actionCost,
      integrity: barrier?.integrity, maxIntegrity: barrier?.maxIntegrity, repairCooldown: barrier?.cooldown ?? 0 };
  }

  stationStates() { return this.world.stations.map(station => this.stationState(station)); }

  interact() {
    if (!this.active) return false;
    const station = this.nearestStation();
    if (!station) return false;
    if (!station.enabled) return this._notice(station.prompt,station.type==='cutter'||station.type==='playback');
    if (!station.affordable) return this._notice(`NEED ${station.cost - this.player.points} MORE POINTS`);
    const type = station.type, weaponId = station.weaponId || (type === 'weapon' ? station.weapon : type);
    const weapon = this.weapons.find(w => w.id === weaponId);
    const barrier = this.barricades.find(b => b.id === station.id);
    if(type==='operation'){
      operate(this,station.id);
      return {ok:true,station,message:station.prompt};
    }
    if (type === 'cutter' || type === 'playback') {
      let message;
      if (type === 'cutter') {
        this.vault[station.id] = true;
        message = this.vault.eastCut && this.vault.westCut ? 'BOTH CUTS READY · RELEASE THE MASTER NEEDLE' : `CYLINDER WOUND · FIND THE ${this.vault.westCut ? 'EAST' : 'WEST'} LATHE`;
      } else {
        this.vault.pulse = 5;
        this.vault.playedRound = Math.max(1,this.round);
        this.vault.eastCut = this.vault.westCut = false;
        message = 'PLAYBACK · THE DEAD ARE LISTENING';
      }
      this.lastNotice = message; this.noticeTimer = 3;
      this._emit('vaultact', { stationType:type, message, x:station.x, z:station.z });
      if(type==='playback')operate(this,'playback');
      return { ok:true, message, station };
    }
    if (weapon) {
      weapon.owned = true; weapon.ammo = weapon.magSize; weapon.reserve = weapon.maxReserve;
      this.player.weaponIndex = this.weapons.indexOf(weapon); this.reloadTimer = 0; this.reloadWeaponIndex = -1;
    } else if (type === 'ammo') {
      for (const w of this.weapons) if (w.owned) { w.reserve = w.maxReserve; w.ammo = w.magSize; }
      this.reloadTimer = 0; this.reloadWeaponIndex = -1;
    } else if (type === 'power' || type === 'generator') this.power = true;
    else if (type === 'upgrade') {
      this.weapon.upgraded = true; this.weapon.magSize += this.weapon.id === 'smg' ? 16 : 4;
      this.weapon.ammo = this.weapon.magSize; this.weapon.reserve = this.weapon.maxReserve;
      this.reloadTimer = 0; this.reloadWeaponIndex = -1;
    }
    else if (barrier) {
      if (barrier.cooldown > 0) return false;
      barrier.integrity++; barrier.cooldown = 0.65; this.player.points += 25;
      this._emit('repair', { id: barrier.id, integrity: barrier.integrity, x: barrier.x, z: barrier.z });
    } else if (type === 'health' || type === 'medic') this.player.health = this.player.maxHealth;
    else if (type === 'armor') { this.player.maxHealth = 150; this.player.health = 150; }
    else return this._notice('STATION OFFLINE');
    this.player.points -= station.cost;
    const message = type === 'power' || type === 'generator' ? 'POWER RESTORED · UPGRADE CHAMBER ONLINE' : barrier ? 'BARRICADE REPAIRED · +25' : station.prompt;
    this.lastNotice = message; this.noticeTimer = 3;
    this._emit('purchase', { id: station.id, stationType: type, cost: station.cost, weapon: weapon?.id, message });
    if(type==='power'||type==='generator')operate(this,'power');
    return { ok: true, message, station };
  }

  snapshot() {
    const weapon = this.weapon, station = this.nearestStation();
    return {
      phase: this.phase, paused: this.paused, round: this.round, remaining: this.remaining, intermission: this.intermission,
      director: this.phase==='wave'?this._director?.snapshot()??null:null,
      horde:this.phase==='wave'&&this._director instanceof AuthoredWaveDirector?this._director.view(this.waveSlot,this.spawnTimer,this.enemies.filter(e=>!e.dead).length):null,
      nextEncounter:this.phase==='intermission'&&this.directorEnabled&&this.authoredEncounters?encounterForRound(this.round+1,this._runDirectorSeed??0):null,
      health: this.player.health, maxHealth: this.player.maxHealth, stamina: this.player.stamina, points: this.player.points,
      ammo: weapon.ammo, reserve: weapon.reserve, magSize: weapon.magSize, weaponId: weapon.id, weaponName: weapon.name, weaponIndex: this.player.weaponIndex,
      upgraded: weapon.upgraded, reloading: this.reloadTimer > 0, reloadProgress: this.reloadTimer > 0 ? 1 - this.reloadTimer / this.reloadDuration : 0,
      grenades: this.grenades, power: this.power, kills: this.kills, headshots: this.headshots, elapsed: this.elapsed,
      nightVisionGoal: NIGHT_VISION_KILLS, nightVisionUnlocked: this.nightVisionUnlocked, nightVisionOn: this.nightVisionOn,
      cellPercent: Math.floor(this.cellSeconds * 100 / CELL_SECONDS + .000001),
      cellRecovering: this.cellRecovering, cellFastCharge: this.nightVisionUnlocked && !this.nightVisionOn && this.cellSeconds < CELL_SECONDS && this.atCharger,
      accuracy: this.shotsFired ? Math.round(100 * this.shotsHit / this.shotsFired) : 0,
      objective:objective(this),station, prompt: station?.prompt || '', notice: this.lastNotice, sprinting: this.player.sprinting,
      barricades: this.barricades.map(b => ({ ...b })),
    };
  }

  _lookDirection() { const pitch = this.player.pitch, yaw = this.player.yaw; return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) }; }
  _normal(vector) { const length = Math.hypot(vector.x, vector.y || 0, vector.z); return !Number.isFinite(length) || length < 1e-8 ? null : { x: vector.x / length, y: (vector.y || 0) / length, z: vector.z / length }; }
  _spread(direction, spread) {
    const x = (this.random() * 2 - 1) * spread, y = (this.random() * 2 - 1) * spread;
    let right = this._normal({ x: -direction.z, y: 0, z: direction.x });
    if (!right) right = { x: 1, y: 0, z: 0 };
    const up = { x: direction.y * right.z, y: direction.z * right.x - direction.x * right.z, z: -direction.y * right.x };
    return this._normal({ x: direction.x + right.x * x + up.x * y, y: direction.y + up.y * y, z: direction.z + right.z * x + up.z * y });
  }

  _walkable(x, z, radius = 0.34) {
    const b = this.world.bounds;
    if (x < b.minX + radius || x > b.maxX - radius || z < b.minZ + radius || z > b.maxZ - radius) return false;
    this._ensureCollisionIndex();
    const p = { x, z };
    for (const o of nearbyBoxes(this.movementCells, p, p, radius)) {
      const cx = clamp(x, o.minX, o.maxX), cz = clamp(z, o.minZ, o.maxZ);
      if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) return false;
    }
    return true;
  }

  _move(body, dx, dz, radius) {
    // Axis-separated movement permits wall sliding and avoids diagonal corner tunnelling.
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.16));
    for (let i = 0; i < steps; i++) {
      const nx=body.x+dx/steps,nz=body.z+dz/steps;
      if (this._walkable(nx, body.z, radius)) body.x=nx;
      else if(body===this.player&&dx&&dz&&this._pathOpen(body,{x:nx,z:nz},radius)){
        // A clear diagonal skimming a jamb can have a blocked X-only
        // intermediate point. Preserve the intended step at low frame rates.
        body.x=nx;body.z=nz;
        continue;
      }
      if (this._walkable(body.x, body.z + dz / steps, radius)) body.z += dz / steps;
    }
  }

  _lineOpen(a, b, radius = 0) {
    const length = distance(a, b);
    if (length < 0.001) return true;
    this._ensureCollisionIndex();
    const direction = { x: (b.x - a.x) / length, y: 0, z: (b.z - a.z) / length };
    const origin = { x: a.x, y: 1, z: a.z };
    for (const o of nearbyBoxes(this.movementCells, a, b, radius))
      if (rayBox(origin, direction, { minX: o.minX - radius, maxX: o.maxX + radius, minZ: o.minZ - radius, maxZ: o.maxZ + radius, minY: -1, maxY: 10 }, length) < length) return false;
    return true;
  }

  _pathOpen(a, b, radius) {
    if (!this._walkable(a.x, a.z, radius) || !this._walkable(b.x, b.z, radius)) return false;
    for (const box of nearbyBoxes(this.movementCells, a, b, radius))
      if (footprintBlocked(a, b, box, radius)) return false;
    return true;
  }

  _attackApproach(from, radius, reach) {
    // The player has a smaller footprint than infected. A direct path to
    // their center may be blocked even when a legal melee position exists.
    // In particular, a short-reach species must not stop at a shared flow root.
    const d = distance(from, this.player);
    if (d < reach || !this._lineOpen(from, this.player, 0.05)) return null;
    const fraction = (d - reach + 0.04) / d;
    const target = {
      x: from.x + (this.player.x - from.x) * fraction,
      z: from.z + (this.player.z - from.z) * fraction,
    };
    return this._pathOpen(from, target, radius) ? target : null;
  }

  _buildNavigation() {
    const b = this.world.bounds;
    this._cellSize = 0.85;
    this._gridWidth = Math.max(1, Math.ceil((b.maxX - b.minX) / this._cellSize));
    this._gridHeight = Math.max(1, Math.ceil((b.maxZ - b.minZ) / this._cellSize));
    const size = this._gridWidth * this._gridHeight;
    this._navigation = ENEMY_RADII.map(radius => {
      const grid = new Uint8Array(size), links = new Uint8Array(size), flow = new Int32Array(size).fill(-1);
      for (let i = 0; i < size; i++) {
        const p = this._cellCenter(i);
        grid[i] = this._walkable(p.x, p.z, radius) ? 1 : 0;
      }
      // Cache legal edges once per static map; actual swept clearance, not just
      // clear endpoints, rules out thin-wall crossings and impossible diagonals.
      for (let i = 0; i < size; i++) {
        if (!grid[i]) continue;
        const p = this._cellCenter(i), x = i % this._gridWidth, z = Math.floor(i / this._gridWidth);
        for (let k = 0; k < NAV_STEPS.length; k += 2) {
          const [dx, dz] = NAV_STEPS[k], nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= this._gridWidth || nz >= this._gridHeight) continue;
          const next = nz * this._gridWidth + nx;
          if (!grid[next] || !this._pathOpen(p, this._cellCenter(next), radius)) continue;
          links[i] |= 1 << k; links[next] |= 1 << (k + 1);
        }
      }
      return { radius, grid, links, flow, queue: new Int32Array(size), seeds: [], nextSeeds: [] };
    });
    // Preserve the normal-enemy grid view used by the regression suite.
    this._grid = this._navigation[0].grid; this._flow = this._navigation[0].flow;
    this._flowCell = -1; this._flowTimer = 0; this._flowPosition = null;
  }

  _cell(x, z) {
    const b = this.world.bounds;
    const gx = clamp(Math.floor((x - b.minX) / this._cellSize), 0, this._gridWidth - 1);
    const gz = clamp(Math.floor((z - b.minZ) / this._cellSize), 0, this._gridHeight - 1);
    return gz * this._gridWidth + gx;
  }

  _cellCenter(index) { return { x: this.world.bounds.minX + (index % this._gridWidth + 0.5) * this._cellSize, z: this.world.bounds.minZ + (Math.floor(index / this._gridWidth) + 0.5) * this._cellSize }; }

  _closestOpenCell(x, z, radius = 0.38) {
    let nearest = -1, best = Infinity;
    for (let i = 0; i < this._grid.length; i++) {
      const p = this._cellCenter(i), d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d >= best || !this._walkable(p.x, p.z, radius)) continue;
      best = d; nearest = i;
    }
    return nearest;
  }

  _closestOpen(x, z, radius = 0.49) {
    if (this._walkable(x, z, radius)) return { x, z };
    const cell = this._closestOpenCell(x, z, radius);
    return cell < 0 ? null : this._cellCenter(cell);
  }

  _ensureFlow(force = false) {
    const moved = !this._flowPosition || this.player.x !== this._flowPosition.x ||
      this.player.z !== this._flowPosition.z;
    if (this._flowCell < 0 || (moved && (force || this._flowTimer <= 0))) {
      this._updateFlow(this._cell(this.player.x, this.player.z));
    }
  }

  _updateFlow(cell) {
    this._flowCell = cell;
    this._flowPosition = { x: this.player.x, z: this.player.z };
    this._flowTimer = 0.3;
    for (const nav of this._navigation) {
      const { grid, links, flow, radius, queue, seeds, nextSeeds } = nav;
      nextSeeds.length = 0;
      const reach = radius > 0.32 ? 1.55 : 1.25;
      // Seed attack-accessible positions rather than an arbitrary nearest cell
      // (which may lie through a wall or in a passage too narrow for a brute).
      const first = this._cell(this.player.x - reach, this.player.z - reach);
      const last = this._cell(this.player.x + reach, this.player.z + reach);
      for (let row = Math.floor(first / this._gridWidth); row <= Math.floor(last / this._gridWidth); row++) {
        for (let col = first % this._gridWidth; col <= last % this._gridWidth; col++) {
          const i = row * this._gridWidth + col;
          if (!grid[i]) continue;
          const p = this._cellCenter(i);
          if (distance(p, this.player) >= reach || !this._lineOpen(p, this.player, 0.05)) continue;
          nextSeeds.push(i);
        }
      }
      if (!nextSeeds.length) {
        let closest = -1, best = Infinity;
        for (let i = 0; i < grid.length; i++) {
          if (!grid[i]) continue;
          const p = this._cellCenter(i), d = distance(p, this.player);
          if (d >= best || !this._lineOpen(p, this.player, 0.05)) continue;
          closest = i; best = d;
        }
        if (closest >= 0) nextSeeds.push(closest);
      }
      // Sub-cell motion can leave the attack-accessible roots unchanged.
      // The static graph and ordered roots determine the same field.
      if (seeds.length === nextSeeds.length && nextSeeds.every((seed, i) => seed === seeds[i])) continue;
      nav.seeds = nextSeeds;
      nav.nextSeeds = seeds;
      flow.fill(-1);
      let head = 0, tail = 0;
      for (const seed of nextSeeds) {
        flow[seed] = 0;
        queue[tail++] = seed;
      }
      while (head < tail) {
        const current = queue[head++];
        for (let k = 0; k < NAV_STEPS.length; k++) {
          if (!(links[current] & (1 << k))) continue;
          const [dx, dz] = NAV_STEPS[k], next = current + dx + dz * this._gridWidth;
          if (flow[next] >= 0) continue;
          flow[next] = flow[current] + 1; queue[tail++] = next;
        }
      }
    }
  }

  _flowTarget(enemy) {
    const nav = this._navigation[enemy.radius > 0.32 ? 1 : 0];
    const cell = this._cell(enemy.x, enemy.z), x = cell % this._gridWidth, z = Math.floor(cell / this._gridWidth);
    // A finite field value at the cell center is only a valid constraint if
    // the body can actually reach that center. Near rounded corners a body
    // can occupy a cell while being separated from its center by cover.
    const current = nav.flow[cell] >= 0 && this._pathOpen(enemy, this._cellCenter(cell), enemy.radius)
      ? nav.flow[cell] : -1;
    let target = null, best = Infinity;
    // A body can be in a cell whose center is blocked. Reconnect to a nearby
    // reachable center using swept clearance rather than aiming into the solid.
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= this._gridWidth || nz >= this._gridHeight) continue;
      const next = nz * this._gridWidth + nx, flow = nav.flow[next];
      if (flow < 0 || (current >= 0 && flow > current)) continue;
      const p = this._cellCenter(next);
      if (!this._pathOpen(enemy, p, enemy.radius)) continue;
      const score = flow + distance(enemy, p) * 0.16;
      if (score < best) { target = p; best = score; }
    }
    return target;
  }
}
