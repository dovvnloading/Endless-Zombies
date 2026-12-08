import * as THREE from '../vendor/three.module.js';
import { clusterBounds, contactImpulse, segmentSphere, voxelProjection, allocateFragmentCells, prioritizeFragmentCells } from './fragment-dynamics.js';
import { fragmentContactResponse } from './surface-response.js';

/* Bounded cosmetic rigid voxel clusters. They never affect damage or score. */
const CAPACITY=960, MAX_PIECES=38;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const vec=new THREE.Vector3(), axis=new THREE.Vector3(), q=new THREE.Quaternion(), previousOrientation=new THREE.Quaternion();
const root=new THREE.Matrix4(), composed=new THREE.Matrix4(), rotation=new THREE.Matrix4();
const travel=new THREE.Vector3(), center=new THREE.Vector3(), offset=new THREE.Vector3();
const normal=new THREE.Vector3(), torque=new THREE.Vector3(), tangent=new THREE.Vector3();
const pairA=new THREE.Vector3(),pairB=new THREE.Vector3(),pairNormal=new THREE.Vector3();
const one=new THREE.Vector3(1,1,1), color=new THREE.Color();

export class VoxelFragments {
  constructor(scene,simulation,quality='high'){
    this.scene=scene;this.simulation=simulation;this.pieces=[];this.clock=0;this.serial=0;this.lastPlayer=null;this.layoutDirty=true;this.matrixDirty=true;this.contacts=[];
    this.geometry=new THREE.BoxGeometry(1,1,1);
    this.material=new THREE.MeshStandardMaterial({roughness:.71,metalness:.03});
    this.mesh=new THREE.InstancedMesh(this.geometry,this.material,CAPACITY);
    this.mesh.name='Detached infected voxel clusters';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY*3),3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled=false;this.mesh.count=0;this.mesh.visible=false;
    scene.add(this.mesh);this.setQuality(quality);
  }
  setQuality(quality){
    this.limit=quality==='low'?14:MAX_PIECES;
    this.cellLimit=quality==='low'?15:42;
    this.renderLimit=quality==='low'?210:CAPACITY;
    this.contactLimit=quality==='low'?2:4;
    while(this.pieces.length>this.limit)this.pieces.shift();
    this.layoutDirty=true;this.matrixDirty=true;
  }
  emit(event,posedActor=null){
    const blast=event.source==='grenade';
    if(posedActor)posedActor.group.updateWorldMatrix(true,false);
    for(const part of event.pieces||[]){
      if(!part.cells?.length)continue;
      while(this.pieces.length>=this.limit)this.pieces.shift();
      const p=new THREE.Vector3(part.position.x,part.position.y,part.position.z);
      const cells=part.cells.slice(0,42).map(c=>{
        const posed=posedActor&&c.localPosition&&posedActor.skeletonBones[c.bone];
        const b=posed?c.localBasis:c.basis,s=posed?c.localSize:c.size;
        const [x,y,z]=posed?c.localPosition:[c.x,c.y,c.z];
        const matrix=new THREE.Matrix4().set(b[0]*s[0],b[3]*s[1],b[6]*s[2],x,b[1]*s[0],b[4]*s[1],b[7]*s[2],y,b[2]*s[0],b[5]*s[1],b[8]*s[2],z,0,0,0,1);
        if(posed)matrix.premultiply(posed.matrixWorld).premultiply(posedActor.group.matrixWorld);
        else if(posedActor){matrix.elements[12]+=part.position.x;matrix.elements[13]+=part.position.y;matrix.elements[14]+=part.position.z;}
        return {matrix,color:c.color};
      });
      if(posedActor){
        p.set(0,0,0);
        for(const cell of cells)p.add(vec.setFromMatrixPosition(cell.matrix));
        p.multiplyScalar(1/cells.length);
        for(const cell of cells){cell.matrix.elements[12]-=p.x;cell.matrix.elements[13]-=p.y;cell.matrix.elements[14]-=p.z;}
      }
      if(!Number.isFinite(p.x+p.y+p.z))continue;
      const direction=event.direction||{x:0,y:0,z:0};
      vec.set(direction.x||0,direction.y||0,direction.z||0);
      if(blast&&event.origin){
        vec.set(p.x-event.origin.x,p.y-event.origin.y,p.z-event.origin.z);
      }
      if(vec.lengthSq()<1e-6)vec.set(Math.random()-.5,.6,Math.random()-.5);
      vec.normalize();
      const speed=blast?2.8+Math.random()*3.5:1.0+Math.random()*1.6;
      const velocity=vec.clone().multiplyScalar(speed).add(new THREE.Vector3((Math.random()-.5)*1.3,blast?1.2+Math.random()*1.8:.3+Math.random()*.7,(Math.random()-.5)*1.3));
      const angular=new THREE.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize().multiplyScalar(blast?6+Math.random()*8:3+Math.random()*7);
      const shape=clusterBounds(cells);
      this.layoutDirty=true;this.matrixDirty=true;
      this.pieces.push({id:++this.serial,name:part.name,position:p,velocity,angular,orientation:new THREE.Quaternion(),cells:prioritizeFragmentCells(cells),
        shape,radius:shape.radius,mass:shape.mass,environment:!!part.environment,material:part.material||null,
        life:part.environment?9+Math.random()*3:5.6+Math.random()*2.2,rest:false,age:0,quiet:0,supportClock:0,generation:0,strikes:0,scuffAt:-Infinity,contactAt:-Infinity});
    }
  }
  disturb(event){
    const split=[];
    for(const p of this.pieces){
      if(p.sinking)continue;
      vec.set(p.position.x-event.x,p.position.y-event.y,p.position.z-event.z);
      const d=vec.length(), radius=event.radius||6.2;
      if(d>=radius)continue;
      if(this.simulation?._blastClear&&!this.simulation._blastClear(event,p.position))continue;
      if(d<.01)vec.set(0,1,0);else vec.multiplyScalar(1/d);
      p.velocity.addScaledVector(vec,Math.min(4,4*(1-d/radius)));
      p.velocity.y+=.45;p.velocity.clampLength(0,8.5);
      p.angular.multiplyScalar(1.5).add(torque.set(vec.z,0,-vec.x).multiplyScalar(1.6)).clampLength(0,14);p.rest=false;p.quiet=0;
      if(d<1.8&&p.age>.20&&p.generation===0&&p.cells.length>=12)split.push(p);
    }
    for(const p of split)this._split(p);
  }
  _split(p){
    const index=this.pieces.indexOf(p);
    if(index<0||p.generation!==0||p.cells.length<12||this.pieces.length>=this.limit)return false;
    const major=p.shape.half.indexOf(Math.max(...p.shape.half));
    const sorted=p.cells.slice().sort((a,b)=>a.matrix.elements[12+major]-b.matrix.elements[12+major]);
    const half=Math.floor(sorted.length/2);
    const children=[sorted.slice(0,half),sorted.slice(half)].map((cells,i)=>{
      const shapeBefore=clusterBounds(cells);
      const shift=new THREE.Vector3().fromArray(shapeBefore.center);
      const position=shift.clone().applyQuaternion(p.orientation).add(p.position);
      const localCells=cells.map(cell=>{
        const matrix=cell.matrix.clone();
        matrix.elements[12]-=shift.x;matrix.elements[13]-=shift.y;matrix.elements[14]-=shift.z;
        return {matrix,color:cell.color};
      });
      const shape=clusterBounds(localCells);
      const direction=new THREE.Vector3();direction.setComponent(major,i===0?-1:1);direction.applyQuaternion(p.orientation);
      return {...p,id:++this.serial,name:p.name+'.'+i,cells:prioritizeFragmentCells(localCells),shape,radius:shape.radius,mass:shape.mass,
        worldProxies:null,worldCenter:null,
        position,velocity:p.velocity.clone().addScaledVector(direction,.72).clampLength(0,8.5),
        angular:p.angular.clone().addScaledVector(direction,1.2).clampLength(0,16),orientation:p.orientation.clone(),
        rest:false,quiet:0,generation:1,strikes:0,age:0};
    });
    this.pieces.splice(index,1,...children);
    this.layoutDirty=true;this.matrixDirty=true;
    return true;
  }

  // The same local collision proxies are rotated with the cluster. They
  // approximate long pieces better than a single center sphere.
  _sweep(p,delta){
    if(!this.simulation?.sweepEnvironment)return null;
    let first=null;
    for(const proxy of p.shape.proxies){
      offset.fromArray(proxy.offset).applyQuaternion(p.orientation);
      center.copy(p.position).add(offset);
      const hit=this.simulation.sweepEnvironment(center,delta,proxy.radius,false,true);
      if(hit&&(!first||hit.t<first.t||hit.t===first.t&&(hit.depth||0)>(first.depth||0)))first={...hit,lever:offset.clone(),proxyRadius:proxy.radius};
    }
    return first;
  }
  _floorBottom(p){
    rotation.makeRotationFromQuaternion(p.orientation);
    const m=rotation.elements;
    return voxelProjection(p.cells,m[1],m[5],m[9]).min;
  }
  _inRecess(p){
    return this.simulation?.world?.floorRecesses?.some(r=>p.position.x>r.minX&&p.position.x<r.maxX&&p.position.z>r.minZ&&p.position.z<r.maxZ);
  }
  _support(p){
    if(!this._inRecess(p)&&p.position.y+this._floorBottom(p)<=.047)return true;
    const hit=this._sweep(p,travel.set(0,-.035,0));
    return !!(hit&&(hit.normal?.y>.7||hit.axis==='y'&&hit.sign===1));
  }
  _queueContact(p,n,lever,radius,material,speed){
    if(speed<(material==='water'?.55:1.1)||this.clock-p.contactAt<.18)return;
    p.contactAt=this.clock;
    const x=p.position.x+(lever?.x||0)-n.x*radius,
      y=p.position.y+(lever?.y||0)-n.y*radius,z=p.position.z+(lever?.z||0)-n.z*radius;
    const event={type:'fragmentcontact',id:p.id,material,speed,mass:p.mass,x,y,z,normal:{x:n.x,y:n.y,z:n.z}};
    this.contacts.push(event);
    this.contacts.sort((a,b)=>b.speed*Math.sqrt(b.mass)-a.speed*Math.sqrt(a.mass));
    if(this.contacts.length>this.contactLimit)this.contacts.length=this.contactLimit;
  }
  drainContacts(){const out=this.contacts;this.contacts=[];return out;}
  _contact(p,n,lever,material='masonry',radius=0){
    const velocity=p.velocity,into=-velocity.dot(n);
    if(into<=0)return;
    this._queueContact(p,n,lever,radius,material,into);
    const response=fragmentContactResponse(material,into);
    if(material==='water'&&n.y>.65){
      p.sinking=true;p.rest=false;p.life=Math.min(p.life,.55);
      velocity.multiplyScalar(.18);velocity.y=-.35;p.angular.multiplyScalar(.25);
      return;
    }
    // Separate material response and off-center torque from the normal impulse.
    velocity.addScaledVector(n,into*(1+response.restitution));
    tangent.copy(velocity).addScaledVector(n,-velocity.dot(n));
    velocity.addScaledVector(tangent,-response.friction);
    if(lever){
      torque.crossVectors(lever,n).multiplyScalar(Math.min(6,into*4)/(Math.max(.055,p.radius)));
      p.angular.add(torque).clampLength(0,16);
    }
    p.angular.multiplyScalar(n.y>.7?.70:.80);
  }
  step(p,dt){
    if(dt<=0)return;
    if(p.sinking){this.matrixDirty=true;p.position.addScaledVector(p.velocity,dt);return;}
    if(p.rest){
      p.supportClock+=dt;
      if(p.supportClock<.25)return;
      p.supportClock=0;
      if(this._support(p))return;
      p.rest=false;p.quiet=0;
    }
    this.matrixDirty=true;
    const velocity=p.velocity,position=p.position;
    velocity.y-=9.8*dt;velocity.multiplyScalar(Math.exp(-dt*.65));
    let remaining=dt,grounded=false;
    // Continue with the remaining substep after a bounce; cap contact passes.
    for(let i=0;i<3&&remaining>1e-6;i++){
      travel.copy(velocity).multiplyScalar(remaining);
      const hit=this._sweep(p,travel);
      position.addScaledVector(travel,hit?.t??1);
      if(!hit)break;
      const n=hit.normal||{x:0,y:0,z:0};if(hit.axis)n[hit.axis]=hit.sign;
      normal.set(n.x,n.y,n.z);
      this._contact(p,normal,hit.lever,hit.surface?.soundMaterial||'masonry',hit.proxyRadius||0);
      if(p.sinking)return;
      position.addScaledVector(normal,hit.overlapping?Math.min(.22,(hit.depth||0)+.001):.001);
      if(normal.y>.7)grounded=true;
      remaining*=1-Math.max(.01,hit.t);
    }
    const spin=p.angular.length();
    if(spin>1e-5){
      previousOrientation.copy(p.orientation);
      axis.copy(p.angular).multiplyScalar(1/spin);q.setFromAxisAngle(axis,spin*dt);p.orientation.premultiply(q).normalize();
      // Translation sweeps cannot see geometry moving solely by rotation.
      // Reject a rotation that embeds a proxy in cover; existing overlap is
      // resolved by the next bounded translation pass.
      const blocked=this._sweep(p,travel.set(0,0,0));
      if(blocked?.overlapping){
        p.orientation.copy(previousOrientation);p.angular.multiplyScalar(.48);
      }
    }
    const bounds=this.simulation?.world?.bounds;
    if(bounds){
      rotation.makeRotationFromQuaternion(p.orientation);
      const m=rotation.elements;
      for(const [k,index,lo,hi] of [['x',0,bounds.minX,bounds.maxX],['z',2,bounds.minZ,bounds.maxZ]]){
        const projection=voxelProjection(p.cells,m[index],m[4+index],m[8+index]);
        const lower=lo-projection.min,upper=hi-projection.max;
        if(lower<=upper&&(position[k]<lower||position[k]>upper)){
          position[k]=clamp(position[k],lower,upper);velocity[k]*=-.25;p.angular.multiplyScalar(.7);
        }
      }
    }
    if(!this._inRecess(p)){
      const bottom=position.y+this._floorBottom(p);
      if(bottom<.04){
        position.y+=.04-bottom;this._contact(p,normal.set(0,1,0),null);grounded=true;
      }
    }
    if(grounded){
      velocity.x*=.82;velocity.z*=.82;p.angular.multiplyScalar(.67);
      if(velocity.lengthSq()<.025&&p.angular.lengthSq()<.10)p.quiet+=dt;else p.quiet=0;
      if(p.quiet>.12){velocity.set(0,0,0);p.angular.set(0,0,0);p.rest=true;p.supportClock=0;}
    }else p.quiet=0;
  }

  _syncPairProxies(p){
    p.worldCenter??=new THREE.Vector3();
    p.worldCenter.fromArray(p.shape.center).applyQuaternion(p.orientation).add(p.position);
    p.worldProxies??=p.shape.proxies.map(()=>new THREE.Vector3());
    for(let i=0;i<p.shape.proxies.length;i++)
      p.worldProxies[i].fromArray(p.shape.proxies[i].offset).applyQuaternion(p.orientation).add(p.position);
  }
  _pairContacts(){
    // Cache transformed proxies once per substep; the cheap cluster bounds
    // reject distant pairs before the narrower contact search.
    for(const p of this.pieces)if(p.age>=.13)this._syncPairProxies(p);
    for(let i=0;i<this.pieces.length;i++){
      const a=this.pieces[i];if(a.age<.13||a.sinking)continue;
      for(let j=i+1;j<this.pieces.length;j++){
        const b=this.pieces[j];if(b.age<.13||b.sinking||a.rest&&b.rest)continue;
        if(a.worldCenter.distanceToSquared(b.worldCenter)>(a.radius+b.radius)**2)continue;
        let best=null;
        for(let ia=0;ia<a.worldProxies.length;ia++)for(let ib=0;ib<b.worldProxies.length;ib++){
          const ca=a.worldProxies[ia],cb=b.worldProxies[ib];
          const radius=a.shape.proxies[ia].radius+b.shape.proxies[ib].radius;
          pairNormal.subVectors(cb,ca);
          const d=pairNormal.length();
          if(d>=radius||d<.001)continue;
          pairNormal.multiplyScalar(1/d);
          const speed=(b.velocity.x-a.velocity.x)*pairNormal.x+(b.velocity.y-a.velocity.y)*pairNormal.y+(b.velocity.z-a.velocity.z)*pairNormal.z;
          if(speed>-.12)continue;
          const depth=radius-d;
          if(!best||depth>best.depth)best={ca,cb,depth,speed,normal:pairNormal.clone()};
        }
        if(!best)continue;
        // Conservative proxy envelopes can touch across a very thin solid.
        // Do not transfer momentum through actual environment cover.
        if(this.simulation?._blastClear&&!this.simulation._blastClear(best.ca,best.cb))continue;
        const n=best.normal,ia=1/a.mass,ib=1/b.mass,impulse=contactImpulse(best.speed,ia,ib,.20);
        a.velocity.addScaledVector(n,-impulse*ia).clampLength(0,8.5);
        b.velocity.addScaledVector(n,impulse*ib).clampLength(0,8.5);
        pairA.subVectors(best.ca,a.position);pairB.subVectors(best.cb,b.position);
        a.angular.add(torque.crossVectors(pairA,n).multiplyScalar(-impulse*ia*1.5/Math.max(.055,a.radius))).clampLength(0,16);
        b.angular.add(torque.crossVectors(pairB,n).multiplyScalar(impulse*ib*1.5/Math.max(.055,b.radius))).clampLength(0,16);
        a.rest=b.rest=false;a.quiet=b.quiet=0;
      }
    }
  }

  strikeTraces(traces=[]){
    // Only react along existing simulation trace segments. No new ray or
    // damage is created, and fragments never shorten the gameplay trace.
    const touched=new Set(),split=[];
    for(const trace of traces.slice(0,9)){
      if(!trace.origin||!trace.end)continue;
      let nearest=null,limit=Infinity;
      for(const p of this.pieces){
        if(p.age<.12||p.sinking)continue;
        for(const proxy of p.shape.proxies){
          center.fromArray(proxy.offset).applyQuaternion(p.orientation).add(p.position);
          const t=segmentSphere(trace.origin,trace.end,center,proxy.radius);
          if(t!==null&&t<limit){
            if(trace.impact==='world'&&this.simulation?._blastClear&&!this.simulation._blastClear(trace.origin,center))continue;
            nearest=p;limit=t;
          }
        }
      }
      if(!nearest||touched.has(nearest))continue;
      touched.add(nearest);
      vec.set(trace.end.x-trace.origin.x,trace.end.y-trace.origin.y,trace.end.z-trace.origin.z).normalize();
      const kick=clamp(.7/nearest.mass,.35,2.7);
      nearest.velocity.addScaledVector(vec,kick).clampLength(0,8.5);
      nearest.angular.add(torque.set(vec.z,.3,-vec.x).multiplyScalar(kick*2)).clampLength(0,16);
      nearest.rest=false;nearest.quiet=0;nearest.strikes=(nearest.strikes||0)+1;
      if(nearest.strikes>=3)split.push(nearest);
    }
    for(const p of split)this._split(p);
    return touched.size;
  }

  scuff(player){
    if(!player||!Number.isFinite(player.x)||!Number.isFinite(player.z)){this.lastPlayer=null;return;}
    const old=this.lastPlayer;this.lastPlayer={x:player.x,z:player.z};
    if(!old)return;
    const dx=player.x-old.x,dz=player.z-old.z,length=Math.hypot(dx,dz);
    if(length<.006||length>1.2)return;
    let budget=3;
    for(const p of this.pieces){
      if(budget<=0)break;
      if(p.sinking||p.age<.22||this.clock-p.scuffAt<.28||p.position.y>.40||Math.hypot(p.velocity.x,p.velocity.z)>2.2)continue;
      const radius=.23+Math.min(.18,p.radius*.65);
      const t=segmentSphere({x:old.x,y:p.position.y,z:old.z},{x:player.x,y:p.position.y,z:player.z},p.position,radius);
      if(t===null)continue;
      if(this.simulation?._lineOpen&&!this.simulation._lineOpen({x:old.x+dx*t,z:old.z+dz*t},p.position,.02))continue;
      vec.set(p.position.x-(old.x+dx*t),0,p.position.z-(old.z+dz*t));
      if(vec.lengthSq()<1e-6)vec.set(dx,0,dz);
      vec.normalize();
      const impulse=clamp(.35/p.mass,.18,1.2);
      p.velocity.addScaledVector(vec,impulse).addScaledVector(tangent.set(dx,0,dz).normalize(),.32);
      p.velocity.y=Math.max(p.velocity.y,.12);
      p.angular.add(torque.set(vec.z,0,-vec.x).multiplyScalar(impulse*2)).clampLength(0,16);
      p.rest=false;p.quiet=0;p.scuffAt=this.clock;budget--;
    }
  }

  update(dt,player){
    dt=clamp(Number.isFinite(dt)?dt:0,0,.1);this.clock+=dt;this.contacts.length=0;
    if(dt>0)this.scuff(player);
    else this.lastPlayer=player&&Number.isFinite(player.x)&&Number.isFinite(player.z)?{x:player.x,z:player.z}:null;
    for(let i=this.pieces.length-1;i>=0;i--){
      const p=this.pieces[i];p.life-=dt;p.age+=dt;
      if(p.life<=0||p.position.y< -4){this.pieces.splice(i,1);this.layoutDirty=true;}
      else if(p.life<.65&&dt>0)this.matrixDirty=true;
    }
    const steps=Math.max(1,Math.ceil(dt/.025));
    for(let j=0;j<steps;j++){
      for(const p of this.pieces)this.step(p,dt/steps);
      if(dt>0)this._pairContacts();
    }
    if(!this.layoutDirty&&!this.matrixDirty)return;
    if(this.layoutDirty){
      const counts=allocateFragmentCells(this.pieces.map(p=>p.cells.length).reverse(),this.renderLimit,this.cellLimit);
      for(let i=0;i<this.pieces.length;i++)this.pieces[i].visibleCells=counts[this.pieces.length-1-i];
    }
    let count=0;
    for(let i=this.pieces.length-1;i>=0;i--){
      const p=this.pieces[i],scale=Math.min(1,p.life/.65);
      root.compose(p.position,p.orientation,one.setScalar(scale));
      for(let k=0;k<p.visibleCells&&count<this.renderLimit;k++){
        const cell=p.cells[k];composed.multiplyMatrices(root,cell.matrix);
        this.mesh.setMatrixAt(count,composed);
        if(this.layoutDirty)this.mesh.setColorAt(count,color.setHex(cell.color));count++;
      }
    }
    this.mesh.count=count;this.mesh.visible=count>0;
    if(count){
      const attrs=this.layoutDirty?[this.mesh.instanceMatrix,this.mesh.instanceColor]:[this.mesh.instanceMatrix];
      for(const attr of attrs){attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;}
    }
    this.layoutDirty=false;this.matrixDirty=false;
  }
  clearBiological(){
    this.pieces=this.pieces.filter(p=>p.environment);this.contacts.length=0;
    this.layoutDirty=true;this.matrixDirty=true;this.update(0,this.lastPlayer);
  }
  reset(){this.pieces.length=0;this.contacts.length=0;this.clock=0;this.serial=0;this.lastPlayer=null;this.layoutDirty=true;this.matrixDirty=true;this.mesh.count=0;this.mesh.visible=false;}
  dispose(){this.reset();this.scene.remove(this.mesh);this.mesh.dispose();this.geometry.dispose();this.material.dispose();}
}
