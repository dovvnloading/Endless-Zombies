import { eastWall, wardDoors, exit, platforms, spur, operations, shutter } from './signal-route.js';
import { NORTH_PORTALS } from './north-wing.js';
import { pumpDoors } from './waterworks.js';
import { vaultDoors } from './vault-layout.js';

// The original building and its relief line share a datum and a floor.
// Keep structural geometry and navigation in the same builder, including
// the side passage cut through the dead space behind the transmitter.
export function districtLayout(w,{open=false}={}){
  const city=w.collision,m=w.mat,a=w.receiving;
  const {obstacles,shotObstacles,stations,spawnPoints}=city;
  city.bounds.maxX=eastWall;
  const side=obstacles.find(o=>o.movementOnly&&o.minX===8.5&&o.maxX===18.7);
  // Split the old outer movement limit at the relief tunnel.
  const left=spur.z-spur.half,right=spur.z+spur.half;
  obstacles.push({...side,minZ:right});
  side.maxZ=left;
  // Freight's east wall used to coincide with the map boundary.
  const wall=shotObstacles.find(o=>o.minX===17.69&&o.maxX===18.7);
  const lo=exit.z-exit.half,hi=exit.z+exit.half;
  obstacles.push({...wall,maxZ:lo,movementOnly:true},{...wall,minZ:hi,movementOnly:true});
  shotObstacles.push({...wall,minZ:hi},{...wall,minY:3.4,minZ:lo,maxZ:hi});
  wall.maxZ=lo;
  const shutters=[
    ...NORTH_PORTALS.map(d=>shutter(1,d.x,-22.05,d.width,d.height)),
    ...pumpDoors.map(d=>shutter(2,d.x,-40.22,d.width,d.height)),
    ...vaultDoors.map(d=>shutter(3,d.x,-63.2,d.width,d.height)),
    ...wardDoors.map(z=>shutter(4,17.84,z,3.4,3.45,true)),
    shutter(5,8.73,spur.z,spur.half*2,3.16,true),
    ...platforms.map(x=>shutter(5,x,-63,4,3.65)),
    ...platforms.map(x=>shutter(6,x,-22,4,3.65)),
    shutter(7,18,exit.z,exit.half*2,3.4,true),
  ];
  if(!open)city.shutters=shutters;
  stations.push(...operations);
  const solid=(x,z,sx,sz,h,material=m.concrete)=>{
    w._solid(x,z,sx,sz,h,0,true);
    w._coverBox(x,h/2,z,sx,h,sz,material);
  };
  const west=18,span=eastWall-west,cx=(eastWall+west)/2;
  for(const [z1,z2,roof] of [[-104,-63,6.8],[-63,-22,0],[-22,21.4,0]]){
    const z=(z1+z2)/2,d=z2-z1;
    w._coverBox(cx,-.16,z,span,.36,d,m.concrete);
    if(roof)w._coverBox(cx,roof,z,span+.5,.38,d,a.seal);
    if(z1===-63){
      solid(eastWall+.18,z,.36,d,1.12,a.iron);
      for(let i=0;i<9;i++)solid(eastWall+.2,z1+1.1+4.85*i,.52,.56,9,a.oxide);
    }else solid(eastWall+.2,z,.4,d,roof||5.4,m.masonry);
  }
  solid(cx,-104.23,span+.8,.46,7);
  solid(cx,21.63,span+.8,.46,5.6,m.masonry);
  for(const z of [-63,-22]){
    for(const [lo,hi] of [[18,23],[27,46],[50,eastWall+.2]])
      solid((lo+hi)/2,z,hi-lo,.52,7,m.masonry);
    for(const x of platforms)w._coverBox(x,5.325,z,4,3.35,.52,m.concrete);
  }
  // Only a narrow covered tunnel bridges the gap to the transmitter.
  for(const [lo,hi] of [[-63,left],[right,-22]])solid(18.46,(lo+hi)/2,.48,hi-lo,8);
  w._coverBox(13.6,-.155,spur.z,10.2,.38,2*spur.half,m.floor);
  w._coverBox(13.6,3.34,spur.z,10.2,.36,2*spur.half+.72,a.iron);
  for(const side of [-1,1])solid(13.6,spur.z+side*(spur.half+.18),10.2,.36,3.3,m.masonry);
  // The two jambs of the old exhaust gallery now face the court.
  for(let i=0;i<6;i++)w._solid(19.08,-9.1+i*5.21,.57,.8,9,0,true);
  // Outside of the original structure is visible from the antenna court.
  for(const [p,q] of [[-22,lo],[hi,21.4]])w._box(18.65,4.5,(p+q)/2,.12,9,q-p,m.masonry);

  // Ward. Two sterile corridors around an operating theatre, with a cross
  // aisle through the beds and a separate office on the dark north side.
  for(const x of [29,43]){
    for(const [z,d] of [[-96.5,6],[-83,10],[-70.5,6]])solid(x,z,.33,d,3.37,m.concrete);
  }
  for(const x of [24,48])for(const z of [-91,-84,-76])w._solid(x,z,2.55,1.17,1.15,0,true);
  solid(36,-94,6,.28,3.3,a.enamel);
  w._solid(36,-80.7,2.4,1,1.15,0,true);
  w._boxSurface(36,1.02,-80.7,2.51,.21,1.08,0,'steel');
  solid(36,-80.7,.61,.58,.94,a.enamel);
  for(const x of [32.5,39.5])solid(x,-74.2,3.85,.34,2.35,a.enamel);
  // Rail depot. Two stationary coaches, platform islands and luggage bays.
  for(const [x,z] of coaches)w._solid(x,z,3.1,12.4,3.8,0,true);
  for(const x of [23,36,50])for(const z of [-56,-43,-30])
    solid(x,z,.63,.63,8.6,a.oxide);
  for(const [x,z] of luggage)w._solid(x,z,3.4,1.24,.85,0,true);
  // Array. Footings, opposing banks of transformers and blast screens.
  for(const dx of [-3.6,3.6])for(const dz of [-3.6,3.6])solid(36+dx,dz,1.8,1.8,1.2,m.concrete);
  for(const [x,z] of banks)solid(x,z,2.45,4.4,2.12,a.enamel);
  for(const [x,z] of screens)solid(x,z,6.2,.64,1.43,m.concrete);
  for(const s of operations){
    const {x,z,wide}=cabinet(s);
    if(s.id==='tag'){
      w._solid(x,z,2.55,1.17,1.15,0,true);
      continue;
    }
    const dx=wide?1.74:.74,dz=wide?.74:1.74;
    solid(x,z,dx,dz,1.26,a.cast);
  }
  for(const [x,z] of [
    [21,-101],[34,-98],[40,-89],[51,-86],[26,-78],[32,-71],[48,-68],[20.9,-72],
    [21,-59],[36,-60],[52,-55],[27,-50],[39,-45],[46,-38],[21,-36],[34,-27],[51,-25],
    [20.6,-18],[37,-19],[51,-17],[24,-5],[47,-2],[21,9],[31,17],[43,17],[52,6],
  ])spawnPoints.push({x,z,district:true});
  return shutters;
}

export function cabinet(s){
  const direction=s.face||0;
  return {x:s.x-1.22*Math.sin(direction),z:s.z-1.22*Math.cos(direction),wide:Math.abs(Math.cos(direction))>.5};
}
export const coaches=[[31,-52],[42,-35]];
export const luggage=[[24,-53],[45,-48],[30,-33],[36,-37.5],[40,-56]];
export const banks=[[26,-11],[46,-9],[27,8],[45,10]];
export const screens=[[35,-12.8],[37,12.7],[21.8,2.7],[50.4,3.4]];
