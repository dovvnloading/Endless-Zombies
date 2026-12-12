import * as THREE from '../vendor/three.module.js';
import { fabric } from './passage-details.js';
import { conduit } from './rigging.js';
import { plate, strut } from './receiving-hall.js';
import { passageTime, swell, ease, disturbances } from './passage-cues.js';

// Actual bed cross section, in metres. Stretcher mesh and the two welt
// cords are inset from the rolled edge of the sheet by several centimetres.
const top=.886,half=.436;
const tau=2*Math.PI;
const gauss=x=>Math.exp(-x*x);

export function bedLinen(w){
  const a=w.receiving;
  const linen=new THREE.MeshStandardMaterial({color:0xb9b6a3,roughness:.98,side:THREE.DoubleSide,
    map:a.cloth.map,bumpMap:a.cloth.map,bumpScale:.0033,vertexColors:true});
  // Use the fine grain as relief only. Undyed linen picks up cool/mouldy
  // discolouration from the wash, with a faded double selvedge.
  linen.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 linenUv=vMapUv;
      vec3 cotton=texture2D(map,vMapUv*vec2(1.17,1.46)).rgb;
      float wash=smoothstep(.018,.43,cotton.g);
      float weave=texture2D(map,vMapUv*2.83+.06).g;
      diffuseColor.rgb*=vec3(.52+.29*wash+.31*weave);
      diffuseColor.rgb*=mix(vec3(.63,.49,.39),vec3(1.),smoothstep(.0,.26,cotton.g+weave*.27));
      float edge=abs(linenUv.y-.5);
      float stripes=1.-smoothstep(.001,.003+fwidth(edge),min(abs(edge-.449),abs(edge-.459)));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.38,.56,.56),stripes);
      diffuseColor.rgb*=.86;
    `);
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vBumpMapUv*=vec2(4.4,3.84);
    `);
  };
  const paint=a.enamel.clone();
  paint.color.setHex(0xb4b8a5);
  paint.roughness=.48;
  // The original green paint only survives where the ivory finish chipped.
  paint.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float patina=smoothstep(.024,.112,sampledDiffuseColor.g);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.466,.372)*(.74+.45*sampledDiffuseColor.g),patina);
    `);
  };
  w.bed={linen,paint,moving:[]};
  w.passageUpdates.push((route,reduced,x,z)=>{
    const t=passageTime(route,'cot',reduced);
    for(const {mesh,index} of w.bed.moving){
      const active=t>=0&&index===route.passage.index;
      const pull=active?swell(t,.035,.82,1.69,1.94):0;
      mesh.morphTargetInfluences[0]=pull*(.965+.033*Math.cos(t*24));
    }
  });
}

// A fitted cushion with rounded sides and piping instead of a solid slab.
function mattress(w,x,z){
  const a=w.receiving;
  const geom=fabric(60,9,(s,v)=>{
    const theta=tau*s;
    const soft=t=>Math.sign(t)*Math.abs(t)**.25;
    const h=top-.078+.078*Math.sin((v-.5)*Math.PI);
    const edge=.018*Math.sin(v*Math.PI);
    return [(1.016+edge)*soft(Math.sin(theta)),h,(half-.018+edge)*soft(Math.cos(theta)),s*3,v*.38];
  });
  w._mesh(geom,a.cloth,x,0,z);
  w._boxSurface(x,top-.085,z,2.08,.17,half*2,0,'canvas');
  w._box(x,.699,z,2.184,.071,.931,a.timber);
  // Recessed support and a lip under the tucked bedding.
  for(const side of [-1,1]){
    w._box(x,.68,z+side*.469,2.24,.103,.048,a.cast);
    w._pipe([x-1.1,.73,z+side*.472],[x+1.1,.73,z+side*.472],.017,a.worn);
    for(const h of [.762,.847])
      w._pipe([x-.964,h,z+side*.429],[x+.964,h,z+side*.429],.009,a.timber);
  }
}

// Parameter along the length and distance along the bed cross section.
// Form shoulders, a tilted head under the sheet, two knees and toes. Keep
// the hem outside BOTH rails when the simulated chest lifts.
export function sheetPoint(u,v,i,lift=0){
  const x=2.106*(u-.5),side=v<.5?-1:1;
  const t=Math.abs(v*2-1);
  const occupied=i===1||i===2||i===4||i===5;
  const skirt=ease((t-.53)/.47);
  const rim=Math.max(0,Math.min(1,(t-.51)/.13))*Math.PI/2;
  const hanging=Math.max(0,(t-.64)/.36);
  const folds=Math.sin(17*x+i+side)+.53*Math.cos(31*x+4*skirt)+.24*Math.sin(49*x-t*6);
  const drop=.307+.084*Math.cos(x*4+i+side)+.105*Math.sin(x*2.5-side)+.04*folds;
  const edge=half+.073*Math.sin(rim);
  const radius=t<.51?t/.51*half:edge+(.047+.018*folds)*hanging;
  const q=radius*side;
  const z=q+.015*skirt*folds;
  const line=q+.028*Math.sin(x*5+i);
  const body=(ax,az,sx,sz)=>gauss((x-ax)/sx)*gauss((line-az)/sz);
  const slope=ease((.561-t)/.32);
  let h=top+.057;
  if(occupied){
    const k=i===2?-.082:.042;
    const crown=.177*body(-.766,k,.194,.157)+.028*body(-.771,k,.066,.039)+.037*body(-.70,k,.078,.093);
    const torso=.236*body(-.352,0,.376,.302)+.125*body(.072,0,.31,.248);
    const limbs=.129*body(.448,.107,.315,.11)+.143*body(.482,-.091,.32,.115)
      +.102*body(.819,-.106,.121,.096)+.088*body(.796,.109,.121,.094);
    const grip=.061*body(-.074,.073,.134,.106)+.092*body(-.211,-.18,.27,.072);
    const inhale=lift*(.117*body(-.357,0,.252,.295)+.035*body(-.738,k,.213,.151));
    h+=slope*(crown+torso+grip+limbs+inhale);
  }else{
    h+=slope*(.066*body(.51,-.11,.216,.42)+.024*body(.34,.11,.11,.27));
  }
  const fan=Math.cos(46*x+10*line+10*Math.hypot(x+.28,line)+i);
  const crease=.009*Math.cos(28*line-6*x)+.01*fan+.006*Math.cos(62*line+16*x);
  h+=crease*(.34+.66*Math.abs(Math.sin(x*7+i)))+.008*folds;
  h-=.068*(1-Math.cos(rim))+drop*hanging;
  const ends=ease((Math.abs(x)-1.019)/.033);
  h=h*(1-ends)+(.828-.021*Math.cos(4*line)-.112*skirt)*ends;
  h+=.014*gauss((t-.96)/.027);
  let tint=(.8+.097*folds+.06*fan)*(1-.32*skirt)*(1-.15*gauss((x+.47)/.3));
  // Sub-probe contact at the pillow welt and the turned-down blanket.
  // Only the stationary pieces shade the ticking. The tag can be taken.
  if(!occupied){
    const pillow=(1-ease((Math.abs(x+.752)-.216)/.13))*(1-ease((Math.abs(z)-.284)/.17));
    const tuck=ease((x-.22)/.18)*(1-ease((x-.94)/.13));
    tint*=1-.56*pillow-.43*tuck;
    if(i===6)tint*=1-.45*(1-ease((Math.abs(x+.16)-.21)/.16))*(1-ease((Math.abs(z+.1)-.16)/.12));
  }
  if(Math.abs(x)<1.036&&Math.abs(z)<=half)h=Math.max(h,top+.018);
  return [x+.014*Math.sin(17*line+3*x)*skirt*(1-ends),h,z,u*1.37,v,tint];
}

function sheets(w,x,z,i){
  const index=disturbances.find(d=>d.id==='cot').at.findIndex(p=>x===p[0]&&z===p[1]);
  // A supporting row above each rounded mattress end prevents the last
  // triangles from taking a shortcut through the cushion.
  const make=lift=>fabric(48,36,(u,v)=>{
    const s=u===0||u===1?u:.005+(u*48-1)*.99/46;
    return sheetPoint(s,v,i,lift);
  });
  const g=make(0);
  if(index>=0){
    const breath=make(1);
    for(const key of ['position','normal'])g.morphAttributes[key]=[breath.attributes[key]];
  }
  const mesh=w._mesh(g,w.bed.linen,x,0,z);
  if(index>=0)w.bed.moving.push({mesh,index});
  if(i===0||i===3||i===6){
    // Pinched pillow seam and depression left in the ticking.
    const pad=fabric(22,18,(u,v)=>{
      const a=2*u-1,b=2*v-1;
      const pinch=(1-a**4)*(1-b**4);
      const crease=Math.cos(34*a+b*6)*.009;
      const h=.131*pinch+.028-.059*gauss(a*1.73)*gauss(b*2.55)+crease*(1-pinch);
      return [a*(.217+.041*(1-b*b)),h,-b*(.324+.037*(1-a*a)),u,v,.96+.08*Math.cos(b*24)];
    });
    w._mesh(pad,w.bed.linen,x-.752,.952,z).rotation.y=.091*Math.cos(i);
    const tuck=fabric(21,23,(u,v)=>{
      const [dx,h,dz]=sheetPoint(.671+u*.292,v,i);
      return [dx,h+.049+.053*gauss((u-.054)/.067)+.011*Math.sin(u*31+v*16),
        dz*1.041,u,v];
    });
    w._mesh(tuck,w.receiving.cloth,x,0,z);
  }
}

function castor(w,x,z,yaw){
  const a=w.receiving;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const at=(u,h,v)=>[x+c*u+s*v,h,z+c*v-s*u];
  const axle=(h,r,half,mat)=>{
    const cyl=w._mesh(new THREE.CylinderGeometry(r,r,2*half,14),mat,...at(.043,h,0));
    cyl.rotation.order='YXZ';cyl.rotation.y=yaw;cyl.rotation.x=Math.PI/2;
  };
  const h=.137; // .038 pavement, .075 rolling radius and .024 rubber
  const tyre=w._mesh(new THREE.TorusGeometry(.075,.024,6,18),a.seal,...at(.043,h,0));
  tyre.rotation.y=yaw;
  axle(h,.066,.016,a.iron);axle(h,.019,.048,a.brass);
  for(const side of [-1,1])strut(w,at(.043,h,side*.033),at(0,.234,side*.031),.039,.015,a.worn);
  w._pipe(at(0,.218,0),at(0,.265,0),.053,a.cast);
  w._pipe(at(0,.261,0),at(0,.302,0),.042,a.brass);
}

function endFrame(w,x,z,side,i){
  const a=w.receiving,finish=w.bed.paint;
  const h=side<0?1.39:1.2;
  for(const s of [-1,1]){
    castor(w,x,z+s*.488,side*.47+s*.33+.62*i);
    w._pipe([x,.286,z+s*.488],[x,h-.124,z+s*.488],.026,finish);
    for(const y of [.345,.632,.72,h-.133]){
      w._pipe([x,y-.023,z+s*.488],[x,y+.023,z+s*.488],.039,a.cast);
      w._pipe([x,y+.012,z+s*.488],[x,y+.023,z+s*.488],.04,a.brass);
    }
  }
  // Circular elbows terminate exactly on each straight post.
  const arch=[];
  for(const s of [-1,1])for(let k=0;k<=7;k++){
    const t=(s<0?k:7-k)*Math.PI/14;
    arch.push([x,h-.124+.124*Math.sin(t),z+s*(.364+.124*Math.cos(t))]);
  }
  // Keep a smooth crown with an uninterrupted grip across the middle.
  arch.splice(8,0,[x,h+.025,z-.21],[x,h+.035,z],[x,h+.025,z+.21]);
  conduit(w,arch,.029,finish,40,10);
  for(const h0 of [.646,.746])w._pipe([x,h0,z-.49],[x,h0,z+.49],.019,a.cast);
  for(let j=-3;j<=3;j++){
    const t=z+j*.118;
    w._pipe([x,.745,t],[x,h+.031-.031*(j/3)**2,t],.012,finish);
    w._pipe([x,.741,t],[x,.806,t],.018,a.worn);
  }
  if(side<0)return;
  const clip=x+.071;
  for(const dz of [-.099,.099]){
    conduit(w,[[x-.051,h-.074,z+dz],[x-.031,h+.068,z+dz],[x+.056,h+.081,z+dz],[clip,h-.112,z+dz]],.008,a.brass,11,5);
  }
  w._box(clip,h-.167,z,.021,.283,.344,a.timber);
  plate(w,clip+.013,h-.169,z,.309,.241,'schedule',Math.PI/2);
  w._box(clip+.015,h-.047,z,.008,.031,.18,a.worn);
}

function saline(w,x,z,i){
  const a=w.receiving,px=x-1.085,pz=z+.469,dx=px+.152;
  w._pipe([px,.635,pz],[px,2.248,pz],.014,a.worn);
  for(const y of [1.17,1.53,2.01])w._pipe([px,y,pz],[px,y+.052,pz],.028,a.cast);
  conduit(w,[[px-.159,2.28,pz],[px-.133,2.231,pz],[px,2.24,pz],[px+.134,2.23,pz],[px+.173,2.282,pz]],.013,a.worn,14);
  for(const s of [-1,1])conduit(w,[[dx+s*.071,2.144,pz],[dx+s*.047,2.18,pz],[dx,2.25,pz]],.005,a.cable,5,4);
  const outline=[[.007,1.838],[.024,1.838],[.025,1.89],[.066,1.916],[.073,1.954],
    [.073,2.125],[.064,2.142],[0,2.143]].map(p=>new THREE.Vector2(...p));
  w._mesh(new THREE.LatheGeometry(outline,14),w.mat.valveGlass,dx,0,pz);
  w._pipe([dx,1.914,pz],[dx,2.036+.015*i,pz],.062,a.brass);
  w._pipe([dx,1.961,pz],[dx,2.025,pz],.073,w.mat.bone);
  w._pipe([dx,1.84,pz],[dx,1.88,pz],.027,a.seal);
  conduit(w,[[dx,1.84,pz],[dx+.036,1.512,pz+.082],[dx+.297,.963,pz+.15],[dx+.59,.798,pz+.16],
    [dx+.709,1.126,pz+.142],[dx+.776,1.203,pz-.067],[dx+.794,1.099,pz-.11]],.006,a.cable,31,5);
}

export function cot(w,x,z,i){
  const a=w.receiving;
  mattress(w,x,z);sheets(w,x,z,i);
  for(const s of [-1,1]){
    endFrame(w,x+s*1.106,z,s,i);
    const dz=s*.472;
    // Radius rods tie the axle posts to the actual stretcher rails.
    w._pipe([x-1.103,.402,z+dz],[x+1.103,.402,z+dz],.018,a.iron);
    for(const end of [-1,1]){
      w._pipe([x+end*1.104,.358,z+dz],[x+end*.71,.679,z+dz],.015,a.cast);
      w._box(x+end*.823,.678,z+s*.494,.142,.077,.026,a.oxide);
    }
  }
  if(i%2)saline(w,x,z,i);
}
