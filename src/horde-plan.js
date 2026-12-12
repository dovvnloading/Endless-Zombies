/* ENDLESS / DEAD SIGNAL — encounter pacing; original game systems, AGPL-3.0. */
// Pure bounded planner. Simulation owns time, spawn legality, rewards and combat.
import { WARDEN_SIGNAL_TIME } from './horde-tactics.js';
const PROFILES = [
  { id:'hunt', name:'THE HUNT', short:'HUNT', hint:'FAST CONTACTS · KEEP MOVING', gap:1.4, pace:.72, minCadence:.34,
    squads:[
      ['runner','shambler','k9','runner'],
      ['shambler','runner','crawler','runner','k9'],
      ['runner','mutant','shambler','runner','k9'],
      ['runner','crawler','runner','shambler']
    ] },
  { id:'breach', name:'THE BREACH', short:'BREACH', hint:'HEAVY GROUPS · HOLD AN EXIT', gap:2.1, pace:.68, minCadence:.42,
    squads:[
      ['shambler','crawler','runner','shambler'],
      ['shambler','brute','runner','shambler','mutant','crawler'],
      ['runner','shambler','brute','shambler','k9']
    ] },
  { id:'frequency', name:'DEAD FREQUENCY', short:'SIGNAL', hint:'QUIET INTERVALS · EXPECT A SURGE', gap:4, pace:.60, minCadence:.28,
    squads:[
      ['crawler','shambler','shambler','runner'],
      ['runner','k9','shambler','mutant','runner','shambler'],
      ['crawler','shambler','brute','shambler','runner']
    ] },
  { id:'containment', name:'CONTAINMENT FAILURE', short:'WARDEN', hint:'INTERRUPT THE WARDEN SIGNAL', gap:4, pace:.74, minCadence:.38,
    squads:[
      ['brute','runner','shambler','crawler','runner'],
      ['shambler','runner','mutant','shambler','k9','runner'],
      ['brute','shambler','crawler','runner','shambler'],
      ['runner','k9','shambler','mutant','shambler']
    ] }
];
export const WARNING_SECONDS = 1.25;
export const FIRST_DELAY = 1.4;
export const ALIVE_CAP = 30;
// Two opening packs, then another four-contact squad per round.
export function waveBudget(round) {
  return Math.min(2 * ALIVE_CAP, 12 + (round - 1) * 4);
}
export const SAFE_ARRIVAL_DISTANCE = 5;
const RECOVERY_SECONDS = 1.2;
const SPECIES_CAPS = Object.freeze({ k9:3, mutant:2, brute:2 });

// Counter-based 32-bit hash: deterministic random access, without consuming
// the combat/drop/appearance RNG or storing an unbounded encounter history.
function mix(seed, counter, salt) {
  let n = (seed ^ Math.imul(counter,0x9e3779b1) ^ salt) >>> 0;
  n = Math.imul(n ^ (n >>> 16),0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15),0x735a2d97);
  return (n ^ (n >>> 15)) >>> 0;
}

function firstOf(seed, block) {
  // The tutorial ends on Frequency; the first shuffled deck cannot open with it.
  return mix(seed, block, 0x48a9ef17) % (block === 0 ? 2 : 3);
}

function profileForRound(round, seed) {
  if (!Number.isSafeInteger(round) || round < 5) return null;
  if (round < 8) return PROFILES[round-5];
  // Milestone rounds interrupt the normal deck rather than consuming one
  // of its cards; all three regular identities still occur once per deck.
  if (round%10===0) return PROFILES[3];
  const normalRound=round-Math.floor(round/10);
  const block = Math.floor((normalRound-8)/3), offset = (normalRound-8)%3;
  const first = firstOf(seed,block), next = firstOf(seed,block+1);
  const candidates = [0,1,2].filter(i => i !== first && i !== next);
  const last = candidates[mix(seed,block,0x13d5a7cb)%candidates.length];
  const middle = 3-first-last;
  return PROFILES[[first,middle,last][offset]];
}

export function encounterForRound(round, seed = 0) {
  const p = profileForRound(round, seed>>>0);
  return p ? Object.freeze({ id:p.id, name:p.name, short:p.short, hint:p.hint }) : null;
}

export function createWavePlan(round, seed = 0) {
  seed >>>= 0;
  const profile = profileForRound(round,seed);
  if (!profile) return null;
  const total = waveBudget(round);
  // Carry the pressure of the opening packs into the first directed attack.
  // Distinct longer gaps give the signal and containment encounters their rhythm.
  const cadence = Math.max(profile.minCadence,(.58-(round-5)*.024)*profile.pace);
  const order = profile.squads.map((_,i)=>i);
  if (round >= 8) {
    // Keep each encounter's readable opening; shuffle only the support squads.
    for (let i=order.length-1;i>1;i--) {
      const j=1+mix(seed,round,0x813b57a1^i)%i;
      [order[i],order[j]]=[order[j],order[i]];
    }
  }
  const groups = [];
  for (let start=0;start<total;) {
    const i=groups.length, template=profile.squads[order[i%order.length]];
    const shift=round>=8 && i>0 ? mix(seed,round,0x17ecad91^i)%template.length : 0;
    const species=Object.freeze([...template.slice(shift),...template.slice(0,shift)].slice(0,total-start));
    const gap=profile.gap+(i%2===0?.45:0);
    groups.push(Object.freeze({ index:i,start,end:start+species.length,species,delay:i===0?FIRST_DELAY:gap }));
    start+=species.length;
  }
  return Object.freeze({ encounter:encounterForRound(round,seed),total,cadence,groups:Object.freeze(groups) });
}

export class HordeDirector {
  constructor(plan) {
    this.plan=plan;
    this.retries=0;
    this.warnedGroup=-1;
    this.lastOrigin=null;
    this.capacityPending=false;
    this.rearming=false;
    this.warden=plan.encounter.id==='containment'?'queued':null;
    this.signalGroup=-1;
  }
  assignWarden(slot,enemy) {
    if (this.warden!=='queued' || slot!==0) return;
    // A failed heavy placement can still fall back to a normal shambler;
    // do not add a replacement Warden outside the original finite budget.
    if (enemy.type==='brute') {
      enemy.warden=true;
      this.warden='active';
    } else this.warden='absent';
  }
  canSignal(slot,timer,aliveCount) {
    const group=this.groupAt(slot);
    return this.warden==='active' && !!group && group.index>0 &&
      group.start===slot && timer>=WARNING_SECONDS+WARDEN_SIGNAL_TIME+.20 &&
      aliveCount<ALIVE_CAP && !this.retries && !this.capacityPending && !this.rearming;
  }
  beginSignal(slot) {
    this.warden='signaling';
    this.signalGroup=this.groupAt(slot).index;
  }
  cancelSignal() {
    if (this.warden!=='signaling') return false;
    this.warden='jammed';
    this.signalGroup=-1;
    return true;
  }
  signalValid(slot,timer,aliveCount,visible) {
    const group=this.groupAt(slot);
    return this.warden==='signaling' && visible && !!group && group.index===this.signalGroup &&
      group.start===slot && timer>WARNING_SECONDS+.04 && aliveCount<ALIVE_CAP &&
      !this.retries && !this.capacityPending && !this.rearming;
  }
  finishSignal(slot,timer,aliveCount,visible) {
    if (this.warden!=='signaling') return {timer,rallied:false};
    const rallied=this.signalValid(slot,timer,aliveCount,visible);
    this.warden=rallied?'spent':'jammed';
    this.signalGroup=-1;
    // Never bypass the regular inbound warning, resurrect a group or add slots.
    return {timer:rallied?WARNING_SECONDS+.04:timer,rallied};
  }
  groupAt(slot) {
    return this.plan.groups.find(group=>slot>=group.start && slot<group.end);
  }
  nextType(slot,enemies) {
    const group=this.groupAt(slot);
    if (!group) return null;
    const desired=group.species[slot-group.start];
    // Replace inside the same slot; never reserve extra enemies or lose budget.
    if (this.retries>=2) return 'shambler';
    const cap=SPECIES_CAPS[desired];
    if (cap && enemies.filter(enemy=>!enemy.dead && enemy.type===desired).length>=cap) return 'shambler';
    return desired;
  }
  rejectSpawn() {
    this.retries=Math.min(2,this.retries+1);
    this.rearming=false;
  }
  afterSpawn(slot,origin,enemies,player,canThreaten=()=>true) {
    this.retries=0;
    this.capacityPending=false;
    this.rearming=false;
    this.lastOrigin={x:origin.x,z:origin.z};
    const next=this.groupAt(slot);
    if (!next || next.start!==slot) return this.plan.cadence;
    // Only exposed, mobile contacts count. Arriving, held and occluded bodies
    // must not lengthen a lull simply because they are near in XZ.
    let nearby=0;
    for (const enemy of enemies) {
      if (!enemy.dead && !(enemy.arrival>0) && !enemy.listening &&
          Math.hypot(enemy.x-player.x,enemy.z-player.z)<=7 && canThreaten(enemy)) nearby++;
    }
    return next.delay+(nearby>=4?RECOVERY_SECONDS:0);
  }
  takeWarning(slot,timer) {
    const group=this.groupAt(slot);
    if (!group || group.index===0 || slot!==group.start ||
        timer>WARNING_SECONDS || this.warnedGroup===group.index) return false;
    this.warnedGroup=group.index;
    return true;
  }
  // Cap-delayed warnings must not expire while no spawn is possible. When
  // capacity returns, re-arm the same slot with a full warning, even mid-squad.
  advanceSchedule(slot,timer,dt,aliveCount) {
    const group=this.groupAt(slot);
    if (!group) return {timer:0,warning:null};
    timer=Math.max(0,timer-dt);
    if (aliveCount>=ALIVE_CAP) {
      if (timer<=WARNING_SECONDS) this.capacityPending=true;
      this.rearming=false;
      return {timer,warning:null};
    }
    if (this.capacityPending) {
      this.capacityPending=false;
      this.rearming=true;
      if (slot===group.start) this.warnedGroup=group.index;
      return {timer:Math.max(timer,WARNING_SECONDS),warning:'capacity'};
    }
    return {timer,warning:this.takeWarning(slot,timer)?'group':null};
  }
  spreadCandidates(points,player) {
    if (!this.lastOrigin || points.length<2) return points;
    const dx=this.lastOrigin.x-player.x,dz=this.lastOrigin.z-player.z;
    const length=Math.hypot(dx,dz);
    if (length<.001) return points;
    const different=points.filter(point=>{
      const x=point.x-player.x,z=point.z-player.z;
      return dx*x+dz*z<=.5*length*Math.hypot(x,z);
    });
    return different.length?different:points;
  }
  view(slot,timer,aliveCount) {
    const group=this.groupAt(slot);
    let phase='cleanup';
    if (group) {
      if (aliveCount>=ALIVE_CAP) phase='holding';
      else if (this.rearming || this.capacityPending) phase='warning';
      else if (this.retries>0) phase='blocked';
      else if (slot===group.start) phase=group.index===0 || timer<=WARNING_SECONDS?'warning':'lull';
      else phase='surge';
    }
    const seconds=phase==='lull'||phase==='warning'
      ? Math.ceil(this.capacityPending?Math.max(timer,WARNING_SECONDS):Math.max(0,timer)) : null;
    return { ...this.plan.encounter,phase,group:group?group.index+1:this.plan.groups.length,
      groups:this.plan.groups.length,seconds,total:this.plan.total,active:aliveCount,pending:this.plan.total-slot,
      ...(this.warden?{warden:this.warden}:{}) };
  }
}
