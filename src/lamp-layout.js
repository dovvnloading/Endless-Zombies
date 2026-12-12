import * as THREE from '../vendor/three.module.js';

// Fourteen enamel downlights and the freight skylight have fixed sockets.
// Keep this ordering identical in the offline projection and the material.
// A 5 x 5 sheet fits the small pools, a 3 x 3 roof tile and the cell list.
export const tileSize=320,atlasWidth=5*tileSize;
export const localSize=256,atlasHeight=atlasWidth+5*localSize;
export const zones=['south','north','vault','ward','platform','court'];
export const cells=Object.freeze({x:-20,y:-1,z:-65,width:40,height:14,depth:88});
export const listY=tileSize*4;
export const regional=Object.freeze({x:-20,y:-1,z:-105,width:76,height:14,depth:128,listY:listY+176});
export function lampTile(index){
  if(index===14)return [2*tileSize,2*tileSize,3*tileSize];
  if(index<10)return [(index%5)*tileSize,Math.floor(index/5)*tileSize,tileSize];
  return [(index%2)*tileSize,(2+Math.floor((index-10)/2))*tileSize,tileSize];
}

function frame(light,index,axis,angle,tile,near){
  const right=new THREE.Vector3(-axis.z,0,axis.x);
  if(right.lengthSq()<1e-8)right.set(1,0,0);
  right.normalize().multiplyScalar(.5/Math.tan(angle));
  return {light,index,position:light.position,axis,right,up:right.clone().cross(axis),tile,
    near,reach:light.distance,cone:Math.cos(angle),inner:Math.cos(angle*(1-(light.penumbra||0)))};
}
function spot(light,index,tile,near=.16){
  const axis=light.target.position.clone().sub(light.position).normalize();
  return frame(light,index,axis,light.angle,tile,near);
}
export function lampFrames(world){
  const lights=[...world.fixedSpots,...world.practicals.map(p=>p.light),world.receivingSkylight];
  if(lights.length!==15)throw Error('Update the fixed lamp layout before baking');
  return lights.map((light,i)=>spot(light,i,lampTile(i),i===14 ? .65 : .16));
}

// Each of the four travelling light slots has a known socket in each room.
// The fifth slot is a soft bounce source, left on the ordinary light rig.
export function zoneFrames(world,zone){
  const col=zones.indexOf(zone);
  return world.pumpLightPairs.slice(0,4).map((pair,i)=>{
    const rig=pair[zone];
    return spot({...rig,target:{position:rig.target}},15+i,
      [col*localSize,atlasWidth+(i+1)*localSize,localSize],.21);
  });
}
export function furnaceFrames(world){
  return [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map((v,i)=>
    frame(world.fireLight,19,new THREE.Vector3(...v),Math.PI/4,[i*localSize,atlasWidth,localSize],.12));
}

// Two vertical neighbours share the two bytes in the second list. Bits
// 0..3 name the active zone slots, and bit 4 covers the furnace sphere.
export function regionalPixel(x,y,z){
  return x+(y>>1)*regional.width+atlasWidth*(regional.listY+z);
}
export function regionalMask(sets,fire,x,y,z){
  let mask=0;
  for(const row of sets)mask|=lampMask(row,x,y,z);
  const p=fire.position;
  if((x-p.x)**2+(y-p.y)**2+(z-p.z)**2<=(fire.distance+Math.sqrt(.75)+1e-5)**2)mask|=16;
  return mask;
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
