// Viewmodel choreography only. These curves never change aim, ammunition,
// fire cadence, or reload duration; the simulation owns those decisions.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const smooth = n => { n = clamp(n, 0, 1); return n * n * (3 - 2 * n); };

const PROFILES = Object.freeze({
  pistol: Object.freeze({ aimHeight: -.132, switchDuration: .24,
    recoil: Object.freeze({ pitch: .105, kick: .068, roll: -.018, duration: .30 }) }),
  smg: Object.freeze({ aimHeight: -.145, switchDuration: .24,
    recoil: Object.freeze({ pitch: .052, kick: .042, roll: .012, duration: .20 }) }),
  shotgun: Object.freeze({ aimHeight: -.115, switchDuration: .32,
    recoil: Object.freeze({ pitch: .192, kick: .124, roll: -.034, duration: .82 }) }),
});

export function getWeaponProfile(id) { return PROFILES[id] || PROFILES.pistol; }

function curve(age, keys) {
  if (age <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (age <= keys[i][0]) {
      const [start, a] = keys[i - 1], [end, b] = keys[i];
      return a + (b - a) * smooth((age - start) / (end - start));
    }
  }
  return keys.at(-1)[1];
}

// Shared presentation timing for viewmodel and audio. The simulation never
// reads these values; authoritative shot/reload durations remain unchanged.
export const TRENCH_TIMING = Object.freeze({
  pumpStart:.30, eject:.385, pumpBack:.405, pumpReturn:.47, pumpLock:.54,
  shellStart:.24, shellEnd:.76, shellContact:.72, reloadPump:.86,
});
export function trenchReloadCues(rounds=6) {
  const count=clamp(Math.floor(finite(rounds,6)),1,10);
  const t=TRENCH_TIMING;
  return Array.from({length:count},(_,i)=>({
    progress:t.shellStart+(i+t.shellContact)*(t.shellEnd-t.shellStart)/count,
    type:'shell',
  })).concat({progress:t.reloadPump,type:'pump'});
}

const SHOT_KEYS = {
  pistol: [[0, .48], [.018, 1], [.065, .56], [.15, .13], [.22, -.035], [.30, 0]],
  smg: [[0, .60], [.012, 1], [.045, .48], [.095, .08], [.15, -.025], [.20, 0]],
  shotgun: [[0, .55], [.025, 1], [.085, .83], [.16, .39], [.25, .08], [.34, -.055], [.46, 0]],
};
const SHOT_FIELDS = ['pitch', 'kick', 'roll', 'slide', 'bolt', 'pump'];
const NEUTRAL_SHOT = Object.freeze(Object.fromEntries(SHOT_FIELDS.map(key => [key, 0])));
const emptyShot = () => ({ ...NEUTRAL_SHOT });

export function sampleShotPose(id, age) {
  id = PROFILES[id] ? id : 'pistol';
  age = Math.max(0, finite(age));
  const profile = PROFILES[id].recoil;
  if (age >= profile.duration) return NEUTRAL_SHOT;
  const pose = emptyShot();
  const response = curve(age, SHOT_KEYS[id]);
  pose.pitch = response * profile.pitch;
  pose.kick = Math.max(0, response) * profile.kick;
  pose.roll = response * profile.roll;
  if (id === 'pistol') pose.slide = curve(age, [[0, .025], [.018, .072], [.055, .026], [.085, 0]]);
  if (id === 'smg') pose.bolt = curve(age, [[0, .012], [.022, .06], [.065, 0]]);
  if (id === 'shotgun') {
    const t=TRENCH_TIMING;
    pose.pump=curve(age,[[0,0],[t.pumpStart,0],[t.pumpBack,.135],
      [t.pumpReturn,.135],[t.pumpLock,0],[.61,0]]);
    pose.bolt=pose.pump*.55;
    pose.roll+=curve(age,[[0,0],[.27,0],[t.pumpBack,-.031],
      [t.pumpReturn,-.016],[.60,.007],[.72,0]]);
    pose.pitch+=curve(age,[[0,0],[.28,0],[t.pumpBack,.023],
      [t.pumpLock,-.012],[.72,0]]);
  }
  return pose;
}

// Individual impulses overlap at the SMG's native cadence, so sustained fire
// has weight without repeatedly restarting a single animation or drifting.
export class ShotMotion {
  constructor() { this.shots = []; this.pose = emptyShot(); }
  fire(id = 'pistol') {
    if (this.shots.length === 6) this.shots.shift();
    this.shots.push({ id: PROFILES[id] ? id : 'pistol', age: 0 });
    return this.update(0);
  }
  update(dt = 0) {
    dt = clamp(finite(dt), 0, .1);
    for (const key of SHOT_FIELDS) this.pose[key] = 0;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i]; shot.age += dt;
      if (shot.age >= getWeaponProfile(shot.id).recoil.duration) { this.shots.splice(i, 1); continue; }
      const sample = sampleShotPose(shot.id, shot.age);
      for (const key of ['pitch', 'kick', 'roll']) this.pose[key] += sample[key];
      for (const key of ['slide', 'bolt', 'pump']) this.pose[key] = Math.max(this.pose[key], sample[key]);
    }
    this.pose.pitch = clamp(this.pose.pitch, -.02, .22);
    this.pose.kick = clamp(this.pose.kick, 0, .14);
    this.pose.roll = clamp(this.pose.roll, -.06, .06);
    return this.pose;
  }
  reset() { this.shots.length = 0; for (const key of SHOT_FIELDS) this.pose[key] = 0; }
}

const POSE_FIELDS = ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'magazineY', 'magazineZ',
  'magazineRoll', 'handX', 'handY', 'handZ', 'handPitch', 'handRoll', 'slide', 'bolt', 'pump'];
const NEUTRAL_RELOAD = Object.freeze({ ...Object.fromEntries(POSE_FIELDS.map(key => [key, 0])), shellVisible: false });

// Each key is a deliberate pose, with eased travel and held working phases.
// Progress is normalized to the actual reload, including partial reserves.
const RELOAD_KEYS = {
  pistol: [
    [0, {}],
    [.14, { x: -.035, y: -.025, z: .035, pitch: .20, yaw: -.12, roll: -.38 }],
    [.24, { x: -.035, y: -.025, z: .035, pitch: .22, yaw: -.12, roll: -.42, magazineY: -.035, handX: .055, handY: -.06, handZ: .015 }],
    [.39, { x: -.035, y: -.025, z: .035, pitch: .22, yaw: -.12, roll: -.42, magazineY: -.34, magazineZ: .055, magazineRoll: -.08, handX: .055, handY: -.34, handZ: .055, handRoll: -.08 }],
    [.51, { x: -.035, y: -.025, z: .035, pitch: .22, yaw: -.12, roll: -.42, magazineY: -.34, magazineZ: .055, magazineRoll: -.08, handX: .055, handY: -.34, handZ: .055, handRoll: -.08 }],
    [.66, { x: -.035, y: -.015, z: .03, pitch: .18, yaw: -.12, roll: -.38, handX: .055, handY: -.025, handZ: .015 }],
    [.72, { x: -.035, y: -.01, z: .025, pitch: .16, yaw: -.10, roll: -.32, handX: .055, handY: .005, handZ: -.025 }],
    [.83, { x: -.02, y: -.012, z: .025, pitch: .12, yaw: -.06, roll: -.19, handX: .055, handY: .27, handZ: .16, handPitch: .65, slide: .065 }],
    [.89, { x: -.015, y: -.02, z: .012, pitch: .05, roll: -.08 }],
    [1, {}],
  ],
  smg: [
    [0, {}],
    [.16, { x: -.06, y: -.065, z: .025, pitch: .16, yaw: .12, roll: .32, handX: .025, handY: -.045, handZ: .10 }],
    [.24, { x: -.06, y: -.065, z: .025, pitch: .16, yaw: .12, roll: .34, magazineY: -.025, handX: .025, handY: -.055, handZ: .13 }],
    [.39, { x: -.06, y: -.065, z: .025, pitch: .16, yaw: .12, roll: .34, magazineY: -.36, magazineZ: .035, magazineRoll: -.06, handX: .025, handY: -.39, handZ: .16 }],
    [.50, { x: -.06, y: -.065, z: .025, pitch: .16, yaw: .12, roll: .34, magazineY: -.36, magazineZ: .035, magazineRoll: -.06, handX: .025, handY: -.39, handZ: .16 }],
    [.66, { x: -.06, y: -.05, z: .02, pitch: .12, yaw: .10, roll: .30, handX: .025, handY: -.03, handZ: .13 }],
    [.74, { x: -.045, y: -.045, z: .025, pitch: .10, yaw: .06, roll: .25, handX: .13, handY: .11, handZ: .11, handRoll: -.2 }],
    [.83, { x: -.045, y: -.045, z: .025, pitch: .10, yaw: .06, roll: .25, handX: .13, handY: .11, handZ: .17, handRoll: -.2, bolt: .065 }],
    [.89, { x: -.025, y: -.025, z: .01, pitch: .045, yaw: .03, roll: .10 }],
    [1, {}],
  ],
  shotgun: [
    [0, {}],
    [.12, { x:-.055,y:-.025,z:.035,pitch:.095,yaw:.26,roll:-.42 }],
    [.18, { x:-.075,y:-.040,z:.045,pitch:.13,yaw:.46,roll:-.69 }],
    [.24, { x:-.075,y:-.040,z:.045,pitch:.13,yaw:.46,roll:-.69 }],
    [.76, { x:-.075,y:-.040,z:.045,pitch:.13,yaw:.46,roll:-.69 }],
    [.81, { x:-.035,y:-.025,z:.025,pitch:.055,yaw:.14,roll:-.24 }],
    [.86, { x:-.025,y:-.023,z:.025,pitch:.045,yaw:.065,roll:-.12,
      pump:.135,bolt:.07425,handZ:.135 }],
    [.91, { x:-.018,y:-.018,z:.012,pitch:-.018,roll:.035 }],
    [.95, { y:-.008,pitch:.012 }],
    [1, {}],
  ],
};

export function sampleReloadPose(id, progress, { rounds = 6 } = {}) {
  const p = clamp(finite(progress), 0, 1);
  if (p === 0 || p === 1) return NEUTRAL_RELOAD;
  const pose = { ...NEUTRAL_RELOAD };
  id = PROFILES[id] ? id : 'pistol';
  const keys = RELOAD_KEYS[id];
  for (let i = 1; i < keys.length; i++) {
    if (p > keys[i][0]) continue;
    const [start, a] = keys[i - 1], [end, b] = keys[i], t = smooth((p - start) / (end - start));
    for (const key of POSE_FIELDS) pose[key] = (a[key] || 0) + ((b[key] || 0) - (a[key] || 0)) * t;
    break;
  }
  // Bring the working mechanism into view. Tilting a hip-held gun alone
  // hides its magazine and loading hand below the viewport.
  const presentation = curve(p, [[0, 0], [.18, 1], [.78, 1], [1, 0]]);
  pose.y += presentation * (id === 'shotgun' ? .205 : .26);
  pose.z -= presentation * (id === 'shotgun' ? .24 : .28);
  if (id === 'shotgun' && p >= .18 && p < .81) {
    const count=clamp(Math.floor(finite(rounds,6)),1,10), t=TRENCH_TIMING;
    const loading=clamp((p-t.shellStart)/(t.shellEnd-t.shellStart),0,1);
    const cycle=loading===1?1:(loading*count)%1;
    const work=smooth((p-.18)/.06)*(1-smooth((p-t.shellEnd)/.05));
    // Pickup, presentation, seated contact, and hand retreat are one continuous
    // cycle. The shell disappears only once it reaches the loading gesture.
    const insert=curve(cycle,[[0,0],[.17,0],[.57,1],[t.shellContact,1],[.92,0],[1,0]]);
    pose.handX=work*(.015+.02*insert);
    pose.handY=work*(-.185+.145*insert);
    pose.handZ=work*(.185+.185*insert);
    pose.handPitch=work*(-.075+.10*insert);
    pose.handRoll=work*(-.11+.07*insert);
    pose.shellVisible=p>=t.shellStart&&p<t.shellEnd&&cycle>=.12&&cycle<t.shellContact;
  }
  return pose;
}


// A spent shell is a bounded visual effect sampled from the shot clock. No
// projectile, collision or ammunition state is produced by this function.
export function sampleTrenchEjecta(age) {
  const t=finite(age,-1), a=clamp(t-TRENCH_TIMING.eject,0,.28);
  return {visible:t>=TRENCH_TIMING.eject&&t<TRENCH_TIMING.eject+.28,
    x:.073+a*.86,y:.027+a*.93-3.8*a*a,z:-.12+a*.38,
    pitch:a*16,yaw:a*12,roll:a*24};
}
