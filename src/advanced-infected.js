// Deterministic, observation-limited late-game intelligence.
// The simulation remains authoritative for collisions, damage and wave counts.
export const INTELLIGENCE_ROUND=13, WARDEN_ROUND=15;
export const MAX_CUTOFFS=2, MAX_OBSERVATIONS=24, SIGNAL_TELL=.85;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const dot=(a,b)=>a.x*b.x+a.z*b.z;
const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
export function eliteForSlot(round,slot,enemies,failures=0){
  if(round<INTELLIGENCE_ROUND||failures>=2)return null;
  const living=enemies.filter(e=>!e.dead);
  if(round>=WARDEN_ROUND&&slot%12===7&&!living.some(e=>e.variant==='warden')&&living.filter(e=>e.type==='mutant').length<2)return {type:'mutant',variant:'warden'};
  if(slot%10===3&&!living.some(e=>e.variant==='stalker'))return {type:'runner',variant:'stalker'};
  return null;
}
export function appendObservation(s,p){
  const list=s.observations??=[];
  const last=list.at(-1);
  if(!last||dist(last,p)>.35||s.clock-last.time>.6)list.push({x:p.x,z:p.z,time:s.clock});
  if(list.length>MAX_OBSERVATIONS)list.splice(0,list.length-MAX_OBSERVATIONS);
}
export function routeLength(from,points){
  let sum=0,previous=from;
  for(const p of points){sum+=dist(previous,p);previous=p;}
  return sum;
}
// Forecast only along collision-checked movement from a recent visual sample.
// A previously observed continuation can suggest a turn at a blocked corridor,
// but no unseen live player coordinates, input or velocity are consulted.
export function cutoffForecast(enemy,reach,turnRate,pathOpen,reserved=[],pace=1){
  const s=enemy.awareness,v=s?.observedVelocity,origin=s?.lastSeen;
  if(!finitePoint(v)||!finitePoint(origin)||s.state!=='track'||s.clock-s.lastSeenClock>.35)return null;
  const speed=Math.hypot(v.x,v.z);
  if(speed<1.6||speed>7||dist(enemy,origin)<2.2||dist(enemy,origin)>14)return null;
  const unit={x:v.x/speed,z:v.z/speed},stride=.45;
  let p={x:origin.x,z:origin.z},heading=unit,elapsed=0,turned=false,best=null;
  for(let i=0;i<30&&elapsed<1.9;i++){
    let next={x:p.x+heading.x*stride,z:p.z+heading.z*stride};
    if(!pathOpen(p,next,.3)){
      if(turned)break;
      const history=s.observations||[];
      let turn=null;
      for(let j=0;j<history.length-1;j++){
        if(dist(p,history[j])>.9)continue;
        const a=history[j],b=history[j+1],d=dist(a,b);
        if(d<.3)continue;
        const h={x:(b.x-a.x)/d,z:(b.z-a.z)/d};
        if(dot(h,heading)<-.1)continue;
        const q={x:p.x+h.x*stride,z:p.z+h.z*stride};
        if(pathOpen(p,q,.3)){turn=h;break;}
      }
      if(!turn)break;
      turned=true;heading=turn;next={x:p.x+heading.x*stride,z:p.z+heading.z*stride};
    }
    p=next;elapsed+=stride/speed;
    if(elapsed<.6||reserved.some(q=>dist(q,p)<1.35)||!pathOpen(p,p,enemy.radius))continue;
    const d=dist(enemy,p),angle=Math.atan2(p.x-enemy.x,p.z-enemy.z);
    const rotation=Math.abs(Math.atan2(Math.sin(angle-enemy.yaw),Math.cos(angle-enemy.yaw)))/Math.max(.1,turnRate);
    const eta=rotation*.7+Math.max(0,d-reach*.45)/Math.max(.1,enemy.speed*pace)+.14;
    const slack=elapsed-eta;
    if(d<.5||slack<-.15)continue;
    if(!best||slack>best.slack)best={goal:{...p},origin:{x:origin.x,z:origin.z},velocity:{x:v.x,z:v.z},horizon:elapsed,slack,rotation,pace};
  }
  return best;
}
export function commitmentValid(route,enemy,now,sees){
  if(!route||!['cutoff','conceal'].includes(route.role)||enemy.dead||enemy.arrival>0||enemy.action||enemy.lostParts||enemy.lameSide||enemy.stagger>0||enemy.aiReplanDelay>0||now>=route.expires)return false;
  const s=enemy.awareness;
  if(route.role==='cutoff'&&sees&&s?.lastSeenClock>route.sampleClock&&finitePoint(s.observedVelocity)){
    const v=s.observedVelocity;
    if(Math.hypot(v.x,v.z)>1.4&&dot(v,route.velocity)<-.25*Math.hypot(v.x,v.z)*Math.hypot(route.velocity.x,route.velocity.z))return false;
  }
  return true;
}
export function anticipateSwipe(enemy,reach,windup,pathOpen){
  const s=enemy.awareness,v=s?.observedVelocity,p=s?.lastSeen;
  if(s?.state!=='track'||!finitePoint(v)||!finitePoint(p)||s.clock-s.lastSeenClock>.30)return null;
  const speed=Math.hypot(v.x,v.z),d=dist(enemy,p);
  if(speed<1.6||speed>7||d<=reach||d>reach+speed*windup+.15)return null;
  const q={x:p.x+v.x*(windup+s.clock-s.lastSeenClock),z:p.z+v.z*(windup+s.clock-s.lastSeenClock)};
  if(dist(enemy,q)>=reach*.9||dist(enemy,q)>=d||!pathOpen(p,q,.3)||!pathOpen(enemy,q,.05))return null;
  return q;
}
export function concealGoal(enemy,known,open,occluded,reserved=[]){
  if(!known||dist(enemy,known)<3.5||dist(enemy,known)>10)return null;
  const base=Math.atan2(known.z-enemy.z,known.x-enemy.x);
  for(const delta of [Math.PI/3,-Math.PI/3,Math.PI/2,-Math.PI/2]){
    const a=base+delta,p={x:enemy.x+2*Math.cos(a),z:enemy.z+2*Math.sin(a)};
    if(dist(p,known)>dist(enemy,known)+.3||reserved.some(q=>dist(q,p)<1.35)||!open(enemy,p,enemy.radius)||!occluded(p,known))continue;
    return p;
  }
  return null;
}
export function signalRecipients(warden,enemies,heard,cleanup=false){
  if(cleanup)return [];
  return enemies.filter(e=>e!==warden&&!e.dead&&!e.variant&&!e.arrival&&!e.listening&&!e.action&&e.awareness&&
    e.awareness.state!=='track'&&(!e.awareness.everDetected||e.awareness.blind>=1.2)&&
    (e.awareness.state!=='rally'||e.awareness.rallyTime>=2.5)&&
    dist(e,warden)<12&&heard(e,warden))
    .sort((a,b)=>dist(a,warden)-dist(b,warden)||a.id-b.id).slice(0,6);
}
export function receiveSignal(enemy,report){
  const s=enemy.awareness;
  if(!s||!finitePoint(report))return false;
  s.state='investigate';s.lastKnown={x:report.x,z:report.z};s.goal={...s.lastKnown};
  s.everDetected=true;s.blind=0;s.rallyTime=0;s.searchStep=0;s.ambushLeft=0;
  s.observedVelocity={x:0,z:0};s.lastSeen=null;s.planWait=0;
  return true;
}
