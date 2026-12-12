// Offline only. Run with Node 20+ from the project root after structural
// changes. No renderer, browser, game loop or native dependencies.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld } from '../src/world.js';
import { probes as g,tileOrigin } from '../src/irradiance-grid.js';
import { atlasWidth,atlasHeight } from '../src/lamp-layout.js';
import { staticCasters } from './static-casters.mjs';
import { bakeLamps } from './bake-lamps.mjs';
import { coverageGrid } from './bake-cavity.mjs';

const W=g.width,H=g.height,D=g.depth,layer=W*D,N=layer*H;
const solid=new Uint8Array(N);
const red=new Float32Array(N),green=new Float32Array(N),blue=new Float32Array(N);
const clamp=(n,max)=>Math.min(max,Math.max(0,n));
const voxel=(x,y,z)=>x+W*z+layer*y;

// Read the actual level builders. Ignore gore, dynamic dressing, texture
// decoding and the merge for draw submission. They supply no occluders.
THREE.TextureLoader.prototype.load=()=>new THREE.Texture();
class Architecture extends BunkerWorld {
  _sign(){return new THREE.Group();}
  _debris(){}
  _atmosphere(){}
  _indirectLight(){}
  _mergeStaticMeshes(){this.mergedBatches=[];}
  setQuality(){}
}
const bunker=new Architecture(new THREE.Scene(),{gore:false});
bunker.root.updateMatrixWorld(true);
const fixed=bakeLamps(bunker);
const fixedStride=1+3*atlasWidth,fixedPixels=Buffer.alloc(fixedStride*atlasHeight);
for(let y=0;y<atlasHeight;y++)
  fixed.copy(fixedPixels,y*fixedStride+1,y*atlasWidth*3,(y+1)*atlasWidth*3);
writePng('lamps',atlasWidth,atlasHeight,3,fixedPixels);
if(process.argv.includes('--lamps-only'))process.exit(0);
const cavities=coverageGrid();
function occupy(b){
  const a=b.min,c=b.max;
  const dx=c.x-a.x,dy=c.y-a.y,dz=c.z-a.z;
  if(Math.min(dx,dy,dz)<.06 || dx*dy*dz<.04 || c.y<.075)return;
  const lo=(v,n)=>clamp(Math.ceil(v*g.scale-.63),n);
  const hi=(v,n)=>clamp(Math.floor(v*g.scale-.37)+1,n);
  const x0=lo(a.x-g.x,W),x1=hi(c.x-g.x,W);
  const z0=lo(a.z-g.z,D),z1=hi(c.z-g.z,D);
  const y0=lo(a.y-g.y,H),y1=hi(c.y-g.y,H);
  for(let y=y0;y<y1;y++)for(let z=z0;z<z1;z++)
    solid.fill(1,voxel(x0,y,z),voxel(x1,y,z));
}
staticCasters(bunker,(geo,matrix,bounds,obj)=>{
  cavities.stamp(geo,matrix);
  // Only give bulky, axis-aligned geometry an opaque interior. A diagonal
  // cable's enclosing box can cover an otherwise perfectly open doorway.
  const m=matrix.elements;
  if(Math.abs(m[0]*m[2])>.001||Math.abs(m[4]*m[5])>.001||Math.abs(m[5]*m[6])>.001)return;
  if(obj.isInstancedMesh||geo.type==='BoxGeometry'||geo.type==='CylinderGeometry'&&geo.parameters.radiusTop>=.13)
    occupy(bounds);
});
solid.fill(1,0,2*layer);
console.log('Occupied probes',solid.reduce((a,b)=>a+b,0),'of',N);

// Deposit incident light on the first surface reached by each ray. The
// angular distribution is uniform in solid angle, using a Fibonacci spiral.
// The ray length limit is local to each practical or aperture.
const lamps=[];
let aperture=false;
function source(position,color,power,reach,target,angle=Math.PI){
  const axis=target?new THREE.Vector3(...target).sub(new THREE.Vector3(...position)).normalize():new THREE.Vector3(0,-1,0);
  const rotation=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),axis);
  lamps.push({position,color:new THREE.Color(color),power,reach,rotation,angle:target?angle:Math.PI,aperture});
}
const rig=lamp=>source(lamp.position.toArray(),lamp.color,lamp.intensity,lamp.distance,
  lamp.target?.position.toArray(),lamp.angle);
bunker.scene.traverse(l=>{if(l.isPointLight||l.isSpotLight)rig(l);});
for(const pair of bunker.pumpLightPairs)for(const zone of ['north','vault','ward','platform','court']){
  const l=pair[zone];source(l.position.toArray(),l.color,l.intensity,l.distance,l.target?.toArray(),l.angle);
}
// Wide, dim area sources through the broken glazing. Sample along the
// actual rows of windows and the spill from the mouth of the kiln.
aperture=true;
for(const x of [-11,-4,3,10]){
  source([x,7,-21.1],0x98bfdb,19,11,[x,2,-15],1.22);
  source([x,7,21.05],0x87aecb,14,10,[x,2,15],1.24);
}
for(const z of [-11,-6,-1,4])source([-2.2,8.6,z],0x94c5e8,47,13,[.6,0,z-1],.93);
for(const x of [5.65,7,8.35])source([x,1.5,-14.91],0xff873b,7,6,[x,.7,-11],1.4);
for(const z of [-25,-29,-33,-37])source([8.03,4.4,z],0x8fc7d1,14,10,[1,1,z],1.1);
for(const x of [-8,-4,0,4])source([x,5.54,-62.46],0x9ad8e5,48,15,[x,1,-55],1.1);
// Alternate warm and cold sources along the archive ceiling. Cast from
// below the diffuser so that the shade cannot occlude its own opening.
for(let i=0;i<7;i++)for(const s of [-1,1]){
  const z=-65.2-i*6.05;
  source([s*8.2,6.69,z],i%2?0xe4ac76:0x98c6da,30,9,[s*6.2,1,z],1.29);
}
for(const x of [21,31,41,51])for(let j=0;j<6;j++){
  const z=-66.7-6.71*j;
  if((x+j)%4!==0)source([x,4.51,z],j%2?0xeabd88:0xb1d7e6,23,8,[x,0,z],1.23);
}
for(const z of [-98,-85,-72])source([53.45,3.5,z],0xa4c8db,60,11,[47,1,z],1.28);
for(const x of [24,37.71,51])for(const z of [-56,-43,-30])
  source([x,4.13,z],x>48?0xb3d3e9:0xffc790,38,9,[x,0,z],1.32);
for(const z of [-56,-52,-48])for(const s of [-1,1])
  source([31+1.72*s,2.3,z],0xffb26d,11,6,[31+5*s,.1,z],1.42);
for(const z of [-18,-9,0,9,18])source([52.36,6.11,z],0xb9deeb,65,16,[48,0,z],1.1);
for(const x of [22,30,38,46])for(const z of [-16,-7,2,11,19])
  source([x,8.8,z],0x91b3d7,66,16,[x-2,0,z+2],1.29);
for(const x of [9.5,13,16.9])source([x,2.87,-30],0xecc088,16,4,[x,0,-30],1.39);
const dir=new THREE.Vector3(),golden=Math.PI*(3-Math.sqrt(5));
const samples=42000;
for(const {position:[px,py,pz],color,power,reach,angle,rotation,aperture} of lamps){
  const X=(px-g.x)*g.scale,Y=(py-g.y)*g.scale,Z=(pz-g.z)*g.scale;
  const arc=1-Math.cos(angle),flux=power*arc*2*Math.PI*g.scale**2/samples;
  for(let j=0;j<samples;j++){
    const u=(j+.5)/samples,cos=1-arc*u,sin=Math.sqrt(1-cos*cos);
    dir.set(Math.cos(golden*j)*sin,Math.sin(golden*j)*sin,cos).applyQuaternion(rotation);
    let leftFixture=false;
    for(let d=.6;d<reach*g.scale;d+=.72){
      const x=Math.floor(X+dir.x*d),y=Math.floor(Y+dir.y*d),z=Math.floor(Z+dir.z*d);
      if(x<0||x>=W||y<0||y>=H||z<0||z>=D)break;
      const i=voxel(x,y,z);
      if(!solid[i]){
        leftFixture=true;
        // Accumulate the broad penumbra of each aperture within the
        // traversed air cells. Actual runtime bulbs only get faint spill.
        // The .72 factor compensates for the ray's sub-cell stride.
        const spill=flux*.72*(aperture?.047:.008)*(1-u*u)*(1-(d/(reach*g.scale))**4)**2;
        red[i]+=color.r*spill;green[i]+=color.g*spill;blue[i]+=color.b*spill;
        continue;
      }
      if(!leftFixture&&d<2.2)continue;
      const incident=flux*(angle<Math.PI?1-u*u:1)*(1-(d/(reach*g.scale))**4)**2;
      red[i]+=color.r*incident;green[i]+=color.g*incident;blue[i]+=color.b*incident;
      break;
    }
  }
}
console.log('Light sources',lamps.length);

// Integrate diffuse return and contact visibility around each air probe.
// Reuse the same directional stencil for all probes to avoid grain across
// the grid. First-hit termination keeps light out of the adjacent room.
const rays=[],steps=22;
for(let j=0;j<56;j++){
  const v=1-2*(j+.5)/56,h=Math.sqrt(1-v*v);
  const dx=Math.cos(j*golden)*h,dz=Math.sin(j*golden)*h;
  const offsets=[];
  for(let d=1;d<=steps;d++){
    const x=Math.round(dx*d),y=Math.round(v*d),z=Math.round(dz*d);
    offsets.push({x,y,z,offset:voxel(x,y,z),ao:Math.exp(-d*.36),fall:(1-d/(steps+1))**2});
  }
  rays.push(offsets);
}
const data=new Float32Array(4*N);
for(let y=0;y<H;y++)for(let z=0;z<D;z++)for(let x=0;x<W;x++){
  const i=voxel(x,y,z);
  if(solid[i])continue;
  let r=0,b=0,a=0,greenSum=0;
  for(const ray of rays)for(const q of ray){
    if(x+q.x<0||x+q.x>=W||z+q.z<0||z+q.z>=D||y+q.y<0||y+q.y>=H)break;
    const k=i+q.offset;
    if(!solid[k])continue;
    a+=q.ao;
    r+=Math.min(3,red[k])*q.fall;greenSum+=Math.min(3,green[k])*q.fall;b+=Math.min(3,blue[k])*q.fall;
    break;
  }
  const reflectance=.54/rays.length;
  data[i*4]=r*reflectance+Math.min(.24,red[i]);
  data[i*4+1]=greenSum*reflectance+Math.min(.24,green[i]);
  data[i*4+2]=b*reflectance+Math.min(.24,blue[i]);
  const broad=Math.max(.26,Math.min(1,1.21-a/rays.length*1.63));
  data[i*4+3]=broad*cavities.visibility(x,y,z);
}
// One cell of dilation inside solid surfaces for the hardware interpolation.
// The amplitude is square-root encoded, preserving dim values in RGBA8.
const row=g.columns*W,rows=D*H/g.columns,stride=1+4*row;
const pixels=Buffer.alloc(rows*stride);
for(let y=0;y<H;y++){
  const [x0,z0]=tileOrigin(y);
  for(let z=0;z<D;z++)for(let x=0;x<W;x++){
    const i=voxel(x,y,z),pos=(z+z0)*stride+1+(x+x0)*4;
    let r=0,b=0,a=0,gr=0,weight=0;
    for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      if(x+dx<0||x+dx>=W||z+dz<0||z+dz>=D||y+dy<0||y+dy>=H)continue;
      const k=voxel(x+dx,y+dy,z+dz);
      if(solid[k])continue;
      const w=1/(1+dx*dx+dy*dy+dz*dz)**2;
      r+=w*data[4*k];gr+=w*data[4*k+1];b+=w*data[4*k+2];a+=w*data[4*k+3];weight+=w;
    }
    if(weight>0){
      const ao=solid[i]?.78*a/weight:.61*data[4*i+3]+.39*a/weight;
      // Resolve the diffuse visibility response here, once. Alpha retains
      // a separate, softer response for the direct beam and live highlights.
      const encode=n=>Math.round(255*Math.sqrt(clamp(n*(.26+.74*ao)/(weight*g.ceiling),1)));
      pixels[pos]=encode(r);pixels[pos+1]=encode(gr);pixels[pos+2]=encode(b);
      pixels[pos+3]=Math.round(255*(.31+.69*ao));
    }else pixels[pos+3]=136;
  }
}
function chunk(name,payload){
  const block=Buffer.alloc(12+payload.length);
  block.writeUInt32BE(payload.length);block.write(name,4);payload.copy(block,8);
  let crc=-1;
  for(const byte of block.subarray(4,-4)){
    crc^=byte;for(let b=0;b<8;b++)crc=crc&1?(crc>>>1)^0xedb88320:crc>>>1;
  }
  block.writeUInt32BE((~crc)>>>0,block.length-4);
  return block;
}
function writePng(name,width,height,channels,bytes){
  const header=Buffer.alloc(13),line=1+channels*width;
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=channels===4?6:2;
  // PNG Sub predictor along each horizontal row.
  for(let y=0;y<height;y++){
    bytes[y*line]=1;
    for(let k=line-1;k>channels;k--)bytes[y*line+k]-=bytes[y*line+k-channels];
  }
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(bytes,{level:9})),chunk('IEND',Buffer.alloc(0))]);
  writeFileSync('assets/bunker-materials/'+name+'.png',png);
  console.log('Wrote',width,'by',height,name,'in',png.length,'bytes');
}
writePng('return',row,rows,4,pixels);
