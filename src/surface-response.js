/* DEAD SIGNAL — stylized environment response. All coefficients are visual
 * and audio tuning, never ballistic penetration or gameplay damage. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const unit=(v,fallback={x:0,y:1,z:0})=>{const l=Math.hypot(v.x,v.y,v.z);return l>1e-8?{x:v.x/l,y:v.y/l,z:v.z/l}:fallback;};
const profiles=Object.freeze({
  masonry:Object.freeze({color:0x66655a,mark:0x6b6456,tint:[.40,.38,.33],sparks:1,chips:5,dust:2,stretch:1.3,restitution:.19,friction:.46,cue:'wall-chip'}),
  steel:Object.freeze({color:0x646967,mark:0x737a73,tint:[.25,.26,.25],sparks:8,chips:2,dust:1,stretch:2.4,restitution:.34,friction:.22,cue:'impact-steel'}),
  wood:Object.freeze({color:0x866343,mark:0x6b4b32,tint:[.44,.32,.23],sparks:0,chips:6,dust:2,stretch:3.1,restitution:.12,friction:.52,cue:'impact-wood'}),
  canvas:Object.freeze({color:0x77715c,mark:0x5b5343,tint:[.48,.43,.34],sparks:0,chips:3,dust:2,stretch:1.1,restitution:.06,friction:.67,cue:'impact-canvas'}),
  water:Object.freeze({color:0x819898,mark:0,tint:[.43,.54,.55],sparks:0,chips:0,dust:0,stretch:1.4,restitution:0,friction:.85,cue:'step-water'})
});
export function surfaceProfile(material){return profiles[material]||profiles.masonry;}

// Calculate the actual outward face normal of the winning world ray.
// Clearance is a conservative in-plane radius before a mark crosses an edge.
export function describeSurface(box,origin,ray,distance){
  if(!box||!Number.isFinite(distance)||distance<0)return null;
  const p={x:origin.x+ray.x*distance,y:origin.y+ray.y*distance,z:origin.z+ray.z*distance};
  const c=Math.cos(box.rotation||0),s=Math.sin(box.rotation||0),cx=(box.minX+box.maxX)*.5,cz=(box.minZ+box.maxZ)*.5;
  const local={x:cx+c*(p.x-cx)-s*(p.z-cz),y:p.y,z:cz+s*(p.x-cx)+c*(p.z-cz)};
  const direction={x:c*ray.x-s*ray.z,y:ray.y,z:s*ray.x+c*ray.z};
  const minY=box.minY??0,maxY=box.maxY??4;
  let normal,clearance;
  if(box.radius){
    const dx=p.x-cx,dz=p.z-cz,r=Math.hypot(dx,dz);
    if(Math.abs(p.y-minY)<1e-5&&ray.y>0){normal={x:0,y:-1,z:0};clearance=box.radius-r;}
    else if(Math.abs(p.y-maxY)<1e-5&&ray.y<0){normal={x:0,y:1,z:0};clearance=box.radius-r;}
    else if(Math.abs(r-box.radius)<1e-5){normal=unit({x:dx,y:0,z:dz});clearance=0;}
    else return null;
  }else{
    const lows={x:box.minX,y:minY,z:box.minZ},highs={x:box.maxX,y:maxY,z:box.maxZ};
    let best=null;
    for(const axis of ['x','y','z'])for(const sign of [-1,1]){
      const error=Math.abs(local[axis]-(sign<0?lows[axis]:highs[axis]));
      const incidence=-sign*direction[axis];
      if(incidence<=1e-7||error>1e-5)continue;
      if(!best||error<best.error-1e-7||Math.abs(error-best.error)<=1e-7&&incidence>best.incidence)best={axis,sign,error,incidence};
    }
    if(!best)return null;
    const n={x:0,y:0,z:0};n[best.axis]=best.sign;
    normal={x:c*n.x+s*n.z,y:n.y,z:-s*n.x+c*n.z};
    clearance=Infinity;
    for(const k of ['x','y','z'])if(k!==best.axis)clearance=Math.min(clearance,local[k]-lows[k],highs[k]-local[k]);
  }
  const incidence=clamp(-dot(ray,normal),0,1);
  if(incidence<=1e-7)return null;
  const tangent=unit({x:ray.x+incidence*normal.x,y:ray.y+incidence*normal.y,z:ray.z+incidence*normal.z},
    Math.abs(normal.y)>.9?{x:1,y:0,z:0}:unit({x:normal.z,y:0,z:-normal.x}));
  return {normal,tangent,incidence,clearance:Math.max(0,clearance),material:box.soundMaterial||'masonry'};
}
export function impactMark(contact,weapon){
  if(!contact||contact.material==='water'||contact.clearance<.012)return null;
  const profile=surfaceProfile(contact.material);
  const stretch=1+(1-contact.incidence)*1.35,base=weapon==='shotgun'?.026:.036;
  const radius=Math.min(base*(.85+contact.incidence*.28),contact.clearance*.80/stretch);
  return radius>=.007?{radius,stretch,color:profile.mark}:null;
}

// Art-directed fragment direction: tangent-biased on glancing surfaces.
export function surfaceScatter(contact,random=Math.random){
  const n=contact.normal,t=contact.tangent,b={x:n.y*t.z-n.z*t.y,y:n.z*t.x-n.x*t.z,z:n.x*t.y-n.y*t.x};
  const lateral=(random()-.5)*1.3,across=(random()-.5)*1.2,glance=1-contact.incidence;
  return unit({x:n.x*(.65+random()*.55)+t.x*(glance*.85+lateral)+b.x*across,
    y:n.y*(.85)+t.y*(glance*.85+lateral)+b.y*across,
    z:n.z*(.85)+t.z*(glance*.85+lateral)+b.z*across},n);
}

export function fragmentContactResponse(material,normalSpeed){
  const profile=surfaceProfile(material),speed=clamp(Number.isFinite(normalSpeed)?normalSpeed:0,0,8.5);
  return {restitution:speed>.65?profile.restitution:0,friction:profile.friction,cue:profile.cue,
    level:clamp(.08+speed*.026,.08,.30),rate:clamp(1.12-speed*.035,.78,1.12)};
}
