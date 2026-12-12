import * as THREE from '../vendor/three.module.js';
import { staticCasters } from './static-casters.mjs';
import { cells, atlasWidth,atlasHeight,lampFrames,lampMask,listPixel,regional,regionalPixel,
  regionalMask,furnaceFrames,zoneFrames,zones } from '../src/lamp-layout.js';

// Rasterise each light's first stationary surface. The interpolated value
// is reciprocal distance to the emitter plane, not distance to the eye.
function raster(zbuffer,side,a,b,c){
  const ax=(.5+a.x/a.z)*side-.5,ay=(.5+a.y/a.z)*side-.5;
  const bx=(.5+b.x/b.z)*side-.5,by=(.5+b.y/b.z)*side-.5;
  const cx=(.5+c.x/c.z)*side-.5,cy=(.5+c.y/c.z)*side-.5;
  const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(side-1,Math.floor(Math.max(ax,bx,cx)));
  const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(side-1,Math.floor(Math.max(ay,by,cy)));
  if(x1<x0||y1<y0)return;
  const dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay,area=dx*ey-dy*ex;
  if(Math.abs(area)<1e-7)return;
  const inv=1/a.z,du=1/b.z-inv,dv=1/c.z-inv;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const u=((x-ax)*ey-(y-ay)*ex)/area,v=((y-ay)*dx-(x-ax)*dy)/area;
    if(u< -1e-6||v< -1e-6||u+v>1.000001)continue;
    const k=y*side+x;
    zbuffer[k]=Math.min(zbuffer[k],1/(inv+du*u+dv*v));
  }
}

function clipNear(a,b,c,near){
  const result=[];
  let prev=c;
  for(const cur of [a,b,c]){
    if((prev.z<near)!==(cur.z<near))
      result.push(prev.clone().lerp(cur,(near-prev.z)/(cur.z-prev.z)));
    if(cur.z>=near)result.push(cur);
    prev=cur;
  }
  return result;
}

export function projectCaster(frame,zbuffer,g,matrix){
  const {axis,position:p,right,up,reach,near,tile:[,,side]}=frame;
  const pos=g.attributes.position,idx=g.index?.array;
  const points=new Array(pos.count);
  const v=new THREE.Vector3();
  for(let j=0;j<pos.count;j++){
    v.fromBufferAttribute(pos,j).applyMatrix4(matrix).sub(p);
    points[j]=new THREE.Vector3(v.dot(right),v.dot(up),v.dot(axis));
  }
  for(let j=0;j<(idx?idx.length:pos.count);j+=3){
    const a=points[idx?idx[j]:j],b=points[idx?idx[j+1]:j+1],c=points[idx?idx[j+2]:j+2];
    if(Math.max(a.z,b.z,c.z)<near||Math.min(a.z,b.z,c.z)>reach)continue;
    if(Math.min(a.z,b.z,c.z)>=near)raster(zbuffer,side,a,b,c);
    else{
      const face=clipNear(a,b,c,near);
      for(let i=2;i<face.length;i++)raster(zbuffer,side,face[0],face[i-1],face[i]);
    }
  }
}

export function bakeLamps(world){
  const fixed=lampFrames(world),sets=zones.map(zone=>zoneFrames(world,zone));
  const frames=[...fixed,...furnaceFrames(world),...sets.flat()];
  const buffers=frames.map(({tile:[,,size],reach})=>new Float32Array(size*size).fill(reach));
  staticCasters(world,(geo,matrix,bounds)=>{
    for(let i=0;i<frames.length;i++){
      const f=frames[i];
      if(bounds.distanceToPoint(f.position)<=f.reach)projectCaster(f,buffers[i],geo,matrix);
    }
  });
  // PNG carries RGB. Only the first two linear bytes are uploaded as RG8.
  const rgb=Buffer.alloc(atlasWidth*atlasHeight*3);
  const put=(pixel,n)=>{rgb[pixel*3]=n>>8;rgb[pixel*3+1]=n&255;};
  for(const [i,f] of frames.entries()){
    const [x,y,size]=f.tile,depth=buffers[i];
    let covered=0;
    for(let k=0;k<depth.length;k++){
      if(depth[k]<f.reach)covered++;
      put(x+k%size+atlasWidth*(y+Math.floor(k/size)),Math.round(65535*depth[k]/f.reach));
    }
    console.log('Socket',i,'coverage',Math.round(100*covered/depth.length)+'%','axis depth',depth[(size/2)*(size+1)].toFixed(3));
  }
  let tests=0,peak=0,active=0;
  for(let y=0;y<cells.height;y++)for(let z=0;z<cells.depth;z++)for(let x=0;x<cells.width;x++){
    const mask=lampMask(fixed,x+cells.x+.5,y+cells.y+.5,z+cells.z+.5);
    put(listPixel(x,y,z),mask);
    let count=0;
    for(let bits=mask;bits;bits&=bits-1)count++;
    tests+=count;peak=Math.max(peak,count);active+=Number(count>0);
  }
  console.log('Fixed lamp candidates, peak',peak,'mean in illuminated cells',(tests/active).toFixed(2));
  let max=0;
  for(let y=0;y<regional.height;y++)for(let z=0;z<regional.depth;z++)for(let x=0;x<regional.width;x++){
    const mask=regionalMask(sets,world.fireLight,x+regional.x+.5,y+regional.y+.5,z+regional.z+.5);
    rgb[regionalPixel(x,y,z)*3+(y%2)]=mask;
    const j=z+regional.z-cells.z;
    let n=0;
    if(x<cells.width&&j>=0&&j<cells.depth)n=rgb.readUInt16BE(3*listPixel(x,y,j));
    let count=0;
    for(let bits=n|(mask<<15);bits;bits&=bits-1)count++;
    max=Math.max(max,count);
  }
  console.log('All lamp candidates, peak',max);
  return rgb;
}
