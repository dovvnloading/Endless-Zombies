import * as THREE from '../vendor/three.module.js';
import { fabric } from './passage-details.js';
import { conduit } from './rigging.js';
import { rim, disc } from './receiving-hall.js';
import { assembly, Imprints, footTrail } from './passage-art.js';
import { passageTime, swell, disturbances } from './passage-cues.js';

const tau=2*Math.PI;

// Pressed work coats, still buttoned. Each sleeve is a hanging, open tube
// with its own weight and elbow. The back panel continues round the hem.
function oilskin(w,x,z,k,finish){
  const a=w.receiving;
  const len=1.18+.091*Math.sin(3*k),yaw=.41*Math.sin(k*6.8)+.14;
  const part=assembly(w,x,4.07,z,()=>{
    const fold=(u,t)=>.021*Math.sin(7*u+1.5*t+k)+.011*Math.cos(11*u-3*t)+.006*Math.sin(40*t+u);
    const coat=fabric(37,21,(s,t)=>{
      const u=s*tau,f=fold(u,t);
      const shoulder=.13+.13*Math.min(1,t*11)-.057*Math.sin(t*Math.PI)+.043*t;
      const bottom=.039*Math.cos(5*u+k)+.034*Math.sin(8*u);
      return [Math.sin(u)*(shoulder+f)+.063*t*t,-.12-t*(len+bottom*t**5)-.074*Math.abs(Math.sin(u))*(1-t),
        Math.cos(u)*(.099+.051*t+.67*f)+.028*Math.sin(8*t+k),s*1.56,1-t*1.4,
        .69+f*7+.16*Math.cos(7*u+k)];
    });
    w._mesh(coat,finish,0,0,0);
    for(const side of [-1,1]){
      const sleeve=fabric(14,16,(s,t)=>{
        const u=s*tau,r=.089-.032*t+.014*Math.cos(34*t+.86*Math.cos(u))+.006*Math.cos(6*u+2*t);
        return [side*(.201+.094*Math.sin(t*2.18)) +Math.sin(u)*r,
          -.226-t*.677+.04*Math.cos(u),Math.cos(u)*r+.12*t*t-.072*t+.035*Math.cos(k+t*3),s*.58,1-t,.81-.14*Math.sin(28*t)];
      });
      w._mesh(sleeve,finish,0,0,0);
      const collar=fabric(6,5,(s,t)=>[side*(.13*s+.015+.087*t),-.078-.095*s-.232*t,
        .087+.046*Math.sin(s*3)+.026*t,s*.23,t*.21,1]);
      w._mesh(collar,finish,0,0,0);
      w._pipe([0,-.071,0],[side*.26,-.217,0],.022,a.timber);
    }
    const neck=w._mesh(new THREE.CylinderGeometry(.116,.139,.089,16,1,true),finish,0,-.112,0);
    neck.scale.z=.73;
    conduit(w,[[0,-.12,0],[.01,0,0],[-.032,.078,0],[0,.154,0],[.084,.179,0],[.12,.112,0]],.009,a.iron,12,5);
    for(let i=0;i<5;i++)disc(w,.02,-.365-.131*i,.128,.013,.013,a.iron,7);
    const bib=w._mesh(new THREE.BoxGeometry(.105,.058,.009),a.dial,.116,-.356,.114);
    bib.rotation.y=.38;
  });
  part.rotation.y=yaw;
  return {part,yaw};
}

function receiving(w){
  const a=w.receiving,z=-6.42;
  const wear=a.cloth.clone();
  wear.vertexColors=true;
  wear.color.setHex(0xabb6ad);
  // A narrow chain conveyor under the existing crane runway.
  // Stringer joins the two longitudinal crane runways across the open roof.
  w._box(0,6.21,z,21.22,.22,.22,a.cast);
  for(const x of [-10.12,-7.26,-3.34,0]){
    const foot=6.17;
    for(const side of [-1,1])w._pipe([x,4.67,z+side*.09],[x-.55,foot,z+side*.086],.021,a.iron);
    w._box(x,4.51,z,.26,.48,.29,a.oxide);
  }
  for(const h of [4.32,4.57])w._box(-5.18,h,z,10.73,.052,.29,a.iron);
  w._box(-5.18,4.44,z,10.72,.224,.073,a.oxide);
  w._pipe([-10.5,4.18,z],[.06,4.18,z],.035,a.worn);
  const hangers=[];
  for(let i=0;i<11;i++){
    const x=-9.92+i*.918;
    w._box(x,4.27,z,.12,.21,.15,a.cast);
    disc(w,x,4.426,z+.125,.079,.114,a.worn,10);
    if([0,2,3,5,8,9].includes(i)){
      hangers.push(oilskin(w,x,z,i,wear));
    }else{
      conduit(w,[[x,4.18,z],[x,3.98,z],[x+.26,3.84,z],[x,3.84,z],[x-.26,3.84,z],[x,3.98,z]],.013,a.worn,14);
      if(i===6)conduit(w,[[x,3.86,z],[x+.026,3.21,z],[x+.113,2.57,z],[x+.101,2.42,z],[x+.018,2.55,z]],.018,a.oxide,12);
    }
  }
  w.passageUpdates.push((route,reduced,x,z)=>{
    const t=passageTime(route,'trolley',reduced);
    for(let i=0;i<hangers.length;i++){
      const {part,yaw}=hangers[i];
      part.visible=x<17.7&&z>-31;
      const age=t-.13*i;
      const amount=age>0?swell(age,0,.26,1.29,4.45)*Math.exp(-age*.36):0;
      part.rotation.x=amount*.44*Math.sin(4.13*age);
      part.rotation.y=yaw+amount*.97*Math.sin(2.15*age);
    }
  });
  const dirt=new Imprints();
  footTrail(dirt,-5.88,-6.84,.048,.05,13);
  for(let j=0;j<11;j++)dirt.ground(9,-9.92+j*.918,z,.8,1.41,.18*Math.sin(j),0x241807,.78);
  for(const [x,p] of [[-7.41,-10.7],[-3.75,-6.71],[-12.21,-14.5],[-5.58,-1.7]])
    dirt.ground(4,x,p,3.2,2.7,x,0x0e1111,.94);
  dirt.build(w);
}

function relayHorns(w){
  const a=w.receiving;
  const heads=[];
  const flare=a.enamel.clone();
  flare.side=THREE.DoubleSide;
  for(const [x,z] of disturbances.find(d=>d.id==='carrier').at){
    const h=3.29;
    for(const dx of [-.39,.39]){
      w._pipe([x+dx,3.8,z],[x+dx,6.51,z],.029,a.iron);
      w._pipe([x+dx,3.93,z],[x+dx,4.36,z],.077,w.mat.porcelain);
    }
    w._box(x,3.79,z,1.12,.105,.17,a.oxide);
    w._pipe([x,h+.2,z],[x,3.78,z],.054,a.cast);
    conduit(w,[[x-.34,6.48,z],[x-.8,4.63,z+.4],[x-.65,3.95,z-.11],[x-.51,3.28,z-.38],[x,3.23,z-.41]],.023,a.cable,18);
    const bank=assembly(w,x,h,z,()=>{
      // Flared exponential bell and a rolled lip around the return cone.
      const profile=[[.122,-.33],[.12,-.048],[.138,.104],[.18,.245],[.242,.344],[.34,.431],[.445,.493],[.475,.508]];
      const bell=w._mesh(new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),28),flare,0,0,0);
      bell.rotation.x=Math.PI/2;
      rim(w,0,0,.505,.462,.029,a.worn,28);
      disc(w,0,0,-.203,.164,.36,a.cast,20);
      disc(w,0,0,.008,.152,.025,a.seal,20);
      for(let i=0;i<4;i++)rim(w,0,0,-.32+i*.073,.168,.012,a.worn,16);
      const cap=w._mesh(new THREE.CylinderGeometry(.036,.081,.27,14),a.cast,0,0,.14);
      cap.rotation.x=Math.PI/2;
      for(let i=0;i<3;i++){
        const p=i*tau/3;
        w._pipe([0,0,.261],[.405*Math.cos(p),.405*Math.sin(p),.488],.009,a.worn);
      }
    });
    const eye=w._mesh(new THREE.SphereGeometry(.082,10,7),w.mat.red,x,3.951,z+.015);
    eye.userData.dynamic=true;eye.castShadow=false;
    heads.push({bank,eye,x,z});
    for(let i=0;i<4;i++){
      const dx=(i-1.5)*.148;
      conduit(w,[[x+dx,4.48,z],[x+dx+.48,4.37,z-.67],[x+.72+dx,3.98,z-2.81],[x+dx,4.26,z-4.1],
        [x+dx,4.56,-39.91]],.026,i===2?a.oxide:a.seal,15);
    }
  }
  w.passageUpdates.push((route,reduced,x,z)=>{
    const t=passageTime(route,'carrier',reduced);
    for(const [i,o] of heads.entries()){
      o.bank.visible=z>-58&&z<-8&&x<24;
      const lead=route?.passage?.index===i;
      const age=t-(lead?0:1.31);
      const turn=swell(age,0,.59,1.97,3.17);
      const aim=Math.atan2(x-o.x,z-o.z);
      o.bank.rotation.y=.25*(1-turn)+Math.max(-1.21,Math.min(1.21,aim))*turn;
      o.bank.rotation.x=.18+turn*.34;
      o.eye.material=age>0&&age<1.1?w.mat.orange:w.mat.red;
    }
  });
}

// A soaked sleeve rises from the water. Wrists reach over the lower rail
// with individually bent fingers, the thumb opposed on the pool side.
function grippingHand(w,skin,nail,s){
  const m=w.receiving;
  const ball=(x,y,z,dx,dy,dz,mat=skin)=>{
    const p=w._mesh(new THREE.SphereGeometry(1,10,8),mat,x*s,y,z);
    p.scale.set(dx,dy,dz);return p;
  };
  const sleeve=fabric(15,13,(u,v)=>{
    const t=u*tau,r=.092+.041*v+.021*Math.sin(t+v*21)+.01*Math.sin(7*t+4*v);
    return [s*(r*Math.sin(t)+.164*v*v),-.168-v*1.18+.03*Math.sin(t*3),r*Math.cos(t)-.106-.194*v,u,.77*v];
  });
  w._mesh(sleeve,m.cloth,0,0,0);
  ball(.014,-.167,-.108,.063,.194,.066).rotation.x=.17;
  ball(0,-.02,-.069,.074,.089,.043).rotation.x=.39;
  ball(0,.038,-.036,.071,.03,.059).rotation.x=-.46;
  for(let j=0;j<4;j++){
    const x=(j-1.5)*.033,off=.014*Math.abs(j-1);
    const tip=x*1.18;
    ball(x,.052,-.016,.022,.023,.035);
    conduit(w,[[x*s,.045,-.033],[x*s,.063,.004],[tip*s,.052,.043-off*.4],
      [tip*s,.018,.059-off*.29],[(tip-.002)*s,-.025+off,.049-off*.16]],.0145-j*.0009,skin,8,7);
    ball(tip-.002,-.018+off,.049-off*.16,.014,.019,.014);
    ball(tip-.002,-.013+off,.062-off*.16,.009,.012,.002,nail).rotation.x=.25;
  }
  conduit(w,[[.053*s,-.055,-.079],[.083*s,-.007,-.042],[.094*s,-.041,.006],[.082*s,-.046,.026]],.021,skin,8);
  for(const i of [-1,0,1])conduit(w,[[.022*i*s,-.088,-.011],[i*.024*s,.005,-.015],[i*.029*s,.048,-.021]],.004,skin,5,4);
}

function sump(w){
  const a=w.receiving;
  const skin=new THREE.MeshStandardMaterial({map:a.oxide.map,color:0xbfbdb2,roughness:.44,bumpMap:a.plaster.map,bumpScale:.004});
  skin.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      'diffuseColor.rgb*=vec3(.32,.35,.34)+texture2D(map,vMapUv).rgb*.47;');
  };
  const nail=new THREE.MeshStandardMaterial({color:0x4e4937,roughness:.27});
  const hands=[];
  const marks=new Imprints();
  for(const [x,z] of disturbances.find(d=>d.id==='sump').at){
    const s=z<-52?1:-1;
    const pair=assembly(w,x,.56,z,()=>{
      for(const side of [-1,1]){
        const hand=assembly(w,.245*side,0,0,()=>grippingHand(w,skin,nail,side));
        hand.rotation.z=side*.04;
      }
    });
    if(s<0)pair.rotation.y=Math.PI;
    pair.visible=false;
    hands.push({pair,s,z});
    for(const dx of [-.24,.25])marks.ground(3,x+dx,z+s*.39,.211,.539,dx+.07,0x181b13,.95,.073);
  }
  for(const z of [-48.4,-55.6]){
    for(const side of [-1,1]){
      const az=side>0?Math.PI/2:-Math.PI/2;
      const x=side>0?-7.91:1.91;
      marks.mark(1,x,-.43,z,4.67,1.02,az,0x0d2015,.94);
    }
    for(const k of [-1,1]){
      const pz=z+k*2.316;
      for(let j=0;j<6;j++){
        const x=-7.05+1.59*j;
        marks.mark(0,x,-.39,pz,1.67,.874,k>0?Math.PI:0,0x62401d,.93);
        marks.mark(1,x,-.459,pz,1.77,.924,k>0?Math.PI:0,0x0c1812,.86);
      }
    }
  }
  for(const [x,z,rot] of [[-8.48,-50,.03],[2.53,-48.1,-.1],[.116,-58.4,1.56],[-7.1,-45.47,1.61]]){
    marks.ground(10,x,z,.77,2.36,rot,0x171a12,.78);
  }
  marks.build(w);
  w.passageUpdates.push((route,reduced)=>{
    const t=passageTime(route,'sump',reduced);
    for(let i=0;i<hands.length;i++){
      const {pair,s,z}=hands[i];
      const active=t>=0&&t<2.95&&route.passage.index===i;
      pair.visible=active;
      if(!active)continue;
      // Clear the rail on both the upward reach and the release.
      const grip=swell(t,.45,.73,1.92,2.19);
      pair.position.y=.56-1.67*(1-swell(t,0,.48,2.16,2.94))+.093*swell(t,.22,.43,.49,.74)
        +.103*swell(t,1.9,2.06,2.22,2.49);
      pair.position.z=z-s*.211*(1-grip);
      pair.children[1].rotation.z=.04+.051*grip*Math.sin(21*t);
    }
  });
}

export function buildWestPassages(w){
  receiving(w);relayHorns(w);sump(w);
}
