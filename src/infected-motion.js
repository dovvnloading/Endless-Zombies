import { getAnatomy } from './infected-anatomy.js';
import { intersectContour } from './infected-contours.js';
import { cellPresent, partMissing, damageGait, infectedSurfaceMaterial } from './infected-damage.js';
import { sampleImpactReaction } from './impact-physics.js';

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const leftDigits=['leftFinger0','leftFinger1','leftFinger2','leftFinger3'];
const rightDigits=['rightFinger0','rightFinger1','rightFinger2','rightFinger3'];
export const MAX_WOUNDS = 12;
export const POUNCE_TELL = .54, POUNCE_TIME = .38, HEAVE_TELL = .87;

// The shooter and renderer sample the same clock, gait, joints and impact pose.
// Scratch storage belongs to this individual, including between shotgun pellets.
export function sampleInfectedPose(model, enemy, time = 0, withImpact = true) {
  const pose = model.pose ??= model.bones.map(() => ({}));
  for(let i=0;i<pose.length;i++){
    const rest=model.bones[i], p=pose[i];
    p.x=rest.x; p.y=rest.y; p.z=rest.z; p.rx=0; p.ry=0; p.rz=0;
  }
  const p = name => pose[model.parts[name]];
  const root=p('pelvis'), chest=p('torso'), head=p('head'), jaw=p('jaw');
  const t = enemy.poseTime ?? time, phase=model.phase;
  const g=(enemy.stride || 0)+phase, step=Math.sin(g), lift=Math.cos(g);
  const moving=clamp(enemy.motion || 0,0,1), breath=Math.sin(t*2.3+phase);
  const recovery=clamp((enemy.attackPose || 0)/.38,0,1), swing=recovery*(2-recovery);
  const type=model.type, tilt=model.cant;
  if(type==='crawler') {
    const pull=.5+.5*Math.cos(g*2);
    chest.rx=1.05+pull*.09*moving; chest.ry=step*.115*moving; chest.rz=tilt*.5;
    root.y+=pull*.035*moving; root.ry=-step*.06*moving;
    head.rx=-.89+breath*.045-swing*.22; head.ry=step*.085; head.rz=model.side*.16;
    jaw.rx=.21+.11*pull+swing*.36;
    for(const s of [-1,1]) {
      const side=s<0?'left':'right', v=s*step*moving*(enemy.lameSide===s?.48:1);
      const arm=p(side+'Arm'), elbow=p(side+'Forearm'), hand=p(side+'Hand');
      const down=root.y+chest.y+arm.y*Math.cos(chest.rx)-.077-.065*Math.max(0,s*lift)*moving;
      const reach=.15+s*.048+.14*v+.16*swing;
      const bend=Math.acos(clamp((down*down+reach*reach-.28**2-.26**2)/(2*.28*.26),-1,1));
      const shoulder=-Math.atan2(reach,down)+Math.atan2(.26*Math.sin(bend),.28+.26*Math.cos(bend));
      arm.rx=shoulder-chest.rx;arm.rz=s*.23;
      elbow.rx=-bend;elbow.rz=-s*.14;
      hand.rx=-1.40-shoulder+bend;hand.rz=-s*.13;
      p(side+'Thigh').rx=1.34+.045*v; p(side+'Thigh').rz=s*.18;
      p(side+'Shin').rx=.055+.04*v; p(side+'Foot').rx=1.48;
    }
  } else if(type==='k9'){
    const tell=enemy.action==='coil' ? 1-enemy.actionTime/POUNCE_TELL : 0;
    const flight=enemy.action==='bound' ? clamp(1-enemy.actionTime/POUNCE_TIME,0,1) : 0;
    const air=Math.sin(Math.PI*flight), landing=enemy.action==='recover' ? clamp(enemy.actionTime/.64,0,1) : 0;
    root.y+=.033*(1-lift*lift)*moving-.125*tell+.32*air-.07*landing;
    chest.rx=.07*step*moving+.19*tell-.26*air+.18*landing;
    p('neck').rx=-.13+.085*lift*moving-.12*tell; head.rx=.07+.10*step*moving-.12*swing;
    head.ry=.07*Math.sin(t*1.8+phase); jaw.rx=.19+breath*.11+air*.44+swing*.37;
    p('tail').ry=step*.19; p('tail').rx=.18+tell*.40; p('tailTip').rx=.16+.13*lift;
    for(const s of [-1,1]){
      const side=s<0?'left':'right', v=s*step*moving*(enemy.lameSide===s?.42:1);
      p(side+'Arm').rx=v*.53+.33*tell-.94*air;
      p(side+'Forearm').rx=-Math.max(0,v)*.48-.61*tell+.33*air;
      p(side+'Hand').rx=-v*.2-.25*air;
      p(side+'Thigh').rx=-v*.54-.66*tell+.85*air;
      p(side+'Shin').rx=.16+Math.max(v,0)*.52+.89*tell-.50*air;
      p(side+'Foot').rx=-.13-v*.18;
    }
  } else {
    const runner=type==='runner', mutant=type==='mutant';
    // A broken wrist hangs, a bad leg shortens the step on that side. Both persist on a survivor.
    const crooked=model.injury==='brokenWrist' || model.second==='brokenWrist';
    const tell=enemy.action==='heave' ? clamp(1-enemy.actionTime/HEAVE_TELL,0,1) : 0;
    root.y+=Math.abs(step)*.025*moving; root.ry=step*.055*moving;
    chest.rx=(runner?.24:mutant?.18:.075)+breath*.018+step*.025*moving;
    chest.ry=step*.072*moving-tell*.65; chest.rz=tilt+(mutant?-.14:0)+lift*.042*moving;
    head.rx=-chest.rx*.63+.043*breath; head.rz=model.side*(.055+model.rot*.022)+tilt;
    head.ry=Math.sin(t*.88+phase)*.10; jaw.rx=.07+model.rot*.057+.045*breath+swing*.22;
    if(model.injury==='tornJaw' || model.second==='tornJaw') { jaw.rz=model.side*.18; jaw.rx+=.19; }
    for (const s of [-1,1]){
      const side=s<0?'left':'right', arm=p(side+'Arm'), fore=p(side+'Forearm'), hand=p(side+'Hand');
      const v=s*step*moving, leg=p(side+'Thigh'), weakLeg=enemy.lameSide===s;
      const dropped=enemy.weakArm===s || (crooked && model.side===s);
      const reach=(s<0?-.80:-.64)+(dropped?.46:0);
      arm.rx=reach-.99*swing+v*(runner?.48:.21);
      arm.rz=-s*(.14+tilt); arm.ry=s*.11;
      fore.rx=(dropped?-.10:runner?-.62:-.29)-v*.15;
      hand.rx=dropped?.66:.18; hand.rz=dropped?s*.29:0;
      leg.rx=v*(runner?.68:.37)*(weakLeg?.38:1)-(weakLeg?.13:0);
      p(side+'Shin').rx=Math.max(0,-v)*(runner?.78:.45)+(weakLeg?.25:0);
      p(side+'Foot').rx=-leg.rx*.40;
    }
    if(type==='shambler'){
      const side=model.side<0?'left':'right', other=model.side<0?'right':'left';
      if(model.gaitStyle===0) {
        chest.rx+=.19;head.rx-=.24;p(side+'Arm').rx-=.36;p(other+'Forearm').rx-=.35;
      } else if(model.gaitStyle===1) {
        chest.rz+=model.side*.115;p(side+'Thigh').rx*=.51;p(side+'Shin').rx+=.18;
        p(other+'Arm').rz-=model.side*.22;head.ry+=model.side*.14;
      } else if(model.gaitStyle===2) {
        p(side+'Arm').rx+=.58;p(side+'Hand').rx+=.36;p(other+'Arm').rx-=.31;
        chest.ry+=model.side*.15;head.rz+=model.side*.15;
      } else {
        chest.rx+=.09;p('leftForearm').rx-=.57;p('rightForearm').rx-=.32;
        jaw.rx+=.15;head.ry+=Math.sin(t*.71+phase)*.12;
      }
    }
    if(mutant){
      const hammer=p('rightArm');
      hammer.rx=-.15+step*.12*moving-tell*2.42-swing*1.62;
      hammer.rz=-.24-.47*tell; p('rightForearm').rx=-.28-.78*tell+.13*swing;
      p('leftArm').rx=-.90-.31*tell-.45*swing;
      chest.rx-=tell*.21; head.ry+=tell*.21;
    }
  }
  if(type==='mutant'&&enemy.awareness?.callPose>0&&!enemy.action){
    const call=Math.sin(Math.PI*clamp(enemy.awareness.callPose/.65,0,1));
    jaw.rx+=.48*call;head.rx-=.27*call;chest.rx-=.10*call;
  }
  if (enemy.awareness?.state === 'ambush' && !enemy.action && type==='crawler') {
    // Settle into a tense, quiet low pose without changing the body radius.
    head.rx+=.13;jaw.rx*=.5;chest.rx+=.07;
  }
  if(enemy.action==='reinforce'&&model.warden){
    const raise=Math.min(1,clamp(1-enemy.actionTime/(enemy.actionDuration||1.35),0,1)*4);
    p('rightArm').rx=-.70-raise*1.62;p('leftArm').rx=-.80-raise*1.62;
    p('rightArm').rz=-.18-raise*.40;p('leftArm').rz=.18+raise*.40;
    p('rightForearm').rx=-.30-raise*.62;p('leftForearm').rx=-.30-raise*.62;
    chest.rx-=raise*.12;head.rx-=raise*.24;jaw.rx+=raise*.42;
  }else if(enemy.action==='signal'&&type==='mutant'){
    const lift=clamp(1-enemy.actionTime/.85,0,1);
    p('rightArm').rx=-.35-2.15*lift;p('rightArm').rz=-.25-.40*lift;
    p('rightForearm').rx=-.3-.45*lift;head.rx-=.20*lift;jaw.rx+=.55*lift;
  }else if(enemy.action==='stalkhold'&&type==='runner'){
    chest.rx+=.25;root.y-=.06;head.rx-=.16;head.ry+=.18*Math.sin(t*3);
    p('leftArm').rx+=.25;p('rightArm').rx+=.25;
  }
  if (enemy.action === 'swipe') {
    const tell = clamp(1-enemy.actionTime/(enemy.actionDuration || .35),0,1);
    // Pull back before release. Both the renderer and analytic hit volumes
    // sample these same joints, so the windup is physical, not cosmetic.
    if (type === 'k9') { root.y -= .09*tell; chest.rx += .18*tell; jaw.rx += .30*tell; }
    else if (type === 'crawler') { chest.rx -= .16*tell; head.rx -= .16*tell; jaw.rx += .26*tell; }
    else {
      chest.ry -= .38*tell; chest.rx -= .12*tell;
      p('rightArm').rx += .70*tell; p('rightForearm').rx -= .62*tell;
      jaw.rx += .22*tell;
    }
  }
  if(type!=='k9'){
    // A held, off-axis stare breaks into a short contraction. Jaw and
    // shoulder follow the neck at different speeds. All channels use the
    // shared pose clock so the silhouette holds through pause and impacts.
    const cycle=(t*(.91+.061*model.gaitStyle)+phase) % 5.73;
    const twitch=clamp(cycle/.095,0,1)*clamp((.48-cycle)/.385,0,1);
    const follow=clamp((cycle-.065)/.19,0,1)*clamp((.94-cycle)/.685,0,1);
    const idle=(enemy.action?0:1)*(1-swing);
    const look=idle*twitch*twitch;
    const spasm=idle*follow;
    const side=model.side;
    head.ry+=side*(look*.205-spasm*.061);
    head.rz+=side*look*.104;
    head.rx+=look*.123-spasm*.079;
    jaw.rx+=spasm*.24+.039*Math.sin(t*4.57+phase);
    jaw.ry+=side*(spasm*.08+.018*breath);
    if(type!=='crawler'){
      const roll=lift*moving*(type==='runner'?.011:.018);
      root.x+=roll;
      chest.rz+=roll*.68;
      p(side>0?'rightArm':'leftArm').rx-=spasm*.19;
    }
    const curl=type==='crawler'?.045:.23+.11*breath+.24*spasm+.32*swing;
    for(let i=0;i<leftDigits.length;i++){
      const left=p(leftDigits[i]),right=p(rightDigits[i]);
      left.rx=right.rx=curl*(.68+i*.24)+.06*Math.sin(phase+t*3.3+i);
      left.rz=right.rz=(i-1.5)*(.042+.055*swing);
    }
    p('rightThumb').ry=.46+curl*.44;
    p('leftThumb').ry=-p('rightThumb').ry;
  }
  if(enemy.lostParts){
    const gait=damageGait(model,enemy);
    if(type==='k9'&&gait.mode==='low'){
      const blend=enemy.damagePoseFrom?1:clamp(enemy.damagePoseBlend??1,0,1);
      root.y-=.14*blend;chest.rx+=.17*blend;head.rx-=.12*blend;
      for(const side of ['left','right']){
        p(side+'Arm').rx-=.30*blend;p(side+'Forearm').rx-=.42*blend;
        p(side+'Thigh').rx+=.36*blend;p(side+'Shin').rx+=.42*blend;
      }
    }else if(type!=='crawler'&&type!=='k9'&&gait.mode==='crawl'){
      // A ground-level, arm-driven gait uses the same bones and pose clock
      // as the mesh and the ray intersection. Blend from the old stance.
      const blend=enemy.damagePoseFrom?1:clamp(enemy.damagePoseBlend??1,0,1);
      const mix=(joint,key,value)=>{joint[key]+=(value-joint[key])*blend;};
      const pitch=1.12+.05*Math.cos(g*2)*moving, hip=.235+.023*Math.cos(g*2)*moving;
      mix(root,'y',hip);mix(root,'ry',-step*.055*moving);mix(root,'rx',0);
      mix(chest,'rx',pitch);mix(chest,'ry',step*.11*moving);mix(chest,'rz',(gait.arms[0]-gait.arms[1])*.09);
      mix(head,'rx',-.93+breath*.04-swing*.15);mix(head,'ry',step*.07);
      for(const [i,side] of ['left','right'].entries()){
        const s=i===0?-1:1,v=s*step*moving;
        const arm=p(side+'Arm'),fore=p(side+'Forearm'),hand=p(side+'Hand');
        const upper=Math.abs(model.bones[model.parts[side+'Forearm']].y);
        const lower=Math.abs(model.bones[model.parts[side+'Hand']].y);
        // Approximate two-link hand placement relative to the raised shoulder.
        const shoulderY=hip+chest.y+arm.y*Math.cos(pitch);
        const down=clamp(shoulderY-(gait.arms[i]===.5?.12:.085),.07,upper+lower-.012);
        const reach=.12+v*.13+swing*.11;
        const bend=Math.acos(clamp((down*down+reach*reach-upper*upper-lower*lower)/(2*upper*lower),-1,1));
        const shoulder=-Math.atan2(reach,down)+Math.atan2(lower*Math.sin(bend),upper+lower*Math.cos(bend));
        mix(arm,'rx',gait.arms[i]>0?shoulder-pitch:.35);
        mix(arm,'rz',s*.18);mix(arm,'ry',0);
        mix(fore,'rx',gait.arms[i]>0?-bend:-.30);mix(fore,'rz',-s*.10);
        mix(hand,'rx',-1.35-shoulder+bend);mix(hand,'rz',0);
        mix(p(side+'Thigh'),'rx',1.44+v*.075);mix(p(side+'Thigh'),'rz',s*.15);
        mix(p(side+'Shin'),'rx',.12);mix(p(side+'Foot'),'rx',1.25);
      }
    }else if(type!=='crawler'&&type!=='k9'&&gait.mode==='kneel'){
      const blend=enemy.damagePoseFrom?1:clamp(enemy.damagePoseBlend??1,0,1);
      const mix=(joint,key,value)=>{joint[key]+=(value-joint[key])*blend;};
      const damaged=gait.legs[0]===2?0:1;
      mix(root,'y',.65+.025*Math.sin(g*2)*moving);
      mix(chest,'rx',.30+.09*step*moving);mix(chest,'rz',damaged===0?-.20:.20);
      mix(head,'rx',-.15+breath*.035);
      for(const [i,side] of ['left','right'].entries()){
        const v=(i===0?-1:1)*step*moving;
        mix(p(side+'Thigh'),'rx',i===damaged?1.05+v*.13:-.62+v*.20);
        mix(p(side+'Shin'),'rx',i===damaged?.12:1.43-v*.14);
        mix(p(side+'Foot'),'rx',i===damaged?1.1:-.80);
        mix(p(side+'Arm'),'rx',-.85+v*.25-.6*swing);
        mix(p(side+'Forearm'),'rx',-.46-v*.16);
      }
    }else if(type==='crawler'){
      // No arm support on a side: it cannot perform the normal pulling stroke.
      for(const [i,side] of ['left','right'].entries())if(gait.arms[i]===0){
        p(side+'Arm').rx+=.40;p(side+'Forearm').rx=-.28;
      }
      chest.rz+=(gait.arms[0]-gait.arms[1])*.10;
    }
  }
  // Blend from the actual previous base pose, not from an upright default.
  // A second injury during a transition starts from the interpolated pose.
  const from=enemy.damagePoseFrom;
  if(from&&enemy.damagePoseBlend<1&&from.length===pose.length){
    const t=clamp(enemy.damagePoseBlend,0,1),weight=t*t*(3-2*t);
    for(let i=0;i<pose.length;i++)for(const key of ['x','y','z','rx','ry','rz']){
      const p=pose[i],old=from[i][key];
      p[key]=old+(p[key]-old)*weight;
    }
  }
  const impact=enemy.lastImpact;
  if(withImpact&&enemy.impactPhysics)sampleImpactReaction(model,pose,enemy.impactPhysics);
  else if(withImpact&&impact && enemy.impactTime>0){
    const recoil=Math.sin(clamp(enemy.impactTime/.24,0,1)*Math.PI*.5)*impact.impulse;
    const hit=pose[impact.bone];
    hit.rx+=impact.nz*recoil*.38; hit.rz-=impact.nx*recoil*.43;
    chest.rx-=recoil*(impact.region==='head'?.16:.09);
    chest.ry+=impact.side*recoil*.19;
    if(impact.region==='head') head.rz+=impact.side*recoil*.27;
  }
  return pose;
}

// Column-major rigid transforms (basis columns, then translation).
function buildTransforms(model, pose) {
  const matrices=model.rayMatrices ??= pose.map(()=>new Float64Array(12));
  for(let i=0;i<pose.length;i++){
    const {x,y,z,rx,ry,rz}=pose[i], dest=matrices[i];
    const a=Math.cos(rx), b=Math.sin(rx), c=Math.cos(ry), d=Math.sin(ry), e=Math.cos(rz), f=Math.sin(rz);
    dest.set([c*e,a*f+b*d*e,b*f-a*d*e, -c*f,a*e-b*d*f,b*e+a*d*f, d,-b*c,a*c, x,y,z]);
    const parent=model.bones[i].parent;
    if(parent<0) continue;
    const m=matrices[parent];
    for(let k=0;k<12;k+=3){
      const u=dest[k],v=dest[k+1],w=dest[k+2], point=k===9;
      dest[k]=m[0]*u+m[3]*v+m[6]*w+(point?m[9]:0);
      dest[k+1]=m[1]*u+m[4]*v+m[7]*w+(point?m[10]:0);
      dest[k+2]=m[2]*u+m[5]*v+m[8]*w+(point?m[11]:0);
    }
  }
  return matrices;
}

function slab(x,y,z,dx,dy,dz,lx,ly,lz,hx,hy,hz,limit) {
  let lo=0, hi=limit;
  if(Math.abs(dx)<1e-9) { if(x<lx || x>hx) return Infinity; }
  else { const a=(lx-x)/dx,b=(hx-x)/dx; lo=Math.max(lo,Math.min(a,b)); hi=Math.min(hi,Math.max(a,b)); }
  if(Math.abs(dy)<1e-9) { if(y<ly || y>hy) return Infinity; }
  else { const a=(ly-y)/dy,b=(hy-y)/dy; lo=Math.max(lo,Math.min(a,b)); hi=Math.min(hi,Math.max(a,b)); }
  if(Math.abs(dz)<1e-9) { if(z<lz || z>hz) return Infinity; }
  else { const a=(lz-z)/dz,b=(hz-z)/dz; lo=Math.max(lo,Math.min(a,b)); hi=Math.min(hi,Math.max(a,b)); }
  return lo<=hi ? lo : Infinity;
}

export function intersectInfected(enemy, origin, ray, limit, shotCache) {
  const x=origin.x-enemy.x, y=origin.y-(enemy.y||0), z=origin.z-enemy.z;
  if(slab(x,y,z,ray.x,ray.y,ray.z,-1.5,-.45,-1.5,1.5,(enemy.height||2.3)+.65,1.5,limit)===Infinity) return null;
  const model=getAnatomy(enemy);
  let frame=shotCache.get(enemy);
  if(!frame) {
    frame=buildTransforms(model,sampleInfectedPose(model,enemy));
    shotCache.set(enemy,frame);
  }
  const c=Math.cos(enemy.yaw||0), s=Math.sin(enemy.yaw||0), inv=1/model.scale;
  const ox=(c*x-s*z)*inv, oy=y*inv, oz=(s*x+c*z)*inv;
  const dx=(c*ray.x-s*ray.z)*inv, dy=ray.y*inv, dz=(s*ray.x+c*ray.z)*inv;
  let nearest=limit, hit=null;
  for(let i=0;i<frame.length;i++) {
    const part=model.bones[i];
    if(!part.cells.length) continue;
    const m=frame[i], px=ox-m[9],py=oy-m[10],pz=oz-m[11];
    const u=m[0]*px+m[1]*py+m[2]*pz, v=m[3]*px+m[4]*py+m[5]*pz, w=m[6]*px+m[7]*py+m[8]*pz;
    const du=m[0]*dx+m[1]*dy+m[2]*dz,dv=m[3]*dx+m[4]*dy+m[5]*dz,dw=m[6]*dx+m[7]*dy+m[8]*dz;
    const lo=part.min,hi=part.max;
    if(slab(u,v,w,du,dv,dw,...lo,...hi,nearest)===Infinity) continue;
    for(const cell of part.surfaces) {
      if(!cellPresent(cell,enemy,true,true))continue;
      const section=cell.section, center=section||cell;
      const a=u-center.x,b=v-center.y,d=w-center.z, basis=cell.basis;
      let ex=a,ey=b,ez=d, vx=du,vy=dv,vz=dw;
      if(cell.rotated){
        ex=basis[0]*a+basis[1]*b+basis[2]*d; ey=basis[3]*a+basis[4]*b+basis[5]*d; ez=basis[6]*a+basis[7]*b+basis[8]*d;
        vx=basis[0]*du+basis[1]*dv+basis[2]*dw; vy=basis[3]*du+basis[4]*dv+basis[5]*dw; vz=basis[6]*du+basis[7]*dv+basis[8]*dw;
      }
      const hx=section?section.hx:cell.w/2,hy=section?section.hy:cell.h/2,hz=section?section.hz:cell.d/2;
      let t=slab(ex,ey,ez,vx,vy,vz,-hx,-hy,-hz,hx,hy,hz,nearest);
      if(t>=nearest) continue;
      let nx,ny,nz;
      if(section){
        const contact=intersectContour(section,ex,ey,ez,vx,vy,vz,nearest);
        if(!contact)continue;
        t=contact.t;
        nx=basis[0]*contact.nx+basis[3]*contact.ny+basis[6]*contact.nz;
        ny=basis[1]*contact.nx+basis[4]*contact.ny+basis[7]*contact.nz;
        nz=basis[2]*contact.nx+basis[5]*contact.ny+basis[8]*contact.nz;
      }else{
        const at=[(ex+t*vx)/cell.w,(ey+t*vy)/cell.h,(ez+t*vz)/cell.d];
        let axis=Math.abs(at[1])>Math.abs(at[0]) ? 1 : 0;
        if(Math.abs(at[2])>Math.abs(at[axis])) axis=2;
        const sign=Math.sign(at[axis])||1, j=axis*3;
        nx=sign*basis[j];ny=sign*basis[j+1];nz=sign*basis[j+2];
      }
      nearest=t;
      hit={ distance:t, bone:i, region:part.region, gear:cell.gear, material:infectedSurfaceMaterial(model,cell), color:cell.clean??cell.color, x:u+du*t,y:v+dv*t,z:w+dw*t,
        nx,ny,nz,side:ox+dx*t<0?-1:1 };
    }
  }
  if(hit){
    const m=frame[hit.bone],nx=hit.nx,ny=hit.ny,nz=hit.nz;
    const lx=m[0]*nx+m[3]*ny+m[6]*nz,ly=m[1]*nx+m[4]*ny+m[7]*nz,lz=m[2]*nx+m[5]*ny+m[8]*nz;
    hit.worldNormal={x:c*lx+s*lz,y:ly,z:-s*lx+c*lz};
  }
  return hit;
}

export function recordGunWound(enemy, hit, amount, weapon) {
  const wounds=enemy.wounds ??= [];
  const radius=weapon==='shotgun'?.060:weapon==='smg'?.063:.082;
  let wound=wounds.find(w=>w.bone===hit.bone && w.nx*hit.nx+w.ny*hit.ny+w.nz*hit.nz>.50 &&
    Math.hypot(w.x-hit.x,w.y-hit.y,w.z-hit.z)<w.radius*.86);
  if(wound){
    wound.radius=Math.min(.165,wound.radius+radius*.34);
    wound.depth=Math.min(3,wound.depth+.55);
  } else {
    if(wounds.length>=MAX_WOUNDS) wounds.shift();
    wound={bone:hit.bone,x:hit.x,y:hit.y,z:hit.z,nx:hit.nx,ny:hit.ny,nz:hit.nz,radius,depth:1};
    wounds.push(wound);
  }
  enemy.woundVersion=(enemy.woundVersion||0)+1;
  enemy.brokenGear=(enemy.brokenGear||0)|hit.gear;
  const trauma=enemy.trauma ??= {};
  trauma[hit.region]=(trauma[hit.region]||0)+amount;
  const side=hit.region.startsWith('left')?-1:1;
  if(hit.region.endsWith('Leg') && trauma[hit.region]>=27) enemy.lameSide=side;
  if(hit.region.endsWith('Arm')) {
    if(trauma[hit.region]>=31) {
      enemy.weakArm=side;
      if(enemy.type==='k9') enemy.lameSide=side;
    }
    const part=getAnatomy(enemy).bones[hit.bone].name;
    if(enemy.type!=='k9' && enemy.type!=='crawler' && (part.endsWith('Hand') || part.endsWith('Forearm'))) {
      const wrist=side<0?'leftWrist':'rightWrist';
      trauma[wrist]=(trauma[wrist]||0)+amount;
      const mask=side<0?1:2;
      if(trauma[wrist]>=63 && !(enemy.lostHands&mask)) {
        enemy.lostHands=(enemy.lostHands||0)|mask;
        hit.severed=true;
      }
    }
  }
  enemy.lastImpact={...hit,impulse:clamp(amount/36,.45,1.35)};
  enemy.impactTime=.24;
}

// Snapshot the original posed voxel cells before their visibility bits change.
// A fragment is a bounded rigid cluster, with the exact original voxel palette.
export function captureDetachedParts(enemy,model,roots,previous){
  if(!roots.length)return [];
  const old={...enemy,...previous},pose=sampleInfectedPose(model,old);
  const frame=buildTransforms(model,pose),c=Math.cos(enemy.yaw||0),s=Math.sin(enemy.yaw||0),scale=model.scale;
  const groups=new Map(roots.map(i=>[i,[]]));
  const transform=(m,x,y,z,point=false)=>{
    const a=m[0]*x+m[3]*y+m[6]*z+(point?m[9]:0), b=m[1]*x+m[4]*y+m[7]*z+(point?m[10]:0),d=m[2]*x+m[5]*y+m[8]*z+(point?m[11]:0);
    return [c*a+s*d,b,-s*a+c*d];
  };
  for(const cell of model.cells){
    if(!cellPresent(cell,old,true)||cellPresent(cell,enemy,true))continue;
    let parent=cell.bone;
    while(parent>=0&&!groups.has(parent))parent=model.bones[parent].parent;
    if(parent<0)continue;
    const m=frame[cell.bone],xyz=transform(m,cell.x,cell.y,cell.z,true);
    const basis=[];
    for(let j=0;j<9;j+=3)basis.push(...transform(m,cell.basis[j],cell.basis[j+1],cell.basis[j+2]));
    groups.get(parent).push({x:enemy.x+xyz[0]*scale,y:(enemy.y||0)+xyz[1]*scale,z:enemy.z+xyz[2]*scale,
      basis,size:[cell.w*scale,cell.h*scale,cell.d*scale],color:cell.color,clean:cell.clean??cell.color,gore:cell.gore,
      bone:cell.bone,localPosition:[cell.x,cell.y,cell.z],localBasis:cell.basis,localSize:[cell.w,cell.h,cell.d]});
  }
  const pieces=[];
  function cluster(name,all){
    if(!all.length)return;
    all.sort((a,b)=>b.size[0]*b.size[1]*b.size[2]-a.size[0]*a.size[1]*a.size[2]);
    const cells=all.slice(0,42),center={x:0,y:0,z:0};
    for(const cell of cells){center.x+=cell.x;center.y+=cell.y;center.z+=cell.z;}
    center.x/=cells.length;center.y/=cells.length;center.z/=cells.length;
    let radius=.025;
    for(const cell of cells){
      cell.x-=center.x;cell.y-=center.y;cell.z-=center.z;
      radius=Math.max(radius,Math.hypot(cell.x,cell.y,cell.z)+Math.max(...cell.size)*.5);
    }
    pieces.push({name,position:center,radius:Math.min(.48,radius),cells});
  }
  for(const [index,all] of groups){
    const name=model.bones[index].name;
    if(enemy.shattered&&['head','torso','pelvis'].includes(name)&&all.length>=12){
      // Divide the central solids into independently moving voxel clusters.
      // No new geometry or per-voxel rigid-body allocation is needed.
      const coordinate=name==='pelvis'?0:1;
      const ordered=all.slice().sort((a,b)=>a.localPosition[coordinate]-b.localPosition[coordinate]);
      const cuts=name==='torso'?3:2;
      for(let i=0;i<cuts;i++)cluster(name+'-'+i,ordered.slice(Math.floor(i*ordered.length/cuts),Math.floor((i+1)*ordered.length/cuts)));
    }else cluster(name,all);
  }
  return pieces;
}
