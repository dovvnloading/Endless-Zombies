import * as THREE from '../vendor/three.module.js';
import { indexBloodReceivers, projectBlood } from './blood-projection.js';

// Non-gory, original procedural transfers. Shared 4 x 3 atlas layout matches
// the existing face projector; no image download, canvas or layout RNG.
const OIL=0, RUST=1, DAMP=2, SCUFF=3, LIME=4, TREAD=5, FLAKE=6, DUST=7;
const TILE=128, WIDTH=TILE*4, HEIGHT=TILE*3;
const pigments=[
  [40,43,35], [125,69,34], [48,64,55], [128,124,104],
  [181,174,144], [76,72,56], [154,146,123], [117,110,91]
];
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
function hash(x,y,seed){
  let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(seed,2246822519);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967295;
}
function noise(x,y,seed){
  const ix=Math.floor(x),iy=Math.floor(y),u=smooth(0,1,x-ix),v=smooth(0,1,y-iy);
  const a=hash(ix,iy,seed)*(1-u)+hash(ix+1,iy,seed)*u;
  const b=hash(ix,iy+1,seed)*(1-u)+hash(ix+1,iy+1,seed)*u;
  return a*(1-v)+b*v;
}
function mask(kind,u,v){
  const n=noise(u*4.5+17,v*5+12,kind+1);
  const grain=noise(u*31,v*29,kind+13);
  const mottled=.48+.36*n+.16*grain;
  const edge=smooth(0,.15,1-Math.max(Math.abs(u),Math.abs(v)));
  let a=0;
  switch(kind){
    case OIL: {
      const r=Math.hypot(u*.94+.12*Math.sin(v*6),v*1.03);
      a=smooth(1,.25,r+(n-.5)*.28)*(.42+.48*grain);
      break;
    }
    case RUST: {
      // Several narrow streaks start at the upper source and taper downhill.
      for(let i=0;i<7;i++){
        const x=-.64+i*.205+.06*Math.sin(v*4+i*2.1);
        const end=-.94+hash(i,2,11)*.9;
        const w=.035+.068*smooth(end,.85,v);
        const streak=smooth(w,0,Math.abs(u-x))*smooth(end,end+.22,v);
        a=Math.max(a,streak*(.52+.38*hash(i,4,11)));
      }
      a=(a+.15*smooth(.95,.24,Math.hypot(u,v-.58)))*mottled;
      break;
    }
    case DAMP:
      a=smooth(.99,.23,Math.hypot(u*.91,v*.90)+(n-.5)*.38)*
        (.24+.62*noise(u*13,v*2.8,23));
      break;
    case SCUFF:
      a=smooth(.94,.12,Math.hypot(u*.86,v*1.1))*
        smooth(.29,.77,noise(u*5,v*36,7))*.68;
      break;
    case LIME: {
      const tide=.05*Math.sin(u*9)+.09*(n-.5);
      const band=smooth(.28,.015,Math.abs(v-tide));
      a=(band*.67+.17*smooth(.75,0,Math.abs(v-tide)))*mottled;
      break;
    }
    case TREAD: {
      // Distinct toe and heel patches separated by the arch of the boot.
      const toe=smooth(1,.80,Math.hypot(u/.72,(v-.35)/.58));
      const heel=smooth(1,.76,Math.hypot(u/.60,(v+.58)/.30));
      const lugs=smooth(.13,.39,Math.abs(Math.sin(v*24+Math.abs(u)*6)));
      a=Math.max(toe,heel)*lugs*(.39+.52*grain);
      break;
    }
    case FLAKE:
      a=smooth(.73,.45,n)*smooth(.99,.34,Math.hypot(u,v))*
        smooth(.22,.57,noise(u*12,v*14,28))*.78;
      break;
    case DUST:
      a=smooth(.97,.24,Math.hypot(u*.85,v))*
        (.12+.51*noise(u*10,v*4,38));
      break;
  }
  return clamp(a*edge);
}

export function weatheringPixels(){
  const pixels=new Uint8Array(WIDTH*HEIGHT*4);
  for(let kind=0;kind<pigments.length;kind++){
    const [r,g,b]=pigments[kind];
    for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
      const u=(x+.5)/TILE*2-1,v=(y+.5)/TILE*2-1;
      const k=((2-Math.floor(kind/4))*TILE+y)*WIDTH*4+(kind%4*TILE+x)*4;
      const fleck=.82+.30*noise(u*25,v*25,kind+31);
      pixels[k]=Math.min(255,Math.round(r*fleck));
      pixels[k+1]=Math.min(255,Math.round(g*fleck));
      pixels[k+2]=Math.min(255,Math.round(b*fleck));
      // Leave a gutter so filtering cannot pull in a neighbouring mask.
      pixels[k+3]=(x<4||x>=TILE-4||y<4||y>=TILE-4)?0:Math.round(255*mask(kind,u,v));
    }
  }
  return {pixels,width:WIDTH,height:HEIGHT};
}

// Receivers are supplied by the world's actual pavement material batch.
// Thickness and height checks additionally guard against unrelated slabs.
const floorThickness={freight:.10,transmitter:.042,pump:.035,archive:.028};
const bounds={freight:[-22,22],transmitter:[-40,-22],pump:[-63,-40],archive:[-104,-63]};
export function weatheringGeometry(sector,receivers){
  const output={positions:[],normals:[],uvs:[]};
  const [north,south]=bounds[sector];
  const floors=receivers.filter(c=>Math.abs(c.sy-floorThickness[sector])<1e-7
    && c.y+c.sy/2>.03 && c.y+c.sy/2<.05
    && c.sx>.65 && c.sz>.65 && c.z>north && c.z<south);
  const candidates=indexBloodReceivers(floors);
  const floor=(kind,x,z,width,depth,angle=0,mirror=false)=>
    projectBlood(candidates,output,kind,x,.04,z,width,depth,[0,1,0],angle,mirror);
  // Plane receivers use the actual finish's X coordinate and panel bounds.
  // Clip before projecting; no decals can bridge a doorway or panel gap.
  const wall=(kind,x,face,z,y,width,height,lo,hi,bottom,top)=>{
    const panel={x,y:(bottom+top)/2,z:(lo+hi)/2,sx:0,sy:top-bottom,sz:hi-lo};
    projectBlood([panel],output,kind,x,y,z,width,height,[face,0,0],0,false);
  };
  const tracks=(x,z,count,heading=0)=>{
    const c=Math.cos(heading),s=Math.sin(heading);
    for(let i=0;i<count;i++){
      const side=i%2?.15:-.15,advance=i*.56;
      floor(TREAD,x+side*c+advance*s,z+side*s-advance*c,.28,.46,-heading+.08*(i%2?1:-1),!!(i%2));
    }
  };
  if(sector==='freight'){
    // Generator oil, cart-wheel scuffs and grit blown through the roof breach.
    floor(OIL,-14,-15.78,3.5,2.5,.15);
    floor(OIL,6.6,-12.9,2.8,1.8,-.35);
    for(const x of [-1.42,1.42]){
      floor(SCUFF,x,8.3,.58,6.7,.05);
      floor(SCUFF,x,1.4,.48,6.5,-.03,true);
    }
    floor(DUST,-6.7,2.1,4.6,3.3,-.42);
    floor(DUST,9.9,11.7,3.1,2.2,.36);
    tracks(-5.2,15.9,9,.13);
    tracks(5.8,-15.2,7,-.12);
    // Plaster sheets from receiving-hall.js / wallBays.
    for(const side of [-1,1]){
      const x=side*17.641,face=-side;
      if(side<0)wall(DAMP,x,face,-15.8,1.3,4.3,2.3,-20.6,-11,.05,4.45);
      wall(RUST,x,face,-13.4,3.0,2.2,2.7,side<0?-20.6:-13.95,-11,.05,4.45);
      wall(FLAKE,x,face,-2.4,1.45,3.4,2.6,-5.7,4.48,.05,4.45);
      wall(DAMP,x,face,14.7,1.15,4.8,2.2,9.55,20.72,.05,4.45);
      wall(RUST,x,face,18.6,3.1,2.1,2.55,9.55,20.72,.05,4.45);
    }
  }else if(sector==='transmitter'){
    // Maintenance routes on either side of the tuned carriage.
    floor(OIL,3.8,-33.7,2.0,3.5,.25);
    floor(OIL,-3.75,-30.1,1.9,3.0,-.3);
    floor(SCUFF,-10.4,-31.8,.64,6.7,.07);
    floor(DUST,5.6,-36.9,2.9,2.4,.45);
    tracks(-10.2,-23.1,10,-.12);
    tracks(4.8,-24.8,10,.05);
    // The west cable gallery has separate plaster panels, not one wall.
    for(const [lo,hi] of [[-25.7,-22.5],[-29.95,-25.72],[-34.2,-29.97],[-39.91,-34.22]]){
      const z=(lo+hi)/2;
      wall(DAMP,-13.985,1,z,1.15,2.9,2.0,lo,hi,.075,3.525);
      wall(RUST,-13.985,1,z+.35,2.54,1.8,1.85,lo,hi,.075,3.525);
    }
    // Upper concrete divider is above its enamel cladding.
    wall(FLAKE,-5.78,1,-28.4,2.55,3.8,1.9,-35,-22,1.54,6.6);
    wall(RUST,-5.78,1,-32.5,3.6,1.8,3.2,-35,-22,1.54,6.6);
  }else if(sector==='pump'){
    // Wet side aisles, chalky mineral deposits and old lubricating oil.
    for(const [x,z] of [[-10.1,-48.3],[-9.9,-56.0],[3.8,-49.3],[4.5,-56.7]]){
      floor(DAMP,x,z,2.7,3.9,.12);
      floor(LIME,x,z,2.2,.65,.18);
    }
    floor(OIL,5.8,-53.4,1.7,3.2,.09);
    floor(OIL,-11.1,-47.5,1.9,1.9,-.2);
    tracks(-11.1,-42.5,13,.04);
    tracks(5.25,-46.1,11,-.04);
    // Five real wall bays with continuous plaster between the steel ribs.
    for(const side of [-1,1]){
      const x=side<0?-13.992:8.492,face=-side;
      for(let i=0;i<5;i++){
        const hi=-40-i*4.6,lo=hi-4.6,z=(lo+hi)/2;
        wall(DAMP,x,face,z,1.05,3.8,1.5,lo,hi,.37,5.035);
        wall(LIME,x,face,z,1.58,3.95,.62,lo,hi,.37,5.035);
        if(i%2===0)wall(RUST,x,face,z+.6,3.25,1.7,2.75,lo,hi,.37,5.035);
        if(i===1||i===3)wall(LIME,x,face,z-.65,.65,2.3,.43,lo,hi,.37,5.035);
      }
    }
  }else if(sector==='archive'){
    // Drier dust and repeated foot traffic from the entrance to the archive.
    floor(DUST,-3.2,-71.7,3.1,4.8,.17);
    floor(DUST,3.1,-87.7,2.8,3.4,-.14);
    floor(SCUFF,-9.7,-76.1,1.5,4.5,-.04);
    floor(SCUFF,10.0,-89.0,1.5,4.6,.06);
    floor(DUST,-2.7,-98.5,4.2,3.1,.30);
    tracks(-10.2,-65.5,13,.06);
    tracks(10.3,-79.0,13,-.08);
    // Felt panels have individual gaps; each stain is clipped to one panel.
    for(const side of [-1,1]){
      const x=side*17.507,face=-side;
      for(const i of [1,3,5,7]){
        if(side>0&&(i===3||i===7))continue;
        const step=41/9,z=-104+(i+.5)*step,half=(step-.12)/2;
        wall(DAMP,x,face,z,1.95,3.35,2.45,z-half,z+half,1.12,6.6);
      }
    }
  }
  return output;
}

export function buildWeathering(w,sector,receivers){
  const {positions,normals,uvs}=weatheringGeometry(sector,receivers);
  if(!positions.length)return;
  if(!w.weatheringMaterial){
    const {pixels,width,height}=weatheringPixels();
    const map=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
    map.colorSpace=THREE.SRGBColorSpace;
    map.magFilter=THREE.LinearFilter;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
    w.weatheringMaterial=new THREE.MeshStandardMaterial({
      map,roughness:.94,metalness:0,transparent:true,depthWrite:false,opacity:.88
    });
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,w.weatheringMaterial);
  mesh.name='Bunker wear / '+sector;
  // Draw beneath blood, dynamic impacts and puddle reflections.
  mesh.renderOrder=-1;mesh.castShadow=false;mesh.receiveShadow=true;
  mesh.matrixAutoUpdate=false;
  w.root.add(mesh);
}
