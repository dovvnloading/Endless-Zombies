import * as THREE from '../vendor/three.module.js';

// Fourteen enamel downlights and the freight skylight have fixed sockets.
// Keep this ordering identical in the offline projection and the material.
// A 5 x 5 sheet fits the small pools, a 3 x 3 roof tile and the cell list.
export const tileSize=320,atlasWidth=5*tileSize;
export const cells=Object.freeze({x:-20,y:-1,z:-65,width:40,height:14,depth:88});
export const listY=tileSize*4;
export function lampTile(index){
  if(index===14)return [2*tileSize,2*tileSize,3*tileSize];
  if(index<10)return [(index%5)*tileSize,Math.floor(index/5)*tileSize,tileSize];
  return [(index%2)*tileSize,(2+Math.floor((index-10)/2))*tileSize,tileSize];
}

export function lampFrames(world){
  const lights=[...world.fixedSpots,...world.practicals.map(p=>p.light),world.receivingSkylight];
  if(lights.length!==15)throw Error('Update the fixed lamp layout before baking');
  return lights.map((light,index)=>{
    const axis=light.target.position.clone().sub(light.position).normalize();
    const right=new THREE.Vector3(axis.z*-1,0,axis.x);
    if(right.lengthSq()<1e-8)right.set(1,0,0);
    right.normalize().multiplyScalar(.5/Math.tan(light.angle));
    const up=right.clone().cross(axis);
    return {light,position:light.position,axis,right,up,tile:lampTile(index),
      near:light===world.receivingSkylight?.65:.16,reach:light.distance,
      cone:Math.cos(light.angle),inner:Math.cos(light.angle*(1-light.penumbra))};
  });
}

// Conservative cone versus enclosing sphere of each 1 m cell. A lamp is
// omitted only when no position inside the cell could possibly receive it.
export function lampMask(frames,x,y,z){
  let mask=0;
  const radius=Math.sqrt(.75)+1e-5;
  for(let i=0;i<frames.length;i++){
    const {position:p,axis,reach,cone}=frames[i];
    const dx=x-p.x,dy=y-p.y,dz=z-p.z;
    const d2=dx*dx+dy*dy+dz*dz;
    if(d2>(reach+radius)**2)continue;
    const h=dx*axis.x+dy*axis.y+dz*axis.z;
    if(h< -radius)continue;
    const r=Math.sqrt(Math.max(0,d2-h*h));
    if(r*cone-h*Math.sqrt(1-cone*cone)<=radius)mask|=1<<i;
  }
  return mask;
}

export function listPixel(x,y,z){
  return x+(y%7)*cells.width+atlasWidth*(listY+z+Math.floor(y/7)*cells.depth);
}
