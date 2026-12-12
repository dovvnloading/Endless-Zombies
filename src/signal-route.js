import { advancePassage, freshPassage } from './passage-cues.js';

// The last relief train took a cylinder instead of a patient.
// Each completed operation opens a permanent connection for this run.
export const sectors = [
  'Receiving hall', 'Transmitter', 'Waterworks', 'Listening vault',
  'Isolation ward', 'Night platform', 'Antenna court',
];
export const relaySeconds=7;
export const broadcastSeconds=20;
export const departureSeconds=5.6;
export const spur={z:-30,half:1.43};
export const exit={z:-15.6,half:1.65};
export const wardDoors=[-86.37,-68.2];
export const platforms=[25,48];
export const eastWall=54;

export function sectorAt(x,z){
  if(x>=18.1)return z < -63 ? 4 : z < -22 ? 5 : 6;
  if(x>8.5&&Math.abs(z-spur.z)<spur.half)return 5;
  return z < -63 ? 3 : z < -40 ? 2 : z < -22 ? 1 : 0;
}

export function shutter(unlock,x,z,width,height,side=false){
  const dx=side?.18:width/2, dz=side?width/2:.18;
  return {unlock,x,z,width,height,side,minX:x-dx,maxX:x+dx,minZ:z-dz,maxZ:z+dz,
    minY:0,maxY:height,soundMaterial:'steel'};
}

// Coordinates are on the operator side of each machine. Face is the angle
// of the cabinet front. Assign the objective to the same station as its sign.
const station=(id,label,x,z,stage,prompt,face=0)=>({id,type:'operation',cost:0,label,x,z,stage,prompt,face});
export const operations=[
  station('tune','CARRIER II',0,-28.4,1,'TUNE THE TRANSMITTER'),
  station('feed','WEST INTAKE',-11.98,-46.77,2,'OPEN WEST INTAKE'),
  station('bleed','EAST RETURN',5.98,-50,2,'BLEED EAST RETURN',-Math.PI/2),
  station('call','NIGHT OFFICE',31,-86,4,'ANSWER THE CALL'),
  station('tag','BED 117',47,-96,4,'RECOVER THE WRIST TAG'),
  station('admit','TRANSFER',36,-68.1,4,'PUNCH OUT 117',Math.PI),
  station('points','WEST POINTS',25,-45,5,'THROW THE POINTS',Math.PI/2),
  station('depart','SIGNAL BOX',48,-29,5,'DISPATCH THE NIGHT TRAIN',Math.PI),
  station('mast','DISTRESS BAND',36,4.4,6,'BROADCAST THE RECORDING'),
  {id:'infirmary',type:'health',cost:200,label:'INFIRMARY',x:24,z:-71,face:Math.PI/2},
  {id:'parcels',type:'ammo',cost:300,label:'PARCELS',x:48,z:-51,face:-Math.PI/2},
  {id:'storesEast',type:'ammo',cost:300,label:'CIVIL DEFENCE',x:49,z:12,face:-Math.PI/2},
];

export function newRoute(){
  return {stage:0,done:{},passage:freshPassage(),hold:0,inside:false,alert:0,departure:0,ring:0,purge:0,callDelay:0};
}

export function action(s,route){
  const {done,stage}=route;
  if(s.stage<stage||done[s.id]){
    if(s.id==='depart'&&stage===s.stage)return {enabled:false,status:'online',prompt:'TRAIN DEPARTING'};
    const running=stage===s.stage&&(s.id==='mast'||s.id==='tune');
    return {enabled:false,status:'online',prompt:running?'SIGNAL ACTIVE':'COMPLETE'};
  }
  let reason='';
  if(stage<s.stage)reason='LINE ISOLATED';
  else if(s.id==='tag'&&!done.call)reason='ANSWER THE NIGHT OFFICE';
  else if(s.id==='admit'&&!done.tag)reason='FIND THE WRIST TAG';
  else if(s.id==='depart'&&!done.points)reason='THROW THE WEST POINTS';
  return {enabled:!reason,status:reason?'offline':'unavailable',prompt:reason||s.prompt};
}

const opened=[
  ['Power restored','Both doors to the transmitter are open.'],
  ['Carrier locked','The pump hall has unsealed.'],
  ['Pressure released','Steam slows the dead on the bridge. Enter either airlock.'],
  ['A call from Ward V','Follow the ringing through the east wall.'],
  ['Transfer accepted','Platform VI and the transmitter shortcut are open.'],
  ['Last departure','Both gates to the antenna court are open.'],
  ['Signal sent','Freight shortcut open. Trauma protection online. Keep moving.'],
];
const beats={
  tune:'Stay near the carrier while it tunes.',
  feed:'West intake open. Release the east return.',
  bleed:'East return open. Release the west intake.',
  call:'An empty bed is calling. Find 117 under the red lamp.',
  tag:'Take the wrist tag to the transfer desk.',
  points:'Line clear. Reach the signal box across the tracks.',
  depart:'Stay alive until the last carriage clears the gates.',
  mast:'Hold the broadcast during live waves. Leaving the court pauses the signal.',
};

function complete(sim){
  const r=sim.route;
  const [title,message]=opened[r.stage++];
  r.hold=0;r.inside=false;
  if(r.stage===3)r.purge=9;
  if(r.stage===7){
    sim.player.maxHealth=Math.max(150,sim.player.maxHealth);
    sim.player.health=sim.player.maxHealth;
    sim._restoreCell();
  }
  sim._syncDoors();
  sim._emit('sectoropen',{stage:r.stage,title,message});
}

export function operate(sim,id){
  const r=sim.route;
  if(!r)return;
  if(id==='power'){if(r.stage===0)complete(sim);return;}
  if(id==='playback'){if(r.stage===3)complete(sim);return;}
  r.done[id]=true;
  if(id==='depart')sim._emit('departure');
  r.alert=8;
  if(id==='admit'||(r.stage===2&&r.done.feed&&r.done.bleed)){
    complete(sim);
    return;
  }
  const s=operations.find(o=>o.id===id);
  sim._emit('routeact',{id,title:s.label,x:s.x,z:s.z,message:beats[id]});
}

export function advanceRoute(sim,dt){
  const r=sim.route;
  if(!r)return;
  advancePassage(sim,dt,sectorAt(sim.player.x,sim.player.z));
  r.alert=Math.max(0,r.alert-dt);
  if(r.stage===4&&!r.done.call){
    r.ring-=dt;
    if(r.ring<=0){
      const phone=operations.find(s=>s.id==='call');
      const d=Math.hypot(sim.player.x-phone.x,sim.player.z-phone.z);
      if(d<=40)sim._emit('wardring',{x:phone.x,z:phone.z,level:Math.max(.18,1-d/42)});
      r.ring=d<14?4.8:7;
    }
  }
  r.purge=Math.max(0,r.purge-dt);
  if(r.done.depart&&r.departure<9){
    r.departure=Math.min(9,r.departure+dt);
    if(r.stage===5&&r.departure+1e-8>=departureSeconds)complete(sim);
  }
  if(sim.phase==='wave'&&alarmSector(r)===sectorAt(sim.player.x,sim.player.z)){
    r.callDelay-=dt;
    if(r.callDelay<=0){
      sim._emit('routedisturbance',{x:sim.player.x,z:sim.player.z});
      r.callDelay=1.75;
    }
  }
  const tuning=r.stage===1&&r.done.tune, sending=r.stage===6&&r.done.mast;
  if(!tuning&&!sending)return;
  const p=sim.player;
  r.inside=tuning ? Math.hypot(p.x,p.z+28.4)<=6&&sectorAt(p.x,p.z)===1
    : sectorAt(p.x,p.z)===6&&Math.hypot(p.x-36,p.z)<=14;
  if(!r.inside||(sending&&sim.phase!=='wave'))return;
  r.hold+=dt;
  if(r.hold+1e-8>=(tuning?relaySeconds:broadcastSeconds))complete(sim);
}

// Keep subsequent arrivals in the same hall during an alarm, respecting
// the ordinary director, concealment, route checks and finite wave budget.
export function alarmSector(r){
  if(!r)return -1;
  if((r.stage===6&&r.done.mast)||(r.stage===1&&r.done.tune))return r.stage;
  return r.alert>0?r.stage:-1;
}

export function objective(sim){
  const r=sim.route;
  if(!r)return null;
  const {done,stage,hold,inside}=r;
  let id,title,progress=null;
  const nearer=(a,b)=>{
    const distance=id=>{
      const s=sim.world.stations.find(s=>s.id===id);
      return Math.hypot(sim.player.x-s.x,sim.player.z-s.z);
    };
    return distance(a)<distance(b)?a:b;
  };
  switch(stage){
    case 0:id='power';title=sim.player.points<1000?'Earn '+(1000-sim.player.points)+' for power':'Restore generator';break;
    case 1:id='tune';title='Tune the carrier';
      if(done.tune){progress=hold/relaySeconds;title=inside?'Hold the carrier':'Return to carrier';}
      break;
    case 2:id=done.feed?'bleed':done.bleed?'feed':nearer('feed','bleed');
      title=(id==='feed'?'West intake':'East return')+' · '+(done.feed||done.bleed?'1/2':'0/2');break;
    case 3:{
      const v=sim.vault;
      id=v.westCut&&v.eastCut?'playback':v.westCut?'eastCut':v.eastCut?'westCut':nearer('westCut','eastCut');
      title=id==='playback'?'Release the needle':id==='westCut'?'Wind west lathe':'Wind east lathe';break;
    }
    case 4:id=done.tag?'admit':done.call?'tag':'call';
      title=done.tag?'Deliver tag 117':done.call?'Find bed 117':'Answer night office';break;
    case 5:id=done.points?'depart':'points';title=done.points?'Dispatch the train':'Throw west points';
      if(done.depart){title='Train departing';progress=r.departure/departureSeconds;}
      break;
    case 6:id='mast';title='Start distress call';
      if(done.mast){
        progress=hold/broadcastSeconds;
        title=!inside?'Return to mast':sim.phase==='wave'?'Defend the mast':'Await next wave';
      }
      break;
    default:return {stage,title:'Signal sent · Endure',id:null,progress:1};
  }
  return {stage,id,title,progress};
}
