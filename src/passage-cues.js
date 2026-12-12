// Physical sources double as the trigger centres. An approach from either
// end of a hall can win, but the same disturbance never fires twice in a run.
export const disturbances=[
  {id:'trolley',sector:0,seconds:5.2,radius:8,at:[[-5.95,-6.42]]},
  {id:'carrier',sector:1,seconds:4.6,radius:6.5,at:[[4.89,-34.72],[-10.28,-34.72]]},
  {id:'sump',sector:2,seconds:4.2,radius:4.85,at:[[-1.23,-53.19],[-5.12,-53.19],[-2.64,-50.81]]},
  {id:'breath',sector:3,seconds:5.3,radius:5.9,at:[[-8.24,-76.94],[8.24,-76.94],[8.24,-90.94],[-8.24,-90.94]]},
  {id:'cot',sector:4,seconds:4.7,radius:5.98,at:[[24,-84],[48,-84],[48,-76]]},
  {id:'porter',sector:5,seconds:3.8,radius:6.6,at:[[24,-53],[45,-48],[30,-33],[36,-37.5],[40,-56]]},
  {id:'footfall',sector:5,seconds:4.7,radius:5.14,at:[[13.6,-30]]},
  {id:'thunder',sector:6,seconds:6.4,radius:11.8,at:[[30,-9.8],[44,-9.8]]},
];

export function freshPassage(){
  return {seen:0,id:null,index:-1,age:0,fromEast:false};
}

export function advancePassage(sim,dt,sector){
  const cue=sim.route.passage;
  const {x,z}=sim.player;
  if(cue.id){
    cue.age+=dt;
    if(cue.age<cue.duration)return;
    cue.id=null;
  }
  if(sector>sim.route.stage)return;
  for(let i=0;i<disturbances.length;i++){
    const d=disturbances[i];
    if(sector!==d.sector||(cue.seen&(1<<i)))continue;
    if(d.id==='footfall'&&(Math.abs(z+30)>1.4||x>18.62))continue;
    if(d.id==='breath'&&Math.abs(x)<8.25)continue;
    let range=d.radius*d.radius,index=-1;
    for(let j=0;j<d.at.length;j++){
      const p=d.at[j],distance=(x-p[0])**2+(z-p[1])**2;
      if(distance<range){index=j;range=distance;}
    }
    if(index<0)continue;
    const origin=d.at[index];
    if(d.id==='cot'&&Math.abs(x-origin[0])>4.9)continue;
    cue.seen|=1<<i;
    Object.assign(cue,{id:d.id,index,age:0,duration:d.seconds,fromEast:x>origin[0]});
    sim._emit('passage',{id:d.id,x:origin[0],z:origin[1],fromEast:cue.fromEast});
    return;
  }
}

// A single rise and decay. Keep still on reduced motion, including during
// an event already in progress. The accessibility toggle needs no new run.
export function passageTime(route,id,reduced){
  const cue=route?.passage;
  return !reduced&&cue?.id===id?cue.age:-1;
}
export function ease(t){
  const x=Math.max(0,Math.min(1,t));
  return x*x*(3-2*x);
}
export const swell=(t,start,peak,release,end)=>ease((t-start)/(peak-start))*(1-ease((t-release)/(end-release)));
