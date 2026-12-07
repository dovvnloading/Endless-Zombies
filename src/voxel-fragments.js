import * as THREE from '../vendor/three.module.js';

/* Bounded cosmetic rigid voxel clusters. They never affect damage or score. */
const CAPACITY=960, MAX_PIECES=38;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const vec=new THREE.Vector3(), axis=new THREE.Vector3(), q=new THREE.Quaternion();
const root=new THREE.Matrix4(), local=new THREE.Matrix4(), composed=new THREE.Matrix4();
const one=new THREE.Vector3(1,1,1), color=new THREE.Color();

export class VoxelFragments {
  constructor(scene,simulation,quality='high'){
    this.scene=scene;this.simulation=simulation;this.pieces=[];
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
    while(this.pieces.length>this.limit)this.pieces.shift();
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
      this.pieces.push({name:part.name,position:p,velocity,angular,orientation:new THREE.Quaternion(),cells,
        radius:clamp(part.radius||.06,.018,.32),life:5.6+Math.random()*2.2,rest:false,age:0});
    }
  }
  disturb(event){
    for(const p of this.pieces){
      vec.set(p.position.x-event.x,p.position.y-event.y,p.position.z-event.z);
      const d=vec.length(), radius=event.radius||6.2;
      if(d>=radius)continue;
      if(this.simulation?._blastClear&&!this.simulation._blastClear(event,p.position))continue;
      if(d<.01)vec.set(0,1,0);else vec.multiplyScalar(1/d);
      p.velocity.addScaledVector(vec,Math.min(4,4*(1-d/radius)));
      p.velocity.y+=.45;p.velocity.clampLength(0,8.5);
      p.angular.multiplyScalar(1.5).clampLength(0,14);p.rest=false;
    }
  }
  step(p,dt){
    if(p.rest)return;
    const velocity=p.velocity, position=p.position;
    velocity.y-=9.8*dt;velocity.multiplyScalar(Math.exp(-dt*.65));
    vec.copy(velocity).multiplyScalar(dt);
    const hit=this.simulation?.sweepEnvironment(position,vec,p.radius,false);
    position.addScaledVector(vec,hit?.t??1);
    if(hit){
      const n=hit.normal||{x:0,y:0,z:0};if(hit.axis)n[hit.axis]=hit.sign;
      axis.set(n.x,n.y,n.z);
      const dot=velocity.dot(axis);
      if(dot<0)velocity.addScaledVector(axis,-1.32*dot).multiplyScalar(.66);
      position.addScaledVector(axis,.001);
      p.angular.multiplyScalar(.65);
    }
    const bounds=this.simulation?.world?.bounds;
    if(bounds)for(const [k,lo,hi] of [['x',bounds.minX,bounds.maxX],['z',bounds.minZ,bounds.maxZ]]){
      if(position[k]<lo+p.radius||position[k]>hi-p.radius){
        position[k]=clamp(position[k],lo+p.radius,hi-p.radius);velocity[k]*=-.25;p.angular.multiplyScalar(.7);
      }
    }
    const recess=this.simulation?.world?.floorRecesses?.some(r=>position.x>r.minX&&position.x<r.maxX&&position.z>r.minZ&&position.z<r.maxZ);
    if(!recess&&position.y<.04+p.radius){
      position.y=.04+p.radius;
      if(velocity.y<0)velocity.y=Math.abs(velocity.y)>.65?-velocity.y*.28:0;
      velocity.x*=.70;velocity.z*=.70;p.angular.multiplyScalar(.68);
      if(velocity.lengthSq()<.012&&p.angular.lengthSq()<.05){velocity.set(0,0,0);p.angular.set(0,0,0);p.rest=true;}
    }
    const spin=p.angular.length();
    if(spin>1e-5){axis.copy(p.angular).multiplyScalar(1/spin);q.setFromAxisAngle(axis,spin*dt);p.orientation.premultiply(q).normalize();}
  }
  update(dt){
    dt=clamp(Number.isFinite(dt)?dt:0,0,.1);
    let count=0;
    for(let i=this.pieces.length-1;i>=0;i--){
      const p=this.pieces[i];p.life-=dt;p.age+=dt;
      if(p.life<=0||p.position.y< -4){this.pieces.splice(i,1);continue;}
      const steps=Math.max(1,Math.ceil(dt/.025));
      for(let j=0;j<steps;j++)this.step(p,dt/steps);
      const scale=Math.min(1,p.life/.65);
      root.compose(p.position,p.orientation,one.setScalar(scale));
      for(const cell of p.cells.slice(0,this.cellLimit)){
        if(count>=this.renderLimit)break;
        composed.multiplyMatrices(root,cell.matrix);
        this.mesh.setMatrixAt(count,composed);this.mesh.setColorAt(count,color.setHex(cell.color));count++;
      }
    }
    this.mesh.count=count;this.mesh.visible=count>0;
    if(count)for(const attr of [this.mesh.instanceMatrix,this.mesh.instanceColor]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;
    }
  }
  reset(){this.pieces.length=0;this.mesh.count=0;this.mesh.visible=false;}
  dispose(){this.reset();this.scene.remove(this.mesh);this.mesh.dispose();this.geometry.dispose();this.material.dispose();}
}
