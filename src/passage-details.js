import * as THREE from '../vendor/three.module.js';
import { conduit } from './rigging.js';
import { disc } from './receiving-hall.js';

// Indexed cloth strips, in local coordinates for sector batching.
export function fabric(cols,rows,point){
  const pos=[],uv=[],idx=[],colors=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const [x,y,z,u,v,shade]=point(i/cols,j/rows);
    if(shade!==undefined)colors.push(shade,shade,shade);
    pos.push(x,y,z);
    uv.push(u,v);
    if(i&&j){
      const k=j*(cols+1)+i;
      idx.push(k-cols-2,k-cols-1,k-1,k-1,k-cols-1,k);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if(colors.length)geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  return geometry;
}

// The inner layer of felt was pulled tight over a bed of horsehair.
// Model each depression and quilt seam, avoiding a field of little boxes.
export function padding(w,x,z,side,length){
  const depth=length-.16;
  const shape=fabric(48,24,(u,v)=>{
    const a=Math.sin(Math.PI*u*8),b=Math.sin(Math.PI*v*6);
    const pinch=(1-a*a)*(1-b*b);
    const wrinkles=.003*Math.sin(94*u-51*v)*pinch;
    const tuck=Math.pow(Math.abs(a*b),.48);
    const puff=.002+.057*tuck-.016*pinch+wrinkles;
    return [side*puff,(v-.5)*2.94,(.5-u)*side*depth,u*depth*.44,v*1.35,.46+.58*tuck-.32*pinch];
  });
  // Align the stitching tacks with the dimples between the steel edging.
  w._mesh(shape,w.vault.padding,x+side*.294,1.75,z);
  const cap=new THREE.SphereGeometry(.024,7,4);
  for(let i=1;i<8;i+=2)for(let j=1;j<6;j++){
    const nail=w._mesh(cap,w.receiving.brass,x+side*.302,.28+j*.49,z+depth*(i/8-.5));
    nail.castShadow=false;
  }
  for(const y of [.263,3.245])w._box(x+side*.28,y,z,.123,.071,depth,w.receiving.oxide);
}

export function forgottenReceiver(w,x,z,side){
  const a=w.receiving;
  const p=(d,y,dz)=>[x+side*d,y,z+dz];
  // A disconnected pair of listening cups. One lead still hangs from the
  // socket while the other has dragged the headset across the concrete.
  conduit(w,[p(.12,1.73,0),p(.27,1.71,.01),p(.41,1.24,.07),p(.49,.38,.23),
    p(.67,.085,.42),p(1.13,.063,.54),p(1.77,.063,.26),p(1.53,.064,-.24),
    p(1.12,.068,.015),p(1.65,.093,.48),p(2.08,.067,.87)],.016,a.seal,37);
  w._pipe(p(.074,1.735,0),p(.24,1.735,0),.039,a.brass);
  for(const sign of [-1,1]){
    const pos=p(2.17,.142,.98+.129*sign);
    disc(w,...pos,.092,.065,a.cast,16);
    disc(w,pos[0],pos[1],pos[2]-.045*sign,.079,.038,a.seal,16);
    disc(w,pos[0],pos[1],pos[2]+.043*sign,.054,.023,a.brass,12);
    conduit(w,[p(2.17,.14,.98+.183*sign),p(2.32,.104,.98+.158*sign),
      p(2.49,.079,.98+.119*sign),p(2.548,.071,.98)],.014,a.iron,9);
  }
}

// Continuous instrument traces threaded over both rollers. Some runs
// have torn loose and fold back over themselves onto the gallery floor.
export function recorderFeed(w,z){
  const paper=w.vault.paper;
  for(let run=0;run<3;run++){
    const phase=z+run*4.71;
    const loose=run===(z===-80.3?0:z===-71.8?2:1);
    const path=[[16.45,3.99],[16.29,3.96],[16.238,3.82],[16.279,3.49],[16.311,2.85],
      [16.276,2.12],[16.34,1.51],[16.27,1.04],[16.231,.927]];
    if(!loose)path.push([16.26,.82],[16.30,.704]);
    else path.push([16.045,.828],[15.876,.518],[15.74,.153],[15.525,.066],[15.19,.092],
      [14.81,.274],[14.688,.259],[14.621,.138],[14.39,.062],[13.7,.085],[13.32,.113]);
    const spline=new THREE.CatmullRomCurve3(path.map(([x,y])=>new THREE.Vector3(x-16.4,y,0)));
    const shape=fabric(16,loose?54:26,(u,t)=>{
      const p=spline.getPoint(t),sag=Math.sin(Math.PI*t)**2;
      const fluted=Math.sin(u*12.8+phase+t*5.8)*.021+.008*Math.sin(u*31-t*17);
      const fall=loose?Math.max(0,(t-.39)/.61):0;
      const torn=(.094*Math.sin(u*35)+.28*Math.exp(-Math.abs(.68-u)*27))*fall**14;
      return [p.x+fluted*sag+torn,p.y+(.018+fluted)*fall,
        (u-.5)*1.092+fall*(.18*Math.sin(t*11)+.13),u+.23*run,1-t*(loose?3.6:1.65)];
    });
    w._mesh(shape,paper,16.4,0,z+(run-1)*1.17);
    for(const y of [.87,3.84]){
      const frame=z+(run-1)*1.17-.567;
      disc(w,16.39,y,frame,.171,.028,w.receiving.oxide,16);
    }
  }
}

// The stool is down on its side by the broken feed. The folder opens
// towards the centre of the aisle; an intake photograph has slid out.
export function transcriptionSpill(w){
  const a=w.receiving,v=w.vault;
  const x=15.21,z=-79.63;
  const wheel=(dz,r,h,mat)=>disc(w,x,.295,z+dz,r,h,mat,20);
  wheel(.04,.242,.062,a.timber);
  wheel(.079,.224,.028,v.felt);
  wheel(-.02,.112,.071,a.cast);
  wheel(-.051,.198,.017,a.oxide);
  for(const side of [-1,1])for(const rise of [-1,1]){
    const foot=[x+side*.228,.295+rise*.218,z-.678];
    w._pipe([x+side*.124,.295+rise*.124,z-.043],foot,.024,a.iron);
    w._pipe(foot,[foot[0],foot[1],z-.743],.034,a.seal);
    if(side===1)w._pipe([x+.17,.295+rise*.17,z-.32],[x-.17,.295+rise*.17,z-.32],.012,a.oxide);
  }
  function sheet(px,pz,angle,width,depth,height,mat,fold){
    const shape=fabric(8,7,(u,t)=>{
      const curl=fold*(t**4+.21*u**6)+.005*Math.cos(7*u+t);
      return [(u-.5)*width,curl,(.5-t)*depth,u,t];
    });
    const page=w._mesh(shape,mat,px,height,pz);
    page.rotation.y=angle;page.castShadow=false;
  }
  sheet(14.23,-79.19,.61,.69,.47,.052,a.cloth,.059);
  sheet(14.33,-79.28,.67,.27,.36,.067,v.chart,.047);
  sheet(14.09,-79.12,.28,.24,.34,.062,v.paper,.051);
  sheet(13.66,-78.68,-.34,.293,.37,.048,v.intakePhoto,.015);
  sheet(12.91,-78.47,-.63,.34,.26,.048,v.paper,.067);
  sheet(12.86,-77.41,.61,.203,.286,.048,v.chart,.09);
  sheet(11.72,-76.9,-.76,.18,.131,.046,v.paper,.039);
  // Ink ribbon unwinds from a small dropped reel and catches on the papers.
  for(const y of [.069,.136])
    w._mesh(new THREE.CylinderGeometry(.117,.117,.014,20),a.cast,13.72,y,-78);
  w._mesh(new THREE.CylinderGeometry(.079,.079,.072,16),a.seal,13.72,.099,-78);
  const path=new THREE.CatmullRomCurve3([[13.78,.09,-77.94],[13.81,.063,-77.79],
    [13.49,.052,-77.74],[13.229,.061,-78.01],[13.18,.107,-78.37],
    [13.124,.062,-78.72],[12.59,.05,-78.91],[12.29,.053,-78.55],
    [12.44,.047,-78.39]].map(p=>new THREE.Vector3(...p)));
  const ribbon=fabric(28,1,(u,t)=>{
    const p=path.getPoint(u);
    return [p.x-13,p.y+t*.027,p.z+78+.02*t*Math.sin(u*14),u,t];
  });
  w._mesh(ribbon,a.cloth,13,0,-78);
}

// A soaked evacuation blanket hanging over a rail, folded down both
// sides. Two separated folds leave a very different silhouette end-on.
export function blanket(w,x,y,z,length,width,phase){
  const shape=fabric(30,26,(u,t)=>{
    const a=2*t-1,h=Math.abs(a);
    const fold=.054*Math.sin(u*26+h*3.5+phase)+.024*Math.sin(u*49-h*2+phase);
    const edge=.88+.12*Math.sin(6*u+phase)+.054*Math.cos(11*u);
    const rip=.23*Math.exp(-Math.abs(u-.77)*34)+.19*Math.exp(-Math.abs(u-.23)*22);
    const side=a<0?1:.32;
    return [Math.tanh(a*19)*(.094+fold*h+.065*h*h)+.021*Math.sin(u*13),
      .067-length*h*side*(edge-rip*h**4)+fold*.39,
      (u-.5)*width+.09*h*h*Math.sin(8*u+phase),u*width*.94,t*length*1.22];
  });
  w._mesh(shape,w.receiving.cloth,x,y,z);
}

function cableGallery(w){
  const a=w.receiving;
  // Service runs crossing overhead, with chipped ceramic suspension eyes.
  for(const z of [-26.82,-33.58]){
    for(const x of [-13.77,-6.31]){
      w._box(x,3.71,z,.34,.44,.68,a.cast);
      for(let i=0;i<3;i++)
        w._pipe([x,3.5,z+.2*(i-1)],[x,3.85,z+.2*(i-1)],.079,w.mat.porcelain);
    }
    for(let i=0;i<3;i++){
      const points=[];
      for(let j=0;j<=6;j++){
        const t=j/6;
        points.push([-13.77+7.46*t,3.74-(.56+i*.179)*4*t*(1-t),z+.2*(i-1)+.11*Math.sin(t*3.14)]);
      }
      conduit(w,points,i===1?.043:.026,i===1?a.oxide:a.seal);
    }
  }
  // Cable slips off the drum rather than stopping dead at the bench.
  conduit(w,[[-7.19,1.83,-29.17],[-7.48,1.55,-29.17],[-7.79,1.10,-29.24],
    [-7.91,.417,-29.78],[-8.13,.099,-30.12],[-8.51,.076,-30.45],[-8.98,.074,-30.38],
    [-9.42,.078,-29.71],[-9.01,.074,-29.21],[-8.42,.075,-29.63],[-8.71,.128,-30.48],
    [-9.49,.074,-31.03],[-10.48,.073,-31.1],[-11.71,.075,-30.66]],.028,a.cable,44);
  for(let i=0;i<3;i++){
    const z=-30.66+.043*(i-1);
    w._pipe([-11.69,.077,-30.66],[-11.94,.059,z],.009,a.brass);
  }
  conduit(w,[[-6.43,3.71,-26.82],[-6.55,3.29,-27.54],[-6.8,2.72,-27.73],
    [-6.84,1.69,-27.63],[-6.99,1.36,-27.17],[-7.04,1.88,-26.95],[-6.67,3.63,-26.82]],.029,a.seal,20);
}

function maintenanceWalk(w){
  const a=w.receiving;
  for(let i=0;i<7;i++){
    const z=-26.1-i*1.7;
    w._box(8.405,1.69,z,.148,.51,.26,a.cast);
    for(const y of [1.51,1.89])for(const dz of [-.086,.086])
      w._pipe([8.351,y,z+dz],[8.298,y,z+dz],.027,a.worn);
    for(const y of [2.98,3.33,3.71])w._pipe([6.63,y-.046,z],[6.63,y+.046,z],.06,a.cast);
  }
  blanket(w,6.63,3.71,-28.47,1.76,1.67,3.13);
  blanket(w,6.63,3.71,-34.63,1.04,.82,.28);
  // A dead inspection lead caught over the staging. The lamp lies in
  // the aisle below, resting on its guard.
  conduit(w,[[6.62,3.4,-29.51],[6.51,3.81,-29.39],[6.38,3.65,-29.24],
    [6.27,2.52,-29.25],[6.14,1.57,-29.31],[6.09,.32,-29.45],[5.98,.08,-29.56],
    [5.58,.067,-29.72],[5.01,.067,-29.43],[5.16,.081,-28.9],[5.74,.128,-29.06],
    [5.63,.07,-29.51],[5.22,.069,-29.92],[4.73,.068,-29.81],
    [4.51,.10,-29.52]],.017,a.seal,57);
  const x=4.51,y=.145,z=-29.36;
  disc(w,x,y,z-.092,.057,.23,a.oxide,12);
  disc(w,x,y,z+.043,.091,.07,a.ochre,16);
  w._mesh(new THREE.SphereGeometry(.067,10,7),w.mat.porcelain,x,y,z+.14);
  for(const dz of [.068,.202])
    w._mesh(new THREE.TorusGeometry(.091,.009,4,16),a.iron,x,y,z+dz);
  for(let i=0;i<6;i++){
    const dx=.09*Math.cos(i*Math.PI/3),dy=.09*Math.sin(i*Math.PI/3);
    conduit(w,[[x+dx,y+dy,z+.063],[x+dx,y+dy,z+.202],[x+dx*.72,y+dy*.72,z+.247],
      [x,y,z+.264]],.008,a.worn,5,4);
  }
  for(const x of [7.07,7.17,7.24]){
    conduit(w,[[x,2.74,-26.1],[x-.058,2.39,-27.75],[x,2.64,-29.5],
      [x-.157,2.31,-31.2],[x,2.66,-32.9],[x-.11,2.49,-34.6],[x,2.71,-36.26]],
      x===7.17?.034:.024,x===7.07?a.oxide:a.seal,24);
  }
}

function brokenReturn(w){
  const a=w.receiving;
  // A torn braid at the pump feeds the spill, opposite a length of
  // soaked canvas caught against the lip of the first settling basin.
  for(const z of [-49.74,-61.13]){
    const base=new THREE.CylinderGeometry(.446,.512,.128,24);
    w._mesh(base,a.cast,7.85,.10,z);
    for(const h of [.24,.39,1.42])
      w._mesh(new THREE.CylinderGeometry(.33,.34,.074,24),a.oxide,7.85,h,z);
    for(let i=0;i<10;i++){
      const t=i*.6283;
      w._mesh(new THREE.CylinderGeometry(.035,.035,.067,6),a.worn,7.85+.403*Math.cos(t),.175,z+.403*Math.sin(t));
    }
  }
  for(const x of [7.7,7.96]){
    conduit(w,[[x,2.31,-50.5],[x,2.89,-50.49],[x,3.04,-50.85],
      [x,3.04,-59.94],[x,2.89,-60.34],[x,2.29,-60.36]],.067,a.oxide,24,9);
    for(const z of [-51.2,-53.3,-56.3,-59.04])disc(w,x,3.04,z,.109,.063,a.brass,12);
  }
  conduit(w,[[7.81,1.93,-50.63],[7.41,1.86,-50.66],[7.33,1.71,-50.67]],.079,a.oxide,7,10);
  w._pipe([7.345,1.754,-50.67],[7.294,1.663,-50.67],.10,a.brass);
  blanket(w,2,1.044,-48.37,.98,1.43,1.1);
  // Inset drainage slots set across the flow, flush with the paving.
  for(const [x,z,span] of [[5.05,-51.44,2.8],[-10.28,-57.4,2.44],[5.25,-34.23,2.29]]){
    w._box(x,.051,z,span,.011,.26,a.seal);
    for(const side of [-1,1])w._box(x,.062,z+side*.13,span,.03,.028,a.oxide);
    for(let i=0;i<span/.071;i++)
      w._box(x-span*.5+.036+i*.071,.069,z,.029,.026,.23,a.iron,.66+.13*Math.cos(i));
  }
}

export function buildPassages(w){
  cableGallery(w);
  maintenanceWalk(w);
  brokenReturn(w);
}
