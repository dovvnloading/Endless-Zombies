import * as THREE from '../vendor/three.module.js';
import { fabric } from './passage-details.js';
import { conduit } from './rigging.js';
import { disturbances, passageTime, swell } from './passage-cues.js';
import { Imprints } from './passage-art.js';

// Model the inside of a stretch membrane under pressure. Rebuild the normals
// at both endpoints so a moving torch reveals cheekbones, knuckles and seams.
function impression(x,h){
  const bump=(a,b,u,v)=>Math.exp(-(((x-a)/u)**2+((h-b)/v)**2));
  const face=x+.049*h;
  let d=.124*bump(0,.035,.173,.229)+.067*bump(0,.123,.138,.112)
    +.134*bump(0,-.168,.112,.075)+.061*bump(0,-.095,.098,.081)
    +.074*bump(.001,.013,.025,.078)+.072*bump(.008,-.019,.038,.027)
    -.12*bump(.006,-.097,.045,.056)+.036*bump(.004,-.07,.056,.015);
  for(const side of [-1,1]){
    d+=.052*bump(side*.101,-.019,.047,.054)-.072*bump(side*.068,.04,.043,.027)
      +.041*bump(side*.062,.083,.061,.023);
    const y=side>0?-.039:.048,c=side*.357;
    d+=.12*bump(c,y,.09,.125)+.078*bump(c-.069*side,y+.006,.036,.053);
    for(let i=0;i<4;i++){
      const reach=.153-.014*(i-1.38)**2;
      const tilt=(i-1.5)*.202*side;
      const dx=face-c-(i-1.5)*.039*side-tilt*(h-y-.091);
      d+=.075*Math.exp(-((dx/.019)**2+((h-y-.115)/.075)**2))
        +.043*bump(c+(i-1.5)*.039*side+tilt*.081,y+.069+reach,.024,.032);
    }
    d+=.081*bump(side*.113,-.31,.154,.089);
  }
  return d;
}

function membrane(w,x,z,side){
  const a=w.receiving;
  const frame=x+side*.054;
  for(const u of [-1,1]){
    w._box(frame,1.62,z+.657*u,.068,1.48,.063,a.timber);
    w._box(frame,1.62+.711*u,z,.069,.054,1.35,a.timber);
    for(let j=0;j<8;j++)w._pipe([frame,1.02+j*.173,z+.662*u],[frame+side*.052,1.02+j*.173,z+.662*u],.017,a.brass);
  }
  const meshShape=(pressed)=>fabric(58,52,(s,t)=>{
    const h=(t-.5)*1.422,u=(s-.5)*1.32;
    const fade=Math.sin(t*Math.PI)*Math.sin(s*Math.PI);
    const thread=.006*Math.sin(47*u+5*h)+.0023*Math.cos(95*u-23*h);
    const fold=.01*Math.sin(58*Math.hypot(Math.abs(u)-.28,h))*fade;
    const rise=pressed?impression(u,h):0;
    const d=.087+thread+fade*(pressed?rise*1.26+fold:.017*Math.cos(8*u-3*h));
    const shade=(ax,az,sx,sz)=>Math.exp(-(((u-ax)/sx)**2+((h-az)/sz)**2));
    const socket=shade(-.069,.042,.047,.032)+shade(.069,.042,.047,.032)+shade(.005,-.098,.052,.066);
    const pressure=pressed?Math.max(.089,.76+1.54*rise-1.47*socket):.81;
    return [side*d,h,-u*side,s,t*1.1,pressure+thread*5];
  });
  const g=meshShape(false),face=meshShape(true);
  // Contact shadows in the folds move with the hands and face. Only the
  // fully stretched pose needs this extra occlusion, baked once per panel.
  const {normal,color}=face.attributes;
  for(let i=0;i<color.count;i++){
    const tension=Math.abs(normal.getX(i));
    const shade=color.getX(i)*(.29+.71*tension*tension)*(.83+.36*normal.getY(i));
    color.setXYZ(i,shade,shade,shade);
  }
  for(const key of ['position','normal','color'])g.morphAttributes[key]=[face.attributes[key]];
  const screen=w._mesh(g,w.membrane,x,1.62,z);
  screen.userData.dynamic=true;
  screen.castShadow=false;
  return screen;
}

export function buildArchivePassage(w){
  const a=w.receiving;
  const cloth=a.cloth.clone();
  cloth.color.setHex(0x8f8977);
  cloth.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      'diffuseColor.rgb*=.41+.32*texture2D(map,vMapUv*2.46).g;');
  };
  cloth.bumpScale=.0014;
  cloth.vertexColors=true;
  cloth.roughness=.94;
  w.membrane=cloth;
  const stains=new Imprints(),screens=[];
  for(const [x,z] of disturbances.find(d=>d.id==='breath').at){
    const side=Math.sign(x);
    screens.push(membrane(w,x,z,side));
    // A wire of paper case files sags above each listening bay.
    const run=z>-80?3.94:4.83;
    const at=t=>[x+.11*side,2.96-.29*4*t*(1-t),z+(t-.5)*run];
    conduit(w,[at(0),at(.25),at(.5),at(.75),at(1)],.008,a.cable,15,4);
    for(let i=0;i<9;i++){
      const t=(i+.62)/9.39,[cx,h,cz]=at(t);
      const shift=Math.sin(77*t+x);
      const photo=(i===4||i===7);
      const paper=fabric(6,7,(u,v)=>[side*(.024+.046*(1-v)**3+.016*Math.sin(5*u+shift)),
        (v-1)*(photo?.265:.32)+.046*shift*(u-.5),(.5-u)*side*(photo?.19:.25),u,v]);
      w._mesh(paper,photo?w.vault.intakePhoto:w.vault.paper,cx,h,cz);
      w._box(cx+side*.038,h,cz,.054,.079,.027,a.timber);
    }
    for(let j=0;j<7;j++){
      const u=x+side*(.694+.71*Math.sin(j*4.9));
      stains.ground(8,u,z+j*.59-1.56,1.24,.54,j,0x86704d,.41,.052);
    }
    // A strip peeled loose from the roll, caught at the foot of the wall.
    const strip=fabric(4,42,(u,v)=>[side*(.11+.086*u+.35*Math.sin(5*v)**2),
      .062+.97*Math.exp(-v*22)+.09*Math.exp(-((v-.44)**2)*431)+.011*Math.cos(v*56+u),
      -1.46+v*2.58+.15*Math.sin(v*9),u*.55,v*4]);
    w._mesh(strip,w.vault.paper,x,0,z);
    w._pipe([x,1.024,z-1.46],[x+.229*side,1.024,z-1.46],.032,a.brass);
  }
  stains.build(w);
  w.passageUpdates.push((route,reduced,x,z)=>{
    const t=passageTime(route,'breath',reduced);
    for(let i=0;i<screens.length;i++){
      const panel=screens[i];
      const visible=Math.abs(x-panel.position.x)<22&&Math.abs(z-panel.position.z)<24;
      panel.visible=visible;
      const push=t>0&&route.passage.index===i?swell(t,.14,1.29,2.89,3.34):0;
      panel.morphTargetInfluences[0]=push*(.93+.07*Math.sin(7*t));
    }
  });
}
