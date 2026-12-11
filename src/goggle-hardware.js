import * as THREE from '../vendor/three.module.js';
import { mountLift } from './goggles.js';

// Bevelled cast hardware catches the grazing light in one instanced draw.
function bevelledBlock() {
  const rim = [[-.32,-.5],[.32,-.5],[.5,-.30],[.5,.30],[.32,.5],[-.32,.5],[-.5,.30],[-.5,-.30]];
  const vertices = [], indices = [];
  for (const [y, scale] of [[-.5,.80],[-.37,1],[.36,1],[.5,.82]]) {
    for (const [x,z] of rim) vertices.push(x*scale,y,z*scale);
  }
  for (let i=0;i<8;i++) {
    const j=(i+1)%8;
    for (let k=0;k<24;k+=8) indices.push(k+i,k+i+8,k+j,k+j,k+i+8,k+j+8);
    if (i>0&&i<7) indices.push(0,i,i+1,24,25+i,24+i);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  const flat=geometry.toNonIndexed();flat.computeVertexNormals();return flat;
}

const buckle=0x686b61, graphite=0x292e2f;
const node=(parent,x=0,y=0,z=0)=>{
  const n=new THREE.Object3D();parent.add(n);n.position.set(x,y,z);return n;
};
const ease=THREE.MathUtils.smoothstep;

export class GoggleHardware {
  constructor() {
    this.scene=new THREE.Scene();
    this.camera=new THREE.OrthographicCamera(-1,1,.5,-.5,.01,4);
    this.camera.position.z=2;
    this.scene.add(new THREE.HemisphereLight(0xe3e7db,0x45433a,.78));
    const key=new THREE.DirectionalLight(0xf4ead4,1.35);
    key.position.set(-1,2,2);this.scene.add(key);
    this.root=new THREE.Object3D();
    this.pieces=[];
    const block=(parent,x,y,z,w,h,d,color,rz=0)=>{
      const n=node(parent,x,y,z);n.scale.set(w,h,d);n.rotation.z=rz;
      this.pieces.push({node:n,color});return n;
    };
    this.mount=node(this.root);
    // The bail slides out of its keeper as the mount folds over the brow.
    block(this.mount,0,.040,-.014,.147,.043,.035,graphite);
    block(this.mount,0,.048,.005,.106,.018,.010,0x3e4442);
    this.bail=node(this.mount);
    for(const side of [-1,1]){
      block(this.bail,side*.052,.017,0,.017,.069,.021,buckle);
      block(this.bail,side*.053,.043,.007,.012,.012,.008,0x878a78);
    }
    block(this.bail,0,-.014,.001,.135,.030,.031,0x414846);
    for(let i=-6;i<=6;i++)block(this.bail,i*.009,-.015,.017,.0025,.018,.003,0x64685f,-.16);
    this.mesh=new THREE.InstancedMesh(bevelledBlock(),new THREE.MeshStandardMaterial({roughness:.87}),this.pieces.length);
    this.mesh.frustumCulled=false;this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for(const [i,p] of this.pieces.entries())this.mesh.setColorAt(i,new THREE.Color(p.color));
    this.scene.add(this.mesh);
  }

  resize(aspect,layout) {
    this.aspect=aspect;
    const wide=ease(aspect,.56,1.33);
    layout.set(THREE.MathUtils.lerp(.065,THREE.MathUtils.clamp(aspect*.166,.22,.29),wide),THREE.MathUtils.lerp(.32,.43,wide));
    this.rimX=Math.max(-aspect*.38,-layout.x-.70*layout.y);
    this.rimY=-Math.sqrt((layout.y*1.07)**2-(this.rimX+layout.x)**2);
    this.camera.left=-aspect/2;this.camera.right=aspect/2;this.camera.updateProjectionMatrix();
    this.lastProgress=-1;
  }

  draw(renderer,mount) {
    if(!mount.progress)return;
    if(this.lastProgress!==mount.progress){
      this.pose(mount);
      this.lastProgress=mount.progress;
    }
    const autoClear=renderer.autoClear;
    try{renderer.autoClear=false;renderer.clearDepth();renderer.render(this.scene,this.camera);}
    finally{renderer.autoClear=autoClear;}
  }

  pose(mount) {
    const raised=1-ease(mount.position,0,1);
    const x=this.rimX,y=this.rimY+raised*mountLift;
    this.mount.position.set(x,y-.032,0);this.mount.rotation.z=-.24;
    this.bail.scale.y=1+raised*.95;
    this.root.updateMatrixWorld(true);
    for(let i=0;i<this.mesh.count;i++)this.mesh.setMatrixAt(i,this.pieces[i].node.matrixWorld);
    this.mesh.instanceMatrix.needsUpdate=true;
  }
}
