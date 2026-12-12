import { HordeDirector,createWavePlan,encounterForRound,FIRST_DELAY,WARNING_SECONDS,ALIVE_CAP,SAFE_ARRIVAL_DISTANCE } from './horde-plan.js';
export { HordeDirector,createWavePlan,encounterForRound,FIRST_DELAY,WARNING_SECONDS,ALIVE_CAP,SAFE_ARRIVAL_DISTANCE };
export const AUTHORED_DIRECTOR_ROUND=5;
// DEAD SIGNAL — bounded encounter pacing. The simulation owns every spawn,
// alive count, reward and wave-clear decision. No network or extra RNG draws.
export const DIRECTOR_ROUND=11;
export const MAX_RELIEF_EXTENSION=2.4;
export const DIRECTOR_CAPS=Object.freeze({brute:2,mutant:2,k9:3});
const profiles=Object.freeze([
  {id:'hunt',label:'THE HUNT',size:4,interval:.32,relief:1.4,recipe:['runner','shambler','k9','runner','crawler','shambler','k9','shambler']},
  {id:'siege',label:'THE SIEGE',size:4,interval:.43,relief:1.65,recipe:['brute','shambler','crawler','mutant','runner','shambler','shambler','crawler']},
  {id:'swarm',label:'THE SWARM',size:5,interval:.29,relief:1.15,recipe:['shambler','crawler','shambler','runner','shambler','mutant','crawler','k9']},
  {id:'dead-frequency',label:'DEAD FREQUENCY',size:3,interval:.39,relief:2.1,recipe:['crawler','shambler','runner','shambler','k9','mutant','shambler','brute']}
]);
const threatWeight={shambler:1,runner:1.35,crawler:.8,k9:1.5,mutant:1.75,brute:1.65};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// This metric uses nearby active threats and existing recent-damage timing.
// It never creates more enemies, changes their stats, or targets low ammo.
export function encounterPressure(player,enemies,regenDelay,frozen=()=>false,occluded=()=>false){
  let total=0;
  for(const e of enemies){
    if(e.dead||frozen(e))continue;
    const d=distance(e,player);
    if(d>=12)continue;
    total+=(threatWeight[e.type]||1)*(1-d/12)*(e.arrival>0?.30:1)*(occluded(e)?.40:1);
  }
  return total+(regenDelay>3?1:0);
}
function mix32(n){
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}
// Both schedulers use the same cleared, concealed candidates. An expensive
// detour should never win just because the next doorway was used recently.
export function rankIngress(points,player,roll,routeDistance,recent,target=12){
  if(points.length<2)return points[0];
  const ranked=points.map((p,index)=>{
    const d=routeDistance(p),bearing=Math.atan2(p.z-player.z,p.x-player.x);
    let repeat=0;
    for(const old of recent){
      const delta=bearing-Math.atan2(old.z-player.z,old.x-player.x);
      repeat+=Math.max(0,Math.cos(delta))*.9+Math.max(0,1-distance(old,p)/4)*1.7;
    }
    // Path length is a soft preference: do not cluster enemies near the
    // player just because a much farther anchor is also legal.
    const travel=Number.isFinite(d)?Math.min(30,Math.abs(d-target)*.32):5;
    return {p,index,score:travel+repeat};
  }).sort((a,b)=>a.score-b.score||a.index-b.index);
  const best=ranked[0].score,shortlist=ranked.filter(r=>r.score<=best+.75).slice(0,3);
  return shortlist[Math.min(shortlist.length-1,Math.floor(clamp(roll,0,.999999)*shortlist.length))].p;
}

export class WaveDirector{
  constructor(round,budget,seed=0){
    this.round=round;this.budget=budget;
    this.profile=profiles[(round-DIRECTOR_ROUND+(mix32(seed) % profiles.length))%profiles.length];
    this.seed=mix32(seed^Math.imul(round,0x9e3779b1));
    // Preserve late-round tempo: a surge can be faster than the original
    // interval, but recovery compensates rather than adding extra enemies.
    // Calm-wave mean release interval stays near the fixed scheduler.
    const baseline=Math.max(.28,1.15-round*.055);
    this.interval=Math.max(.20,Math.min(this.profile.interval,baseline*.68));
    const cycle=baseline*this.profile.size*1.10;
    this.relief=Math.max(.75,Math.min(this.profile.relief,cycle-this.interval*(this.profile.size-1)));
    this.rawPressure=0;this.pressureSampleTime=0;
    this.accepted=0;this.rejected=0;this.consecutiveFailures=0;
    this.phase='build';this.pressure=0;this.highPressure=false;
    this.reliefExtension=0;this.clock=0;this.recent=[];
    this.group=0;this.inGroup=0;
  }
  tick(dt,rawPressure){
    this.clock+=dt;
    this.pressureSampleTime=Math.max(0,this.pressureSampleTime-dt);
    if(!this.pressureSampleTime){
      this.rawPressure=typeof rawPressure==='function'?rawPressure():rawPressure;
      this.pressureSampleTime=.24;
    }
    this.pressure+=(this.rawPressure-this.pressure)*(1-Math.exp(-dt*2.5));
    if(this.pressure>=5.5)this.highPressure=true;
    else if(this.pressure<=3.5)this.highPressure=false;
  }
  // Called only when the ordinary spawn timer and alive guard permit a spawn.
  // Recovery holds cannot renew themselves while the same group is pending.
  ready(dt){
    if(this.phase==='cleanup')return false;
    if(this.phase==='relief'&&this.highPressure&&this.reliefExtension<MAX_RELIEF_EXTENSION-1e-8){
      this.reliefExtension=Math.min(MAX_RELIEF_EXTENSION,this.reliefExtension+dt);
      return false;
    }
    return true;
  }
  nextType(enemies,slot){
    // Slot-indexed composition is unaffected by retries, gunshots or pickup RNG.
    const recipe=this.profile.recipe;
    const desired=recipe[(slot+(this.seed%recipe.length))%recipe.length];
    const cap=DIRECTOR_CAPS[desired];
    if(this.consecutiveFailures>=2)return 'shambler';
    return cap&&enemies.filter(e=>!e.dead&&e.type===desired).length>=cap?'shambler':desired;
  }
  reject(){
    this.rejected++;this.consecutiveFailures++;
    return .5;
  }
  accept(position){
    this.accepted++;this.consecutiveFailures=0;this.inGroup++;
    this.recent.push({x:position.x,z:position.z});
    if(this.recent.length>3)this.recent.shift();
    if(this.accepted>=this.budget){this.phase='cleanup';return this.interval;}
    if(this.inGroup>=this.profile.size){
      this.phase='relief';this.group++;this.inGroup=0;this.reliefExtension=0;
      return this.relief;
    }
    this.phase='surge';
    return this.interval;
  }
  // Rank already-validated candidates, never invent an anchor or override
  // concealment/clearance. Favor plausible nearby routes and diversify recent
  // approach directions within those constraints.
  selectSpawn(points,player,roll,routeDistance){
    return rankIngress(points,player,roll,routeDistance,this.recent);
  }
  snapshot(){
    return {id:this.profile.id,label:this.profile.label,phase:this.phase,group:this.group+1,
      accepted:this.accepted,rejected:this.rejected,pressure:this.pressure,highPressure:this.highPressure,
      reliefExtension:this.reliefExtension,clock:this.clock,interval:this.interval,relief:this.relief};
  }
}

// One scheduler at runtime. Legacy WaveDirector remains available as an
// explicit comparison/rollback mode. Authored plans use the same legal
// spawn ranking and sampled pressure diagnostics, but their own bounded
// exposed-contact recovery, not a second relief hold.
export class AuthoredWaveDirector extends WaveDirector{
  constructor(round,budget,seed){
    super(Math.max(round,DIRECTOR_ROUND),budget,seed);
    this.round=round;
    const plan=createWavePlan(round,seed);
    if(!plan||plan.total!==budget)throw Error('Invalid authored wave budget');
    this.horde=new HordeDirector(plan);this.plan=plan;
    this.profile={id:plan.encounter.id,label:plan.encounter.name};
    this.interval=plan.cadence;this.relief=plan.groups[1]?.delay??FIRST_DELAY;
    this.phase='warning';
  }
  nextType(enemies,slot){return this.horde.nextType(slot,enemies);}
  reject(){this.rejected++;this.horde.rejectSpawn();this.consecutiveFailures=this.horde.retries;this.phase='blocked';return .5;}
  ready(){return true;}
  advance(slot,timer,dt,alive){
    const schedule=this.horde.advanceSchedule(slot,timer,dt,alive);
    const view=this.horde.view(slot,schedule.timer,alive);this.phase=view.phase;this.group=view.group-1;
    return schedule;
  }
  accept(position,enemies,player,canThreaten){
    this.accepted++;this.consecutiveFailures=0;
    this.recent.push({x:position.x,z:position.z});if(this.recent.length>3)this.recent.shift();
    const timer=this.horde.afterSpawn(this.accepted,position,enemies,player,canThreaten);
    const view=this.horde.view(this.accepted,timer,enemies.filter(e=>!e.dead).length);this.phase=view.phase;this.group=view.group-1;
    return timer;
  }
  view(slot,timer,alive){return this.horde.view(slot,timer,alive);}
}
