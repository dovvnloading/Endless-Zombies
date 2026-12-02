import * as THREE from '../vendor/three.module.js';
import { mountLift } from './goggles.js';

// A loft with bevelled ends gives leather pads, folded fabric and cast hardware
// separate faces for the grazing light. All pieces share one instanced draw.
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

const leather=0x4d5044, heel=0x353a32, pad=0x626355, seam=0x818070;
const fabric=0x43483f, webbing=0x2b302b, buckle=0x686b61, graphite=0x292e2f;
const node=(parent,x=0,y=0,z=0)=>{
  const n=new THREE.Object3D();parent.add(n);n.position.set(x,y,z);return n;
};
const ease=THREE.MathUtils.smoothstep;

export class GoggleHand {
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
    this.hardwareCount=this.pieces.length;

    this.hand=node(this.root);
    const h=this.hand;
    block(h,0,-.069,.032,.112,.117,.047,leather,-.035);
    block(h,-.004,-.102,.041,.10,.046,.051,heel,-.12);
    block(h,.002,-.065,.057,.093,.069,.012,heel,-.12);
    for(let i=0;i<4;i++){
      block(h,-.033+i*.022,-.058+Math.sin(i)*.006,.062,.016,.041,.010,leather,-.13+i*.07);
      block(h,-.033+i*.022,-.040+Math.sin(i)*.006,.066,.010,.004,.003,pad,-.09);
    }
    for(let i=0;i<6;i++)block(h,-.037+i*.014,-.090+i*.001,.064,.006,.0025,.003,pad,.06);
    this.fingers=[];
    for (let i=0;i<4;i++) {
      const length=[.031,.041,.046,.043][i], x=[-.046,-.020,.007,.035][i];
      const base=node(h,x,[-.033,-.017,-.011,-.018][i],.035);
      const width=i===0?.021:.024;
      block(base,0,length*.37,0,width,length*1.14,.027,leather);
      block(base,0,.004,.013,width*.94,.023,.012,pad);
      const joint=node(base,0,length*.86,0);
      block(joint,0,.011,0,width*.96,.030,.024,leather);
      block(joint,0,.006,.012,width*.8,.009,.004,pad);
      const tip=node(joint,0,.025,0);
      block(tip,0,.008,0,width*.89,.024,.022,heel);
      this.fingers.push({base,joint,tip});
    }
    this.thumb=node(h,.043,-.066,.031);
    block(this.thumb,0,.022,0,.034,.062,.035,leather);
    this.thumbJoint=node(this.thumb,0,.049,0);
    block(this.thumbJoint,0,.019,0,.030,.048,.031,pad);
    block(this.thumbJoint,0,.037,-.003,.028,.019,.028,heel);
    this.wrist=node(h,-.012,-.139,.030);
    block(this.wrist,0,.008,0,.091,.05,.054,webbing);
    block(this.wrist,.006,.012,.030,.083,.024,.008,heel);
    block(this.wrist,.021,.012,.035,.023,.021,.006,buckle);
    block(this.wrist,.021,.012,.039,.014,.012,.004,webbing);
    for(let i=0;i<4;i++)block(this.wrist,-.026+i*.008,.009,.035,.004,.003,.002,seam);
    this.sleeve=node(this.root);
    // Build the sleeve at arm scale, so its folds keep their thickness even
    // when the elbow swings out of frame. The upper arm breaks at the elbow.
    block(this.sleeve,0,-.039,-.002,.095,.091,.065,fabric,-.04);
    block(this.sleeve,-.003,-.126,-.004,.108,.160,.076,fabric,.055);
    block(this.sleeve,.002,-.246,-.009,.125,.174,.087,0x41473f,-.035);
    block(this.sleeve,-.043,-.518,-.046,.145,.51,.102,0x41463c,-.16);
    for(const [offset,width,angle] of [[.017,.093,.04],[.083,.103,.12],[.164,.114,-.18],[.249,.122,.14],[.3,.127,-.19]]){
      block(this.sleeve,0,-offset,-.006,width,.018,.079,0x3b4139,angle);
    }
    block(this.sleeve,-.026,-.140,.031,.004,.135,.005,0x55594c,.04);
    this.mesh=new THREE.InstancedMesh(bevelledBlock(),new THREE.MeshStandardMaterial({roughness:.87}),this.pieces.length);
    this.mesh.frustumCulled=false;this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for(const [i,p] of this.pieces.entries())this.mesh.setColorAt(i,new THREE.Color(p.color));
    this.scene.add(this.mesh);
    this.end=new THREE.Vector3();this.direction=new THREE.Vector3();this.down=new THREE.Vector3(0,-1,0);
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
    if(this.lastProgress!==mount.progress||this.lastPush!==mount.push){
      this.pose(mount);
      this.lastProgress=mount.progress;this.lastPush=mount.push;
    }
    const autoClear=renderer.autoClear;
    try{renderer.autoClear=false;renderer.clearDepth();renderer.render(this.scene,this.camera);}
    finally{renderer.autoClear=autoClear;}
  }

  pose(mount) {
    const grip=mount.grip,push=mount.push,raised=1-ease(mount.position,0,1);
    const x=this.rimX,y=this.rimY+raised*mountLift;
    this.mount.position.set(x,y-.032,0);this.mount.rotation.z=-.24;
    this.bail.scale.y=1+raised*.95;
    this.mesh.count=grip>.001?this.pieces.length:this.hardwareCount;
    if(grip>.001){
      const hand=this.hand, free=1-grip;
      hand.position.set(x-.008-.16*free+.024*push,y-.036-.015*raised-(.56+.74*raised)*free-.044*push,.014);
      hand.rotation.set(.08+.16*push,-.25+.63*push,-.28+.42*push-.25*free);
      for(const [i,{base,joint,tip}] of this.fingers.entries()){
        const curl=grip*(1-.59*push);
        base.rotation.set(-.13-.58*curl,0,(1.5-i)*(.09+.10*push));
        joint.rotation.x=-.16-1.27*curl;
        tip.rotation.x=-.18-1.05*curl;
      }
      this.thumb.rotation.set(-.17,-.18,-.65+.39*push);
      this.thumbJoint.rotation.set(-.38-.27*grip,0,.59+.40*grip);
      this.wrist.getWorldPosition(this.end);
      this.sleeve.position.copy(this.end);
      this.direction.set(-.30-.34*raised+.16*push,-.55+.17*raised,-.14);
      this.sleeve.quaternion.setFromUnitVectors(this.down,this.direction.normalize());
    }
    this.root.updateMatrixWorld(true);
    for(let i=0;i<this.mesh.count;i++)this.mesh.setMatrixAt(i,this.pieces[i].node.matrixWorld);
    this.mesh.instanceMatrix.needsUpdate=true;
  }
}
