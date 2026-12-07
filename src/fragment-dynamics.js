/* DEAD SIGNAL — arcade rigid-fragment contact math, AGPL-3.0. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function fragmentMass(volume){return clamp(volume*22,.08,2.7);}

// Normal points from A toward B. Return the impulse scalar for approaching
// bodies only. Inverse mass determines how much each cluster moves.
export function contactImpulse(relativeNormal,invA,invB,restitution=.24){
  if(!Number.isFinite(relativeNormal)||relativeNormal>=0||invA+invB<=0)return 0;
  return -(1+clamp(restitution,0,1))*relativeNormal/(invA+invB);
}

// Ray segment vs sphere: effects never continue past the authoritative trace.
export function segmentSphere(start,end,center,radius){
  const dx=end.x-start.x,dy=end.y-start.y,dz=end.z-start.z;
  const x=start.x-center.x,y=start.y-center.y,z=start.z-center.z;
  const a=dx*dx+dy*dy+dz*dz;
  if(a<1e-12)return null;
  const b=x*dx+y*dy+z*dz,c=x*x+y*y+z*z-radius*radius;
  if(c<=0)return 0;
  const disc=b*b-a*c;
  if(disc<0)return null;
  const t=(-b-Math.sqrt(disc))/a;
  return t>=0&&t<=1?t:null;
}

// Derive conservative local collision bounds directly from rendered cell
// matrices (column-major). Keep three or fewer proxies along the long axis.
export function clusterBounds(cells){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let volume=0;
  for(const cell of cells){
    const m=cell.matrix.elements;
    for(let k=0;k<3;k++){
      const half=.5*(Math.abs(m[k])+Math.abs(m[4+k])+Math.abs(m[8+k]));
      min[k]=Math.min(min[k],m[12+k]-half);max[k]=Math.max(max[k],m[12+k]+half);
    }
    volume+=Math.hypot(m[0],m[1],m[2])*Math.hypot(m[4],m[5],m[6])*Math.hypot(m[8],m[9],m[10]);
  }
  if(!cells.length)return {center:[0,0,0],half:[.02,.02,.02],proxies:[{offset:[0,0,0],radius:.02}],radius:.035,mass:.08};
  const half=max.map((v,i)=>(v-min[i])*.5),center=max.map((v,i)=>(v+min[i])*.5);
  const major=half.indexOf(Math.max(...half)),minor=half.filter((_,i)=>i!==major);
  const cross=Math.max(.012,Math.hypot(...minor));
  const count=half[major]>cross*2.05?3:half[major]>cross*1.12?2:1;
  // Cover every longitudinal slab, including the gaps between proxy centers.
  const extent=half[major]*(1-1/count),r=Math.hypot(cross,half[major]/count);
  const proxies=[];
  for(let i=0;i<count;i++){
    const offset=center.slice();
    offset[major]+=count===1?0:extent*(2*i/(count-1)-1);
    proxies.push({offset,radius:r});
  }
  return {center,half,proxies,radius:Math.max(.018,Math.hypot(...half)),mass:fragmentMass(volume)};
}

// Exact projection of all retained voxel boxes onto a local axis. Avoid
// rotating the entire cluster AABB, which overestimates sparse diagonal shapes.
export function voxelProjection(cells,x,y,z){
  let min=Infinity,max=-Infinity;
  for(const cell of cells){
    const m=cell.matrix.elements;
    const middle=x*m[12]+y*m[13]+z*m[14];
    const half=.5*(Math.abs(x*m[0]+y*m[1]+z*m[2])+Math.abs(x*m[4]+y*m[5]+z*m[6])+Math.abs(x*m[8]+y*m[9]+z*m[10]));
    min=Math.min(min,middle-half);max=Math.max(max,middle+half);
  }
  return cells.length?{min,max}:{min:0,max:0};
}
