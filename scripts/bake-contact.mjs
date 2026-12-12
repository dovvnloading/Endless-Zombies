// Offline ambient contact on the walking surface. Rasterise the actual
// triangles, including hoses, hems and angled stands, into height bands.
// A narrow penumbra at the foot broadens as the caster gets higher.
import { writeFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld } from '../src/world.js';

THREE.TextureLoader.prototype.load=()=>new THREE.Texture();
class Architecture extends BunkerWorld {
  _sign(){return new THREE.Group();}
  _debris(){}
  _atmosphere(){}
  _indirectLight(){}
  _mergeStaticMeshes(){this.mergedBatches=[];}
  setQuality(){}
}
const world=new Architecture(new THREE.Scene(),{gore:false});
world.root.updateMatrixWorld(true);
const ppm=32,W=76*ppm,H=128*ppm;
const fields=[.119,.29,.71,1.54].map(y=>({y,depth:new Uint8Array(W*H)}));
const point=new THREE.Vector3(),mat=new THREE.Matrix4();
function raster(geometry,matrix){
  const {position}=geometry.attributes,index=geometry.index;
  const data=new Float32Array(position.count*3);
  for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i).applyMatrix4(matrix);
    data[3*i]=(point.x+20)*ppm-.5;
    data[3*i+1]=(point.z+104)*ppm-.5;
    data[3*i+2]=point.y;
  }
  const count=index?index.count:position.count;
  for(let j=0;j<count;j+=3){
    const a=(index?index.getX(j):j)*3,b=(index?index.getX(j+1):j+1)*3,c=(index?index.getX(j+2):j+2)*3;
    const ax=data[a],bx=data[b],cx=data[c],az=data[a+1],bz=data[b+1],cz=data[c+1];
    const ay=data[a+2],by=data[b+2],cy=data[c+2];
    if(Math.min(ay,by,cy)>1.54||Math.max(ay,by,cy)<.06)continue;
    const e=bx-ax,f=bz-az,g=cx-ax,h=cz-az,det=e*h-f*g;
    if(Math.abs(det)<1e-6)continue;
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.max(ax,bx,cx));
    const z0=Math.max(0,Math.ceil(Math.min(az,bz,cz))),z1=Math.min(H-1,Math.max(az,bz,cz));
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const u=(h*(x-ax)-g*(z-az))/det,v=(e*(z-az)-f*(x-ax))/det;
      if(u<0||v<0||u+v>1)continue;
      const y=ay+(by-ay)*u+(cy-ay)*v;
      if(y<.059)continue;
      for(const band of fields)if(y<=band.y)band.depth[z*W+x]=255;
    }
  }
}
const bounds=new THREE.Box3();
world.root.traverse(obj=>{
  if(!obj.isMesh||!obj.castShadow||obj.userData.dynamic||obj.material.transparent||
     !obj.material.isMeshStandardMaterial||obj.material===world.mat.blood||obj.material===world.mat.goreBone)return;
  const geo=obj.geometry;
  if(!geo.boundingBox)geo.computeBoundingBox();
  for(let k=0;k<(obj.isInstancedMesh?obj.count:1);k++){
    if(obj.isInstancedMesh){obj.getMatrixAt(k,mat);mat.premultiply(obj.matrixWorld);}
    else mat.copy(obj.matrixWorld);
    bounds.copy(geo.boundingBox).applyMatrix4(mat);
    if(bounds.min.y<=1.54&&bounds.max.y>.059)raster(geo,mat);
  }
});
// Two separable box passes approximate a tent kernel in linear time.
const temp=new Uint8Array(W*H);
function blur(src,dst,count,lines,inc,step,r){
  for(let j=0;j<lines;j++){
    const base=j*step;
    let sum=0;
    for(let i=-r;i<count;i++){
      if(i+r<count)sum+=src[base+(i+r)*inc];
      if(i-r-1>=0)sum-=src[base+(i-r-1)*inc];
      if(i>=0)dst[base+i*inc]=Math.round(sum/(r*2+1));
    }
  }
}
const out=new Uint8Array(W*H).fill(255);
for(const [i,{depth}] of fields.entries()){
  const radius=[1,3,6,13][i];
  for(let pass=0;pass<2;pass++){
    blur(depth,temp,W,H,1,W,radius);
    blur(temp,depth,H,W,W,1,radius);
  }
  for(let j=0;j<out.length;j++)out[j]=Math.round(out[j]*(1-[.74,.56,.43,.33][i]*depth[j]/255));
}
// Save the linear channel without expanding it into RGBA staging memory.
// python -c "from PIL import Image; Image.frombytes('L',(2432,4096),open('contact.raw','rb').read()).save('assets/bunker-materials/contact.png',optimize=True)"
writeFileSync('contact.raw',out);
console.log('Ground visibility',W,H,out.reduce((a,b)=>a+(b<250),0),'affected texels');
