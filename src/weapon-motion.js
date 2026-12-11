// Viewmodel choreography only. These curves never change aim, ammunition,
// fire cadence, or reload duration; the simulation owns those decisions.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const smooth = n => { n = clamp(n, 0, 1); return n * n * (3 - 2 * n); };

const PROFILES = Object.freeze({
  pistol: Object.freeze({ aimHeight: -.136, switchDuration: .28,
    recoil: Object.freeze({ pitch: .126, kick: .078, roll: -.023, duration: .25 }) }),
  smg: Object.freeze({ aimHeight: -.145, switchDuration: .24,
    recoil: Object.freeze({ pitch: .052, kick: .042, roll: .012, duration: .20 }) }),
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
  pistol: [[0, .55], [.016, 1], [.046, .78], [.085, .36], [.142, .08], [.19, -.045], [.25, 0]],
  smg: [[0, .60], [.012, 1], [.045, .48], [.095, .08], [.15, -.025], [.20, 0]],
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
  if (id === 'pistol') {
    // Sharp initial snap, momentary rearward hold, then a short return to ready.
    pose.slide = curve(age, [[0, .024], [.016, .072], [.038, .072], [.062, .018], [.079, 0]]);
    pose.roll += curve(age, [[0, 0], [.06, -.008], [.14, .004], [.22, 0]]);
  }
  if (id === 'smg') pose.bolt = curve(age, [[0, .012], [.022, .06], [.065, 0]]);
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
    [.12, { x: -.045, y: -.030, z: .025, pitch: .13, yaw: -.16, roll: -.32,
      handX: .025, handY: -.04, handZ: .03 }],
    [.24, { x: -.045, y: -.018, z: .020, pitch: .18, yaw: -.13, roll: -.40,
      magazineY: -.035, handX: .065, handY: -.065, handZ: .025 }],
    [.39, { x: -.045, y: -.012, z: .015, pitch: .18, yaw: -.13, roll: -.40,
      magazineY: -.30, magazineZ: .025, magazineRoll: -.06,
      handX: .065, handY: -.285, handZ: .025, handRoll: -.06 }],
    [.48, { x: -.045, y: -.012, z: .015, pitch: .18, yaw: -.13, roll: -.40,
      magazineY: -.57, magazineZ: .10, magazineRoll: -.15,
      handX: .065, handY: -.555, handZ: .10, handRoll: -.15 }],
    [.53, { x: -.045, y: -.012, z: .015, pitch: .18, yaw: -.13, roll: -.40,
      magazineY: -.57, magazineZ: .10, magazineRoll: -.15,
      handX: .065, handY: -.555, handZ: .10, handRoll: -.15 }],
    [.60, { x: -.045, y: -.01, z: .015, pitch: .16, yaw: -.13, roll: -.38,
      magazineY: -.15, magazineZ: .015, magazineRoll: -.025,
      handX: .065, handY: -.135, handZ: .015, handRoll: -.025 }],
    [.66, { x: -.045, y: -.005, z: .012, pitch: .12, yaw: -.10, roll: -.32,
      handX: .065, handY: .018, handZ: .010 }],
    [.71, { x: -.035, y: -.014, z: .012, pitch: .10, yaw: -.09, roll: -.24,
      handX: .045, handY: .045, handZ: -.03 }],
    [.78, { x: -.025, y: -.015, z: .020, pitch: .08, yaw: -.06, roll: -.18,
      handX: .065, handY: .235, handZ: .085, handPitch: .55, handRoll: -.23, slide: .030 }],
    [.83, { x: -.025, y: -.015, z: .025, pitch: .12, yaw: -.06, roll: -.17,
      handX: .065, handY: .245, handZ: .142, handPitch: .65, handRoll: -.25, slide: .072 }],
    [.88, { x: -.018, y: -.016, z: .010, pitch: .045, yaw: -.025, roll: -.06,
      handX: .025, handY: .06, handZ: .035 }],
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

// The spent magazine is exchanged at the bottom of its off-screen travel.
// The new magazine rises along the same hand path; no ammunition is committed
// here. A canceled reload always returns to the authoritative ready state.
export function pistolReloadDetails(progress, ammo = 0) {
  const p = clamp(finite(progress), 0, 1);
  return {
    magazineVisible: p < .48 || p >= .53,
    cartridgeVisible: (p > .24 && p < .48 && ammo > 0) || (p >= .53 && p < .66),
  };
}
