import * as THREE from '../vendor/three.module.js';
import { conduit } from './rigging.js';
import { vaultLamps } from './listening-vault.js';
import { vaultThreshold } from './vault-layout.js';
import { clockwork, disc, rim, sheet, strut } from './receiving-hall.js';

export const WATERWORKS = Object.freeze({ west:-14, east:8.5, north:-63, join:-40 });
export const pumpDoors=[
  {x:-6.7,width:2.78,height:3.12,name:'MESSGANG'},
  {x:6.12,width:2.93,height:3.32,name:'WASSERWERK III'},
];
export const WELLS = [
  { minX:-8, maxX:2, minZ:-50.8, maxZ:-46 },
  { minX:-8, maxX:2, minZ:-58, maxZ:-53.2 },
];
const bridgeZ = -52;
export function onWaterworksBridge(x,z) {
  return x >= -8 && x <= 2 && Math.abs(z-bridgeZ) <= 1.20;
}

export function waterworksMaterials() {
  const loader=new THREE.TextureLoader();
  const atlas=loader.load(new URL('../assets/waterworks/plant-prints.jpg',import.meta.url).href);
  atlas.colorSpace=THREE.SRGBColorSpace; atlas.anisotropy=4;
  const print=new THREE.MeshStandardMaterial({map:atlas,color:0xcac5b8,roughness:.9});
  const surface=loader.load(new URL('../assets/waterworks/reservoir.jpg',import.meta.url).href);
  surface.colorSpace=THREE.SRGBColorSpace;
  surface.wrapS=surface.wrapT=THREE.MirroredRepeatWrapping;
  surface.repeat.set(2.08,1);surface.anisotropy=4;
  // Periodic wave slopes. The reflected clerestory breaks up into ripples at a grazing angle.
  const size=128, pixels=new Uint8Array(size*size*4), tau=2*Math.PI;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i*tau/size,v=j*tau/size,k=(j*size+i)*4;
    pixels[k]=128+28*Math.cos(3*u+2*v)+18*Math.cos(8*u-v);
    pixels[k+1]=128+37*Math.cos(2*u+7*v)+25*Math.cos(u+13*v);
    pixels[k+2]=244;pixels[k+3]=255;
  }
  const normal=new THREE.DataTexture(pixels,size,size);
  normal.wrapS=normal.wrapT=THREE.RepeatWrapping;
  normal.repeat.set(3,2);normal.magFilter=THREE.LinearFilter;
  normal.minFilter=THREE.LinearMipMapLinearFilter;normal.generateMipmaps=true;normal.needsUpdate=true;
  // The reservoir keeps only a trace of self-illumination, so the wells read as
  // black water until the clerestory, a lamp or the torch catches a ripple.
  const water=new THREE.MeshPhysicalMaterial({map:surface,color:0xc8e0d8,roughness:.30,metalness:.16,emissiveMap:surface,emissive:0x0d1514,
    normalMap:normal,normalScale:new THREE.Vector2(.56,.56),clearcoat:.7,clearcoatRoughness:.18});
  // Disturb the surface normals at the actual outfalls. Reflections split
  // into expanding rings without geometry updates or a reflection camera.
  const flow={value:0};
  water.onBeforeCompile=shader=>{
    shader.uniforms.flow=flow;
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      uniform float flow;
      vec2 disturbance(vec2 delta,float phase){
        float r=max(.015,length(delta));
        float ripple=sin(33.*r-8.*phase)+.5*sin(52.*r-11.*phase);
        return delta/r*ripple*(1.-smoothstep(.16,1.84,r));
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 pool=(cameraPosition-vViewPosition*mat3(viewMatrix)).xz;
      vec2 wave=disturbance(pool-vec2(-1.9,-48.39),flow)
               +disturbance(pool-vec2(-4.45,-46.77),flow+.7)
               +disturbance(pool-vec2(-3.56,-55.74),flow+1.3);
      normal=normalize(normal+mat3(viewMatrix)*vec3(wave.x,0.,wave.y)*.21);
    `);
  };
  return {print,water,flow};
}

function artwork(w,x,y,z,width,height,index,angle=0) {
  const geometry=new THREE.PlaneGeometry(width,height),uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++){
    uv.setXY(i,(index%2+.006+uv.getX(i)*.988)*.5,(1-Math.floor(index/2)+.006+uv.getY(i)*.988)*.5);
  }
  const mesh=w._mesh(geometry,w.waterworks?.print,x,y,z);
  mesh.rotation.y=angle;mesh.castShadow=false;
}

function bulk(w,x,y,z,width,height,depth,mat) {
  w._coverBox(x,y,z,width,height,depth,mat);
  w._solid(x,z,width,depth,height,y-height/2,true);
}

export function buildWaterworksThresholds(w,left,right,z,roof) {
  const a=w.receiving,m=w.mat;
  let start=left;
  for(const {x,width,height,name} of pumpDoors) {
    const lo=x-width/2,hi=x+width/2;
    bulk(w,(start+lo)/2,roof/2,z-.22,lo-start,roof,.44,m.concrete);
    w._coverBox(x,(roof+height)/2,z-.22,width,roof-height,.44,m.concrete);
    for(const px of [lo+.064,hi-.064]) {
      bulk(w,px,height/2,z-.20,.13,height,.72,a.oxide);
      for(const y of [.36,1.25,2.66])w._box(px,y,z+.17,.14,.14,.040,a.brass);
    }
    w._coverBox(x,height-.07,z-.20,width,.14,.73,a.iron);
    w._coverBox(x,.035,z-.22,width-.25,.06,.85,a.tread);
    w._sign(name, x>0?'KÜHLWASSER  /  PUMPENHALLE':'WASSERWERK  /  WEST',x,height+.42,z+.08,width+.05,.62,0,{ style: 'waterworks', mount: { standoff: .08 } });
    w._sign(x>0?'SENDEHALLE':'KABELGANG','ZURÜCK  /  SEKTOR 04',x,height+.40,z-.547,width,.57,Math.PI,{ style: 'wayfinding' });
    start=hi;
  }
  bulk(w,(start+right)/2,roof/2,z-.22,right-start,roof,.44,m.concrete);
  // The heavy hatch is pinned open, with its wheel on the pump-room side of the reveal.
  bulk(w,7.43,1.48,-41.72,.15,2.89,2.45,a.enamel);
  for(const pz of [-40.65,-42.80])w._coverBox(7.33,1.48,pz,.10,2.66,.11,a.iron);
  for(const y of [.49,2.36])w._coverBox(7.32,y,-41.72,.11,.10,2.27,a.oxide);
  const wheel=rim(w,7.18,1.38,-41.89,.31,.045,a.brass);wheel.rotation.y=Math.PI/2;
  for(let i=0;i<3;i++){
    const t=i*2*Math.PI/3;
    w._pipe([7.18,1.38,-41.89],[7.18,1.38+.29*Math.sin(t),-41.89+.29*Math.cos(t)],.033,a.iron);
  }
}

function shell(w) {
  const a=w.receiving,m=w.mat,{west,east,north,join}=WATERWORKS;
  const cx=(west+east)/2,cz=(north+join)/2,depth=join-north;
  for(const x of [west-.21,east+.21]){
    bulk(w,x,2.60,cz,.42,5.2,depth,m.concrete);
    const sign=x<0?1:-1;
    for(let k=0;k<5;k++){
      const z=join-(k+.5)*depth/5;
      sheet(w,x+sign*.218,2.54,z,depth/5,4.99,a.plaster,sign*Math.PI/2,1.22);
      w._box(x+sign*.235,1.52,z,.08,.095,depth/5,a.enamel);
      w._box(x+sign*.253,.20,z,.115,.34,depth/5,a.cast);
    }
  }
  vaultThreshold(w);
  // Barrel roof panels and rolled-steel ribs follow the same profile as the projectile ceiling.
  function roofAt(i,z) {
    const f=i/12;return [west+f*(east-west),5.09+2.72*Math.sin(Math.PI*f),z];
  }
  for(let i=0;i<12;i++){
    const l=roofAt(i,cz),r=roofAt(i+1,cz);
    const beam=w._mesh(new THREE.BoxGeometry(Math.hypot(r[0]-l[0],r[1]-l[1])+.012,.18,depth+.42),m.concrete,(l[0]+r[0])/2,(l[1]+r[1])/2+.10,cz);
    beam.rotation.z=Math.atan2(r[1]-l[1],r[0]-l[0]);
    for(let j=0;j<5;j++){
      const t=(j+.5)/5;
      w._boxSurface(l[0]+(r[0]-l[0])*t,l[1]+(r[1]-l[1])*t+.10,cz,(r[0]-l[0])/5,.18,depth+.42);
    }
    for(const z of [-41.0,-46.25,-52,-57.75,-62.4]){
      const p=roofAt(i,z),q=roofAt(i+1,z);
      strut(w,p,q,.29,.17,a.oxide);
      strut(w,[p[0],p[1]-.28,p[2]],[q[0],q[1]-.28,q[2]],.10,.30,a.iron);
    }
  }
  for(const z of [-41,-46.25,-52,-57.75,-62.4])for(const x of [west+.12,east-.12]){
    w._coverBox(x,2.53,z,.28,5.02,.34,a.enamel);
    w._coverBox(x,.36,z,.48,.66,.52,a.cast);
    w._coverBox(x,4.82,z,.68,.24,.49,a.oxide);
  }
  // Tall glazing sits in deep reveals above the level line of the two doors.
  for(let i=0;i<7;i++){
    const x=-9.56+i*2.29;
    w._coverBox(x,5.63,north+.12,2.18,1.27,.20,a.cast);
    w._box(x,5.63,north+.229,2.02,1.10,.043,m.coldGlass,.46+(i%3)*.09);
    for(const dx of [-.51,0,.51])w._box(x+dx,5.63,north+.27,.054,1.17,.065,a.iron);
    w._box(x,5.61,north+.27,2.06,.061,.083,a.iron);
    w._box(x,4.95,north+.19,2.27,.12,.43,a.oxide);
  }
}

function floors(w) {
  const a=w.receiving,m=w.mat;
  function stanchion(x,z){
    w._pipe([x,.11,z],[x,1.04,z],.042,a.iron);
    w._boxSurface(x,.53,z,.085,1.05,.085,0,'steel');
    for(const [y,r,h] of [[.19,.078,.11],[.56,.055,.093],[1.01,.058,.095]])
      w._mesh(new THREE.CylinderGeometry(r*.9,r,h,8),a.cast,x,y,z);
    w._box(x,.175,z,.19,.036,.158,a.iron);
  }
  // Contiguous slabs stop at the lip. Only the bridge spans both wells.
  function pave(l,r,n,s){
    w._coverBox((l+r)/2,-.14,(n+s)/2,r-l,.34,s-n,m.concrete);
    const cols=Math.ceil((r-l)/2.38),rows=Math.ceil((s-n)/2.38);
    const dx=(r-l)/cols,dz=(s-n)/rows;
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)
      w._box(l+(i+.5)*dx,.028,n+(j+.5)*dz,dx-.018,.035,dz-.018,a.pavement,.77+((i*7+j*3)%5)*.045);
  }
  pave(-14,8.5,-46,-40);pave(-14,8.5,-63,-58);
  pave(-14,-8,-58,-46);pave(2,8.5,-58,-46);
  for(const {minX,maxX,minZ,maxZ} of WELLS){
    const x=(minX+maxX)/2,z=(minZ+maxZ)/2,dx=maxX-minX,dz=maxZ-minZ;
    w._solid(x,z,dx,dz,1.06,-.02,true);
    for(const px of [minX,maxX])w._coverBox(px,-.84,z,.16,1.79,dz,a.enamel);
    for(const pz of [minZ,maxZ])w._coverBox(x,-.84,pz,dx,1.79,.16,a.enamel);
    const water=w._mesh(new THREE.PlaneGeometry(dx,dz),w.waterworks?.water,x,-.95,z);
    water.rotation.x=-Math.PI/2;water.castShadow=false;
    w._boxSurface(x,-1.00,z,dx,.10,dz,0,'water');
    // The curb, two rails and individual posts allow shots through the gaps.
    for(const pz of [minZ,maxZ]){
      w._coverBox(x,.092,pz,dx+.12,.15,.18,a.oxide);
      for(const y of [.56,1.02]){
        w._pipe([minX-.05,y,pz],[maxX+.05,y,pz],.033,a.ochre);
        w._boxSurface(x,y,pz,dx+.10,.065,.067,0,'steel');
      }
      for(let i=0;i<=5;i++)stanchion(minX+2*i,pz);
    }
    for(const px of [minX,maxX]){
      w._coverBox(px,.092,z,.18,.15,dz,a.oxide);
      for(const y of [.56,1.02]){
        w._pipe([px,y,minZ],[px,y,maxZ],.033,a.ochre);
        w._boxSurface(px,y,z,.067,.065,dz,0,'steel');
      }
      stanchion(px,z);
    }
  }
  for(const z of [-53.08,-50.92])w._coverBox(-3,-.10,z,10.2,.24,.16,a.cast);
  for(let i=0;i<69;i++)w._box(-8+i*10/68,.034,bridgeZ,.098,.07,2.29,a.tread);
  for(let i=0;i<7;i++)w._box(-3,-.035,-53.07+i*.355,10.09,.065,.061,a.oxide);
  w._boxSurface(-3,.034,bridgeZ,10.12,.07,2.31,0,'steel');
  for(const x of [-8.20,2.20])w._coverBox(x,.053,bridgeZ,.30,.03,2.29,a.ochre,.86);
}

function elbow(w,points,r,mat) {
  conduit(w,points,r,mat,Math.max(10,points.length*4),12);
}

function flange(w,x,y,z,r,mat) {
  const a=w.receiving;
  disc(w,x,y,z,r,.13,mat,28);
  for(let k=0;k<8;k++){
    const t=k*Math.PI/4;
    disc(w,x+r*.83*Math.cos(t),y+r*.83*Math.sin(t),z+.078,r*.075,.060,a.worn,6);
  }
}

function horizontalPump(w) {
  const a=w.receiving,x=-4.45,y=1.37,z=-48.25;
  w._coverBox(x,-.51,z,3.78,2.09,2.82,w.mat.concrete);
  for(const px of [x-1.27,x+1.27])w._coverBox(px,.56,z,.32,.19,2.96,a.oxide);
  const caseShape=new THREE.Shape();
  caseShape.moveTo(-.97,.12);caseShape.bezierCurveTo(-1.20,1.15,-.09,1.62,.73,1.22);
  caseShape.lineTo(1.47,1.23);caseShape.lineTo(1.47,.70);caseShape.lineTo(.94,.65);
  caseShape.bezierCurveTo(1.51,-.93,-.68,-1.46,-.97,.12);
  w._mesh(new THREE.ExtrudeGeometry(caseShape,{depth:.68,bevelEnabled:true,bevelSize:.075,bevelThickness:.07,bevelSegments:2,curveSegments:14}),a.enamel,x,y,z-.45);
  w._boxSurface(x,y+.13,z-.12,2.0,2.02,.82,0,'steel');
  flange(w,x,y,z+.23,.94,a.cast);
  rim(w,x,y,z+.332,.69,.047,a.worn,40);
  rim(w,x,y,z+.342,.43,.058,a.iron);
  for(let i=0;i<10;i++){
    const t=i*Math.PI/5;
    const spoke=w._mesh(new THREE.BoxGeometry(.046,.26,.12),a.iron,
      x+.56*Math.cos(t),y+.56*Math.sin(t),z+.31);
    spoke.rotation.z=t-Math.PI/2;
  }
  const jacket=Array.from({length:20},(_,i)=>{
    const t=.82+i*.273,r=1.05-.008*i;
    return [x+.11+r*Math.cos(t),y+.16+r*Math.sin(t),z+.27];
  });
  conduit(w,jacket,.074,a.brass,32,8);
  conduit(w,[[x-1,y+.08,z],[x-1.32,y+.14,z+.12],[x-1.43,y+.59,z+.18],
    [x-1.32,y+1.34,z+.18],[x-.91,y+1.67,z+.2],[x-.16,y+1.69,z+.22],
    [x+.39,y+1.52,z+.14],[x+.39,y+1.14,z+.03]],.043,a.oxide,28);
  clockwork(w,x-1.33,y+1.15,z+.23,.178,false,.38);
  w._pipe([x,y,z+.32],[x,y,z+1.04],.28,a.oxide);
  elbow(w,[[x,y,z+.95],[x,y-.02,z+1.23],[x,y-.22,z+1.44],[x,.75,z+1.48],[x,-1.08,z+1.48]],.285,a.enamel);
  flange(w,x,y,z+.94,.39,a.brass);
  elbow(w,[[x+1.25,y+.98,z-.14],[x+2.12,y+.98,z-.14],[x+2.44,y+.83,z-.14],[x+2.55,y+.48,z-.14],[x+2.55,-.98,z-.14]],.235,a.oxide);
  for(const px of [x+1.58,x+1.72])w._pipe([px,y+.98,z-.14],[px+.07,y+.98,z-.14],.31,a.cast);
  const riser=x+2.55;
  for(const h of [.24,.34,1.33,1.59])
    w._mesh(new THREE.CylinderGeometry(.312,.312,.067,18),a.cast,riser,h,z-.14);
  w._pipe([riser,1.46,z],[riser,1.46,z+.48],.072,a.brass);
  rim(w,riser,1.46,z+.46,.29,.032,w.mat.red,26);
  for(let i=0;i<5;i++){
    const t=i*Math.PI*.4;
    w._pipe([riser,1.46,z+.4],[riser+.29*Math.cos(t),1.46+.29*Math.sin(t),z+.46],.017,a.iron);
  }
  // The belt wheel is a single moving group. Its frame and bearings remain static.
  const wheel=new THREE.Group();wheel.position.set(x,y,z-.83);w.root.add(wheel);
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(.90,.097,8,40),a.oxide));
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(.18,.18,.26,18),a.brass);
  hub.rotation.x=Math.PI/2;wheel.add(hub);
  for(let i=0;i<6;i++){
    const t=i*Math.PI/3,spoke=new THREE.Mesh(new THREE.BoxGeometry(.10,.83,.10),a.iron);
    spoke.position.set(.45*Math.sin(t),.45*Math.cos(t),0);spoke.rotation.z=-t;wheel.add(spoke);
  }
  wheel.traverse(o=>{o.userData.dynamic=true;o.castShadow=o.receiveShadow=true;});
  w.pumpWheel=wheel;
  w._pipe([x,y,z-.43],[x,y,z-1.4],.14,a.worn);
  w._coverBox(x,.86,z-1.29,.6,.77,.33,a.enamel);
  w._boxSurface(x,y,z-.83,1.72,1.73,.18,0,'steel');
}

function verticalPump(w) {
  const a=w.receiving,m=w.mat,x=-1.62,z=-55.74;
  function barrel(y,r,h,mat) {
    w._mesh(new THREE.CylinderGeometry(r,r,h,24),mat,x,y,z);
    w._cylinderSurface(x,z,r,y-h/2,y+h/2);
  }
  w._coverBox(x,-.42,z,2.87,1.97,2.84,m.concrete);
  barrel(.66,1.16,.23,a.oxide);barrel(1.37,.83,1.23,a.cast);
  for(const y of [.86,1.86,2.07])barrel(y,.96,.13,a.enamel);
  barrel(2.68,.68,1.33,a.enamel);
  for(let i=0;i<16;i++){
    const t=i*Math.PI/8;
    w._box(x+.69*Math.sin(t),2.71,z+.69*Math.cos(t),.098,1.14,.20,a.cast,1,t);
  }
  barrel(3.37,.80,.16,a.brass);
  w._mesh(new THREE.SphereGeometry(.70,24,12,0,Math.PI*2,0,Math.PI/2),a.enamel,x,3.43,z).scale.y=.52;
  for(const dx of [-.37,.37])w._pipe([x+dx,3.58,z],[x+dx,3.98,z],.044,a.brass);
  w._pipe([x-.37,3.98,z],[x+.37,3.98,z],.05,a.brass);
  elbow(w,[[x,1.44,z],[x-1.3,1.44,z],[x-1.81,1.24,z],[x-1.94,.75,z],[x-1.94,-1.11,z]],.35,a.enamel);
  w._pipe([x-.97,1.44,z],[x-1.10,1.44,z],.46,a.oxide);
  // A runway and suspended chain block share the transverse roof frame.
  w._coverBox(-2.75,5.08,z,21.91,.35,.15,a.oxide);
  for(const y of [4.88,5.28])w._coverBox(-2.75,y,z,21.96,.08,.43,a.ochre);
  w._coverBox(x,4.77,z,.76,.36,.58,a.cast);
  for(const dx of [-.20,.20])w._pipe([x+dx,4.65,z],[x+dx*.45,4.15,z],.025,a.cable);
  rim(w,x,4.12,z,.092,.027,a.brass,16);
}

function operatorBoard(w) {
  const a=w.receiving,x=-11.98,z=-48.65;
  for(const dx of [-1.02,1.02]){
    bulk(w,x+dx,1.47,z,.17,2.93,.31,a.oxide);
    w._coverBox(x+dx,.10,z,.37,.17,.56,a.cast);
  }
  bulk(w,x,1.84,z,2.0,1.77,.38,a.enamel);
  for(const [dx,r,reading] of [[-.43,.32,-.9],[.42,.26,.62]])
    clockwork(w,x+dx,2.11,z+.243,r,false,reading);
  for(const dx of [-.64,-.24,.17,.56]){
    disc(w,x+dx,1.44,z+.22,.093,.09,a.brass,14);
    w._pipe([x+dx,1.44,z+.26],[x+dx+.04,1.62,z+.38],.033,a.seal);
  }
  w._sign('PEGELSTAND','SAUGDRUCK  /  RÜCKLAUF',x,2.90,z+.235,2.04,.38,0,{ style: 'waterworks' });
  for(const dx of [-.67,.61])w._pipe([x+dx,.10,z],[x+dx,1.03,z],.068,a.iron);
  for(const [pz,design] of [[-47.38,1],[-49.20,3]]){
    w._coverBox(-13.78,2.62,pz,.19,1.77,1.58,a.timber);
    artwork(w,-13.674,2.62,pz,1.44,1.61,design,Math.PI/2);
  }
}

function stores(w) {
  const a=w.receiving,x=4.04,z=-62.42;
  bulk(w,x,.66,z,3.43,1.25,.91,a.enamel);
  w._coverBox(x,1.34,z,3.67,.16,1.15,a.timber);
  for(const dx of [-1.68,1.68]){
    bulk(w,x+dx,1.63,z,.15,3.22,1.02,a.oxide);
    for(const dz of [-.36,.36])w._box(x+dx,2.0,z+dz,.17,.12,.11,a.brass);
  }
  for(const y of [1.82,2.37,3.19])w._coverBox(x,y,z,3.42,.095,.83,a.timber);
  w._coverBox(x,2.66,z+.45,2.70,.81,.10,a.cast);
  for(let i=-2;i<=2;i++) {
    const px=x+i*.57;
    w._box(px,1.62,z+.13,.48,.35,.49,a.cast);
    w._box(px,1.80,z+.13,.51,.043,.52,a.enamel);
    w._box(px,1.66,z+.390,.14,.079,.033,a.brass);
  }
  artwork(w,x-.75,.72,z+.463,.69,.62,3);
}

// Work lamps pick out the hatch reveal, the operator board, the pump casing and
// the supply counter. The wells between them are left to the clerestory.
const lamps=[
  {x:5.39,y:3.83,z:-43.19,target:[2.7,.5,-46.9],color:0xc2dfe0,intensity:33,range:8},
  {x:-10.59,y:3.92,z:-46.74,target:[-11.58,1.70,-48.77],color:0xffcd91,intensity:12,range:4.8},
  {x:-6.71,y:4.64,z:-44.86,target:[-4.40,1.21,-48.20],color:0xffd8a8,intensity:33,range:7.6},
  {x:3.52,y:4.34,z:-59.90,target:[4.12,1.38,-62.14],color:0xffc17f,intensity:16,range:5.4}
];

function returnWall(w) {
  const a=w.receiving,m=w.mat;
  // Cladding and kick rails terminate at both passage reveals on the pump-room side.
  for(const [left,right] of [[-13.97,-8.10],[-5.30,4.64],[7.60,8.47]]) {
    sheet(w,(left+right)/2,2.48,-40.452,right-left,4.88,a.plaster,Math.PI,(right-left)/4.5);
    w._box((left+right)/2,.31,-40.49,right-left,.45,.12,a.cast);
    w._box((left+right)/2,1.56,-40.49,right-left,.078,.10,a.ochre);
  }
  for(let j=0;j<12;j++){
    const x=-14+(j+.5)*22.5/12,top=5.20+2.76*Math.sin(Math.PI*(j+.5)/12);
    if(top>6.6) w._coverBox(x,(top+6.6)/2,-40.22,22.5/12,top-6.6,.44,m.concrete);
  }
  for(const [x,h] of [[-6.70,3.12],[6.12,3.32]]){
    for(const side of [-1,1]){
      w._coverBox(x+side*1.47,h*.5,-40.53,.16,h,.19,a.enamel);
      w._box(x+side*1.46,1.45,-40.638,.135,.24,.031,a.ochre);
    }
    w._coverBox(x,h+.39,-40.47,2.90,.69,.12,a.oxide);
    // The reverse-facing signs sit just forward of this backing.
    w._coverBox(x,h+.91,-40.61,.91,.22,.32,a.cast);
    w._box(x,h+.85,-40.79,.74,.094,.084,m.lamp,.72);
    for(const dx of [-.25,.25])w._box(x+dx,h+.86,-40.83,.037,.13,.1,a.iron);
  }
  const x=-3.33;
  w._box(x,2.20,-40.535,2.09,2.22,.14,a.timber);
  artwork(w,x,2.20,-40.619,1.95,2.07,0,Math.PI);
}

function levelRecorder(w) {
  const a=w.receiving,m=w.mat,x=-13.50,z=-52.82;
  // Paired sight columns and a suspended counterweight can be read from the bridge.
  w._coverBox(x,2.04,z,.32,3.47,1.78,a.enamel);
  w._coverBox(x+.19,1.94,z-.26,.09,2.64,.54,a.dial);
  for(let i=0;i<19;i++){
    const y=.73+i*.137,wide=i%3===0;
    w._box(x+.244,y,z-.39+(wide?.057:0),.027,.025,wide?.30:.18,a.seal);
  }
  for(const pz of [z-.61,z+.14]){
    w._pipe([x+.25,.63,pz],[x+.25,3.38,pz],.069,a.brass);
    for(const y of [.67,1.55,2.48,3.34])w._pipe([x+.25,y,pz],[x+.25,y+.082,pz],.105,a.cast);
  }
  w._box(x+.27,1.81,z-.24,.071,.10,.53,m.red);
  w._pipe([x+.31,3.15,z+.54],[x+.31,1.44,z+.54],.022,a.cable);
  w._pipe([x+.31,1.44,z+.54],[x+.31,1.02,z+.54],.11,a.brass);
  w._coverBox(x+.13,3.54,z,.30,.22,1.85,a.cast);
  w._box(x+.297,3.47,z,.036,.069,1.43,m.lamp,.67);
  w._sign('WASSERSTAND','BECKEN  I  /  II',x+.32,3.99,z,2.31,.47,Math.PI/2,{ style: 'waterworks', mount: { legs: .14, legInset: .16 } });
  for(const dz of [-.74,.74])w._coverBox(x,.29,z+dz,.48,.48,.28,a.oxide);
}

function returnMain(w) {
  const a=w.receiving;
  // A large return header with split saddles follows the east wall to the pump aisle.
  const x=7.85,y=2.12;
  conduit(w,[[x,y,-50.46],[x,y,-60.38]],.29,a.enamel,1,28);
  elbow(w,[[x,y,-60.34],[x,y,-60.70],[x,1.98,-60.98],[x,1.64,-61.13],[x,.15,-61.13]],.29,a.oxide);
  elbow(w,[[x,y,-50.48],[x,y,-50.12],[x,1.99,-49.84],[x,1.64,-49.73],[x,.12,-49.73]],.29,a.enamel);
  for(const pz of [-50.63,-52.10,-54.90,-57.64,-60.10]){
    flange(w,x,y,pz,.395,a.cast);
    w._coverBox(8.05,1.74,pz,.61,.13,.24,a.oxide);
    strut(w,[8.34,1.17,pz],[7.83,1.69,pz],.076,.084,a.iron);
  }
  // The valve stem and wheel project into the aisle from the header.
  w._pipe([7.86,y,-54.03],[7.23,y,-54.03],.12,a.brass);
  rim(w,7.14,y,-54.03,.47,.050,a.oxide,28).rotation.y=Math.PI/2;
  for(let i=0;i<5;i++){
    const t=i*Math.PI*2/5;
    w._pipe([7.14,y,-54.03],[7.14,y+.44*Math.sin(t),-54.03+.44*Math.cos(t)],.033,a.brass);
  }
  bulk(w,7.87,.20,-54.03,.98,.35,1.38,a.cast);
  w._boxSurface(7.14,y,-54.03,.11,.87,.87,0,'steel');
  w._boxSurface(x,y,-55.36,.57,.57,9.95,0,'steel');
  // Iron drain covers and two rows of pale blocks lead to the return doors.
  for(const px of [-9.13,3.13]){
    w._box(px,.052,-52,.38,.016,11.62,a.seal);
    for(let j=0;j<40;j++)w._box(px,.068,-46.37-j*.286,.37,.024,.077,a.iron);
  }
  for(const x of [-6.70,6.12])for(let j=0;j<4;j++){
    w._box(x-.46,.055,-41.02-j*.43,.087,.013,.24,a.ochre,.81);
    w._box(x+.46,.055,-41.02-j*.43,.087,.013,.24,a.ochre,.81);
  }
}

function pumpDetails(w) {
  const a=w.receiving;
  for(const [x,z,rad] of [[-4.45,-48.25,1.23],[-1.62,-55.74,1.04]]){
    for(const side of [-1,1])for(const end of [-1,1]){
      const px=x+side*rad,pz=z+end*1.10;
      w._coverBox(px,.58,pz,.30,.105,.36,a.oxide);
      w._mesh(new THREE.CylinderGeometry(.087,.087,.10,6),a.brass,px,.672,pz);
    }
    // A pale tide line on the piers makes the height of the water apparent.
    const width=x<-2?3.81:2.90,depth=x<-2?2.85:2.87;
    for(const end of [-1,1])w._box(x,-.88,z+end*depth/2,width,.104,.038,a.ochre,.69);
  }
  // Short exposed coupling and oil reservoir on the back of the drive wheel.
  for(const px of [-5.13,-3.78]){
    w._coverBox(px,1.18,-49.46,.19,1.03,.27,a.enamel);
    w._pipe([px,1.66,-49.46],[px,1.83,-49.46],.089,a.brass);
  }
  const x=-4.45;
  rim(w,x,1.37,-49.21,.73,.028,a.brass,32);
  for(const px of [-5.18,-3.73]) {
    disc(w,px,1.74,-48.015,.105,.095,a.brass,8);
    w._pipe([px,1.82,-48.0],[px,2.15,-48.0],.045,a.iron);
  }
  elbow(w,[[-5.18,2.12,-48],[-5.18,2.32,-48],[-5.04,2.41,-48],[-4.82,2.41,-48]],.044,a.brass);
  clockwork(w,-4.76,2.43,-47.97,.181,false,.98);
  // Dressed storage lids and catches break up reflections across the countertop.
  for(let i=-2;i<=2;i++)for(const dx of [-.15,.15])
    w._box(4.04+i*.57+dx,1.69,-62.0,.046,.11,.033,a.oxide);
}

function fittings(w) {
  const a=w.receiving,m=w.mat;
  for(const {x,y,z} of lamps){
    const f=(x+14)/22.5,roof=5.09+2.72*Math.sin(Math.PI*f);
    w._pipe([x,roof,z],[x,y+.20,z],.027,a.cable);
    w._mesh(new THREE.CylinderGeometry(.11,.32,.19,16),a.enamel,x,y+.14,z);
    w._mesh(new THREE.SphereGeometry(.123,12,8),m.lamp,x,y,z);
    for(const dx of [-.13,.13])w._pipe([x+dx,y+.06,z],[x+dx*.75,y-.17,z],.014,a.iron);
  }
  for(const x of [-12.85,-12.36]){
    w._pipe([x,3.97,-41.0],[x,3.97,-61.94],.17,a.oxide);
    for(const z of [-42.35,-46.25,-52,-57.75,-61.5])
      w._pipe([x,3.97,z],[x,3.97,z-.11],.223,a.cast);
  }
  w._coverBox(-4.33,3.0,-62.82,3.31,3.42,.21,a.enamel);
  artwork(w,-4.33,3,-62.705,3.08,3.20,2);
  w._coverBox(8.32,2.57,-47.23,.17,2.83,2.35,a.timber);
  artwork(w,8.22,2.57,-47.23,2.19,2.66,0,-Math.PI/2);
}

export function buildWaterworks(w) {
  shell(w);floors(w);horizontalPump(w);verticalPump(w);operatorBoard(w);stores(w);fittings(w);
  returnWall(w);levelRecorder(w);returnMain(w);pumpDetails(w);
}

export function lightWaterworks(w,southernSpots,southernBounce) {
  w.waterworks.water.envMap=w.receiving.skyMap;
  w.waterworks.water.envMapIntensity=.2;
  // These rooms are separated by the freight hall. Share four spotlights and a
  // bounce light without changing the renderer's light count at the threshold.
  const shared=[...southernSpots,southernBounce];
  const northern=[...lamps,{x:-6.7,y:3.91,z:-41.30,color:0xeac09a,intensity:5,range:7.5}];
  w.pumpLightPairs=shared.map((light,i)=>{
    const f=northern[i];
    const south={position:light.position.clone(),color:light.color.clone(),intensity:light.intensity,
      distance:light.distance,target:light.target?.position.clone(),angle:light.angle,penumbra:light.penumbra};
    const north={position:new THREE.Vector3(f.x,f.y-.15,f.z),color:new THREE.Color(f.color),
      intensity:f.intensity,distance:f.range,target:f.target && new THREE.Vector3(...f.target),angle:.76,penumbra:.74};
    const v=vaultLamps[i];
    const vault={position:new THREE.Vector3(v.x,v.y-.14,v.z),color:new THREE.Color(v.color),intensity:v.intensity,
      distance:v.range,target:v.target && new THREE.Vector3(...v.target),angle:.78,penumbra:.76};
    return {light,south,north,vault};
  });
  const meterLight=new THREE.SpotLight(0xc1d4ca,9,4.4,.8,.79,2);
  meterLight.position.set(-12.38,3.98,-52.24);meterLight.target.position.set(-13.65,1.92,-52.8);
  w.scene.add(meterLight,meterLight.target);
  // Cold night light from the clerestory settles on the wells and the bridge.
  const clerestory=new THREE.SpotLight(0xb6d6e1,40,14,.9,.76,2);
  clerestory.position.set(-3.42,5.79,-62.55);clerestory.target.position.set(-1.8,1.22,-55.6);
  w.scene.add(clerestory,clerestory.target);
  w.fixedSpots.push(meterLight,clerestory);
}

export function updateWaterworksLights(w,z,x=0) {
  if(!w.pumpLightPairs) return;
  const zone=x>18 ? (z < -63 ? 'ward' : z < -22 ? 'platform' : 'court')
    : z < -63 ? 'vault' : z < -29 ? 'north' : 'south';
  const fade=Math.min(1,Math.abs(x-18)/2,Math.abs(z+(x>18?22:29))/3,Math.abs(z+63)/2.5);
  if(w.lightZone===zone && w.zoneLightFade===fade) return;
  for(const pair of w.pumpLightPairs) {
    const {light}=pair, rig=pair[zone];
    if(w.lightZone!==zone) {
      light.position.copy(rig.position);light.color.copy(rig.color);light.distance=rig.distance;
      if(light.isSpotLight) {
        light.target.position.copy(rig.target);light.angle=rig.angle;light.penumbra=rig.penumbra;
      }
    }
    light.intensity=rig.intensity*fade;
  }
  w.lightZone=zone;w.zoneLightFade=fade;
}
