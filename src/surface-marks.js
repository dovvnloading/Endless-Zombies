import * as THREE from '../vendor/three.module.js';
import { impactMark } from './surface-response.js';
const CAPACITY=144;
const dummy=new THREE.Object3D(),normal=new THREE.Vector3(),tangent=new THREE.Vector3(),up=new THREE.Vector3(),basis=new THREE.Matrix4(),color=new THREE.Color();
function geometry(){
  const positions=[0,0,0],colors=[.17,.17,.17],indices=[],steps=14;
  // A dark central pock with a lighter irregular chipped rim. All geometry
  // lies on the actual receiver plane, with no generated texture assets.
  for(let ring=0;ring<2;ring++)for(let i=0;i<steps;i++){
    const a=i*Math.PI*2/steps,r=(ring===0?.48:1)*(.83+.14*Math.sin(i*4.13)+.03*Math.cos(i*8.3));
    positions.push(Math.cos(a)*r,Math.sin(a)*r,0);
    const shade=ring===0?.28+.09*Math.sin(i*2.1):.75+.20*Math.sin(i*3.2);
    colors.push(shade,shade,shade);
  }
  for(let i=0;i<steps;i++){
    const a=1+i,b=1+(i+1)%steps,c=a+steps,d=b+steps;
    indices.push(0,a,b,a,c,b,b,c,d);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
export class SurfaceMarks {
  constructor(scene,simulation,quality='high'){
    this.scene=scene;this.simulation=simulation;this.marks=[];this.dirty=true;
    this.geometry=geometry();
    this.material=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.88,transparent:true,opacity:.87,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    this.mesh=new THREE.InstancedMesh(this.geometry,this.material,CAPACITY);
    this.mesh.name='Persistent environment impact marks';this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY*3),3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.count=0;this.mesh.visible=false;scene.add(this.mesh);this.setQuality(quality);
  }
  setQuality(quality){
    this.limit=quality==='low'?56:CAPACITY;
    if(this.marks.length>this.limit)this.marks.splice(0,this.marks.length-this.limit);
    this.dirty=true;
  }
  add(trace,weapon){
    const contact=trace.contact,mark=impactMark(contact,weapon);
    if(!mark||!trace.end)return false;
    // Dense automatic bursts merge visually rather than stamping many
    // coplanar opaque layers at effectively the same location.
    for(let i=this.marks.length-1;i>=0;i--){
      const m=this.marks[i],n=contact.normal;
      if(m.surface!==trace.surface||m.material!==contact.material)continue;
      if(m.normal.x*n.x+m.normal.y*n.y+m.normal.z*n.z<.99)continue;
      if(Math.hypot(m.x-trace.end.x,m.y-trace.end.y,m.z-trace.end.z)<.016)return false;
    }
    if(this.marks.length>=this.limit)this.marks.shift();
    this.marks.push({...trace.end,...mark,normal:contact.normal,tangent:contact.tangent,material:contact.material,surface:trace.surface});
    this.dirty=true;return true;
  }
  update(){
    if(this.simulation?._surfaceActive)for(let i=this.marks.length-1;i>=0;i--){
      if(this.marks[i].surface&&!this.simulation._surfaceActive(this.marks[i].surface)){this.marks.splice(i,1);this.dirty=true;}
    }
    if(!this.dirty)return;
    for(let i=0;i<this.marks.length;i++){
      const m=this.marks[i];normal.set(m.normal.x,m.normal.y,m.normal.z);tangent.set(m.tangent.x,m.tangent.y,m.tangent.z);
      up.crossVectors(normal,tangent).normalize();basis.makeBasis(tangent,up,normal);
      dummy.position.set(m.x,m.y,m.z).addScaledVector(normal,.002+i*.000006);
      dummy.quaternion.setFromRotationMatrix(basis);dummy.scale.set(m.radius*m.stretch,m.radius,1);dummy.updateMatrix();
      this.mesh.setMatrixAt(i,dummy.matrix);this.mesh.setColorAt(i,color.setHex(m.color));
    }
    this.mesh.count=this.marks.length;this.mesh.visible=this.mesh.count>0;
    if(this.mesh.count)for(const attr of [this.mesh.instanceMatrix,this.mesh.instanceColor]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,this.mesh.count*attr.itemSize);attr.needsUpdate=true;
    }
    this.dirty=false;
  }
  reset(){this.marks.length=0;this.mesh.count=0;this.mesh.visible=false;this.dirty=true;}
  dispose(){this.reset();this.scene.remove(this.mesh);this.mesh.dispose();this.material.dispose();this.geometry.dispose();}
}
