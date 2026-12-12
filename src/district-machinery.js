import * as THREE from '../vendor/three.module.js';
import { operations } from './signal-route.js';
import { cabinet } from './district-layout.js';
import { disc, rim, plate } from './receiving-hall.js';
import { conduit } from './rigging.js';

const locks=[
  ['CARRIER II','RESTORE GENERATOR'],
  ['WATERWORKS III','TUNE TRANSMITTER'],
  ['ARCHIVE IV','PURGE BOTH LINES'],
  ['ISOLATION V','PLAY THE CYLINDER'],
  ['PLATFORM VI','TRANSFER PATIENT 117'],
  ['ARRAY VII','DISPATCH TRAIN'],
  ['FREIGHT I','BROADCAST DISTRESS CALL'],
];

// Rolling shutters are separate from the permanently merged frames.
// Their instanced ribs travel together and never cast stale baked shadows.
export function buildShutters(w){
  const root=w.root,a=w.receiving,m=w.mat;
  const frames=new Map();
  w.leaves=[];
  for(const d of w.doors){
    const {x,z,side,height:h,width:b}=d;
    const angle=side?-Math.PI/2:0;
    const at=(u,v)=>side?[x-v,z+u]:[x+u,z+v];
    function box(u,y,v,sx,sy,sz,mat,tint=1){
      const [px,pz]=at(u,v);
      w._box(px,y,pz,side?sz:sx,sy,side?sx:sz,mat,tint);
    }
    // The pressure side is always readable. Release lights live on each jamb.
    const dir=d.unlock===5&&!side||d.unlock===6?-1:1;
    const [title,rule]=locks[d.unlock-1];
    const group=w.root=new THREE.Group();
    group.name=title+' / rolling door';
    box(0,h*.5,0,b,h,.24,a.cast);
    const rows=Math.ceil(h/.24);
    for(let j=0;j<rows;j++){
      box(0,(j+.5)*h/rows,0,b-.06,h/rows-.019,.301,a.enamel,.50+.065*(j%4));
      box(0,j*h/rows+.025,0,b-.05,.032,.329,a.cast);
    }
    for(const y of [.19,h-.16])box(0,y,0,b,.12,.36,a.oxide);
    for(const u of [-1,1])for(const f of [.17,.415]){
      box(u*b*f,h/2,0,.074,h,.356,a.oxide);
      for(let j=0;j<6;j++)box(u*b*f,.34+j*(h-.68)/5,0,.034,.034,.37,a.brass);
    }
    box(0,1.65,dir*.193,2.38,.74,.05,a.cast);
    const [sx,sz]=at(0,dir*.23);
    w._sign(title,rule,sx,1.65,sz,2.32,.68,angle+(dir<0?Math.PI:0),{style:'warning'});
    w._flushBatches();
    group.traverse(o=>{o.userData.dynamic=true;o.castShadow=false;});
    w.root=root;root.add(group);
    // Frame cells stay out of the next shutter's private batch.
    const cells=w.batches;
    w.batches=frames;
    for(const s of [-1,1]){
      box(s*(b/2+.069),h/2,0,.16,h,.64,a.oxide);
      for(let j=0;j<6;j++)box(s*(b/2+.07),.46+j*.36,0,.16,.115,.66,a.ochre);
    }
    box(0,h+.04,0,b+.28,.18,.63,a.iron);
    if(d.unlock>=4){
      const [px,pz]=at(0,dir*.41);
      box(0,h+.55,dir*.34,b-.1,.75,.10,a.cast);
      w._sign(title,side&&d.unlock===5?'SERVICE TUNNEL':'KALTVAR  /  RELIEF LINE',px,h+.55,pz,b-.25,.64,angle+(dir<0?Math.PI:0),{style:'wayfinding'});
    }
    w.batches=cells;
    const [lx,lz]=at(0,dir*.57);
    const light=w._mesh(new THREE.BoxGeometry(b*.43,.06,.085),m.orange,lx,h-.10,lz);
    light.rotation.y=angle;light.castShadow=false;light.userData.dynamic=true;
    w.leaves.push({d,group,light,travel:0});
  }
  w.batches=frames;
  w._flushBatches();
}

function control(w,s){
  const a=w.receiving,m=w.mat,{x,z}=cabinet(s);
  const yaw=s.face||0,c=Math.cos(yaw),sn=Math.sin(yaw);
  const at=(u,y,v)=>[x+c*u+sn*v,y,z-sn*u+c*v];
  const box=(u,y,v,b,h,d,mat)=>w._box(...at(u,y,v),b,h,d,mat,1,yaw);
  const discAt=(u,y,v,r,d,mat)=>{
    const mesh=disc(w,...at(u,y,v),r,d,mat,16);
    mesh.rotation.order='YXZ';mesh.rotation.y=yaw;return mesh;
  };
  for(const t of [-1,1]){
    box(t*.807,1.12,0,.085,2.23,.68,a.oxide);
    box(t*.84,2.31,0,.069,.72,.06,a.brass);
  }
  box(0,2.54,0,2.68,.81,.12,a.cast);
  w._stationMarker(s,...at(0,2.54,.077),yaw);
  box(0,1.28,0,1.78,.075,.81,a.worn);
  box(0,1.69,-.15,1.65,.79,.29,a.enamel);
  box(0,.69,.38,1.50,.93,.043,a.oxide);
  for(let i=0;i<7;i++)box(0,.38+i*.087,.418,1.15,.038,.049,a.cast);
  w._stationIndicator(s.id,...at(0,2.102,.086),Math.abs(c)>.5?.41:.092,.073,Math.abs(c)>.5?.092:.41);
  for(let j=0;j<3;j++)discAt(.55,1.48+j*.19,.033,.052,.061,j===1?a.dial:a.brass);
  if(s.id==='feed'||s.id==='bleed'){
    discAt(0,1.52,.14,.135,.28,a.brass);
    const wheel=rim(w,...at(0,1.52,.38),.399,.041,m.red,24);
    wheel.rotation.y=yaw;
    for(let i=0;i<3;i++){
      const mesh=w._mesh(new THREE.BoxGeometry(.79,.044,.053),m.red,...at(0,1.52,.38));
      mesh.rotation.order='YXZ';mesh.rotation.y=yaw;mesh.rotation.z=i*Math.PI/3;
    }
    discAt(0,1.52,.39,.087,.16,a.worn);
    discAt(.35,1.52,.49,.039,.19,a.brass);
    for(const t of [-1,1])w._pipe(at(t*.66,.12,-.39),at(t*.66,1.81,-.39),.098,a.oxide);
  }else if(s.id==='call'){
    box(-.19,1.45,.16,.71,.27,.48,a.seal);
    for(const u of [-.54,.16])discAt(u,1.72,.19,.128,.23,a.seal);
    conduit(w,[at(-.54,1.72,.19),at(-.42,1.87,.17),at(.05,1.87,.17),at(.16,1.72,.19)],.064,a.seal);
    conduit(w,[at(-.54,1.69,.26),at(-.68,1.35,.47),at(-.62,.98,.5),at(-.44,.89,.52),at(-.36,1.39,.27)],.018,a.cable);
    rim(w,...at(-.21,1.46,.41),.132,.021,a.brass,20);
    for(let k=0;k<10;k++)discAt(-.21+.095*Math.sin(k*.63),1.46+.095*Math.cos(k*.63),.407,.019,.02,a.dial);
  }else if(s.id==='admit'){
    plate(w,...at(-.19,1.683,.025),.79,.63,'photograph',yaw);
    box(-.19,1.32,.17,.48,.02,.24,a.dial);
    box(-.14,1.34,.19,.31,.016,.036,m.red);
    box(.4,1.35,.19,.2,.09,.18,a.brass);
  }else if(s.id==='infirmary'){
    for(const [b,h] of [[.19,.61],[.61,.19]])box(0,1.69,.05,b,h,.081,m.red);
  }else{
    for(const t of [-.38,.05]){
      discAt(t,1.72,.052,.181,.099,a.brass);
      discAt(t,1.72,.112,.151,.035,a.dial);
      box(t,1.77,.14,.019,.136,.015,a.seal);
      box(t,1.37,.21,.061,.18,.093,a.iron);
      box(t,1.47,.21,.18,.063,.094,m.red);
    }
  }
}

// A short-lived pressure discharge under the grated crossing. A single
// instance buffer is reused each run and stays hidden in the dry state.
function purgeJets(w){
  const positions=[],uv=[],index=[];
  for(let i=0;i<112;i++){
    const x=(i%8+.5)*1.25-8,z=i%2?-51.15:-52.85;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      positions.push(x,i,z);uv.push(u,v);
    }
    const n=4*i;
    index.push(n,n+1,n+2,n,n+2,n+3);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3(-3,.87,-52),6.2);
  const steam=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{seconds:w.air?.time||{value:0},pressure:{value:0}},
    vertexShader:`
      uniform float seconds;
      varying vec2 st;
      varying float alpha;
      void main(){
        float k=position.y;
        float t=fract(seconds*(.71+.09*cos(k))+k*.618);
        vec3 p=vec3(position.x+sin(k)*t*.3,.12+t*1.62,position.z+sin(12.*k)*t*.46);
        st=uv*2.-1.;
        vec4 view=modelViewMatrix*vec4(p,1.);
        view.xy+=st*vec2(.11+.77*t,.26+.72*t);
        alpha=.14*(1.-t)*smoothstep(0.,.11,t)*smoothstep(.25,1.4,-view.z);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float alpha;
      uniform float pressure;
      void main(){
        float density=1.-smoothstep(.07,1.,dot(st,st));
        gl_FragColor=vec4(.39,.55,.58,density*alpha*pressure);
      }`
  });
  const jet=w._mesh(g,steam,0,0,0);
  jet.userData.dynamic=true;jet.castShadow=jet.receiveShadow=jet.visible=false;
  w.purgeJets=jet;
}
export function plantControls(w){
  purgeJets(w);
  for(const s of operations)if(s.id!=='tag')control(w,s);
  const a=w.receiving,m=w.mat;
  // Swaged sockets and curved wall returns on the old service handrails.
  for(let x=9.5;x<18.2;x+=1.85){
    for(const side of [-1,1]){
      w._box(x,1.54,-30+side*1.39,.12,3.08,.086,a.oxide);
      const rail=-30+side*1.26;
      w._pipe([x,1.19,rail],[x,1.19,rail+side*.135],.026,a.cast);
      w._pipe([x-.036,1.19,rail],[x+.036,1.19,rail],.044,a.oxide);
    }
    w._box(x,3.09,-30,.15,.14,2.84,a.iron);
  }
  for(const z of [-30.96,-30.76,-29.12])w._pipe([8.6,2.87,z],[18.8,2.87,z],.079,a.oxide);
  for(const side of [-1,1]){
    const z=-30+side*1.26;
    w._pipe([9.08,1.19,z],[18.18,1.19,z],.033,a.brass);
    for(const [x,s] of [[9.08,-1],[18.18,1]]){
      conduit(w,[[x,1.19,z],[x+.072*s,1.19,z+side*.021],[x+.098*s,1.19,z+side*.079],
        [x+.098*s,1.19,z+side*.186]],.033,a.brass,7,8);
    }
  }
  w._sign('SENDEHALLE II','SHORTCUT  /  TRANSMITTER',18.79,3.57,-30,2.7,.59,Math.PI/2,{style:'wayfinding'});
}
