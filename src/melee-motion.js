// Presentation-only melee motion. The existing simulation event is the
// authority for contact; this module does not calculate reach or damage.
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const ease=t=>t*t*(3-2*t);
export const MELEE_DURATION=.44;
export const MELEE_CONTACT=.065;
const fields=['x','y','z','pitch','yaw','roll','stow','wrist'];
// Camera-relative, stylized animation keys. Contact occurs early to match
// the game's immediate confirmed hit. The two paths differ only in recovery.
const lead=[
  [0,    [-.32,-.38,-.57, .18, .19, .36,.18, .08]],
  [.035, [-.22,-.20,-.65,-.12, .05,-.24,.68, .00]],
  [MELEE_CONTACT,[-.065,-.12,-.72,-.27,-.18,-1.00,1,-.15]],
];
const hit=[
  [.11,  [.04,-.15,-.69,-.15,-.28,-1.32,1,.20]],
  [.17,  [.09,-.21,-.63, .07,-.16,-1.45,.93,.05]],
  [.25,  [-.08,-.29,-.59, .14,.10,-.71,.65,-.02]],
  [.34,  [-.25,-.37,-.56, .19,.24,.10,.26,.06]],
  [.44,  [-.34,-.57,-.54, .22,.30,.38,0, .08]],
];
const miss=[
  [.12,  [.17,-.15,-.73,-.20,-.33,-1.68,1,-.08]],
  [.19,  [.26,-.24,-.66, .08,-.36,-2.15,.96,.12]],
  [.27,  [.08,-.32,-.61, .18,-.08,-1.38,.63,.02]],
  [.36,  [-.23,-.40,-.57, .19,.18,-.15,.23,.06]],
  [.44,  [-.34,-.57,-.54, .22,.30,.38,0, .08]],
];
const hitKeys=[...lead,...hit],missKeys=[...lead,...miss];
const neutral=Object.freeze({visible:false,x:0,y:0,z:0,pitch:0,yaw:0,roll:0,stow:0,wrist:0});
export function sampleMeleePose(age,connected=false){
  if(!Number.isFinite(age)||age<0||age>=MELEE_DURATION)return neutral;
  const keys=connected?hitKeys:missKeys;
  let a=keys[0],b=keys[1];
  for(let i=1;i<keys.length;i++){
    a=keys[i-1];b=keys[i];
    if(age<=b[0])break;
  }
  const mix=ease(clamp((age-a[0])/(b[0]-a[0]),0,1));
  const pose={visible:true};
  for(let i=0;i<fields.length;i++)pose[fields[i]]=a[1][i]+(b[1][i]-a[1][i])*mix;
  return pose;
}

// One bounded impulse. The first rendered frame is allowed to present the
// contact pose even on a slow frame; elapsed time itself never stalls.
export class MeleeMotion {
  constructor(){this.reset();}
  start(hit=false){this.age=0;this.connected=!!hit;this.fresh=true;}
  reset(){this.age=MELEE_DURATION;this.connected=false;this.fresh=false;}
  update(dt=0){
    this.age=Math.min(MELEE_DURATION,this.age+clamp(Number.isFinite(dt)?dt:0,0,.1));
    const presented=this.fresh?Math.min(this.age,MELEE_CONTACT):this.age;
    this.fresh=false;
    return sampleMeleePose(presented,this.connected);
  }
}
