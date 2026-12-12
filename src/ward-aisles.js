import * as THREE from '../vendor/three.module.js';
import { conduit } from './rigging.js';
import { plate, sheet, strut } from './receiving-hall.js';
import { Imprints, distressedEdge, footTrail } from './passage-art.js';

// Tie both rows of beds into one old vacuum line. The dial and cloth cord
// sit at the patient end of each line. Pipework is clipped to the partitions.
function bedhead(w,x,z,dir,n){
  const a=w.receiving;
  const at=(u,h,d)=>[x+dir*d,h,z-u*dir];
  const angle=dir*Math.PI/2;
  for(const [u,r] of [[-.35,.02],[-.28,.031]]){
    w._pipe(at(u,1.45,.245),at(u,3.33,.245),r,u<-.3?a.brass:a.oxide);
    for(const h of [1.55,2.27,2.97])w._pipe(at(u,h,.246),at(u,h+.055,.246),.046,a.cast);
  }
  w._box(...at(0,1.63,.224),.13,.57,.94,a.enamel);
  const clock=w._mesh(new THREE.CylinderGeometry(.175,.18,.07,18),a.iron,...at(-.19,1.63,.308));
  clock.rotation.z=Math.PI/2;
  const dial=w._mesh(new THREE.CircleGeometry(.15,22),a.dial,...at(-.19,1.63,.348));
  dial.rotation.y=angle;
  for(let i=0;i<11;i++){
    const t=2.49+i*.437;
    const p=r=>at(-.19+Math.sin(t)*r,1.63+Math.cos(t)*r,.349);
    strut(w,p(.104),p(.142),.009,.009,a.seal);
  }
  strut(w,at(-.19,1.63,.353),at(-.09,1.68,.353),.013,.016,a.oxide);
  plate(w,...at(.214,1.65,.294),.354,.417,'schedule',angle);
  conduit(w,[at(-.18,1.39,.287),at(-.313,.943,.366),at(-.12,.61,.45),
    at(.17,.776,.411),at(.24,1.34,.298)],.014,a.cable,19);
  if(n%2===1){
    w._box(...at(.89,1.73,.22),.066,.631,.46,a.timber);
    plate(w,...at(.89,1.73,.26),.399,.56,'photograph',angle);
  }
}

export function wardAisles(w){
  const a=w.receiving,signs=new Imprints();
  for(const [x,side] of [[29,-1],[43,1]]){
    for(const [n,[z,l]] of [[-96.5,6],[-83,10],[-70.5,6]].entries()){
      for(const dir of [-1,1]){
        distressedEdge(signs,x+dir*.183,z,l-.37,dir*Math.PI/2,2.45);
        for(const y of [2.68,2.87])w._pipe([x+dir*.235,y,z-l*.5],[x+dir*.235,y,z+l*.5],.045,a.oxide);
        for(const s of [-1,1]){
          const p=z+s*(l*.5-.15);
          w._pipe([x+dir*.235,2.556,p],[x+dir*.235,3.36,p],.049,a.iron);
          signs.ground(4,x+dir*.723,p,1.64,1.37,z,0x0b0e0d,.78,.043);
        }
      }
      bedhead(w,x,z+.42,side,n);
      // Someone has tried to steady themselves against the tiles.
      const facing=side*Math.PI/2;
      for(const j of [0,1]){
        signs.mark(j?3:14,x+side*.186,1.51+.188*Math.sin(z+j*5),z-1.43+j*.368,
          .199,j?.58:.253,facing,0x3b281d,j?.9:.7);
      }
      signs.ground(10,x+side*.49,z,.77,l+.23,0,0x21221b,.52,.043);
    }
  }
  for(const [x,z] of [[24,-91],[24,-84],[24,-76],[48,-91],[48,-84],[48,-76],[47,-97.22]]){
    // Twin, curved tracks run to the castors. Preserve a clean path at
    // the occupied side of each bed.
    for(const side of [-1,1]){
      signs.ground(10,x+side*1.109,z+.98,.116,2.71,0,0x151616,.87,.043);
      signs.ground(9,x+side*1.109,z+.516,.39,.33,0,0x171612,.89,.044);
      signs.ground(9,x+side*1.109,z-.507,.39,.33,0,0x171612,.82,.044);
    }
  }
  for(const x of [21,31,41,51]){
    for(let i=0;i<5;i++){
      const z=-66.7-6.71*i;
      conduit(w,[[x-.95,5.02,z],[x-.98,4.56,z-2.21],[x-1.14,4.47,z-4.03],[x-.97,5.13,z-6.71]],.021,a.cable,12,5);
    }
  }
  // Return wall. Glazed splashbacks below the sealed observation grilles.
  for(const [l,r] of [[18.19,22.95],[27.04,45.96],[50.05,53.84]]){
    const x=(l+r)/2;
    sheet(w,x,1.32,-63.274,r-l,2.56,a.tile,Math.PI,(r-l)*.45);
    for(const y of [.17,1.07,2.59])w._box(x,y,-63.313,r-l,.131,.104,a.oxide);
    distressedEdge(signs,x,-63.286,r-l,Math.PI,2.58);
  }
  for(const x of [31,36,41]){
    w._box(x,3.82,-63.33,3.96,1.91,.113,a.iron);
    w._box(x,3.82,-63.395,3.66,1.67,.044,a.seal);
    for(let j=0;j<10;j++)w._box(x,3.068+.168*j,-63.449,3.64,.099,.126,a.enamel,.62);
    for(const dx of [-1.68,1.68])w._box(x+dx,3.82,-63.523,.063,1.91,.077,a.iron);
  }
  footTrail(signs,27.7,-87.9,.044,-.084,17);
  footTrail(signs,46.12,-94.61,.044,-.14,9);
  signs.build(w);
}
