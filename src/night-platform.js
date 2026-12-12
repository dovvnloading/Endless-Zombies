import * as THREE from '../vendor/three.module.js';
import { coaches, luggage } from './district-layout.js';
import { clockwork, strut, plate } from './receiving-hall.js';
import { conduit } from './rigging.js';
import { shadowGlass } from './plant-effects.js';

// A shallow barrel profile, continuous along the length of the car.
function roof(w,x,z){
  const p=[],uv=[],idx=[];
  for(let i=0;i<=16;i++){
    const angle=(i/16-.5)*Math.PI;
    for(const s of [-1,1]){
      p.push(1.59*Math.sin(angle),.58*Math.cos(angle),6.25*s);uv.push(i/16,s*2);
    }
    const j=i*2;
    if(i)idx.push(j-2,j-1,j,j-1,j+1,j);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(idx);geometry.computeVertexNormals();
  w._mesh(geometry,w.receiving.oxide,x,3.22,z);
}

function coach(w,x,z,lit,passing=false){
  const a=w.receiving,m=w.mat;
  const frame=lit?a.enamel:a.oxide;
  roof(w,x,z);
  w._box(x,1.35,z,2.98,1.24,12.26,frame);
  w._box(x,2.4,z,2.71,1.26,12.12,a.seal);
  w._box(x,3.0,z,3.03,.48,12.27,frame);
  if(!passing){
    w._boxSurface(x,2.02,z,3.02,2.65,12.32,0,'steel');
    w._boxSurface(x,3.55,z,2.56,.5,12.34,0,'steel');
  }
  for(const s of [-1,1]){
    const px=x+s*1.5;
    for(const dz of [-4.53,-3.09,3.09,4.53]){
      const wheel=w._mesh(new THREE.CylinderGeometry(.39,.39,.14,18),a.cast,x+s*.97,.46,z+dz);
      wheel.rotation.z=Math.PI/2;
      const flange=w._mesh(new THREE.TorusGeometry(.27,.038,5,14),a.iron,x+s*1.05,.46,z+dz);
      flange.rotation.y=Math.PI/2;
      w._box(x+s*1.17,.51,z+dz,.22,.23,.31,a.oxide);
      if(!passing)w._boxSurface(x+s*1.03,.48,z+dz,.4,.8,.71,0,'steel');
    }
    for(const dz of [-3.81,3.81]){
      w._box(x+s*1.08,.64,z+dz,.21,.19,2.94,a.cast);
      for(let j=0;j<4;j++)w._box(x+s*1.179,.44+j*.058,z+dz,.096,.041,1.2-j*.12,a.oxide);
    }
    for(let j=0;j<8;j++){
      const pz=z+(j-3.5)*1.32;
      const luminous=lit&&j%3!==1;
      w._box(px,2.35,pz,.087,.85,1.12,a.iron);
      if(luminous){
        const pane=w._mesh(new THREE.PlaneGeometry(1.02,.72),w.coachPane,px+s*.052,2.35,pz);
        pane.rotation.y=s*Math.PI/2;pane.castShadow=false;
      }else w._box(px+s*.053,2.35,pz,.04,.72,1.02,a.seal,.71);
      w._box(px+s*.085,2.52,pz,.055,.05,1.04,a.cast);
      w._box(px+s*.032,2.38,pz+.65,.089,1.01,.158,frame);
      w._box(px+s*.023,1.43,pz,.055,.78,.073,a.iron);
      for(const t of [-1,1]){
        w._box(px+s*.076,2.35,pz+t*.537,.062,.84,.058,a.oxide);
        if(!passing)for(const h of [1.16,1.79,2.88])w._box(px+s*.064,h,pz+t*.46,.032,.034,.035,a.brass);
      }
      w._box(px+s*.072,1.972,pz,.114,.06,1.16,a.oxide);
    }
    for(const h of [.84,1.87,2.875,3.2])w._box(px,h,z,.102,.052,12.41,h===1.87?a.ochre:a.iron);
    const end=z+s*6.14;
    w._box(x,2.05,end,2.97,2.48,.104,frame);
    w._box(x,1.99,end+s*.06,1.16,2.29,.093,a.cast);
    w._box(x,2.38,end+s*.116,.81,.71,.044,a.seal);
    for(const dx of [-.27,0,.27])w._box(x+dx,2.38,end+s*.145,.217,.64,.02,lit?m.lamp:a.iron,.22);
    for(const h of [.73,1.05,2.88])w._box(x,h,end+s*.12,2.86,.074,.12,a.oxide);
    for(const t of [-1,1]){
      w._pipe([x+t*.96,.79,end],[x+t*.96,.79,end+s*.29],.166,a.cast);
      w._pipe([x+t*.96,.79,end+s*.29],[x+t*.96,.79,end+s*.33],.241,a.worn);
      conduit(w,[[x+t*1.32,1.93,end+s*.16],[x+t*1.21,1.34,end+s*.19],
        [x+t*.95,1.04,end+s*.191],[x+t*.49,1.26,end+s*.16]],.027,a.cable);
    }
    for(const t of [-1,1]){
      w._pipe([x+t*.71,1.32,end+s*.12],[x+t*.71,2.66,end+s*.12],.034,a.brass);
      w._pipe([x+t*.92,1.68,end],[x+t*.92,1.68,end+s*.14],.124,a.cast);
      w._pipe([x+t*.92,1.68,end+s*.14],[x+t*.92,1.68,end+s*.17],.084,lit?m.orange:m.red);
    }
  }
  if(!passing){
    w._sign(lit?'NACHTZUG  117':'SPERRWAGEN','KALTVAR   /   NO RETURN',x,3.03,z+6.211,2.6,.41,0,{style:'equipment'});
    plate(w,x-1.541,1.45,z+2,.89,.61,'manifest',-Math.PI/2);
  }
}

function canopy(w){
  const a=w.receiving,m=w.mat;
  for(const z of [-61,-56,-49.5,-43,-36.5,-30,-24]){
    for(const s of [-1,1]){
      const x=36+13*s;
      strut(w,[36,10.6,z],[x,7.21,z],.25,.29,a.oxide);
      strut(w,[36,9.23,z],[x,6.37,z],.146,.22,a.iron);
      for(let j=0;j<9;j++){
        const u=j/9,t=(j+1)/9;
        const p=f=>[36+s*13*f,10.58-3.37*f,z];
        const q=f=>[36+s*13*f,9.26-2.89*f,z];
        strut(w,j%2?p(u):q(u),j%2?q(t):p(t),.093,.112,a.oxide);
      }
      strut(w,[x,7.21,z],[36+s*18,6.28,z],.31,.26,a.oxide);
    }
  }
  for(let i=0;i<13;i++){
    const x=18.8+2.86*i,h=10.67-Math.abs(36-x)*.255;
    w._box(x,h,-42.5,.18,.22,41,a.cast);
    for(let j=0;j<6;j++){
      if((i*7+j*3)%13<3)continue;
      const panel=w._mesh(new THREE.BoxGeometry(2.97,.075,6.61),i%4===0?a.cast:a.seal,x,h+.12,-25.48-j*6.78);
      panel.rotation.z=x<36?.25:-.25;
    }
  }
  for(const x of [23,36,50])for(const z of [-56,-43,-30]){
    for(const h of [.38,1.64,5.96,6.39]){
      w._box(x,h,z,.79,.112,.8,a.cast);
      if(h===1.64)w._box(x,h+.15,z,.67,.2,.67,a.ochre);
    }
    for(const s of [-1,1])strut(w,[x,4.95,z],[x+2*s,6.58,z],.14,.21,a.iron);
    const offset=x===36?1.71:1.04;
    w._pipe([x,5.09,z],[x+offset,5.09,z],.054,a.iron);
    w._pipe([x+offset,5.09,z],[x+offset,4.56,z],.041,a.cable);
    w._mesh(new THREE.ConeGeometry(.43,.36,16),a.enamel,x+offset,4.58,z);
    w._mesh(new THREE.SphereGeometry(.158,12,9),x===50?m.coldGlass:m.lamp,x+offset,4.36,z);
  }
}

export function buildPlatform(w){
  const a=w.receiving,m=w.mat;
  canopy(w);
  w.coachPane=shadowGlass(w,true);
  for(const x of [31,42,57]){
    const len=x===57?79:40;
    for(let z=-42-len/2;z<-42+len/2;z+=.83)
      w._box(x,.052,z,3.26,.043,.27,a.timber,.71+.19*Math.sin(z));
    for(const dx of [-.97,.97]){
      w._box(x+dx,.112,-42,.095,.122,len,a.iron);
      w._box(x+dx,.17,-42,.139,.041,len,a.worn);
      w._box(x+dx*2.18,.045,-42,.103,.013,len,a.ochre);
    }
  }
  for(const [x,z] of coaches)coach(w,x,z,x===31);
  for(const [x,z] of luggage){
    for(const dx of [-1.65,-.8,.8,1.65])w._box(x+dx,.53,z,.086,.91,1.35,a.iron);
    for(const dz of [-.58,.58])w._box(x,.935,z,3.41,.085,.105,a.iron);
    for(let j=-1;j<=1;j++){
      const h=.31+.17*Math.sin(x*j);
      w._box(x+j*.89,.874+h/2,z,.84,h,.63,j===1?a.oxide:a.cloth);
      for(const dx of [-.24,.24])w._box(x+j*.89+dx,.87+h/2,z,.055,h+.04,.69,a.timber);
    }
  }
  for(const z of [-53,-33]){
    const x=z===-53?39:25;
    for(const dx of [-1.8,1.8])w._pipe([x+dx,3.78,z],[x+dx,8.69,z],.034,a.cast);
    w._box(x,3.97,z,4.81,1.17,.17,a.iron);
    for(const side of [-1,1])w._sign(z===-53?'GLEIS  2':'GLEIS  1',z===-53?'LAST TRAIN   /   03.17':'POINTS  ·  WEST',x,3.97,z+side*.104,4.49,1,side<0?Math.PI:0,{style:'wayfinding'});
  }
  clockwork(w,36,4.06,-42.55,1.12,true);
  conduit(w,[[19,6,-56],[26,5.6,-55],[36,6.09,-56],[46,5.41,-56.42],[54,5.99,-56]],.051,a.cable,32);
  for(let i=0;i<48;i++){
    const z=-62+i*.83;
    w._box(54.04,1.31,z,.084,1.09,.073,a.iron);
    if(i%4===0)w._box(54.04,.62,z,.096,.78,.14,a.ochre);
  }
  w._box(54,1.84,-42.5,.16,.13,41,a.oxide);
  w._box(60,.95,-42.5,.24,6,82,m.masonry);
  w._box(57,-.19,-42,6,.35,82,a.cast);
  w._flushBatches(w.decalReceivers);
  const group=w.departure=new THREE.Group();
  const root=w.root;
  root.add(group);w.root=group;
  coach(w,57,-47,true,true);coach(w,57,-33.6,true,true);
  w._flushBatches();w._mergeStaticMeshes();
  group.traverse(o=>{o.userData.dynamic=true;o.castShadow=false;});
  w.root=root;
}
