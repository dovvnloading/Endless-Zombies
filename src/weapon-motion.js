// Viewmodel choreography only. These curves never change aim, ammunition,
// fire cadence, or reload duration; the simulation owns those decisions.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const smooth = n => { n = clamp(n, 0, 1); return n * n * (3 - 2 * n); };

const PROFILES = Object.freeze({
  pistol: Object.freeze({ aimHeight: -.136, switchDuration: .28,
    recoil: Object.freeze({ pitch: .126, kick: .078, roll: -.023, duration: .25 }) }),
  smg: Object.freeze({ aimHeight: -.145, switchDuration: .29,
    recoil: Object.freeze({ pitch: .061, kick: .050, roll: .015, duration: .20 }) }),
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
  pistol: [[0, .55], [.016, 1], [.046, .78], [.085, .36], [.142, .08], [.19, -.045], [.25, 0]],
  smg: [[0, .63], [.010, 1], [.027, .77], [.055, .30], [.095, .095], [.145, -.035], [.20, 0]],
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
  if (id === 'pistol') {
    // Sharp initial snap, momentary rearward hold, then a short return to ready.
    pose.slide = curve(age, [[0, .024], [.016, .072], [.038, .072], [.062, .018], [.079, 0]]);
    pose.roll += curve(age, [[0, 0], [.06, -.008], [.14, .004], [.22, 0]]);
  }
  if (id === 'smg') {
    pose.bolt = curve(age, [[0, .014], [.017, .064], [.031, .064], [.057, .012], [.075, 0]]);
    pose.roll += curve(age, [[0, 0], [.024, .005], [.075, -.003], [.15, 0]]);
  }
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

// Cosmetic magazine replacement only. The simulation retains ownership of
// the magazine count, including partial reserves and upgraded capacity.
export function mp40ReloadDetails(progress, ammo=0) {
  const p=clamp(finite(progress),0,1);
  return {magazineVisible:p<.48||p>=.53,
    cartridgeVisible:(p>.24&&p<.48&&ammo>0)||(p>=.53&&p<.66)};
}


// A spent shell is a bounded visual effect sampled from the shot clock. No
// projectile, collision or ammunition state is produced by this function.
export function sampleTrenchEjecta(age) {
  const t=finite(age,-1), a=clamp(t-TRENCH_TIMING.eject,0,.28);
  return {visible:t>=TRENCH_TIMING.eject&&t<TRENCH_TIMING.eject+.28,
    x:.073+a*.86,y:.027+a*.93-3.8*a*a,z:-.12+a*.38,
    pitch:a*16,yaw:a*12,roll:a*24};
}
