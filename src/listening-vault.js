import * as THREE from '../vendor/three.module.js';
import { wardDoors } from './signal-route.js';
import { conduit, curtain } from './rigging.js';
import { forgottenReceiver, padding, recorderFeed, transcriptionSpill } from './passage-details.js';
import { assetUrl } from './asset-url.js';
import { clockwork, dialFace, disc, rim, sheet, strut } from './receiving-hall.js';
import { VAULT, vaultStations } from './vault-layout.js';
import { VaultParticles } from './vault-particles.js';
import { buildArchiveDetails } from './environment-details.js';
import { buildWeathering } from './environment-weathering.js';
import { buildArchiveMacro } from './environment-macro.js';
import { buildArchiveLandmarks } from './environment-landmarks.js';
import { buildArchiveDressing } from './environment-dressing.js';
import { buildEnvironmentLayer } from './environment-quality.js';

import { buildArchivePassage } from './archive-passage.js';
const tau=Math.PI*2;
// One lamp holds the receiver horn, two mark the lathes and one the rear
// gallery. The remaining fill only separates the stacks from the dark.
export const vaultLamps=[
  {x:-4.9,y:7.4,z:-79.1,target:[1.3,4.6,-85.0],color:0xffd0a4,intensity:150,range:13.5},
  {x:-12,y:4.1,z:-75.7,target:[-12,1.25,-78.7],color:0xffc88d,intensity:20,range:6},
  {x:11.7,y:4.2,z:-88.5,target:[12,1.3,-91.7],color:0xc4e5dd,intensity:21,range:6.2},
  {x:2.7,y:6.7,z:-97.6,target:[0,3.4,-103.7],color:0xffce9c,intensity:65,range:11},
  {x:2,y:4.9,z:-83.3,color:0xb3baca,intensity:10,range:12},
];

export function vaultMaterials() {
  const loader=new THREE.TextureLoader();
  function load(name) {
    const url=assetUrl('vault/'+name+'.jpg');
    const map=loader.load(url.href);
    map.colorSpace=THREE.SRGBColorSpace; map.anisotropy=4;
    return map;
  }
  function finish(name,roughness,metalness,glow) {
    const map=load(name);
    map.wrapS=map.wrapT=THREE.MirroredRepeatWrapping;
    return new THREE.MeshStandardMaterial({map,bumpMap:map,bumpScale:.012,roughness,metalness,
      emissiveMap:map,emissive:glow,side:THREE.DoubleSide});
  }
  // A trace of self-illumination keeps each surface's color under the lamps
  // without lifting the archive out of the dark.
  const bronze=finish('bronze',.56,.27,0x322921);
  const bell=bronze.clone();
  bell.vertexColors=true;
  bell.emissive.setHex(0x1a1008);
  const impression=load('patient-117');
  const felt=finish('felt',.98,0,0x222128);
  felt.side=THREE.DoubleSide;
  const padding=felt.clone();
  padding.vertexColors=true;
  padding.emissive.setHex(0x0a0d12);
  const intakePhoto=new THREE.MeshStandardMaterial({map:impression,roughness:.88,emissiveMap:impression,emissive:0x312b25});
  return {wax:finish('wax',.43,.14,0x181110), paper:finish('traces',.92,0,0x28241e),
    bronze,bell,impression,intakePhoto,felt,padding,
    chart:finish('sound-figures',.91,0,0x37322b)};
}

function solid(w,x,y,z,width,height,depth,material) {
  w._coverBox(x,y,z,width,height,depth,material);
  w._solid(x,z,width,depth,height,y-height/2,true);
}

function chamber(w) {
  const {west,east,north,join}=VAULT, a=w.receiving,m=w.mat,v=w.vault;
  const depth=join-north, cz=(join+north)/2, width=east-west;
  w._coverBox(0,-.15,cz,width,.34,depth,m.concrete);
  w._coverBox(0,9.98,cz,width+.6,.38,depth+.6,a.seal);
  for(let row=0;row<14;row++) for(let col=0;col<12;col++) {
    const x=west+(col+.5)*width/12,z=north+(row+.5)*depth/14;
    w._box(x,.019,z,width/12-.018,.028,depth/14-.021,a.pavement,.65+((col*3+row)%5)*.05);
  }
  solid(w,0,4.91,north-.20,width+.6,9.82,.4,m.concrete);
  for(const [lo,hi] of [[west,-14.42],[8.92,east]])
    solid(w,(lo+hi)/2,4.91,join-.2,hi-lo,9.82,.4,m.concrete);
  w._coverBox(-2.75,8.93,join-.2,23.34,1.86,.4,m.concrete);
  for(const side of [-1,1]){
    const x=side*east;
    if(side<0)solid(w,x+side*.2,4.91,cz,.4,9.82,depth,m.concrete);
    else {
      let start=north;
      for(const centre of wardDoors){
        const end=centre-1.7;
        solid(w,x+.2,4.91,(start+end)/2,.4,9.82,end-start,m.concrete);
        w._coverBox(x+.2,6.635,centre,.4,6.37,3.4,m.concrete);
        start=centre+1.7;
      }
      solid(w,x+.2,4.91,(start+join)/2,.4,9.82,join-start,m.concrete);
    }
    for(let i=0;i<9;i++){
      const z=north+(i+.5)*depth/9;
      if(side>0&&wardDoors.some(p=>Math.abs(z-p)<1.7+depth/18)){
        w._box(x-.048,5.21,z,.09,2.78,depth/9-.12,v.felt);
        continue;
      }
      w._box(x-side*.048,3.65,z,.09,5.9,depth/9-.12,v.felt);
      w._box(x-side*.09,.48,z,.17,.88,depth/9-.04,a.timber);
      for(const y of [1.05,6.77]) w._box(x-side*.14,y,z,.24,.12,depth/9,a.brass);
    }
  }
  // Overhead trusses step inwards. No posts occupy the escape lanes.
  for(let i=0;i<7;i++) {
    const z=-65.2-i*6.05;
    for(const side of [-1,1]){
      const end=side*(east-.26);
      w._coverBox(end,3.55,z,.43,7.1,.50,a.oxide);
      strut(w,[end,6.43,z],[side*11.8,9.66,z],.42,.48,a.iron);
      strut(w,[end,5.38,z],[side*10.8,9.32,z],.12,.17,a.brass);
      w._box(side*13.4,7.28,z,7.4,.16,.27,a.iron);
    }
    w._coverBox(0,9.49,z,width-.9,.39,.45,a.iron);
    for(const x of [-8.2,8.2]) {
      w._pipe([x,9.45,z],[x,7.35,z],.025,a.cable);
      w._box(x,7.13,z,1.42,.42,.55,a.oxide);
      for(const dz of [-.103,.103])
        w._pipe([x-.61,6.889,z+dz],[x+.61,6.889,z+dz],.057,i%2?m.lamp:m.coldGlass);
      for(const dx of [-.63,-.32,0,.32,.63])
        w._box(x+dx,6.821,z,Math.abs(dx)>.6?.075:.024,.027,.51,a.iron);
      for(const dz of [-.235,.235])w._box(x,6.86,z+dz,1.38,.127,.044,a.cast);
    }
  }
  // Two rows of acoustic partitions each have a fore, middle and rear crossover.
  for(const x of [-7.9,7.9]) for(const [z,d] of [[-74.6,6.4],[-92,8.4]]) {
    solid(w,x,1.68,z,.52,3.36,d,a.timber);
    for(const side of [-1,1]){
      padding(w,x,z,side,d);
      for(let j=0;j<5;j++)w._box(x+side*.34,1.7,z+(j/4-.5)*(d-.16),.08,3.28,.08,a.iron);
    }
    w._box(x,3.39,z,.72,.11,d+.1,a.brass);
  }
  forgottenReceiver(w,7.58,-73.82,-1);
  forgottenReceiver(w,-7.58,-90.98,1);
  for(const x of [-4.1,4.1]) {
    w._box(x,.046,-82,.15,.022,35.5,a.oxide);
    for(let i=0;i<27;i++)w._box(x,.062,-65.1-i*1.30,.16,.012,.27,a.ochre);
  }
}

// A flared, scalloped sheet-metal bell. Both the lip and its inner throat are open.
// Suspended cradle around the mouth of the receiver. The outer bow is
// carried from the roof, keeping both routes past the listening chairs open.
function receiverCradle(w){
  const a=w.receiving,v=w.vault;
  const bow=(r,t,z)=>[r*Math.cos(t),4.17+r*Math.sin(t),z];
  for(const [r,z,thick,finish] of [[5.01,-84.37,.127,a.cast],[4.68,-84.28,.046,a.brass],[5.01,-85.3,.105,a.iron]]){
    conduit(w,Array.from({length:29},(_,i)=>bow(r,i*Math.PI/28,z)),thick,finish,48,8);
  }
  for(let i=0;i<=16;i++){
    const t=i*Math.PI/16;
    w._pipe(bow(4.68,t,-84.28),bow(5.01,t,-84.37),.043,v.bronze);
    w._pipe(bow(5.01,t,-84.37),bow(5.01,t,-85.3),.058,a.cast);
    disc(w,...bow(5.01,t,-84.24),.073,.052,a.brass,8);
    if(i%3===2){
      const p=bow(5.01,t,-84.37);
      w._pipe(p,[p[0],9.7,p[2]],.036,a.cable);
    }
  }
  for(const side of [-1,1]){
    const x=side*5;
    for(const z of [-84.37,-85.3]){
      w._pipe([x,4.17,z],[x,9.6,z],.051,a.iron);
      for(const h of [4.25,4.43,4.61])
        w._mesh(new THREE.CylinderGeometry(.14,.18,.105,12),w.mat.porcelain,x,h,z);
    }
    for(let i=0;i<3;i++){
      const drop=.24*i;
      conduit(w,[[x,4.21,-84.4],[x*1.18,3.48-drop,-84.11],
        [x*1.47,4.02-drop,-83.84],[x*1.66,6.93,-83.35]],.031+i*.006,i===1?a.brass:a.seal,16);
    }
    // Torn blankets hang in the tall bays, above the route signs.
    curtain(w,side*8.21,8.04,-77.82,4.23,4.62,-side*.19,v.felt,side*.89);
    curtain(w,side*8.41,8.04,-89.54,4.16,4.28,side*.13,v.felt,side*1.8);
    for(const z of [-77.82,-89.54])
      for(const dx of [-1.82,1.82])w._pipe([side*8.3+dx,8.09,z],[side*8.3+dx,9.77,z],.028,a.cable);
  }
}

function receiver(w) {
  const a=w.receiving,v=w.vault;
  solid(w,0,.56,-87.8,6.2,1.08,6.35,a.cast);
  w._coverBox(0,1.15,-87.8,6.34,.15,6.5,a.oxide);
  function point(t,angle) {
    const r=(.26+.48*t+3.24*t**2.85)*(1+.048*t*Math.cos(angle*12));
    return [r*Math.cos(angle),3.75+.96*t+r*Math.sin(angle),-90.2+6.5*t+.18*t**4*Math.cos(angle*12)];
  }
  const positions=[],uv=[],colors=[],indices=[],segments=96,rows=20;
  for(let j=0;j<=rows;j++)for(let i=0;i<=segments;i++){
    const t=j/rows,angle=i*tau/segments;
    positions.push(...point(t,angle));
    uv.push(.5+.495*t*Math.cos(angle),.5+.495*t*Math.sin(angle));
    // The interior is dark with accumulated oxide. The rolled lip is burnished by hand.
    const seam=(1+Math.cos(angle*12))*.5;
    const depth=.035+.965*t**4.6;
    const patina=depth*(.78+.22*seam);
    colors.push(patina,patina*(.85+.1*t),patina*(.69+.26*t));
    if(j && i){const k=j*(segments+1)+i;indices.push(k-1,k-segments-2,k,k,k-segments-2,k-segments-1);}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  w._mesh(g,v.bell,0,0,0);
  const tube=(pts,r,mat)=>w._mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(...p))),Math.max(12,pts.length),r,6,false),mat,0,0,0);
  tube(Array.from({length:97},(_,i)=>point(1,i*tau/96)),.071,a.brass);
  for(let i=0;i<12;i++)tube(Array.from({length:12},(_,j)=>point(j/11,i*tau/12)),.035,a.oxide);
  for(const t of [.73,.91]){
    const hoop=Array.from({length:97},(_,i)=>{
      const [x,y,z]=point(t,i*tau/96);
      return [x,y,z+.047];
    });
    tube(hoop,.03,a.brass);
  }
  // Rivet heads follow the twelve actual gores. They share a single draw.
  const heads=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.058,0),a.brass,60);
  const matrix=new THREE.Matrix4();
  for(let seam=0;seam<12;seam++)for(let row=0;row<5;row++){
    const [x,y,z]=point(.66+row*.078,seam*tau/12+.026);
    heads.setMatrixAt(seam*5+row,matrix.makeTranslation(x,y,z+.034));
  }
  heads.computeBoundingSphere();w.root.add(heads);
  // The stepped shell collider follows the surface and leaves the mouth hollow.
  for(let j=0;j<10;j++)for(let i=0;i<36;i++){
    const p=point(j/10,i*tau/36), q=point((j+1)/10,(i+1)*tau/36);
    if(Math.min(p[1],q[1])<1.9)w._solid((p[0]+q[0])/2,(p[2]+q[2])/2,
      Math.abs(q[0]-p[0])+.09,Math.abs(q[2]-p[2])+.04,Math.abs(q[1]-p[1])+.09,Math.min(p[1],q[1]),true);
    w._boxSurface((p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2,
      Math.abs(q[0]-p[0])+.09,Math.abs(q[1]-p[1])+.09,Math.abs(q[2]-p[2])+.04,0,'steel');
  }
  for(const x of [-2.38,2.38]) {
    strut(w,[x,1.21,-86.4],[x*.44,3.53,-88.7],.24,.33,a.enamel);
    strut(w,[x,1.21,-89.75],[x*.44,3.53,-88.7],.22,.31,a.oxide);
    for(const z of [-86.4,-89.75])w._coverBox(x,1.28,z,.59,.17,.65,a.iron);
  }
  for(const x of [-3.15,3.15]){
    const pt=point(.97,x<0?2.5:.64);
    w._pipe(pt,[x*1.37,9.65,-86.15],.052,a.cable);
  }
  // A stack of diaphragm chambers and an inspection window on the rear.
  for(let i=0;i<7;i++)disc(w,0,3.75,-90.32-i*.15,.51+(i%2)*.12,.15,i%2?a.brass:a.cast);
  disc(w,0,3.75,-91.38,.42,.08,w.mat.coldGlass);
  for(const x of [-.59,.59])w._coverBox(x,2.37,-90.57,.22,2.26,.51,a.cast);
  w._sign('RÜCKLAUF','LISTEN ONLY AFTER BOTH CUTS',0,2.0,-90.97,2.66,.49,Math.PI,{ style: 'equipment', mount: { standoff: .16, spread: .59 } });
}

function cuttingDesk(w,station) {
  const a=w.receiving,v=w.vault,x=station.x,z=station.z-1.64;
  solid(w,x,.61,z,3.5,1.22,1.63,a.enamel);
  w._coverBox(x,1.27,z,3.7,.13,1.79,a.timber);
  for(const dx of [-1.22,.82]){
    w._coverBox(x+dx,1.57,z,.26,.52,.7,a.cast);
    w._mesh(new THREE.CylinderGeometry(.26,.26,.22,18),a.brass,x+dx,1.82,z).rotation.z=Math.PI/2;
  }
  const drum=w._mesh(new THREE.CylinderGeometry(.33,.33,1.74,32),v.wax,x-.20,1.83,z);
  drum.rotation.z=Math.PI/2; drum.userData.dynamic=true;
  for(const dx of [-1.06,.67])w._mesh(new THREE.CylinderGeometry(.354,.354,.08,28),a.brass,x+dx,1.83,z).rotation.z=Math.PI/2;
  w._boxSurface(x-.2,1.83,z,1.83,.63,.65,0,'steel');
  w._pipe([x-1.25,1.55,z+.51],[x+.88,1.55,z+.51],.064,a.worn);
  w._pipe([x+.26,1.55,z+.51],[x+.26,2.12,z+.16],.052,a.iron);
  w._pipe([x+.26,2.12,z+.16],[x+.24,2.08,z+.10],.025,a.brass);
  w._mesh(new THREE.TorusGeometry(.29,.041,8,24),a.oxide,x+.99,1.82,z).rotation.y=Math.PI/2;
  w._pipe([x+.99,1.82,z],[x+.99,2.10,z],.035,a.brass);
  w._pipe([x+.99,2.10,z],[x+1.26,2.10,z],.048,a.seal);
  for(let i=0;i<4;i++)w._box(x-1.2+i*.72,.67,z+.83,.61,.72,.055,a.cast);
  w._coverBox(x,2.75,z-.56,2.72,.9,.13,a.timber);
  w._stationIndicator(station.id,x+1.47,1.43,z+.61,.18,.12,.12);
  const west=station.id==='westCut', side=west?-1:1;
  w._sign(west?'117  /  03.11':'117  /  03.19',west?'LAST BREATH  ·  ORIGINAL CUT':'SECOND TAKE  ·  ROOM SEALED',x+.35,.81,z+.895,2.14,.53,0,{ style: 'archive' });
  w._box(x-1.17,.79,z+.865,.73,.81,.06,a.dial);
  sheet(w,x-1.17,.80,z+.90,.66,.71,west?v.intakePhoto:v.paper);
  w._box(x-1.17,1.15,z+.922,.22,.065,.046,a.worn);
  // The signal sits above the racks. Its arm changes angle as well as color.
  const poleX=x-side*1.38;
  w._pipe([poleX,1.34,z-.6],[poleX,4.82,z-.6],.068,a.iron);
  disc(w,poleX,4.78,z-.6,.39,.13,a.cast);
  rim(w,poleX,4.78,z-.515,.36,.035,a.brass);
  const arm=new THREE.Group();
  arm.position.set(poleX,4.78,z-.45);
  const blade=new THREE.Mesh(new THREE.BoxGeometry(.94,.155,.08),a.ochre);
  blade.position.x=-side*.45;
  const tip=new THREE.Mesh(new THREE.BoxGeometry(.24,.16,.09),w.mat.coldGlass);
  tip.position.x=-side*.79;
  arm.add(blade,tip);arm.rotation.z=side*.98;
  w.root.add(arm);
  w.cuttingDrums.push({id:station.id,mesh:drum,signal:arm,side});
  // Each cutter feeds its own copper line into the receiver. The pipes rise
  // behind the desks and leave the middle crossover open at combat height.
  const top=west?6.22:6.79;
  const path=[[x+side*1.52,1.4,z-.52],[x+side*1.52,top-.65,z-.52],
    [x+side*1.03,top,z-.52],[side*6.5,top,z-.52],
    [side*5.1,top-.42,-88.8],[side*3.8,5.35,-90.55],[side*.56,3.77,-90.55]];
  const pipe=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p)),false,'centripetal');
  w._mesh(new THREE.TubeGeometry(pipe,54,.105,8,false),a.brass,0,0,0);
  for(const t of [.13,.37,.57,.79,.96]){
    const p=pipe.getPoint(t),tangent=pipe.getTangent(t);
    const collar=w._mesh(new THREE.CylinderGeometry(.143,.143,.095,10),a.oxide,p.x,p.y,p.z);
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),tangent);
  }
}

function galleries(w) {
  const a=w.receiving,v=w.vault;
  const spools=[];
  for(const [x,z] of [[-13,-72],[-12,-87],[-13,-96.4]]) {
    solid(w,x,1.36,z,5.1,2.72,1.09,a.timber);
    for(const face of [-1,1]) {
      const front=z+face*.56;
      w._box(x,1.38,front,4.88,2.48,.045,a.seal);
      for(let row=0;row<4;row++){
        for(let col=0;col<8;col++){
          const px=x+(col-3.5)*.60,py=.469+row*.57;
          const bin=(col+row*8+Math.round(-z)*13+(face<0?11:0));
          if(bin%11===0||bin%23===0){
            w._box(px,py-.156,front+face*.15,.154,.07,.017,a.dial,.68);
            continue;
          }
          // Some sleeves have been pulled forward to check the labels.
          const lip=bin%13===0?.123:.054+.049*Math.sin(bin*385.23);
          spools.push([px,py,front,face,lip]);
        }
        w._box(x,.23+row*.57,front+face*.066,4.98,.055,.317,a.timber);
        w._box(x,.23+row*.57,front+face*.23,4.92,.034,.025,a.brass);
      }
      for(let i=-3;i<=3;i++)w._box(x+i*.60,1.352,front+face*.064,.047,2.26,.29,a.timber);
      if(face===1)w._box(x,2.86,z,5.2,.31,1.12,a.cast);
      w._sign(z<-94?'113 — 168':z<-80?'057 — 112':'001 — 056','STIMMEN  /  ARCHIV',x,2.86,front+face*.018,2.28,.30,face>0?0:Math.PI,{ style: 'archive' });
    }
  }
  // The paper sleeves and their printed archive marks share one merged
  // face batch per room. Keep the hubs and cylinders instanced.
  spools.forEach(([x,y,z,face,lip],i)=>{
    const paper=dialFace(.16,4+((i*3+Math.floor(i/5))%4));
    const mesh=w._mesh(paper,a.faces,x,y,z+face*(.112+lip));
    mesh.rotation.y=face<0?Math.PI:0;
    mesh.rotation.z=Math.sin(i*79.3)*.38;
    mesh.castShadow=false;
  });
  const placement=new THREE.Object3D();
  placement.rotation.x=Math.PI/2;
  for(const [radius,depth,offset,material] of [[.213,.12,.049,v.wax],[.035,.02,.121,a.seal]]){
    const sleeve=new THREE.CylinderGeometry(1,1,1,material===v.wax?24:8);
    const ends=new THREE.InstancedMesh(sleeve,material,spools.length);
    spools.forEach(([x,y,z,face,lip],i)=>{
      const extension=material===v.wax?lip:0;
      placement.scale.set(radius,depth+extension,radius);
      placement.position.set(x,y,z+face*(offset+lip-extension*.5));placement.updateMatrix();ends.setMatrixAt(i,placement.matrix);
      if(material===v.wax)ends.setColorAt(i,new THREE.Color().setScalar(.52+.4*(i%7)/6));
    });
    ends.receiveShadow=true;ends.computeBoundingSphere();w.root.add(ends);
  }
  // East gallery: the paper runs down between actual rollers and into collection boxes.
  transcriptionSpill(w);
  for(const z of [-71.8,-80.3,-96.8]){
    solid(w,16.94,1.22,z,1.0,2.44,4.4,a.cast);
    recorderFeed(w,z);
    for(const y of [.92,3.85]){
      w._pipe([16.39,y,z-2],[16.39,y,z+2],.135,a.timber);
      for(const end of [-1,1])disc(w,16.39,y,z+end*2.02,.18,.065,a.brass);
    }
    for(let i=0;i<3;i++)w._box(16.24,.62,z+(i-1)*1.17,.31,.45,1.01,a.enamel);
  }
  // Lit route names project from the near ends of the acoustic screens.
  for(const side of [-1,1]){
    const x=side*7.9;
    w._coverBox(x,3.58,-71.35,3.25,.73,.18,a.cast);
    w._box(x,3.96,-71.25,2.93,.042,.06,side<0?w.mat.lamp:w.mat.coldGlass);
    w._sign(side<0?'← WACHSARCHIV':'SCHREIBSAAL →',side<0?'WEST  /  CYLINDER LATHE':'EAST  /  TRANSCRIPTION',x,3.58,-71.24,3.14,.63,0,{ style: 'archive' });
  }
  // Empty listening chairs with contacts and twin ear trumpets at numbered places.
  for(const [x,z] of [[-4.8,-96.8],[4.8,-96.8],[-6.88,-84.8],[6.88,-84.8]]){
    solid(w,x,.49,z,.94,.98,.90,a.timber);
    w._coverBox(x,1.20,z-.37,.99,1.08,.16,v.felt);
    for(const dx of [-.48,.48]){
      w._coverBox(x+dx,.91,z,.10,.13,.97,a.oxide);
      w._pipe([x+dx,1.0,z-.34],[x+dx*1.38,1.94,z-.36],.043,a.brass);
      const ear=w._mesh(new THREE.ConeGeometry(.20,.39,14,1,true),v.bronze,x+dx*1.25,1.83,z-.26);
      ear.rotation.z=dx>0?-Math.PI/2:Math.PI/2;
    }
    w._coverBox(x,.99,z+.17,.74,.065,.20,a.cloth);
  }
  w._coverBox(0,3.94,-103.74,9.85,6.54,.24,a.timber);
  sheet(w,0,3.94,-103.60,9.54,6.36,v.chart);
  w._sign('PATIENT 117','PRONOUNCED DEAD  03:11   /   SECOND TAKE  03:19',0,.62,-103.52,6.8,.48,0,{ style: 'archive', mount: { standoff: .10 } });
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      const x=side*(6.4+i*2.04),h=3.9+2.5*Math.sin(i*.73+.32);
      w._pipe([x,1,-103.32],[x,h,-103.32],.21,a.brass);
      for(const y of [1.25,3.22])w._pipe([x,y,-103.32],[x,y+.12,-103.32],.265,a.oxide);
    }
  }
}

function masterCabinet(w){
  const a=w.receiving,v=w.vault;
  for(const x of [-1.398,1.398]){
    for(const h of [.22,1.18])disc(w,x,h,-81.403,.059,.092,a.brass,8);
    w._pipe([x,.05,-81.432],[x,1.32,-81.432],.052,v.bronze);
    w._box(x,.129,-82.08,.19,.14,1.32,a.cast);
  }
  w._box(0,.225,-81.461,2.49,.254,.04,a.seal);
  for(let i=0;i<25;i++)w._box(-1.19+i*.099,.228,-81.43,.039,.215,.055,a.iron);
  w._box(0,1.394,-81.401,3.124,.052,.027,a.brass);
  for(const x of [-.49,-.255,-.02]){
    w._mesh(new THREE.CylinderGeometry(.079,.099,.112,16),a.seal,x,1.51,-81.73);
    w._box(x,1.568,-81.69,.019,.008,.081,a.dial);
    disc(w,x,1.535,-81.994,.058,.107,a.brass,10);
    conduit(w,[[x,1.55,-82.01],[x,1.66,-82.18],[x-.12,1.52,-82.5],
      [x-.19,1.49,-82.67]],.021,x===-.255?w.mat.red:a.cable);
  }
  for(const x of [.35,.73]){
    w._box(x,1.513,-82.066,.086,.059,.74,v.bronze);
    for(let i=-2;i<=2;i++)w._box(x,1.544,-82.066+i*.14,.052,.013,.016,a.worn);
  }
}

export function buildListeningVault(w){
  const a=w.receiving;
  w.cuttingDrums=[];
  chamber(w); receiver(w); receiverCradle(w); galleries(w);
  for(const s of vaultStations.filter(s=>s.type==='cutter'))cuttingDesk(w,s);
  solid(w,0,.67,-82.1,2.95,1.34,1.26,a.enamel);
  w._coverBox(0,1.4,-82.1,3.12,.16,1.4,a.timber);
  w._coverBox(0,.86,-81.44,2.7,.89,.09,a.cast);
  masterCabinet(w);
  clockwork(w,-.93,1.63,-81.75,.22,false,.72);
  const lever=new THREE.Group();
  lever.position.set(.54,1.48,-82.07);
  const stem=new THREE.Mesh(new THREE.CylinderGeometry(.056,.064,.49,10),a.brass);
  stem.position.y=.245;
  const grip=new THREE.Mesh(new THREE.CylinderGeometry(.074,.074,.39,12),a.seal);
  grip.position.y=.48;grip.rotation.z=Math.PI/2;
  lever.add(stem,grip);lever.rotation.x=.42;
  lever.traverse(o=>{o.userData.dynamic=true;});
  w.root.add(lever);w.masterLever=lever;
  disc(w,.54,1.48,-82.05,.145,.13,a.oxide);
  w._stationIndicator('playback',1.17,1.50,-81.81,.24,.11,.16);
  w._sign('TOTENSTIMMENARCHIV','WIND BOTH LATHES   /   RELEASE AT MASTER NEEDLE',0,5.0,-67.55,6.78,.85,0,{ style: 'archive' });
  w._coverBox(0,5.0,-67.65,6.96,1,.16,a.cast);
  for(const x of [-2.95,2.95])w._pipe([x,5.46,-67.65],[x,9.55,-67.65],.031,a.cable);
  for(const f of vaultLamps.slice(0,4)){
    w._pipe([f.x,9.65,f.z],[f.x,f.y+.21,f.z],.024,a.cable);
    w._mesh(new THREE.ConeGeometry(.36,.27,18),a.enamel,f.x,f.y+.16,f.z);
    w._mesh(new THREE.SphereGeometry(.14,12,8),w.mat.lamp,f.x,f.y,f.z);
  }
}

export function assembleVault(w){
  const bunker=w.root, vault=new THREE.Group();
  vault.name='Hörarchiv IV';bunker.add(vault);w.root=vault;
  w.vault=vaultMaterials();
  buildListeningVault(w);
  buildEnvironmentLayer(w,buildArchivePassage,buildArchiveDetails,buildArchiveMacro,buildArchiveLandmarks,buildArchiveDressing);
  const receivers=[];
  w._flushBatches(null,receivers);
  buildWeathering(w,'archive',receivers);
  w._mergeStaticMeshes();
  w.vaultParticles=new VaultParticles(vault,w.vault.impression);
  w.vaultGroup=vault; w.root=bunker;
}
