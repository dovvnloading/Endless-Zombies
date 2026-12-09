/* ENDLESS / DEAD SIGNAL — encounter pacing; original game systems, AGPL-3.0. */
// Pure, bounded planner. The simulation owns time, spawn legality, rewards and
// combat. Authored squads consume the original round budget one accepted slot
// at a time; the director never invokes spawning or changes enemy statistics.
const PROFILES = [
  {
    "id": "hunt",
    "name": "THE HUNT",
    "short": "HUNT",
    "hint": "FAST CONTACTS · KEEP MOVING",
    "gap": 2.1,
    "pace": 0.72,
    "squads": [
      [
        "runner",
        "shambler",
        "k9",
        "runner"
      ],
      [
        "shambler",
        "runner",
        "crawler",
        "runner",
        "k9"
      ],
      [
        "runner",
        "mutant",
        "shambler",
        "runner",
        "k9"
      ],
      [
        "runner",
        "crawler",
        "runner",
        "shambler"
      ]
    ]
  },
  {
    "id": "breach",
    "name": "THE BREACH",
    "short": "BREACH",
    "hint": "HEAVY GROUPS · HOLD AN EXIT",
    "gap": 2.8,
    "pace": 0.68,
    "squads": [
      [
        "shambler",
        "crawler",
        "runner",
        "shambler"
      ],
      [
        "shambler",
        "brute",
        "runner",
        "shambler",
        "mutant",
        "crawler"
      ],
      [
        "runner",
        "shambler",
        "brute",
        "shambler",
        "k9"
      ]
    ]
  },
  {
    "id": "frequency",
    "name": "DEAD FREQUENCY",
    "short": "SIGNAL",
    "hint": "QUIET INTERVALS · EXPECT A SURGE",
    "gap": 4,
    "pace": 0.6,
    "squads": [
      [
        "crawler",
        "shambler",
        "shambler",
        "runner"
      ],
      [
        "runner",
        "k9",
        "shambler",
        "mutant",
        "runner",
        "shambler"
      ],
      [
        "crawler",
        "shambler",
        "brute",
        "shambler",
        "runner"
      ]
    ]
  }
];
const WARNING_SECONDS = 1.25;
export const FIRST_DELAY = 1.4;
const RECOVERY_SECONDS = 1.2;
export const ALIVE_CAP = 30;
const SPECIES_CAPS = Object.freeze({ k9:3, mutant:2, brute:2 });

function profileForRound(round) {
  return Number.isSafeInteger(round) && round >= 5 ? PROFILES[(round - 5) % PROFILES.length] : null;
}

export function encounterForRound(round) {
  const p = profileForRound(round);
  return p ? Object.freeze({ id:p.id, name:p.name, short:p.short, hint:p.hint }) : null;
}

export function createWavePlan(round) {
  const profile = profileForRound(round);
  if (!profile) return null;
  const total = Math.min(60, 6 + (round - 1) * 3);
  const cadence = Math.max(.28, (1.15 - round * .055) * profile.pace);
  const groups = [];
  for (let start = 0; start < total;) {
    const i = groups.length;
    const species = Object.freeze(profile.squads[i % profile.squads.length].slice(0, total - start));
    // Longer pauses between every other group give the encounter a rhythm.
    const gap = profile.gap + (i % 2 === 0 ? .45 : 0);
    groups.push(Object.freeze({ index:i, start, end:start + species.length, species,
      delay:i === 0 ? FIRST_DELAY : gap }));
    start += species.length;
  }
  return Object.freeze({ encounter:encounterForRound(round), total, cadence, groups:Object.freeze(groups) });
}

export class HordeDirector {
  constructor(plan) {
    this.plan = plan;
    this.retries = 0;
    this.warnedGroup = -1;
    this.lastOrigin = null;
  }
  groupAt(slot) {
    return this.plan.groups.find(group => slot >= group.start && slot < group.end);
  }
  nextType(slot, enemies) {
    const group = this.groupAt(slot);
    if (!group) return null;
    const desired = group.species[slot - group.start];
    // A capped archetype or repeatedly rejected placement is replaced inside
    // the same slot. Never reserve extra enemies or reduce the wave budget.
    if (this.retries >= 2) return 'shambler';
    const cap = SPECIES_CAPS[desired];
    if (cap && enemies.filter(enemy => !enemy.dead && enemy.type === desired).length >= cap) return 'shambler';
    return desired;
  }
  rejectSpawn() {
    this.retries = Math.min(2, this.retries + 1);
  }
  afterSpawn(slot, origin, enemies, player) {
    this.retries = 0;
    this.lastOrigin = { x:origin.x, z:origin.z };
    const next = this.groupAt(slot);
    if (!next || next.start !== slot) return this.plan.cadence;
    // Once, at a group boundary, grant a short extra breathing window if
    // the player is surrounded. No health/ammo-based stat or budget changes.
    let nearby = 0;
    for (const enemy of enemies) {
      if (!enemy.dead && Math.hypot(enemy.x - player.x, enemy.z - player.z) <= 7) nearby++;
    }
    return next.delay + (nearby >= 4 ? RECOVERY_SECONDS : 0);
  }
  takeWarning(slot, timer) {
    const group = this.groupAt(slot);
    if (!group || group.index === 0 || slot !== group.start ||
        timer > WARNING_SECONDS || this.warnedGroup === group.index) return false;
    this.warnedGroup = group.index;
    return true;
  }
  spreadCandidates(points, player) {
    if (!this.lastOrigin || points.length < 2) return points;
    const dx = this.lastOrigin.x - player.x, dz = this.lastOrigin.z - player.z;
    const length = Math.hypot(dx,dz);
    if (length < .001) return points;
    const different = points.filter(point => {
      const x = point.x - player.x, z = point.z - player.z;
      return dx*x + dz*z <= .5 * length * Math.hypot(x,z);
    });
    // Called only after collision, connectivity and concealment filtering.
    return different.length ? different : points;
  }
  view(slot, timer, aliveCount) {
    const group = this.groupAt(slot);
    let phase = 'cleanup';
    if (group) {
      if (aliveCount >= ALIVE_CAP && timer <= 0) phase = 'holding';
      else if (this.retries > 0) phase = 'blocked';
      else if (slot === group.start) phase = timer > WARNING_SECONDS ? 'lull' : 'warning';
      else phase = 'surge';
    }
    return { ...this.plan.encounter, phase, group:group ? group.index + 1 : this.plan.groups.length,
      groups:this.plan.groups.length, seconds:Math.max(0, Math.ceil(timer)), total:this.plan.total };
  }
}
