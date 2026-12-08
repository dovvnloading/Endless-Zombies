/* DEAD SIGNAL — stylized fluid effects for the voxel game, AGPL-3.0.
 * All values are aesthetic, screen-scale game parameters, not a fluid solver. */
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const finite=x=>Number.isFinite(x)?x:0;
const unit=(v,fallback={x:0,y:1,z:0})=>{
  const x=finite(v?.x),y=finite(v?.y),z=finite(v?.z),length=Math.hypot(x,y,z);
  return length>1e-7?{x:x/length,y:y/length,z:z/length}:{...fallback};
};
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});

export function sprayFrame(direction,normal,source){
  const ray=unit(direction), n=normal?unit(normal):null;
  if(!n||source==='grenade')return {axis:ray,normal:null};
  // An impact visible on a surface spreads out along that surface and away
  // from it. Keep the visible burst outside the struck voxel.
  const d=dot(ray,n);
  const tangent={x:ray.x-d*n.x,y:ray.y-d*n.y,z:ray.z-d*n.z};
  return {axis:unit({x:n.x*.78+tangent.x*.62,y:n.y*.78+tangent.y*.62,z:n.z*.78+tangent.z*.62},n),normal:n};
}
const profiles=Object.freeze({
  pistol:{speed:3.1,spread:.62},smg:{speed:2.55,spread:.70},
  shotgun:{speed:3.7,spread:.87},grenade:{speed:5.1,spread:1.36},melee:{speed:1.65,spread:.98}
});
export function sampleSpray(frame,source,index,random=Math.random,heavy=false,force=1){
  const profile=profiles[source]||profiles.pistol;
  const axis=frame.axis, helper=Math.abs(axis.y)>.9?{x:1,y:0,z:0}:{x:0,y:1,z:0};
  const u=unit(cross(helper,axis)), v=cross(axis,u);
  const kind=index%6===0?'bead':index%3===0?'streak':'fine';
  const theta=2*Math.PI*random(), radius=Math.sqrt(random())*profile.spread;
  const a=Math.cos(theta)*radius,b=Math.sin(theta)*radius;
  let direction=unit({x:axis.x+u.x*a+v.x*b,y:axis.y+u.y*a+v.y*b,z:axis.z+u.z*a+v.z*b},axis);
  if(frame.normal&&dot(direction,frame.normal)<.07){
    const d=dot(direction,frame.normal);
    direction=unit({x:direction.x+frame.normal.x*(.12-d),y:direction.y+frame.normal.y*(.12-d),z:direction.z+frame.normal.z*(.12-d)},axis);
  }
  const energy=clamp(.85+finite(force)*.075,.85,1.28);
  const speed=profile.speed*(.48+random()*.82)*energy*(kind==='bead'?.68:1);
  const size=kind==='fine'?.009+random()*.013:kind==='streak'?.015+random()*.016:.027+random()*(heavy?.032:.018);
  const drag=kind==='fine'?4.0:kind==='streak'?1.8:.75;
  return {kind,velocity:{x:direction.x*speed,y:direction.y*speed,z:direction.z*speed},
    size,drag,stretch:kind==='streak'?2.6:kind==='fine'?1.3:1,life:kind==='fine'?.35+random()*.42:.8+random()*.85,
    stamp:kind==='bead'||index%5===0};
}

// The visual droplet drag model integrates horizontal displacement exactly,
// and constant gravity with linear drag in Y. It is stable across frame sizes.
export function integrateDroplet(p,dt){
  const drag=Math.max(0,finite(p.drag)),gravity=finite(p.gravity);
  if(drag<1e-6){
    const delta={x:p.vx*dt,y:p.vy*dt-.5*gravity*dt*dt,z:p.vz*dt};
    p.vy-=gravity*dt;return delta;
  }
  const decay=Math.exp(-drag*dt),factor=-Math.expm1(-drag*dt)/drag;
  const terminal=gravity/drag;
  const delta={x:p.vx*factor,y:(p.vy+terminal)*factor-terminal*dt,z:p.vz*factor};
  p.vx*=decay;p.vy=(p.vy+terminal)*decay-terminal;p.vz*=decay;
  return delta;
}

// Oblique visual deposits elongate in the surface tangent. The returned
// stretch and direction drive a decal, not damage or collision.
export function depositShape(velocity,normal,size){
  const n=unit(normal), v=unit(velocity), normalAmount=Math.abs(dot(v,n));
  const tangent={x:v.x-n.x*dot(v,n),y:v.y-n.y*dot(v,n),z:v.z-n.z*dot(v,n)};
  return {size:clamp(size*(1.15+normalAmount*.8),.018,.13),
    stretch:clamp(1+2.3*(1-normalAmount),1,3.3),tangent:unit(tangent,Math.abs(n.y)>.9?{x:1,y:0,z:0}:unit(cross({x:0,y:1,z:0},n)))};
}
