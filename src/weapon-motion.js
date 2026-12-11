// Viewmodel choreography only. These curves never change aim, ammunition,
// fire cadence, or reload duration; the simulation owns those decisions.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const smooth = n => { n = clamp(n, 0, 1); return n * n * (3 - 2 * n); };

const PROFILES = Object.freeze({
  pistol: Object.freeze({ aimHeight: -.132, switchDuration: .24,
    recoil: Object.freeze({ pitch: .105, kick: .068, roll: -.018, duration: .30 }) }),
  smg: Object.freeze({ aimHeight: -.145, switchDuration: .29,
    recoil: Object.freeze({ pitch: .061, kick: .050, roll: .015, duration: .20 }) }),
  shotgun: Object.freeze({ aimHeight: -.11, switchDuration: .24,
    recoil: Object.freeze({ pitch: .175, kick: .115, roll: -.027, duration: .82 }) }),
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

const SHOT_KEYS = {
  pistol: [[0, .48], [.018, 1], [.065, .56], [.15, .13], [.22, -.035], [.30, 0]],
  smg: [[0, .63], [.010, 1], [.027, .77], [.055, .30], [.095, .095], [.145, -.035], [.20, 0]],
  shotgun: [[0, .42], [.032, 1], [.11, .67], [.24, .15], [.34, -.045], [.45, 0]],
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
  if (id === 'smg') {
    pose.bolt = curve(age, [[0, .014], [.017, .064], [.031, .064], [.057, .012], [.075, 0]]);
    pose.roll += curve(age, [[0, 0], [.024, .005], [.075, -.003], [.15, 0]]);
  }
  if (id === 'shotgun') {
    // Rearward stroke and forward lock follow the existing .31/.48 s foley.
    pose.pump = curve(age, [[0, 0], [.29, 0], [.39, .135], [.44, .135], [.53, 0], [.59, 0]]);
    pose.bolt = pose.pump * .55;
    pose.roll += curve(age, [[0, 0], [.27, 0], [.38, -.025], [.54, 0]]);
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
    [.14, { x: -.065, y: -.06, z: .035, pitch: .14, yaw: .16, roll: .28,
      handX: .025, handY: -.075, handZ: .125, handRoll: .08 }],
    [.24, { x: -.065, y: -.055, z: .035, pitch: .16, yaw: .14, roll: .34,
      magazineY: -.032, handX: .025, handY: -.105, handZ: .125, handRoll: .08 }],
    [.38, { x: -.065, y: -.045, z: .026, pitch: .16, yaw: .14, roll: .34,
      magazineY: -.30, magazineZ: .025, magazineRoll: -.045,
      handX: .025, handY: -.375, handZ: .15, handRoll: .03 }],
    [.48, { x: -.065, y: -.045, z: .026, pitch: .16, yaw: .14, roll: .34,
      magazineY: -.55, magazineZ: .085, magazineRoll: -.13,
      handX: .025, handY: -.625, handZ: .21, handRoll: -.05 }],
    [.53, { x: -.065, y: -.045, z: .026, pitch: .16, yaw: .14, roll: .34,
      magazineY: -.55, magazineZ: .085, magazineRoll: -.13,
      handX: .025, handY: -.625, handZ: .21, handRoll: -.05 }],
    [.61, { x: -.06, y: -.035, z: .026, pitch: .12, yaw: .12, roll: .31,
      magazineY: -.16, magazineZ: .018, magazineRoll: -.025,
      handX: .025, handY: -.235, handZ: .143, handRoll: .055 }],
    [.66, { x: -.06, y: -.025, z: .023, pitch: .10, yaw: .12, roll: .29,
      handX: .025, handY: -.065, handZ: .125, handRoll: .08 }],
    [.72, { x: -.052, y: -.032, z: .022, pitch: .10, yaw: .09, roll: .25,
      handX: .11, handY: .095, handZ: .15, handRoll: -.16 }],
    [.78, { x: -.048, y: -.032, z: .022, pitch: .10, yaw: .07, roll: .25,
      handX: .145, handY: .145, handZ: .185, handPitch: -.15, handRoll: -.20, bolt: .018 }],
    [.83, { x: -.048, y: -.032, z: .022, pitch: .10, yaw: .07, roll: .23,
      handX: .145, handY: .145, handZ: .23, handPitch: -.15, handRoll: -.20, bolt: .065 }],
    [.89, { x: -.025, y: -.025, z: .01, pitch: .045, yaw: .03, roll: .10,
      handX: .045, handY: .04, handZ: .09 }],
    [1, {}],
  ],
  shotgun: [
    [0, {}],
    [.18, { x: -.07, y: -.045, z: .06, pitch: .12, yaw: .55, roll: -.75 }],
    [.24, { x: -.07, y: -.045, z: .06, pitch: .12, yaw: .55, roll: -.75 }],
    [.76, { x: -.07, y: -.045, z: .06, pitch: .12, yaw: .55, roll: -.75 }],
    [.81, { x: -.025, y: -.02, z: .025, pitch: .05, yaw: .18, roll: -.22 }],
    [.86, { x: -.02, y: -.02, z: .025, pitch: .045, yaw: .05, roll: -.10, pump: .135, bolt: .074, handZ: .135 }],
    [.93, { y: -.012, pitch: .025 }],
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
  pose.y += presentation * (id === 'shotgun' ? .18 : .26);
  pose.z -= presentation * (id === 'shotgun' ? .20 : .28);
  if (id === 'shotgun' && p >= .18 && p < .81) {
    const count = clamp(Math.floor(finite(rounds, 6)), 1, 10);
    // One hand-to-port movement per shell actually being loaded. Ammunition
    // still commits atomically at the simulation's existing completion time.
    const loading = clamp((p - .24) / .52, 0, 1);
    const cycle = loading === 1 ? 1 : (loading * count) % 1;
    const work = smooth((p - .18) / .06) * (1 - smooth((p - .76) / .05));
    const insert = curve(cycle, [[0, 0], [.18, 0], [.62, 1], [.76, 1], [1, 0]]);
    pose.handX = work * .03;
    pose.handY = work * (-.18 + insert * .12);
    pose.handZ = work * (.20 + insert * .12);
    pose.handPitch = work * (-.15 + insert * .19);
    pose.handRoll = work * -.15;
    pose.shellVisible = p >= .24 && p < .76 && cycle > .12 && cycle < .72;
  }
  return pose;
}

// Cosmetic magazine replacement only. The simulation retains ownership of
// the magazine count, including partial reserves and upgraded capacity.
export function mp40ReloadDetails(progress, ammo=0) {
  const p=clamp(finite(progress),0,1);
  return {magazineVisible:p<.48||p>=.53,
    cartridgeVisible:(p>.24&&p<.48&&ammo>0)||(p>=.53&&p<.66)};
}
