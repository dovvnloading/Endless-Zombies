import { Wayfinder } from './wayfinding.js';
import { sectors } from './signal-route.js';

const guide=new Wayfinder();
const number=n=>String(n).padStart(2,'0');
const code=['I','II','III','IV','V','VI','VII'];
const text=(el,v)=>{if(el.textContent!==v)el.textContent=v;};
const byId=id=>document.getElementById(id);

export function guidePlayer(sim,goal){
  const panel=byId('route-status');
  if(panel.hidden===!!goal)panel.hidden=!goal;
  if(!goal)return;
  const {stage,id,title,progress}=goal;
  const path=guide.path(sim,id);
  const arrow=byId('route-arrow');
  const holding=progress!==null&&sim.route.inside;
  const show=!!path&&path.metres>2&&!holding;
  if(arrow.hidden===show)arrow.hidden=!show;
  if(show){
    const [p,q]=path.points;
    const turn=p.yaw+Math.atan2(q.x-p.x,p.z-q.z);
    arrow.style.transform='rotate('+Math.round(turn*180/Math.PI)+'deg)';
  }
  text(byId('route-index'),id?code[stage]+' / '+sectors[stage]:'VII / ALL OPEN');
  text(byId('route-order'),title);
  text(byId('route-distance'),progress!==null&&id?Math.floor(progress*100)+'%':show?Math.ceil(path.metres)+' m':'');
  const bar=byId('route-fill');
  if(bar.hidden!==(progress===null))bar.hidden=progress===null;
  if(progress!==null)bar.style.transform='scaleX('+progress+')';
}

// Redraw only on pause. North is left to keep the long bunker legible on
// landscape and portrait screens. Plot actual floor footprints and openings.
export function survey(sim){
  const goal=sim.snapshot().objective;
  if(!goal)return;
  const canvas=byId('survey');
  const ctx=canvas.getContext('2d'),p=sim.player;
  const W=canvas.width,H=canvas.height;
  const X=z=>Math.round(31+(z+104)*6.73),Y=x=>Math.round(38+(54-x)*6.73);
  const paper='#d2c8a4',amber='#ffc769',mint='#96ead2',dark='#101815';
  ctx.fillStyle=dark;ctx.fillRect(0,0,W,H);
  ctx.lineWidth=1;ctx.strokeStyle='#26302a';ctx.beginPath();
  for(let x=0;x<W;x+=34){ctx.moveTo(x,0);ctx.lineTo(x,H);}
  for(let y=0;y<H;y+=34){ctx.moveTo(0,y);ctx.lineTo(W,y);}
  ctx.stroke();
  function rect(x,z,x2,z2){
    ctx.fillRect(X(z),Y(x2),Math.max(1,X(z2)-X(z)),Math.max(1,Y(x)-Y(x2)));
  }
  const areas=[
    [-17.6,-22,17.6,21.4],[-14,-40,8.5,-22],[-14,-63,8.5,-40],[-17.6,-104,17.6,-63],
    [18,-104,54,-63],[18.7,-63,54,-22],[18.7,-22,54,21.4],
  ];
  for(const [i,a] of areas.entries()){
    ctx.fillStyle=i>goal.stage?'#202824':i===goal.stage?'#6c5b3a':'#3e544b';
    rect(...a);
  }
  ctx.fillStyle=goal.stage>=5?'#3e544b':'#202824';rect(8.5,-31.43,18.7,-28.57);
  ctx.fillStyle=dark;
  for(const o of sim.world.obstacles){
    if(o.maxY===0)continue;
    rect(o.minX,o.minZ,o.maxX,o.maxZ);
  }
  for(const o of sim.world.shutters){
    ctx.fillStyle=o.unlock>goal.stage?'#da7658':mint;
    const dx=o.side?.37:o.width/2,dz=o.side?o.width/2:.37;
    rect(o.x-dx,o.z-dz,o.x+dx,o.z+dz);
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(const [i,[x,z,x2,z2]] of areas.entries()){
    ctx.fillStyle=i>goal.stage?'#7f8a7b':i===goal.stage?amber:paper;
    ctx.font='bold 17px monospace';
    const label=number(i+1)+' '+sectors[i].toUpperCase();
    ctx.fillText(label,X((z+z2)/2),x>0?19:H-19,X(z2)-X(z)-7);
  }
  ctx.fillStyle=paper;ctx.font='bold 15px monospace';
  ctx.fillText('◀ N',38,282);
  for(const station of sim.world.stations){
    if(!['ammo','health','upgrade','power'].includes(station.type))continue;
    const x=X(station.z),y=Y(station.x);
    ctx.fillStyle='#111a18';ctx.fillRect(x-10,y-10,20,20);
    ctx.fillStyle=paper;
    ctx.fillText({ammo:'A',health:'+',upgrade:'U',power:'P'}[station.type],x,y+1);
  }
  const path=guide.path(sim,goal.id,true);
  if(path){
    ctx.beginPath();ctx.moveTo(X(p.z),Y(p.x));
    for(const point of path.points.slice(1))ctx.lineTo(X(point.z),Y(point.x));
    ctx.setLineDash([7,4]);ctx.strokeStyle=amber;ctx.lineWidth=3;ctx.stroke();ctx.setLineDash([]);
    const target=path.points.at(-1);
    ctx.strokeStyle=amber;ctx.beginPath();ctx.arc(X(target.z),Y(target.x),11,0,Math.PI*2);ctx.stroke();
  }
  ctx.save();ctx.translate(X(p.z),Y(p.x));ctx.rotate(Math.PI-p.yaw);
  ctx.beginPath();ctx.moveTo(16,0);ctx.lineTo(-10,-9);ctx.lineTo(-6,0);ctx.lineTo(-10,9);
  ctx.closePath();ctx.fillStyle=mint;ctx.strokeStyle=dark;ctx.lineWidth=2;ctx.stroke();ctx.fill();ctx.restore();
  text(byId('survey-order'),goal.title+(path?' · '+Math.ceil(path.metres)+' m':''));
  text(byId('survey-stage'),number(Math.min(goal.stage+1,7))+' / 07');
}
