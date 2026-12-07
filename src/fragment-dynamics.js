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
  const r=clamp(Math.hypot(...minor),.012,.34);
  const extent=Math.max(0,half[major]-r*.6),count=extent>r*1.45?3:extent>r*.5?2:1;
  const proxies=[];
  for(let i=0;i<count;i++){
    const offset=center.slice();
    offset[major]+=count===1?0:extent*(2*i/(count-1)-1);
    proxies.push({offset,radius:r});
  }
  return {center,half,proxies,radius:clamp(Math.hypot(...half),.018,.65),mass:fragmentMass(volume)};
}
