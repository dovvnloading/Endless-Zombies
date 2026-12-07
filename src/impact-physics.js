import { stanceHeight } from './infected-damage.js';
/* DEAD SIGNAL — bounded, deterministic arcade impact physics (AGPL-3.0). */
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const finite=n=>Number.isFinite(n)?n:0;
const MASS=Object.freeze({shambler:1,runner:.83,brute:2.35,mutant:1.95,crawler:.75,k9:.72});
export const MAX_IMPACT_JOINTS=8;
const MAX_SPEED=8.5;
export const impactMass=enemy=>MASS[enemy.type]||1;

function capVelocity(state){
  const speed=Math.hypot(state.vx,state.vz);
  if(speed>MAX_SPEED){state.vx*=MAX_SPEED/speed;state.vz*=MAX_SPEED/speed;}
}

// These are game-feel coefficients, not a real-world ballistic model.
// Pellets contribute individually, but the speed and joint budgets are bounded.
export function applyInfectedImpact(enemy,amount,{source,contact,direction,headshot=false,exposure=1,lethal=false,bodyImpulse}={}){
  if(!Number.isFinite(amount)||amount<=0||(!direction&&!contact))return null;
  const yaw=finite(enemy.yaw), c=Math.cos(yaw), s=Math.sin(yaw);
  let dx=finite(direction?.x),dz=finite(direction?.z),dy=finite(direction?.y);
  if(!direction && contact){
    dx=-(c*finite(contact.nx)+s*finite(contact.nz));
    dz=-(-s*finite(contact.nx)+c*finite(contact.nz));
    dy=-finite(contact.ny);
  }
  const length=Math.hypot(dx,dy,dz);
  if(length>1e-6){dx/=length;dy/=length;dz/=length;}
  else {dx=-s;dz=-c;dy=0;}
  const mass=impactMass(enemy);
  const blast=source==='grenade', pellet=source==='shotgun';
  const force=(Number.isFinite(bodyImpulse)?clamp(bodyImpulse,0,4):blast?clamp(amount*.033,0,8.5)*clamp(exposure,.0,1)**.5:
    pellet?clamp(amount*.037,.12,1.2):source==='smg'?clamp(amount*.025,.15,1.3):
    source==='melee'?clamp(amount*.035,.04,3.2):clamp(amount*.031,.15,2.1))/mass;
  const state=enemy.impactPhysics??={vx:0,vz:0,lift:0,vy:0,age:0,pitch:0,roll:0,twist:0,joints:[]};
  const residual=Math.exp(-8*state.age);
  const localX=c*dx-s*dz, localZ=s*dx+c*dz;
  const weight=clamp(force*(headshot?1.35:1),0,3.5);
  state.pitch=clamp(state.pitch*residual+(localZ*.19-dy*.10)*weight,-.58,.58);
  state.roll=clamp(state.roll*residual-localX*weight*.22,-.62,.62);
  state.twist=clamp(state.twist*residual+(contact?.side||0)*weight*.13,-.46,.46);
  state.age=0;
  state.vx+=dx*force*(lethal?1.35:1);
  state.vz+=dz*force*(lethal?1.35:1);
  capVelocity(state);
  if(Number.isInteger(contact?.bone)&&contact.bone>=0){
    let joint=state.joints.find(j=>j.bone===contact.bone);
    if(!joint){
      if(state.joints.length>=MAX_IMPACT_JOINTS)state.joints.shift();
      joint={bone:contact.bone,rx:0,ry:0,rz:0,age:0};
      state.joints.push(joint);
    }
    const old=Math.exp(-9*joint.age);
    joint.rx=clamp(joint.rx*old+(localZ-dy*.5)*weight*.42,-1.1,1.1);
    joint.ry=clamp(joint.ry*old+(contact.side||0)*weight*.16,-.5,.5);
    joint.rz=clamp(joint.rz*old-localX*weight*.48,-1.1,1.1);
    joint.age=0;
  }
  state.source=source;
  state.force=force;
  state.direction={x:dx,y:dy,z:dz};
  if(lethal){
    const momentum=Math.hypot(state.vx,state.vz);
    state.deathForce=Math.max(force,momentum);
    state.deathSource=source;
    state.deathDirection=momentum>.05?{x:state.vx/momentum,y:dy,z:state.vz/momentum}:{x:dx,y:dy,z:dz};
    // Only the strongest fatal blasts loft bodies; living hitboxes remain grounded.
    state.vy=blast?clamp(force*.52*clamp(.75+dy*.5,.22,1.25),0,4.0):0;
  }
  return state;
}

// Analytic exponential drag makes motion stable across different fixed-step sizes.
// move must update the body's x/z using the same collision rules as pursuit.
export function advanceInfectedImpact(enemy,dt,move,allowMove=true){
  const state=enemy.impactPhysics;
  if(!state||!Number.isFinite(dt)||dt<=0)return;
  state.age+=dt;
  if(state.contact)state.contact.age+=dt;
  if(state.disturbance)state.disturbance.age+=dt;
  state.slideTime=Math.max(0,(state.slideTime||0)-dt);
  state.contactCooldown=Math.max(0,(state.contactCooldown||0)-dt);
  for(const joint of state.joints)joint.age+=dt;
  state.joints=state.joints.filter(j=>j.age<.85);
  const drag=enemy.dead?(state.lift>.04?2.9:5.1):9.5, decay=Math.exp(-drag*dt);
  const factor=(1-decay)/drag, dx=state.vx*factor,dz=state.vz*factor;
  if(allowMove&&Math.hypot(dx,dz)>.00005){
    const x=enemy.x,z=enemy.z;
    const contact=move(dx,dz);
    // Lose blocked components; do not accumulate pressure behind walls.
    if(Math.abs(enemy.x-x-dx)>.0001)state.vx*=.15;
    if(Math.abs(enemy.z-z-dz)>.0001)state.vz*=.15;
    if(contact?.normal){
      const n=contact.normal, dot=state.vx*n.x+state.vz*n.z;
      if(dot<0){state.vx-=dot*n.x;state.vz-=dot*n.z;}
    }
  }
  state.vx*=decay;state.vz*=decay;
  if(Math.abs(state.vx)<.012)state.vx=0;
  if(Math.abs(state.vz)<.012)state.vz=0;
  if(enemy.dead&&(state.vy!==0||state.lift>0)){
    state.lift+=state.vy*dt-8*dt*dt;
    state.vy-=16*dt;
    if(state.lift<=0){
      state.lift=0;
      const speed=-state.vy;
      state.vy=speed>1.5?Math.min(.85,speed*.20):0;
      if(speed>1.1)state.landing={speed,sequence:(state.landing?.sequence||0)+1};
    }
  }
}

function envelope(age){return age<.85?Math.exp(-7.8*age)*Math.cos(17*age):0;}

// Sweep horizontal body discs. Ignore existing overlaps when moving apart;
// otherwise stop at the first contact instead of passing through the target.
export function sweepImpactBody(origin,delta,other,radius){
  const x=origin.x-other.x,z=origin.z-other.z;
  const a=delta.x**2+delta.z**2,b=x*delta.x+z*delta.z,c=x*x+z*z-radius*radius;
  if(a<1e-10||b>=0)return null;
  const disc=b*b-a*c;if(disc<0)return null;
  const t=c<=0?0:(-b-Math.sqrt(disc))/a;
  if(t<0||t>1)return null;
  let nx=x+delta.x*t,nz=z+delta.z*t;
  const length=Math.hypot(nx,nz);
  if(length>1e-6){nx/=length;nz/=length;}else{nx=-delta.x/Math.sqrt(a);nz=-delta.z/Math.sqrt(a);}
  return {t,normal:{x:nx,z:nz}};
}

export function recordBodyContact(enemy,normal,speed,kind){
  const state=enemy.impactPhysics;if(!state||speed<.9)return false;
  if((state.contactCooldown||0)>0)return false;
  const yaw=finite(enemy.yaw),c=Math.cos(yaw),s=Math.sin(yaw);
  const strength=clamp(speed*.12,.12,.72);
  state.contact={age:0,pitch:(s*normal.x+c*normal.z)*strength,roll:-(c*normal.x-s*normal.z)*strength,kind};
  state.contactCooldown=.24;
  return true;
}

// A second explosion can disturb a recent corpse without re-entering damage,
// scoring or pickup logic. Its checked fall corridor is retained.
export function disturbCorpse(enemy,amount,direction,exposure,source='grenade'){
  const state=enemy.impactPhysics;if(!enemy.dead||!state||!enemy.deathFall)return null;
  const physics=applyInfectedImpact(enemy,amount,{source,direction,exposure});
  if(!physics)return null;
  if(source==='grenade')physics.vy=Math.max(physics.vy,clamp(physics.force*.39*clamp(.8+direction.y*.45,.2,1.25),0,2.9));
  physics.disturbance={age:0,sequence:(physics.disturbance?.sequence||0)+1,force:physics.force,source};
  physics.slideTime=Math.max(physics.slideTime||0,source==='grenade'?.85:.28);
  return physics;
}

export function deathFallProgress(fall,force,age){
  const duration=fall.low?.46:clamp(.72-force*.035,.40,.71);
  const t=clamp(age/duration,0,1);
  return {duration,t,fall:Math.sin(t*Math.PI/2)};
}

export function corpseContactPoint(enemy){
  const fall=enemy.deathFall, state=enemy.impactPhysics;
  if(!fall?.clear)return {x:enemy.x,y:.32+(state?.lift||0),z:enemy.z};
  const t=deathFallProgress(fall,state?.deathForce||0,enemy.deathAge).fall;
  const height=fall.stanceHeight||stanceHeight(enemy);
  const reach=(fall.low?.28:height*.48)*t;
  return {x:enemy.x-(fall.low?Math.cos(fall.yaw)*fall.sign:Math.sin(fall.yaw))*reach,
    y:(state?.lift||0)+Math.max(.22,height*.5*(1-t)),
    z:enemy.z+(fall.low?Math.sin(fall.yaw)*fall.sign:-Math.cos(fall.yaw))*reach};
}

// Shared by the mesh and the authoritative per-bone shot intersection.
export function sampleImpactReaction(model,pose,state){
  if(!state)return;
  const root=pose[model.parts.pelvis],chest=pose[model.parts.torso],head=pose[model.parts.head];
  const k=envelope(state.age), lag=envelope(Math.max(0,state.age-.045));
  root.rx+=state.pitch*k*.33;root.rz+=state.roll*k*.36;
  chest.rx+=state.pitch*k;chest.rz+=state.roll*k;chest.ry+=state.twist*k;
  head.rx+=state.pitch*lag*.62;head.rz+=state.roll*lag*.66;head.ry-=state.twist*lag*.44;
  for(const side of ['left','right']){
    const arm=pose[model.parts[side+'Arm']],fore=pose[model.parts[side+'Forearm']];
    if(arm){arm.rx-=state.pitch*lag*.56;arm.rz+=state.roll*lag*.45;}
    if(fore)fore.rx+=state.pitch*lag*.48;
  }
  // A second independent spring represents a shoulder hitting a wall or body.
  if(state.contact){
    const w=envelope(state.contact.age), pitch=state.contact.pitch*w, roll=state.contact.roll*w;
    chest.rx+=pitch;chest.rz+=roll;head.rx-=pitch*.48;head.rz-=roll*.55;
    for(const side of ['left','right']){
      const leg=pose[model.parts[side+'Thigh']],shin=pose[model.parts[side+'Shin']];
      if(leg){leg.rx-=pitch*.42;leg.rz+=roll*.3;}
      if(shin)shin.rx+=Math.abs(pitch)*.55;
    }
  }
  // Counter-stepping and uneven leg loading communicate balance loss.
  if(state.age<.55){
    const b=Math.sin(Math.PI*clamp(state.age/.55,0,1))*Math.min(.55,Math.hypot(state.pitch,state.roll));
    if(model.type!=='crawler'&&model.type!=='k9'){
      root.y-=b*.09;
      const side=state.roll<0?'left':'right',other=side==='left'?'right':'left';
      pose[model.parts[side+'Thigh']].rx-=b*.8;
      pose[model.parts[side+'Shin']].rx+=b*1.15;
      pose[model.parts[other+'Thigh']].rx+=b*.38;
    }
  }
  for(const j of state.joints){
    const p=pose[j.bone];if(!p)continue;
    const w=envelope(j.age);p.rx+=j.rx*w;p.ry+=j.ry*w;p.rz+=j.rz*w;
  }
}

// Cosmetic follow-up shots use a small union of spheres along the same
// checked fall direction. This is deliberately not an authoritative damage
// hitbox: living targets and cover retain priority in the shooter.
export function intersectCorpse(enemy,origin,ray,limit){
  if(!enemy.dead||enemy.shattered||!enemy.deathFall||!enemy.impactPhysics||enemy.deathAge>2.8)return null;
  const f=enemy.deathFall, state=enemy.impactPhysics;
  const fall=deathFallProgress(f,state.deathForce||0,enemy.deathAge).fall;
  const theta=f.clear?fall*Math.PI/2:0;
  const dx=f.low?-Math.cos(f.yaw)*f.sign:-Math.sin(f.yaw);
  const dz=f.low?Math.sin(f.yaw)*f.sign:-Math.cos(f.yaw);
  let nearest=limit;
  const height=f.stanceHeight||stanceHeight(enemy),radius=enemy.radius||.32;
  const broad=height+radius+.4;
  // Cheap ray-to-root broad phase, including low and airborne actors.
  const rootX=enemy.x-origin.x,rootY=(state.lift||0)+height*.45-origin.y,rootZ=enemy.z-origin.z;
  const projected=clamp(rootX*ray.x+rootY*ray.y+rootZ*ray.z,0,limit);
  if((rootX-ray.x*projected)**2+(rootY-ray.y*projected)**2+(rootZ-ray.z*projected)**2>broad*broad)return null;
  for(const [fraction,scale] of [[.22,.68],[.45,.85],[.68,.82],[.88,.56]]){
    const reach=f.low?height*fraction*.34*fall:height*fraction*Math.sin(theta);
    const y=(state.lift||0)+(f.low?.19+height*fraction*(1-fall)*.65:
      f.clear?.15*fall+height*fraction*Math.cos(theta):.15+height*fraction*(1-.55*fall));
    const x=enemy.x+dx*reach,z=enemy.z+dz*reach;
    const ox=origin.x-x,oy=origin.y-y,oz=origin.z-z,r=radius*scale;
    const b=ox*ray.x+oy*ray.y+oz*ray.z,c=ox*ox+oy*oy+oz*oz-r*r,disc=b*b-c;
    if(disc<0)continue;
    const entry=-b-Math.sqrt(disc),exit=-b+Math.sqrt(disc);
    const distance=entry>=0?entry:exit>=0?0:Infinity;
    if(distance<nearest)nearest=distance;
  }
  return nearest<limit?{distance:nearest}:null;
}

// A corpse's projected fall corridor is checked both at death and when sliding.
// For upright actors a negative pitch tips the top toward local -Z.
export function deathFallClear(origin,fall,pathOpen){
  if(!fall?.clear)return true;
  const {yaw,length,radius,low,sign}=fall;
  const dx=low?-Math.cos(yaw)*sign:-Math.sin(yaw);
  const dz=low?Math.sin(yaw)*sign:-Math.cos(yaw);
  const end={x:origin.x+dx*length,z:origin.z+dz*length};
  const shoulder={x:origin.x+dx*.55,z:origin.z+dz*.55};
  return pathOpen(origin,end,radius)&&(low||pathOpen(shoulder,end,radius+.16));
}

export function chooseDeathFall(enemy,pathOpen){
  const low=enemy.type==='k9'||enemy.type==='crawler'||enemy.damageGaitMode==='crawl', large=enemy.type==='brute'||enemy.type==='mutant';
  const direction=enemy.impactPhysics?.deathDirection, yaw=finite(enemy.yaw);
  const preferred=direction&&Math.hypot(direction.x,direction.z)>.03?Math.atan2(-direction.x,-direction.z):yaw;
  const sign=direction&&(Math.cos(yaw)*direction.x-Math.sin(yaw)*direction.z)>0?-1:1;
  const fall={yaw:low?yaw:preferred,startYaw:yaw,low,sign,clear:true,stanceHeight:stanceHeight(enemy),length:low?.85:large?2.48:2.08,radius:low?.36:large?.48:.36};
  if(low){
    for(const side of [sign,-sign]){
      const candidate={...fall,sign:side};
      if(deathFallClear(enemy,candidate,pathOpen))return candidate;
    }
  }else{
    for(const offset of [0,.25,-.25,.5,-.5,.75,-.75,1]){
      const candidate={...fall,yaw:preferred+offset*Math.PI};
      if(deathFallClear(enemy,candidate,pathOpen))return candidate;
    }
  }
  return {...fall,clear:false};
}

// Quaternion composition in world space: tip along the selected fall
// corridor while preserving the original facing at the beginning. This avoids
// turning every upright infected into a backwards-facing stock death.
function multiplyQuat(a,b){
  return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
    a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
    a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
    a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
}
const yawQuat=y=>[0,Math.sin(y*.5),0,Math.cos(y*.5)];
export function deathOrientation(fall,progress,wobble=0,type='shambler'){
  const yaw=finite(fall.yaw),start=Number.isFinite(fall.startYaw)?fall.startYaw:yaw;
  if(!fall.clear)return yawQuat(start);
  const t=clamp(progress,0,1);
  if(fall.low){
    const angle=fall.sign*(t*(type==='k9'?1.36:.68)-Math.abs(wobble)*.3);
    return multiplyQuat(yawQuat(start),[0,0,Math.sin(angle*.5),Math.cos(angle*.5)]);
  }
  const angle=-Math.PI*.5*t+Math.abs(wobble)*.22;
  return multiplyQuat(multiplyQuat(yawQuat(yaw),[Math.sin(angle*.5),0,0,Math.cos(angle*.5)]),yawQuat(start-yaw));
}
