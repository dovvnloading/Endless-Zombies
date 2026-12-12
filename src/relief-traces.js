import { Imprints } from './passage-art.js';
import { blanket,fabric } from './passage-details.js';
import { conduit } from './rigging.js';
import { plate } from './receiving-hall.js';

// Interrupted transfers. Wheel marks run from the night ward to the wrong
// platform, and the same loose records lie under the inspection benches.
function charts(w,x,z,count,angle){
  for(let i=0;i<count;i++){
    const paper=fabric(7,8,(u,v)=>{
      const curl=(.018+.017*Math.sin(i))*u**4+.028*v**6;
      return [(u-.5)*.227,curl+.008*Math.sin(v*6+i),(.5-v)*.32,u,v];
    });
    const mesh=w._mesh(paper,w.vault.paper,x+Math.sin(i*4.4)*.31,.058+i*.002,z+i*.25);
    mesh.rotation.y=angle+.71*i;mesh.castShadow=false;
  }
}
function grate(w,x,z,length){
  const a=w.receiving;
  w._box(x,.048,z,.36,.014,length,a.seal,.36);
  for(const s of [-1,1])w._box(x+s*.176,.058,z,.04,.027,length,a.iron);
  for(let j=0;j<length-.08;j+=.134)w._box(x,.066,z-length/2+j+.056,.34,.03,.041,a.cast);
}
function tiledWall(w,z){
  const a=w.receiving;
  const side=z<0?1:-1;
  for(let j=0;j<7;j++){
    const x=20.62+5.12*j;
    w._box(x,1.39,z+side*.076,5.06,2.71,.17,a.plaster);
    w._box(x,1.13,z+side*.176,5.06,.17,.062,a.enamel);
    w._box(x,2.74,z+side*.154,5.12,.078,.097,a.iron);
    w._box(x+2.55,2.49,z+side*.146,.18,5.04,.29,a.oxide);
    if(j%3===0){
      w._box(x,1.9,z+side*.207,1.02,1.16,.088,a.timber);
      plate(w,x,1.9,z+side*.261,.93,1.03,j===3?'anatomy':'schedule',side===1?0:Math.PI);
    }
  }
}
export function reliefTraces(w){
  const a=w.receiving;
  const film=[new Imprints(),new Imprints(),new Imprints()];
  function wet(x,z,r,s){
    const area=z<-63?0:z<-22?1:2;
    film[area].ground(9,x,z,2.44*r,2.44*r*s,.12,0x141b19,.87,.043);
  }
  tiledWall(w,-104);
  for(const [x,z,l] of [[38.5,-80.2,7.4],[26,-71.7,6],[31.6,8.09,4.53],[40.57,-8,5.1],[22,-34.39,5.9]])grate(w,x,z,l);
  charts(w,35.08,-79.82,6,.3);
  charts(w,29.9,-85.8,4,.4);
  charts(w,26.03,-64.2,8,1.6);
  charts(w,46.77,-95.5,3,2);
  charts(w,35.81,-36.16,7,.8);
  for(const side of [-1,1])for(let j=0;j<35;j++){
    const t=j/34;
    const x=25.32+side*.46+.68*Math.sin(4*t),z=-72+t*19;
    w._box(x,.044,z,.048,.007,.54,a.seal,.54+.3*Math.sin(j*31),.14*Math.cos(4*t));
  }
  for(const [x,z,r,s] of [[36,-79,1.21,.55],[37.35,-79.45,.51,.68],[23.2,-83.8,.75,1.89],
    [24.2,-84.3,.69,.42],[34.6,-50.6,1.08,.72],[33.54,-50.8,.72,1.34],[40,-9.2,2.11,.45],
    [28.5,-12.8,1.84,.51],[40.7,-8.55,.84,1.12],[46.7,3.2,1.72,.83],[29.53,6.8,1.21,1.56],
    [37.86,5.6,1.56,.71],[36.68,5.42,.62,.61],[34.1,4.86,1.17,.32]]){
    wet(x,z,r,s);
    for(let j=0;j<7;j++)wet(x+r*Math.cos(j*6.9),z+r*s*Math.sin(j*6.9),.04+j*.011,.65);
  }
  const stain=w.deposit.clone();
  stain.onBeforeCompile=w.deposit.onBeforeCompile;
  stain.roughness=.26;
  for(const layer of film)layer.build(w,stain);
  blanket(w,39.51,3.93,-3.67,2.77,1.71,.8);
  w._pipe([39.51,3.93,-4.6],[39.51,3.93,-2.64],.061,a.iron);
  blanket(w,29.4,2.92,-50.92,1.86,1.24,1.7);
  // Power feeder, inspection covers and a maintenance trail along the court.
  for(let j=0;j<6;j++){
    const z=-9.1+j*5.21;
    w._box(18.91,4.5,z,.46,9,.48,a.oxide);
    w._box(19.13,1.47,z,.34,2.91,.69,a.iron);
    for(const h of [.16,.39,2.61,2.87,4.28,5.86])w._box(19.12,h,z,.51,.072,.79,a.cast);
    if(j%2)plate(w,19.317,1.72,z,.59,.9,'diagram',Math.PI/2);
  }
  for(const h of [3.42,3.94,5.4]){
    w._pipe([19.2,h,-10.5],[19.2,h,21.25],.161,a.oxide);
    for(let j=0;j<6;j++)w._pipe([19.2,h,j*5.21-9.1],[19.2,h,j*5.21-8.98],.211,a.cast);
  }
  conduit(w,[[19.11,4.32,-9],[19.67,3.39,-8.3],[19.3,3.61,-4.34],
    [19.8,2.67,-2.12],[19.38,4.15,1.2],[19.21,3.97,4.2]],.047,a.cable,33);
  if(w.air){
    // Dissipate on the window side of the privacy screen (ends at x=49.8).
    // Intersecting the pleats cuts a hard scalloped edge into the haze.
    w._shaft([53.59,4.1,-97],[51.12,.56,-95.46],1.14,0x88b0cc,.058);
    w._shaft([35.98,3.83,-80.4],[36,.75,-79.78],1.79,0xa1cfcb,.115);
    w._shaft([36.1,9.4,-48],[33.8,.21,-52.1],4.21,0x9aaec2,.119);
    w._shaft([51,5.46,-33],[46,.12,-32],2.75,0xb4cfdb,.064);
  }
}
