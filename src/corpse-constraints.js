import * as THREE from '../vendor/three.module.js';
import {cellPresent,partMissing} from './infected-damage.js';
import {finishInfectedPose} from './infected-mesh.js';

/* A bounded position-based angular contact pass over the authored death pose.
 * The root is still authoritative in the simulation. No new bodies, forces,
 * damage, or scoring are introduced. The hierarchy preserves segment lengths. */
const center=new THREE.Vector3(), endpoint=new THREE.Vector3(), pivot=new THREE.Vector3();
const parentMatrix=new THREE.Matrix4(), inverse=new THREE.Matrix4();
const a=new THREE.Vector3(),b=new THREE.Vector3(),delta=new THREE.Vector3(),n=new THREE.Vector3();
const rotation=new THREE.Quaternion(),candidate=new THREE.Quaternion(),base=new THREE.Quaternion();
const zero=new THREE.Vector3();
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const controls=[
  ['head','neck',.22],['leftForearm','leftArm',.55],['rightForearm','rightArm',.55],
  ['leftHand','leftForearm',.68],['rightHand','rightForearm',.68],
  ['leftShin','leftThigh',.48],['rightShin','rightThigh',.48],
  ['leftFoot','leftShin',.58],['rightFoot','rightShin',.58],
  ['tailTip','tail',.54]
];

// The contact sphere represents the distal segment, not the whole character.
// Use only visible cells, including remaining joint caps, in the local bounds.
function proxyFor(actor,name){
  const model=actor.model,index=model.parts[name];
  if(!Number.isInteger(index)||partMissing(model,actor,name))return null;
  const part=model.bones[index],low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
  for(const cell of part.cells){
    if(!cellPresent(cell,actor,actor.gore))continue;
    const xyz=[cell.x,cell.y,cell.z],s=[cell.w,cell.h,cell.d],m=cell.basis;
    for(let k=0;k<3;k++){
      const h=.5*(Math.abs(m[k])*s[0]+Math.abs(m[3+k])*s[1]+Math.abs(m[6+k])*s[2]);
      low[k]=Math.min(low[k],xyz[k]-h);high[k]=Math.max(high[k],xyz[k]+h);
    }
  }
  if(!Number.isFinite(low[0]))return null;
  const local=high.map((v,i)=>(v+low[i])*.5),half=high.map((v,i)=>(v-low[i])*.5);
  const radius=clamp(Math.min(...half)*actor.model.scale*.75,.018,.115);
  // A second point near the end catches a long distal segment at its tip.
  const major=half.indexOf(Math.max(...half));
  const points=[{local:new THREE.Vector3(...local),radius}];
  if(half[major]>.10){
    const tip=local.slice();tip[major]+=Math.sign(local[major]||-1)*half[major]*.65;
    points.push({local:new THREE.Vector3(...tip),radius:radius*.8});
  }
  return {points,index};
}

function worldPoint(actor,bone,local,out){
  return out.copy(local).applyMatrix4(bone.matrixWorld).applyMatrix4(actor.group.matrixWorld);
}

function projectAngular(actor,bone,point,correction,reference,limit){
  const parent=bone.parent;
  if(!parent)return false;
  parentMatrix.multiplyMatrices(actor.group.matrixWorld,parent.matrixWorld);
  inverse.copy(parentMatrix).invert();
  // Convert the old and desired endpoint into the controlling joint's parent
  // frame. Shortest-arc rotation preserves the bone chain length exactly.
  a.copy(point).applyMatrix4(inverse).sub(bone.position);
  b.copy(point).add(correction).applyMatrix4(inverse).sub(bone.position);
  if(a.lengthSq()<1e-7||b.lengthSq()<1e-7)return false;
  a.normalize();b.normalize();
  rotation.setFromUnitVectors(a,b);
  const angle=rotation.angleTo(base.identity());
  if(angle<.002)return false;
  if(angle>.24)rotation.slerpQuaternions(base,rotation,.24/angle);
  candidate.multiplyQuaternions(rotation,bone.quaternion).normalize();
  const total=reference.angleTo(candidate);
  if(total>limit)candidate.slerpQuaternions(reference,candidate,limit/total);
  if(bone.quaternion.angleTo(candidate)<.001)return false;
  bone.quaternion.copy(candidate);
  actor.poseDirty=true;
  return true;
}

// Call after the base authored fall and root support have been set. Reference
// rotations are captured once per solve, so repeated passes cannot accumulate
// arbitrary rotations. The solver only queries active environment surfaces.
export function constrainCorpse(actor,simulation,{iterations=2,budget=34,previous=null}={}){
  if(!simulation?.sweepEnvironment||budget<=0)return {queries:0,corrections:0,contacts:[]};
  finishInfectedPose(actor);actor.group.updateWorldMatrix(true,false);
  const signature=[actor.lostParts||0,actor.lostHands||0,actor.brokenGear||0,actor.gore].join(':');
  if(actor.contactProxySignature!==signature){
    actor.contactProxySignature=signature;
    actor.contactProxies=controls.flatMap(([sample,control,limit])=>{
      if(!actor.bones[control]||partMissing(actor.model,actor,control))return [];
      const proxy=proxyFor(actor,sample);
      return proxy?[{sample,control,limit,...proxy}]:[];
    });
  }
  const proxies=actor.contactProxies||[],refs=new Map();
  for(const p of proxies)refs.set(p.control,actor.bones[p.control].quaternion.clone());
  let queries=0,corrections=0;
  const contacts=[];
  const samples=new Map();
  for(let iteration=0;iteration<iterations&&queries<budget;iteration++){
    let changed=false;
    for(const proxy of proxies){
      const bone=actor.skeletonBones[proxy.index],control=actor.bones[proxy.control];
      for(let j=0;j<proxy.points.length&&queries<budget;j++){
        const point=proxy.points[j],key=proxy.sample+':'+j;
        worldPoint(actor,bone,point.local,center);
        const radius=point.radius*actor.group.scale.x/actor.model.scale;
        let hit=simulation.sweepEnvironment(center,zero,radius,false,true);queries++;
        // Check motion between authored poses as well as overlap at the end.
        // Ignore a departing sweep and never resolve the same hit twice.
        const old=iteration===0?previous?.get(key):null;
        if(!hit&&old&&queries<budget&&old.distanceToSquared(center)>.0001&&old.distanceToSquared(center)<.64){
          delta.subVectors(center,old);
          hit=simulation.sweepEnvironment(old,delta,radius,false,true);queries++;
          if(hit&&!hit.overlapping&&hit.t<1){
            endpoint.copy(old).addScaledVector(delta,hit.t);
            delta.subVectors(endpoint,center);
          }else hit=null;
        }else delta.set(0,0,0);
        if(!hit)continue;
        const hn=hit.normal||{x:hit.axis==='x'?hit.sign:0,y:hit.axis==='y'?hit.sign:0,z:hit.axis==='z'?hit.sign:0};
        n.set(hn.x,hn.y,hn.z);
        if(n.lengthSq()<.9)continue;
        if(hit.overlapping)delta.copy(n).multiplyScalar(clamp((hit.depth||0)+.006,.006,.19));
        else delta.addScaledVector(n,.006).clampLength(0,.19);
        if(projectAngular(actor,control,center,delta,refs.get(proxy.control),proxy.limit)){
          changed=true;corrections++;
          finishInfectedPose(actor);
          if(contacts.length<4)contacts.push({x:center.x-n.x*radius,y:center.y-n.y*radius,z:center.z-n.z*radius,
            normal:{x:n.x,y:n.y,z:n.z},material:hit.surface?.soundMaterial||'masonry'});
        }
      }
    }
    if(!changed)break;
  }
  // Save the corrected endpoints for the next moving pose.
  for(const proxy of proxies)for(let j=0;j<proxy.points.length;j++){
    const point=proxy.points[j];
    worldPoint(actor,actor.skeletonBones[proxy.index],point.local,center);
    samples.set(proxy.sample+':'+j,center.clone());
  }
  actor.corpseContactSamples=samples;
  return {queries,corrections,contacts};
}
