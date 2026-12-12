import * as THREE from '../vendor/three.module.js';
import { stormEdge } from './storm-edge.js';
import { banks,screens } from './district-layout.js';
import { strut,clockwork,plate,rim } from './receiving-hall.js';
import { conduit } from './rigging.js';

function tower(w){
  const a=w.receiving,m=w.mat;
  // Tapered lattice with separate tension braces. Open between all feet.
  const point=(i,j)=>{
    const span=3.6-j*.43;
    return [36+(i%4<2?span:-span),1.21+j*3.25,(i%4===0||i%4===3?span:-span)];
  };
  for(let j=0;j<8;j++)for(let i=0;i<4;i++){
    const p=point(i,j),q=point(i+1,j),r=point(i,j+1),s=point(i+1,j+1);
    strut(w,p,r,.22,.24,a.oxide);
    if(j)strut(w,p,q,.155,.158,a.iron);
    if(j>0){
      strut(w,p,s,.093,.088,a.iron);
      strut(w,q,r,.093,.088,a.iron);
    }else{
      for(const y of [1.24,1.41])w._box(p[0],y,p[2],.92,.11,.92,a.oxide);
      for(const dx of [-.34,.34])for(const dz of [-.34,.34])
        w._mesh(new THREE.CylinderGeometry(.059,.061,.27,6),a.brass,p[0]+dx,1.41,p[2]+dz);
    }
    if(j===4||j===7)w._box(p[0],p[1],p[2],.38,.67,.39,m.red);
  }
  for(const y of [7.7,14.2,20.7]){
    w._box(36,y,0,11.61,.23,.26,a.oxide);
    for(const side of [-1,1]){
      strut(w,[36+side*.97,y+1.57,0],[36+side*5.66,y,0],.104,.111,a.iron);
      for(let j=0;j<4;j++)w._mesh(new THREE.CylinderGeometry(.17,.22,.115,12),m.porcelain,36+side*5.59,y-.17-j*.136,0);
    }
  }
  const beacon=w._mesh(new THREE.SphereGeometry(.29,14,10),m.orange,36,27.58,0);
  w._pipe([36,25.85,0],[36,27.5,0],.091,a.iron);
  w._box(36,7.64,0,5.63,.16,5.6,a.tread);
  for(const x of [34.46,37.54])w._pipe([x,7.59,2.69],[x,5.5,3.48],.056,a.iron);
  for(const dx of [-2.63,2.63])for(const dz of [-2.63,2.63]){
    w._pipe([36+dx,4.29,dz],[36+dx,7.64,dz],.043,a.cable);
    w._mesh(new THREE.ConeGeometry(.414,.33,16),a.enamel,36+dx,4.25,dz);
    w._mesh(new THREE.SphereGeometry(.21,12,9),m.lamp,36+dx,4.07,dz);
  }
  // Repurposed civil defence horns, bolted to the first landing.
  for(const dx of [-2.16,2.16])for(const side of [-1,1]){
    const x=36+dx,z=side*2.43,y=6.53;
    const horn=w._mesh(new THREE.CylinderGeometry(.16,.73,1.08,24,1,true),a.oxide,x,y,z);
    horn.rotation.x=-side*Math.PI/2;
    const throat=w._mesh(new THREE.CylinderGeometry(.13,.67,.99,24),a.seal,x,y,z+side*.018);
    throat.rotation.copy(horn.rotation);
    rim(w,x,y,z+side*.54,.73,.052,a.worn,26);
    w._pipe([x,y,z-side*.46],[x,y+1.04,z-side*.46],.086,a.iron);
  }
  w.mastPips=[];
  for(let i=0;i<10;i++){
    const mesh=w._mesh(new THREE.BoxGeometry(.31,.111,.16),a.seal,34.29+i*.38,5.59,3.59);
    mesh.castShadow=false;mesh.userData.dynamic=true;w.mastPips.push(mesh);
  }
  w._box(36,5.59,3.49,4.04,.25,.13,a.cast);
  w._sign('NOTRUF   VII','HOLD THE COURT   /   STAY IN THE RING',36,6.36,3.59,3.47,.85,0,{style:'warning'});
  w._box(36,6.36,3.51,3.64,.97,.13,a.oxide);
  beacon.userData.dynamic=true;w.beacon=beacon;
}

function transformer(w,x,z){
  const a=w.receiving,m=w.mat;
  for(let i=0;i<18;i++){
    w._box(x,1.13,z-2+i*.235,2.77,1.64,.096,a.oxide);
  }
  for(const y of [.24,2.1])w._box(x,y,z,2.86,.15,4.58,a.cast);
  for(const dz of [-1.52,0,1.52]){
    const px=x+.39*Math.sign(x-36);
    w._pipe([px,2.15,z+dz],[px,3.35,z+dz],.098,a.brass);
    for(let j=0;j<6;j++)w._mesh(new THREE.CylinderGeometry(.154,.245,.11,12),m.porcelain,px,2.34+j*.155,z+dz);
    const end=36+5.59*Math.sign(x-36);
    conduit(w,[[px,3.37,z+dz],[px,4.6,z+dz],[.55*px+.45*end,4.33,z*.46],[end,6.2,dz*.14],[end,7.2,0]],.033,a.cable,16);
  }
  clockwork(w,x,1.68,z+2.23,.36,false,x*.15);
  plate(w,x,.75,z+2.225,.69,.53,'diagram');
}
export function buildCourt(w){
  const a=w.receiving,m=w.mat;
  tower(w);
  for(const [x,z] of banks)transformer(w,x,z);
  for(const [x,z] of screens){
    w._box(x,1.47,z,6.33,.11,.73,a.oxide);
    for(const off of [-3,-1.06,1.06,3])w._box(x+off,.76,z,.15,1.55,.75,a.iron);
    for(const side of [-1,1])w._box(x,1.2,z+side*.327,6,.153,.024,a.ochre);
  }
  for(const z of [-18,-9,0,9,18]){
    w._box(53.75,2.86,z,.57,5.76,.73,m.concrete);
    w._box(53.63,5.67,z,.77,.37,.95,a.oxide);
    w._pipe([53.7,5,z],[52.42,6.41,z],.073,a.iron);
    w._box(52.36,6.42,z,.62,.27,.61,a.enamel);
    w._box(52.36,6.26,z,.58,.086,.5,m.coldGlass);
  }
  for(let j=0;j<3;j++){
    const h=5.65+j*.284;
    w._pipe([53.78,h,-21.9],[53.78,h,21.63],.017,a.iron);
    w._pipe([18.46,h,21.4],[53.78,h,21.4],.017,a.iron);
  }
  for(let i=0;i<9;i++){
    const x=19.38+i*4.14;
    w._box(x,3.35,21.3,.36,6.7,.42,a.oxide);
    if(i%2)w._box(x,4.09,21.017,2.39,.82,.23,a.iron);
    if(i%2)for(let j=-3;j<=3;j++)w._box(x,4.08+j*.094,20.879,2.27,.052,.118,a.cast);
  }
  for(const [x,z,h] of [[28,24,13],[30,25,10],[58,3,16],[56,10,14],[57,-14,11]]){
    w._mesh(new THREE.CylinderGeometry(.63,1.19,h,18),m.masonry,x,h/2,z);
    for(let j=0;j<4;j++)w._mesh(new THREE.CylinderGeometry(.88,.89,.21,18),a.oxide,x,h-1.45*j,z);
    w._mesh(new THREE.SphereGeometry(.12,8,6),m.orange,x,h+.17,z);
  }
  // Faded civil defence perimeter follows the same radius as the live event.
  for(let j=0;j<84;j++){
    const t=j*2*Math.PI/84;
    w._box(36+14*Math.sin(t),.046,14*Math.cos(t),.79,.009,.135,a.ochre,.88,t);
  }
  for(const dz of [-1,1]){
    conduit(w,[[35.46,1.02,3.1],[34.92,.13,3.18],[34.1,.08,2.9],[31.6,.08,3.21],
      [30.1,.069,dz*3.15],[27.39,.061,dz*4.36],[26.44,.28,dz>0?5.89:-9]],.049,a.cable,29);
  }
  w._sign('SEKTOR 09','SHORTCUT  /  FREIGHT HALL',18.74,4.04,-15.6,3.08,.68,Math.PI/2,{style:'wayfinding'});
  w._box(18.68,4.05,-15.6,.105,.79,3.23,a.oxide);
  // One buffered rain draw. The air clock stops under reduced motion.
  let seed=7483;
  const random=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
  const points=[];
  for(let i=0;i<1700;i++){
    const x=19+34*random(),z=-21+41*random(),y=14*random();
    points.push(x,y,z,x,y,z);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  const rain=new THREE.LineSegments(geo,new THREE.ShaderMaterial({
    uniforms:{seconds:w.air?.time||{value:0},flash:w.receiving.storm},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float seconds;
      varying float opacity;
      void main(){
        float speed=9.+2.*sin(position.z*36.);
        float y=mod(position.y-seconds*speed,14.);
        float tail=mod(float(gl_VertexID),2.);
        vec3 p=vec3(position.x+.13*y,y,position.z)+vec3(.037,.253,.007)*tail;
        vec4 view=modelViewMatrix*vec4(p,1.);
        opacity=.18*(1.-tail*.96)*(1.-smoothstep(9.,28.,-view.z))*smoothstep(0.,2.,-view.z);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`varying float opacity;uniform float flash;
      void main(){gl_FragColor=vec4(vec3(.35,.49,.60)*(1.+flash*.79),opacity);}`
  }));
  rain.userData.dynamic=true;
  w.root.add(rain);w.courtRain=rain;
  stormEdge(w);
}
