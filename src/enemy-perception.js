import { appendObservation } from './advanced-infected.js';
// Infected perception is simulation-side and deterministic. Audio playback,
// camera settings and cosmetic random draws cannot change these decisions.
export const PERCEPTION_ROUND=9;
export const NOISE_LIMIT=40, NOISE_LIFE=1.4;
export const NOISE_RADIUS=Object.freeze({
  pistol:25,smg:27,shotgun:32,explosion:36,melee:5,walk:4,sprint:9,aim:2.5,call:15,repair:7
});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const point=p=>({x:p.x,z:p.z});
const traits=Object.freeze({
  relentless:{pace:1,accel:4.0,turn:5.0,memory:7,hearing:1},
  aggressive:{pace:1,accel:6.0,turn:7.0,memory:6,hearing:1},
  stalker:{pace:.88,accel:2.8,turn:4.5,memory:8,hearing:1.15},
  erratic:{pace:.94,accel:3.4,turn:4.8,memory:6,hearing:.95},
  tracker:{pace:.98,accel:5,turn:7.2,memory:9,hearing:1.35},
  ambusher:{pace:.91,accel:3.5,turn:5,memory:7,hearing:1.15},
  heavy:{pace:.98,accel:2.1,turn:2.6,memory:8,hearing:.9},
  caller:{pace:.94,accel:2.5,turn:3.2,memory:8,hearing:1.05}
});
const pools={
  shambler:['relentless','erratic','stalker'],runner:['aggressive','aggressive','stalker'],
  crawler:['ambusher','ambusher','erratic'],k9:['tracker','tracker','aggressive'],
  brute:['heavy','heavy','relentless'],mutant:['caller','caller','heavy']
};
const eyes={
  shambler:[12,.12],runner:[15,.04],crawler:[10,.02],k9:[16,-.35],brute:[12,.15],mutant:[14,.08]
};
export function personalityFor(enemy){
  const pool=pools[enemy.type]||pools.shambler;
  const seed=(Math.imul(enemy.id||1,0x9e3779b1)^(enemy.appearanceSeed||0))>>>0;
  return pool[seed%pool.length];
}
export function personalityProfile(enemy){return traits[enemy.aiPersonality]||traits[personalityFor(enemy)];}
export function createAwareness(enemy){
  return {state:'listen',lastKnown:null,goal:null,blind:0,everDetected:false,scan:(enemy.id%5)*.025,
    lastNoise:0,searchStep:0,ambushLeft:0,ambushCooldown:0,surge:0,callCooldown:0,callPose:0,
    planWait:0,planAge:0,pace:0,clock:0,rallyTime:0,lastSeen:null,lastSeenClock:0,observedVelocity:{x:0,z:0}};
}
export function canSeePlayer(enemy,player,powered,clear){
  const [range,cone]=eyes[enemy.type]||eyes.shambler;
  const dx=player.x-enemy.x,dz=player.z-enemy.z,d=Math.hypot(dx,dz);
  // Power is a coarse bunker-visibility modifier, not a rendered light probe.
  const limit=range*(powered?1:enemy.type==='k9'?.94:.76);
  if(d>limit)return false;
  if(d>2.2){
    const threshold=enemy.awareness?.state==='track'?Math.min(cone,-.25):cone;
    const dot=(dx*Math.sin(enemy.yaw||0)+dz*Math.cos(enemy.yaw||0))/d;
    if(dot<threshold)return false;
  }
  return clear(enemy,player);
}
export function bestHeardNoise(enemy,noises,now,clear){
  const sense=enemy.awareness,hearing=personalityProfile(enemy).hearing;
  let best=null,score=-Infinity,latest=sense.lastNoise;
  for(const n of noises){
    if(n.id<=sense.lastNoise||now-n.time>NOISE_LIFE)continue;
    latest=Math.max(latest,n.id);
    if(n.emitter===enemy.id)continue;
    const d=dist(enemy,n),range=n.radius*hearing;
    if(d>=range)continue;
    // Occlusion is deliberately approximate: walls attenuate, not silence.
    const strength=range*(clear(enemy,n)?1:.42)-d;
    if(strength>0&&strength+(n.time-now)*2>score){best=n;score=strength+(n.time-now)*2;}
  }
  sense.lastNoise=latest;
  return best;
}
export function searchPoint(enemy,goal,step,pathOpen){
  const base=(enemy.id%8)*Math.PI/4+step*2.399963;
  for(let i=0;i<8;i++){
    const angle=base+i*Math.PI/4,p={x:goal.x+Math.cos(angle)*1.7,z:goal.z+Math.sin(angle)*1.7};
    if(dist(enemy,p)>.65&&pathOpen(enemy,p,enemy.radius))return p;
  }
  return null;
}

// Advance on gameplay time only. Known locations are snapshots, never
// references to the mutable player object. Unseen enemies use a bounded
// last-known search; the explicit rally state prevents endless-wave stalls.
export function advanceAwareness(enemy,dt,{player,powered,now,noises,visionClear,hearingClear,pathOpen,coverNearby,cleanup,intelligence=false}){
  enemy.aiPersonality ||= personalityFor(enemy);
  const s=enemy.awareness ||= createAwareness(enemy),trait=personalityProfile(enemy);
  s.clock+=dt;s.blind+=dt;s.scan-=dt;
  s.rallyTime=s.state==='rally'?s.rallyTime+dt:0;
  s.callPose=Math.max(0,s.callPose-dt);
  s.ambushCooldown=Math.max(0,s.ambushCooldown-dt);
  s.surge=Math.max(0,s.surge-dt);s.callCooldown=Math.max(0,s.callCooldown-dt);
  s.planWait=Math.max(0,s.planWait-dt);
  if(s.state==='ambush'){
    s.ambushLeft=Math.max(0,s.ambushLeft-dt);
    if(!s.ambushLeft||enemy.stagger>0){s.state='investigate';s.ambushLeft=0;}
  }
  if(s.scan>0)return false;
  s.scan=.20+(enemy.id%3)*.025;
  const wasTracking=s.state==='track',wasAmbushing=s.state==='ambush';
  const sees=canSeePlayer(enemy,player,powered,visionClear);
  if(sees){
    // Only infer movement from two consecutive visual observations, never
    // from global input, hidden footsteps or a discontinuous reacquisition.
    const age=s.clock-s.lastSeenClock;
    const vx=wasTracking&&s.lastSeen&&age>0?(player.x-s.lastSeen.x)/age:0;
    const vz=wasTracking&&s.lastSeen&&age>0?(player.z-s.lastSeen.z)/age:0;
    s.observedVelocity=Math.hypot(vx,vz)<=7?{x:vx,z:vz}:{x:0,z:0};
    s.lastSeen=point(player);s.lastSeenClock=s.clock;
    if(intelligence)appendObservation(s,player);
    // Visual contact outranks sound. Consume the watermark without tracing
    // every shot through the map for enemies already looking at the player.
    for(const n of noises)s.lastNoise=Math.max(s.lastNoise,n.id);
    s.state='track';s.lastKnown=point(player);s.goal=point(player);s.blind=0;s.everDetected=true;s.searchStep=0;s.rallyTime=0;
    if(wasAmbushing){s.surge=.8;s.ambushLeft=0;}
    return !wasTracking;
  }
  s.observedVelocity={x:0,z:0};
  const heard=bestHeardNoise(enemy,noises,now,hearingClear);
  const timeout=cleanup?2.5:s.everDetected?trait.memory:1.25;
  // Fresh sound can start another bounded investigation after a period of
  // fallback pursuit. During cleanup, fallback persists until visual contact.
  if(s.state==='rally'){
    if(!cleanup&&heard&&(!s.everDetected||s.rallyTime>=2.5)){
      s.state='investigate';s.blind=0;s.rallyTime=0;
    }else return false;
  }else if(s.blind>=timeout&&!(heard&&!s.everDetected&&!cleanup)){
    s.state='rally';s.goal=null;s.ambushLeft=0;s.rallyTime=0;return false;
  }
  if(wasTracking){s.state='investigate';s.goal=s.lastKnown&&point(s.lastKnown);}
  // While hidden, sounds point to their actual source (a grenade can distract).
  // Repeated stimuli do not indefinitely renew the current search budget.
  if(heard){
    if(!s.everDetected&&!cleanup)s.blind=0;
    // A stationary repeating sound does not continually reset local search.
    const changed=!s.lastKnown||dist(s.lastKnown,heard)>.65;
    if(changed||s.state==='listen'||s.state==='track'||s.state==='investigate'&&!s.goal){
      s.lastKnown=point(heard);s.goal=point(heard);s.searchStep=0;
      if(!wasAmbushing||dist(enemy,heard)<3){s.state='investigate';s.ambushLeft=0;}
    }
    s.everDetected=true;
  }
  if(s.state==='ambush')return false;
  if(s.goal&&dist(enemy,s.goal)<(enemy.radius>.32?1.45:1.0)&&hearingClear(enemy,s.goal)){
    s.state='search';s.goal=s.lastKnown&&s.searchStep<2?searchPoint(enemy,s.lastKnown,s.searchStep++,pathOpen):null;
  }
  if(!cleanup&&enemy.type==='crawler'&&enemy.aiPersonality==='ambusher'&&!enemy.lostParts&&!enemy.stagger&&
      !s.ambushCooldown&&s.lastKnown&&dist(enemy,s.lastKnown)<3&&
      (s.state==='investigate'||s.state==='search')&&coverNearby(enemy)){
    s.state='ambush';s.ambushLeft=1.35;s.ambushCooldown=8;
  }
  return false;
}
export function turnToward(yaw,desired,maxStep){
  const delta=Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw));
  return yaw+clamp(delta,-maxStep,maxStep);
}
export function movementPace(enemy,dt,desired=true){
  const s=enemy.awareness,t=personalityProfile(enemy);
  let target=desired?t.pace:0;
  if(desired&&enemy.aiPersonality==='erratic')target*=.90+.10*Math.sin(s.clock*3+(enemy.id%7));
  if(desired&&s.surge>0)target=Math.min(1.12,target+.20);
  s.pace+=clamp(target-s.pace,-t.accel*dt,t.accel*dt);
  return s.pace;
}
