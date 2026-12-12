import * as THREE from '../vendor/three.module.js';
import { probes as g } from '../src/irradiance-grid.js';

// Each 25 cm probe holds a temporary 3x3x3 coverage mask, including curved
// surfaces and thin trim that would seal an entire cell in a box-only bake.
// The mask is discarded after integration. It never reaches the GPU.
const W=g.width,D=g.depth,H=g.height,stride=W*D;
const offset=(x,y,z)=>x+z*W+y*stride;
const fine=g.scale*3;
export function coverageGrid(){
  const cells=new Uint32Array(stride*H);
  const origin=new THREE.Vector3(g.x,g.y,g.z);
  const a=new THREE.Vector3(),b=a.clone(),c=a.clone();
  function triangle(p,q,r){
    // Scan parallel to the longest edge. Thin ribs then cost proportionally
    // to their length, instead of the area of their axis-aligned bounds.
    const pq=p.distanceToSquared(q),pr=p.distanceToSquared(r),qr=q.distanceToSquared(r);
    if(qr>pq&&qr>pr)[p,q,r]=[q,r,p];
    else if(pr>pq)[q,r]=[r,q];
    const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z;
    const ex=r.x-p.x,ey=r.y-p.y,ez=r.z-p.z;
    const length=Math.sqrt(Math.max(pq,pr,qr));
    if(length<.16)return;
    const height=Math.hypot(dy*ez-dz*ey,dz*ex-dx*ez,dx*ey-dy*ex)/length;
    if(height*length<.012)return;
    const n=Math.max(1,Math.ceil(height*1.5));
    for(let i=0;i<=n;i++){
      const t=i/n,steps=Math.max(1,Math.ceil((1-t)*length*1.5));
      for(let j=0;j<=steps;j++){
        const u=j/steps*(1-t);
        const x=Math.floor(p.x+dx*u+ex*t),y=Math.floor(p.y+dy*u+ey*t),z=Math.floor(p.z+dz*u+ez*t);
        if(x<0||x>=3*W||y<0||y>=3*H||z<0||z>=3*D)continue;
        cells[offset((x/3)|0,(y/3)|0,(z/3)|0)]|=1<<(x%3+3*(z%3)+9*(y%3));
      }
    }
  }
  function stamp(geo,matrix){
    const pos=geo.attributes.position,idx=geo.index?.array;
    for(let j=0;j<(idx?idx.length:pos.count);j+=3){
      a.fromBufferAttribute(pos,idx?idx[j]:j).applyMatrix4(matrix).sub(origin).multiplyScalar(fine);
      b.fromBufferAttribute(pos,idx?idx[j+1]:j+1).applyMatrix4(matrix).sub(origin).multiplyScalar(fine);
      c.fromBufferAttribute(pos,idx?idx[j+2]:j+2).applyMatrix4(matrix).sub(origin).multiplyScalar(fine);
      triangle(a,b,c);
    }
  }

  // Pairs of opposing rays avoid a directional bias. Integrate the first
  // moment of the blocked directions, discounting one flat supporting
  // surface while retaining corners, pipe seats and recesses.
  const rays=[];
  for(let i=0;i<18;i++)for(const sign of [-1,1]){
    const y=sign*(i+.5)/18,h=sign*Math.sqrt(1-y*y),angle=i*2.3999632297;
    const x=h*Math.cos(angle),z=h*Math.sin(angle),path=[];
    for(let s=1;s<=9;s++){
      const a=10+Math.round(s*x),b=10+Math.round(s*y),c=10+Math.round(s*z);
      const bit=1<<(a%3+3*(c%3)+9*(b%3));
      const k=offset(Math.floor(a/3)-3,Math.floor(b/3)-3,Math.floor(c/3)-3);
      if(s>1&&path.at(-1).index===k&&path.at(-1).bit===bit)continue;
      path.push({index:k,bit,amount:Math.exp(-s/4.5)});
    }
    rays.push({x,y,z,path});
  }
  const near=[];
  for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++)near.push(offset(x,y,z));
  function visibility(x,y,z){
    if(x<3||z<3||x>=W-3||z>=D-3)return 1;
    const i=offset(x,y,z);
    let present=0;
    for(const d of near)present|=cells[i+d];
    if(!present)return 1;
    let sum=0,nx=0,ny=0,nz=0;
    for(const ray of rays){
      for(const p of ray.path){
        if(!(cells[i+p.index]&p.bit))continue;
        sum+=p.amount;
        nx+=p.amount*ray.x;ny+=p.amount*ray.y;nz+=p.amount*ray.z;
        break;
      }
    }
    const blocked=(sum-1.31*Math.hypot(nx,ny,nz))/rays.length;
    return 1-Math.min(.61,Math.max(0,blocked-.025)*1.22);
  }
  return {stamp,visibility};
}
