// Pressure ruptures: a bounded, deterministic environmental encounter.
// Simulation time only; the scheduler never draws RNG or changes spawn slots.
export const RUPTURE_ROUND=6, RUPTURE_RADIUS=3.2, RUPTURE_WARNING=3.4;
export const RUPTURE_FIRST_DELAY=14, RUPTURE_COOLDOWN=28, RUPTURE_RETRY=2;
const EPS=1e-8;

export function ruptureLimit(round){
  return round<RUPTURE_ROUND?0:round<12?1:2;
}

// A straight, collision-checked path gives even a tired/aiming player a
// conservative escape option. If there is no such path, defer the warning.
export function hasRuptureEscape(origin,pathOpen){
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12, r=RUPTURE_RADIUS+.55;
    const end={x:origin.x+Math.cos(a)*r,z:origin.z+Math.sin(a)*r};
    if(pathOpen(origin,end,.3))return true;
  }
  return false;
}

export function ruptureDamage(zone,target,maximum,clear){
  if(!zone)return 0;
  const d=Math.hypot(target.x-zone.x,target.z-zone.z);
  if(d>=zone.radius||!clear(zone,target))return 0;
  // Meaningful even near the boundary, but never an instant full-health kill.
  return Math.ceil(maximum*(1-.5*d/zone.radius));
}

export class PressureRuptures{
  constructor(enabled=true){this.enabled=enabled;this.clear();}
  clear(){this.left=0;this.timer=0;this.warning=null;}
  beginWave(round){
    this.clear();this.left=this.enabled?ruptureLimit(round):0;this.timer=RUPTURE_FIRST_DELAY;
  }
  // Archive playback grants a genuine breather; a warned rupture is spent.
  cancelWarning(){if(this.warning){this.warning=null;this.timer=RUPTURE_COOLDOWN;}}
  advance(dt,player,eligible){
    if(this.warning){
      const old=this.warning.seconds;
      this.warning.seconds=Math.max(0,old-dt);
      if(this.warning.seconds<=EPS){
        const zone={...this.warning,seconds:0};this.warning=null;this.timer=RUPTURE_COOLDOWN;
        return {type:'burst',zone};
      }
      if(old>1+EPS&&this.warning.seconds<=1+EPS)return {type:'urgent',zone:{...this.warning}};
      return null;
    }
    if(!this.left)return null;
    this.timer=Math.max(0,this.timer-dt);
    if(this.timer>EPS)return null;
    if(!eligible()){this.timer=RUPTURE_RETRY;return null;}
    this.warning={x:player.x,y:.18,z:player.z,radius:RUPTURE_RADIUS,seconds:RUPTURE_WARNING};
    this.left--;
    return {type:'warning',zone:{...this.warning}};
  }
}
