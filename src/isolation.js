// The relief ward. Its operating lamp still points at an empty table.
import * as THREE from '../vendor/three.module.js';
import { curtain,conduit } from './rigging.js';
import { operations } from './signal-route.js';
import { cabinet } from './district-layout.js';
import { plate,clockwork,sheet,disc,rim } from './receiving-hall.js';

function linen(w,x,z,occupied,phase){
  const pos=[],uv=[],index=[],n=24;
  for(let j=0;j<=12;j++){
    const v=j/12*2-1;
    for(let i=0;i<=n;i++){
      const u=i/n*2-1;
      const crease=Math.cos(31*u+phase+4*v)*.015+.017*Math.cos(15*u-8*v);
      const edge=Math.abs(v)**8;
      const form=.24*Math.exp(-6*(u+.24)**2-3*v*v)+
        .16*Math.exp(-48*(u+.68)**2-5*v*v)+.1*Math.exp(-7*(u-.45)**2-4*v*v);
      const drop=edge*(.25+.12*Math.sin(6*u+phase))+.16*Math.abs(u)**14;
      pos.push(u*1.14,.95+(occupied?form:0)+crease-drop,v*.55+edge*crease);
      uv.push(i/n,j/12);
      if(i&&j){const a=j*(n+1)+i;index.push(a-n-2,a-1,a,a-n-2,a,a-n-1);}
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);g.computeVertexNormals();
  w._mesh(g,w.receiving.cloth,x,0,z);
}

function cot(w,x,z,i){
  const a=w.receiving,m=w.mat;
  w._coverBox(x,.81,z,2.24,.18,1.0,m.bone,.59);
  for(const dx of [-1.13,1.13]){
    const height=dx<0?1.41:1.12;
    conduit(w,[[x+dx,.15,z-.51],[x+dx,height-.12,z-.51],[x+dx,height,z-.39],
      [x+dx,height,z+.39],[x+dx,height-.12,z+.51],[x+dx,.15,z+.51]],.037,a.worn,22);
    for(const end of [-.50,.50]){
      const wheel=rim(w,x+dx,.146,z+end,.10,.033,a.seal,12);
      wheel.rotation.y=i*.81;
      w._box(x,.7,z+end,2.33,.076,.072,a.enamel);
    }
    for(let j=-2;j<=2;j++)w._pipe([x+dx,.67,z+j*.155],[x+dx,height,z+j*.155],.019,a.iron);
    w._box(x+dx,.66,z,.07,.09,1.1,a.oxide);
  }
  w._pipe([x-1.08,.2,z-.41],[x+1.08,.66,z+.41],.043,a.enamel);
  w._pipe([x+1.08,.2,z-.41],[x-1.08,.66,z+.41],.043,a.enamel);
  linen(w,x,z,i%3!==0,i);
  if(i%3===0){
    const pillow=w._mesh(new THREE.SphereGeometry(1,14,10),m.bone,x-.79,.98,z);
    pillow.scale.set(.276,.101,.357);
    pillow.rotation.y=.32;
  }
  w._box(x+.8,.746,z+.59,.26,.36,.025,a.timber);
  plate(w,x+.8,.745,z+.614,.224,.30,'schedule');
  if(i%2){
    const px=x-1.04,pz=z+.44;
    w._pipe([px,.42,pz],[px,2.46,pz],.022,a.worn);
    w._pipe([px-.17,2.46,pz],[px+.17,2.46,pz],.024,a.worn);
    w._mesh(new THREE.CylinderGeometry(.074,.067,.25,12),m.porcelain,px+.135,2.24,pz);
    disc(w,px+.135,2.24,pz+.07,.035,.017,m.red,10);
    conduit(w,[[px+.135,2.17,pz],[px+.23,1.53,pz+.07],[px+.45,1.18,pz+.22],
      [x-.36,.72,z+.64],[x-.12,1.02,z+.21]],.009,a.cable);
  }
}

function theatre(w){
  const a=w.receiving,m=w.mat,x=36,z=-80.7;
  w._box(x,.17,z,1.92,.22,.94,a.cast);
  for(let i=0;i<4;i++)w._box(x,.35+i*.14,z,.79,.064,.72,a.worn);
  for(const dx of [-.86,.86])for(const dz of [-.41,.41])rim(w,x+dx,.14,z+dz,.102,.034,a.seal,12);
  w._box(x,.98,z,2.51,.12,1.08,m.porcelain);
  w._box(x,1.06,z,2.28,.09,.92,a.seal);
  w._box(x,1.116,z,.38,.02,.95,a.oxide);
  for(const end of [-1,1]){
    w._pipe([x+end,.6,z-.53],[x+end,1.09,z-.53],.032,a.worn);
    w._pipe([x-1.17,.89,z+end*.55],[x+1.17,.89,z+end*.55],.035,a.brass);
  }
  // Counterbalanced overhead surgical reflector, tilted toward the main aisle.
  const pivot=[36,4.33,-80.7];
  w._pipe([34.4,6.67,-80.7],[34.4,4.8,-80.7],.115,a.enamel);
  w._pipe([34.4,4.8,-80.7],[36,4.8,-80.7],.104,a.iron);
  w._pipe([36,4.8,-80.7],pivot,.085,a.iron);
  conduit(w,[[34.2,6.68,z],[34,4.7,z],[35,4.37,z],[36,4.61,z],[36,4.27,z]],.048,a.cable);
  const tilt=-.42;
  const bowl=w._mesh(new THREE.CylinderGeometry(.38,1.03,.61,32),a.enamel,...pivot);
  bowl.rotation.x=tilt;
  const spot=(x,y,z)=>[36+x,4.33+y*Math.cos(tilt)-z*Math.sin(tilt),-80.7+y*Math.sin(tilt)+z*Math.cos(tilt)];
  for(const radius of [1.05,.35]){
    const lip=rim(w,...spot(0,-.322,0),radius,.046,a.worn,32);
    lip.rotation.x=Math.PI/2+tilt;
  }
  for(let k=0;k<9;k++){
    const t=k*Math.PI*2/9;
    const p=spot(.68*Math.cos(t),-.34,.68*Math.sin(t));
    const bulb=w._mesh(new THREE.SphereGeometry(.192,12,8),k===4?a.seal:m.coldGlass,...p);
    bulb.scale.y=.5;bulb.rotation.x=tilt;
  }
  // The viewing window was bricked up behind a row of theatre clocks.
  w._box(36,2.27,-93.8,5.53,1.53,.1,a.cast);
  for(let j=-1;j<=1;j++){
    clockwork(w,36+1.72*j,2.31,-93.64,.56,j===0,j*1.14);
    w._box(36+1.72*j,.87,-93.78,1.51,.73,.16,a.oxide);
    plate(w,36+1.72*j,.89,-93.68,1.29,.55,j===0?'anatomy':'schedule');
  }
  w._sign('HÖRSAAL  /  117','RECORD UNTIL THE HEART STOPS',36,3.68,-93.84,5.4,.79,0,{style:'archive'});
  w._box(36,3.68,-93.97,5.55,.88,.21,a.oxide);
}

export function buildWard(w){
  const a=w.receiving,m=w.mat;
  for(const x of [29,43]){
    for(const [z,d] of [[-96.5,6],[-83,10],[-70.5,6]]){
      for(const side of [-1,1]){
        sheet(w,x+side*.177,1.29,z,d,2.48,a.tile,side*Math.PI/2,d/2.25);
        w._box(x+side*.211,2.53,z,.053,.105,d,a.enamel);
        w._box(x+side*.221,.23,z,.083,.34,d,a.cast);
        w._box(x+side*.227,1.06,z,.093,.115,d,a.oxide);
      }
      w._box(x,3.37,z,.46,.14,d+.14,a.worn);
      for(let j=-1;j<=1;j++)w._box(x,4.22,z+j*(d/2-.11),.142,1.62,.157,a.iron);
      w._box(x,5.06,z,.17,.15,d,a.iron);
      w._box(x,4.21,z,.046,1.57,d-.14,a.seal);
      for(let j=0;j<d;j++)w._box(x,4.21,z-d/2+j+.43,.086,1.59,.05,a.iron);
    }
  }
  for(let j=0;j<6;j++){
    const x=j<3?24:48,z=[-91,-84,-76][j%3];
    cot(w,x,z,j);
    if(j!==1&&j!==5)curtain(w,x-.3,3.08,z-.82,3.85,2.81,0,a.cloth,j);
    for(const dx of [-1.85,1.85])w._pipe([x+dx-.3,3.11,z-.82],[x+dx-.3,6.68,z-.82],.022,a.iron);
  }
  const tag=operations.find(s=>s.id==='tag');
  const bed=cabinet(tag);
  cot(w,bed.x,bed.z,6);
  curtain(w,47.2,3.67,-98.24,5.2,3.18,0,a.cloth,54);
  for(const dx of [-2.6,2.6])w._pipe([47.2+dx,3.72,-98.24],[47.2+dx,6.7,-98.24],.019,a.cable);
  w._box(47,2.745,-97.3,2.72,.84,.092,a.oxide);
  w._stationMarker(tag,47,2.745,-97.233);
  for(const dx of [-1.1,1.1])w._pipe([47+dx,3.12,-97.31],[47+dx,6.65,-97.31],.015,a.iron);
  const band=w._mesh(new THREE.TorusGeometry(.105,.029,6,18),m.bone,47.2,.994,-96.91);
  band.rotation.x=Math.PI/2;
  const label=w._mesh(new THREE.BoxGeometry(.14,.062,.034),m.red,47.16,1,-96.808);
  band.userData.dynamic=label.userData.dynamic=true;
  band.castShadow=label.castShadow=false;
  w.wristTag=[band,label];
  const file=w._mesh(new THREE.BoxGeometry(.55,.016,.4),a.timber,46.84,.974,-97.32);
  file.rotation.y=.19;
  plate(w,46.91,1.22,-97.65,.364,.45,'photograph');
  w._box(46.91,1.22,-97.681,.39,.48,.051,a.timber);
  w.callLamp=new THREE.MeshBasicMaterial({color:0xff2710,toneMapped:false});
  w.wardTubes=[m.lamp.clone(),m.coldGlass.clone()];
  for(let i=0;i<6;i++){
    const z=-66.7-6.71*i;
    w._box(36,6.24,z,36,.42,.32,a.oxide);
    w._box(36,5.98,z,36,.081,.58,a.iron);
    for(const x of [21,31,41,51]){
      w._box(x,4.83,z,2.33,.17,.47,a.enamel);
      for(const s of [-1,1]){
        w._pipe([x+s*.93,4.89,z],[x+s*.93,6,z],.018,a.iron);
        w._pipe([x-1.09,4.715,z+s*.114],[x+1.09,4.715,z+s*.114],.044,
          (x+i)%4===0?a.seal:w.wardTubes[i%2]);
      }
    }
  }
  for(const x of [20.3,20.7,44.6,45.2])w._pipe([x,5.56,-103.9],[x,5.56,-63],.136,a.oxide);
  for(const z of [-98,-85,-72]){
    w._box(53.87,3.23,z,.18,3.15,6.85,a.cast);
    w._box(53.75,3.23,z,.08,2.83,6.58,m.coldGlass,.51);
    for(let j=-5;j<=5;j++)w._box(53.63,3.23,z+j*.61,.16,2.98,.057,a.iron);
    for(const h of [2.67,3.73])w._box(53.63,h,z,.146,.077,6.67,a.iron);
    w._box(53.63,1.76,z,.49,.156,6.76,a.oxide);
  }
  for(const s of [-1,1]){
    w._box(36+s*3.5,2.56,-74.2,3.87,.44,.38,a.cast);
    w._sign(s<0?'NIGHT OFFICE':'ISOLATION 117',s<0?'RING ONCE':'RED LAMP',36+s*3.5,2.54,-74.417,3.5,.39,Math.PI,{style:'archive'});
  }
  // Torn call lead from the bedside crosses the sterile threshold.
  conduit(w,[[48.11,1,-97.35],[48.26,.76,-97.1],[48.43,.12,-96.8],[48,.064,-95.9],
    [46.8,.061,-95.09],[45.2,.06,-95.4],[44.7,.061,-94.5],[44.4,.065,-93.6]],.025,a.cable,25);
  theatre(w);
  const lamp=w._mesh(new THREE.SphereGeometry(.21,14,10),m.red,47,3.41,-97.23);
  lamp.userData.dynamic=true;lamp.castShadow=false;w.bedLight=lamp;
  w._pipe([47,3.48,-97.23],[47,6.64,-97.23],.035,a.iron);
  for(const z of [-86.37,-68.2]){
    w._box(18.11,3.99,z,.21,.82,3.48,a.cast);
    w._sign('HÖRARCHIV IV','RETURN  /  PLAYBACK',18.23,4,z,3.26,.65,Math.PI/2,{style:'archive'});
  }
}
