import * as THREE from '../vendor/three.module.js';
import { conduit } from './rigging.js';
import { spur } from './signal-route.js';

import { buildWaterworksThresholds } from './waterworks.js';
import { clockwork, disc, plate, rim, sheet, strut } from './receiving-hall.js';

// North is -Z. All dimensions are metres and all positions are in world space.
export const NORTH_PORTALS = [
  { x: -10.5, width: 3.6, height: 3.32 },
  { x: 0, width: 6.8, height: 4.65 },
];
export const WING = { west: -14, east: 8.5, north: -40, join: -22, divider: -6, crossover: -35 };

export function northWallSpans() {
  const spans = [];
  let left = -18.7;
  for (const { x, width, height } of NORTH_PORTALS) {
    spans.push({ left, right: x - width / 2, bottom: 0 });
    spans.push({ left: x - width / 2, right: x + width / 2, bottom: height });
    left = x + width / 2;
  }
  spans.push({ left, right: 18.7, bottom: 0 });
  return spans;
}

// Clip the staggered face courses to the exact reveals of both doorways.
export function northBrickPieces(x, y, width, height) {
  const opening = NORTH_PORTALS.find(p => y - height / 2 < p.height &&
    x + width / 2 > p.x - p.width / 2 && x - width / 2 < p.x + p.width / 2);
  if (!opening) return [[x, y, width, height]];
  const left = x - width / 2, right = x + width / 2;
  const a = Math.max(left, opening.x - opening.width / 2);
  const b = Math.min(right, opening.x + opening.width / 2);
  const pieces = [];
  if (a > left) pieces.push([(left + a) / 2, y, a - left, height]);
  if (right > b) pieces.push([(right + b) / 2, y, right - b, height]);
  const top = y + height / 2;
  if (top > opening.height) pieces.push([(a + b) / 2, (top + opening.height) / 2, b - a, top - opening.height]);
  return pieces;
}

function solid(world, x, y, z, width, height, depth, material, tint = 1) {
  world._box(x, y, z, width, height, depth, material, tint);
  world._solid(x, z, width, depth, height, y - height / 2);
}

function wallJambs(w) {
  const m = w.mat;
  for (const { x, width, height } of NORTH_PORTALS) {
    for (const side of [-1, 1]) {
      const post = x + side * (width / 2 - .1);
      solid(w, post, height / 2, -22, .2, height, .94, m.steel);
      for (const face of [-1, 1]) {
        for (let y = .28; y < height; y += .48) {
          w._box(post, y, -22 + face * .476, .185, .19, .02, m.ochre, y % 1 > .5 ? .72 : .93);
          w._box(post, y + .14, -22 + face * .485, .062, .062, .022, m.darkSteel);
        }
      }
    }
    w._coverBox(x, height - .09, -22, width, .18, .94, m.steel);
    w._coverBox(x, .012, -22, width - .4, .085, 1.05, m.darkSteel);
  }
  w._coverBox(0, 4.51, -22, 6.42, .62, .36, m.darkSteel);
  for (let y = 4.25; y < 4.66; y += .16) w._box(0, y, -21.78, 6.35, .08, .12, m.rust);
  w._sign('KABELGANG', 'WEST  /  RÜCKLEITUNG', -10.5, 3.89, -21.56, 3.35, .69, 0, { style: 'wayfinding', mount: { standoff: .10 } });
  w._sign('MASCHINENRAUM', 'ZUM GENERATOR', -10.5, 3.09, -22.51, 2.8, .30, Math.PI, { style: 'wayfinding', mount: { standoff: .07 } });
}

function wingShell(w) {
  const { west, east, north, join, divider, crossover } = WING;
  const m = w.mat, z = (north + join) / 2, depth = join - north;
  const width = east - west, centre = (east + west) / 2;
  const hallRoof = 6.6, galleryRoof = 3.65;
  w._coverBox(centre, -.16, z, width, .39, depth, m.floor);
  solid(w, west - .22, galleryRoof / 2, z, .44, galleryRoof, depth, m.concrete);
  for(const [lo,hi] of [[north,spur.z-spur.half],[spur.z+spur.half,join]])
    solid(w,east+.22,hallRoof/2,(lo+hi)/2,.44,hallRoof,hi-lo,m.concrete);
  w._coverBox(east+.22,4.88,spur.z,.44,3.44,spur.half*2,m.concrete);
  buildWaterworksThresholds(w, west - .44, east + .44, north, hallRoof);
  solid(w, divider, hallRoof / 2, (crossover + join) / 2, .44, hallRoof, join - crossover, m.concrete);
  w._coverBox(divider, (hallRoof + galleryRoof) / 2, (north + crossover) / 2,
    .44, hallRoof - galleryRoof, crossover - north, m.concrete);
  for (const [left, right, h] of [[west - .44, divider, galleryRoof], [divider - .22, east + .44, hallRoof]]) {
    w._coverBox((left + right) / 2, h + .15, z, right - left, .3, depth, m.concrete, .84);
  }
  for (const x of [-2.4, 2.4]) {
    w._coverBox(x, .09, -28.9, .13, .15, 14.8, m.steel, 1.15);
    w._coverBox(x, .055, -28.9, .29, .05, 14.8, m.darkSteel);
  }
  for (let z = -22.25; z >= -36; z -= 1.25) w._coverBox(0, .02, z, 5.8, .085, .22, m.wood, .6);
}

function transmitterCarriage(w) {
  const m = w.mat;
  solid(w, 0, .60, -32.5, 5.35, .38, 5.4, m.darkSteel);
  for (const z of [-34.34, -30.66]) {
    w._pipe([-2.52, .44, z], [2.52, .44, z], .12, m.rust);
    for (const side of [-1, 1]) {
      const x = side * 2.4;
      w._pipe([x - .11, .485, z], [x + .11, .485, z], .32, m.steel);
      w._coverBox(x, .62, z, .38, .3, .55, m.rust);
    }
  }
  w._coverBox(0, .82, -32.5, 5.46, .1, 5.52, m.ochre, .73);
  solid(w, 0, 1.69, -32.5, 4.28, 1.64, 3.74, w.receiving.enamel);
  w._coverBox(0, 2.54, -32.5, 4.5, .1, 3.89, m.darkSteel);
  for (const z of [-34.39, -30.61]) {
    w._box(0, 1.02, z, 4.18, .14, .08, m.copper);
    for (const x of [-2.02, -.72, .72, 2.02]) w._box(x, 1.75, z, .06, 1.37, .075, m.steel);
    for (let x = -1.8; x < 1.9; x += .32) w._box(x, .6, z + (z < -32 ? -.83 : .83), .09, .10, .04, m.steel);
  }
  for (const side of [-1, 1]) {
    const x = side * 2.16;
    for (let i = 0; i < 11; i++) {
      w._box(x, 1.77, -34.0 + i * .30, .08, 1.17, .20, m.darkSteel);
      w._box(x + side * .048, 1.77, -33.99 + i * .30, .04, 1.06, .06, m.copper, .85);
    }
  }

  // Flared ceramic skirts, a through conductor and a copper corona ring on each feedthrough.
  for (const x of [-1.48, 1.48]) {
    const z = -33.47;
    drum(w, x, 2.68, z, .52, .18, m.steel);
    drum(w, x, 3.52, z, .185, 1.52, m.porcelain);
    for (let i = 0; i < 7; i++) {
      const y = 2.91 + .195 * i, r = .455 - .017 * i;
      w._mesh(new THREE.CylinderGeometry(r * .66, r, .112, 16), m.porcelain, x, y, z);
      w._cylinderSurface(x, z, r, y - .056, y + .056);
    }
    drum(w, x, 4.33, z, .20, .17, m.copper);
    w._mesh(new THREE.TorusGeometry(.315, .046, 6, 22), m.copper, x, 4.37, z).rotation.x = Math.PI / 2;
    w._pipe([x, 4.38, z], [x, 4.6, z], .069, m.copper);
  }
  w._pipe([-1.48, 4.59, -33.47], [1.48, 4.59, -33.47], .067, m.copper);
  w._boxSurface(0, 4.59, -33.47, 3.09, .134, .134);

  // The valve bank sits forward of the output stage so both profiles survive the view from the tracks.
  for (const x of [-.92, 0, .92]) {
    const z = -31.55;
    drum(w, x, 2.67, z, .34, .17, m.steel);
    drum(w, x, 3.0, z, .24, .50, m.copper);
    // The glow sits inside the cage. Leave a dark rim around the filament.
    for (let i = 0; i < 5; i++) {
      const y=2.83+i*.103;
      drum(w,x,y,z,.263,.034,m.darkSteel);
      w._mesh(new THREE.CylinderGeometry(.246,.246,.017,24,true),m.orange,x,y+.027,z);
    }
    for(let i=0;i<8;i++){
      const dx=.274*Math.cos(i*Math.PI/4),dz=.274*Math.sin(i*Math.PI/4);
      w._pipe([x+dx,2.72,z+dz],[x+dx,3.41,z+dz],.014,w.receiving.worn);
    }
    drum(w, x, 3.36, z, .27, .18, m.darkSteel);
    const envelope = w._mesh(new THREE.SphereGeometry(.35, 12, 8), m.valveGlass, x, 3.22, z);
    envelope.scale.set(1, 1.58, 1);
    w._cylinderSurface(x, z, .33, 2.81, 3.60);
    drum(w, x, 3.76, z, .095, .16, m.copper);
    conduit(w,[[x,3.82,z],[x,4.04,z-.06],[x+.1,4.14,z-.4],
      [x+.16,3.77,z-.76],[x+.16,2.57,z-.82]],.046,m.copper,16);
    drum(w,x+.16,2.71,z-.82,.119,.23,m.porcelain);
  }

  // Faceplate, porcelain selector handles and the slotted tuning wheel.
  w._coverBox(-.69, 1.79, -30.582, 2.47, 1.13, .09, m.darkSteel);
  instrumentPlate(w, -.69, 1.91, -30.528);
  carriageFittings(w);
  for (const x of [-1.52, -.94, -.42, .16]) {
    w._pipe([x, 1.40, -30.54], [x, 1.40, -30.36], .097, m.grime);
    w._box(x, 1.43, -30.345, .04, .085, .021, m.bone);
  }
  const wheel = w._mesh(new THREE.TorusGeometry(.425, .052, 6, 20), m.red, 1.28, 1.82, -30.4);
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3;
    w._pipe([1.28, 1.82, -30.46], [1.28 + .40 * Math.cos(a), 1.82 + .40 * Math.sin(a), -30.4], .034, m.copper);
  }
  wheel.name = 'Carriage / tuning wheel';
  w._pipe([1.28, 1.82, -30.64], [1.28, 1.82, -30.36], .085, m.steel);
  for (const x of [-2.4, 2.4]) {
    solid(w, x, .33, -36.08, .64, .52, .48, m.rust);
    w._coverBox(x, .61, -36.08, .62, .1, .52, m.ochre);
  }
}

function carriageFittings(w){
  const m=w.mat,a=w.receiving;
  disc(w,1.28,1.82,-30.56,.556,.136,a.cast);
  rim(w,1.28,1.82,-30.475,.529,.015,a.brass);
  disc(w,1.28,1.82,-30.368,.125,.062,a.brass,8);
  disc(w,1.68,1.82,-30.315,.054,.19,a.seal,12);
  for(let i=-8;i<=8;i++){
    const t=i*.142, x=1.28+.48*Math.sin(t),y=1.82+.48*Math.cos(t);
    w._mesh(new THREE.BoxGeometry(.014,i%4===0?.069:.036,.027),a.dial,x,y,-30.478).rotation.z=-t;
  }
  for(const x of [-1.52,-.94,-.42,.16]){
    rim(w,x,1.4,-30.51,.122,.017,a.brass,18);
    for(const dx of [-.143,.143])disc(w,x+dx,1.40,-30.513,.024,.042,a.worn,6);
  }
  for(const side of [-1,1]){
    const x=side*2.04;
    for(const y of [1.21,2.38])disc(w,x,y,-30.502,.099,.156,a.brass,8);
    conduit(w,[[x,2.38,-30.48],[x,2.36,-30.33],[x,2.29,-30.27],
      [x,1.31,-30.27],[x,1.23,-30.31],[x,1.21,-30.48]],.039,a.worn,16);
    const end=side*1.72;
    conduit(w,[[end,2.57,-31.08],[end,2.96,-31.11],[end,3.06,-31.39],
      [end,2.86,-32.10],[side*1.4,2.56,-32.32]],.066,m.copper,18);
    for(const y of [2.68,2.79,2.90])
      w._mesh(new THREE.CylinderGeometry(.12,.12,.054,14),m.porcelain,end,y,-31.1);
  }
  for(let i=0;i<29;i++)w._box(-1.76+.129*i,1.135,-30.615,.071,.112,.06,m.grime);
  for(const x of [-2.29,2.29]){
    conduit(w,[[x,2.1,-31.02],[x*1.055,1.94,-30.84],[x*1.07,1.18,-30.54],
      [x*.90,.955,-30.24],[x*.59,.87,-30.24],[x*.47,.87,-30.61]],.055,a.seal,18);
  }
}

function drum(w, x, y, z, radius, height, material) {
  w._mesh(new THREE.CylinderGeometry(radius, radius, height, 16), material, x, y, z);
  w._cylinderSurface(x, z, radius, y - height / 2, y + height / 2);
}

function instrumentPlate(w, x, y, z) {
  const a = w.receiving;
  w._coverBox(x, y, z, 2.29, .68, .055, a.enamel);
  for (const [i, offset] of [-.73, 0, .73].entries()) {
    clockwork(w, x + offset, y + .04, z + .075, .239, false, [-.72, .25, 1.23][i],i+1);
    w._box(x + offset, y - .248, z + .036, .38, .05, .018, a.brass);
  }
}

function floorsAndFrames(w) {
  const m = w.mat;
  // Individual slab edges give the floor a real-world scale while the continuous slab catches impacts.
  for (let i = 0; i < 15; i++) for (let j = 0; j < 12; j++) {
    const x = WING.west + .75 + i * 1.5, z = WING.join - .75 - j * 1.5;
    w._box(x, .022, z, 1.485, .042, 1.485, w.receiving.pavement, .68 + ((i * 17 + j * 13) % 9) * .035);
  }
  // Walkway marks wear away independently between rail joints.
  for (const x of [-3.10, 3.10]) for (let j = 0; j < 18; j++) {
    const length = j % 5 === 0 ? .28 : .73;
    w._box(x, .048, -22.8 - j * .84, .095, .009, length, m.ochre, .64 + j % 4 * .09);
  }
  w._box(-8.58, .048, -31.08, .43, .014, 17.5, m.grime);
  for (let j = 0; j < 83; j++) w._box(-8.58, .065, -22.48 - j * .21, .41, .03, .058, m.steel);
  for (const x of [-8.81, -8.35]) w._box(x, .061, -31.08, .053, .045, 17.5, m.rust);

  for (const z of [-23.15, -27.7, -32.25, -36.8]) {
    // Hall roof girders seat in wall pilasters. The crossover stays clear below the gallery roof.
    for (const x of [-5.69, 8.34]) {
      if (x > 0 || z > WING.crossover) solid(w, x, 3.2, z, .29, 6.4, .4, m.concrete, .86);
      w._coverBox(x, 5.79, z, .5, .26, .56, m.rust);
    }
    w._coverBox(1.22, 6.14, z, 14.2, .65, .13, m.steel);
    for (const y of [5.82, 6.47]) w._coverBox(1.22, y, z, 14.25, .09, .38, m.darkSteel);
    for (const x of [-5.45, 7.97]) for (const side of [-1, 1]) {
      w._box(x, 6.14, z + side * .086, .7, .52, .045, m.rust);
      for (const dx of [-.23, .23]) w._box(x + dx, 6.14, z + side * .12, .072, .072, .055, m.steel);
    }
    w._coverBox(-10.13, 3.52, z, 7.73, .23, .25, m.concrete, .72);
  }
  for (const x of [-5.75, 8.47]) {
    const front = x < 0 ? 1 : -1, end = x < 0 ? -34.9 : -39.95;
    for (let z = -22.78; z - .75 >= end - .1; z -= 1.5) {
      if(x>0&&Math.abs(z-spur.z)<spur.half+.75)continue;
      for (let j = 0; j < 3; j++) w._box(x + front * .008, .25 + j * .47, z, .045, .447, 1.48, m.enamel, .69 + ((j + Math.round(-z)) % 4) * .07);
      w._box(x + front * .028, 1.48, z, .055, .084, 1.48, m.ochre, .71);
    }
  }
  for (const z of [-25.3, -29.9, -34.5, -38.6]) {
    // Deep, luminous panes behind a fixed bank of sloping louvres on the east elevation.
    w._coverBox(8.45, 4.19, z, .13, 1.58, 2.9, m.darkSteel);
    w._box(8.373, 4.19, z, .028, 1.37, 2.69, m.coldGlass, .62);
    for (let j = 0; j < 6; j++) w._coverBox(8.30, 3.56 + .238 * j, z, .24, .134, 2.7, m.steel);
    for (const dz of [-1.39, 0, 1.39]) w._coverBox(8.28, 4.18, z + dz, .18, 1.5, .066, m.rust);
  }
}

function galleryEquipment(w) {
  const m = w.mat;
  // Porcelain saddles carry four tarred cables. Each span has its own sag between the supports.
  for (let bay = 0; bay < 5; bay++) {
    const z = -22.5 - bay * 3.36;
    w._coverBox(-13.64, 2.35, z, .7, .13, .16, m.steel);
    w._box(-13.93, 2.53, z, .12, .67, .29, m.darkSteel);
    for (let k = 0; k < 4; k++) {
      const x = -13.76 + k * .134, y = 2.52 + k * .07;
      w._box(x, y - .10, z, .13, .19, .21, m.porcelain);
      const mid = [x, y - .19 - k * .025, z - 1.68];
      conduit(w,[[x,y,z],mid,[x,y,z-3.36]],.061,k===1?m.copper:m.darkSteel,8);
    }
  }
  // Floor-standing termination bays. Posts, handles and patch leads share a recessed face.
  for (const [i, x] of [-12.17, -10.56, -8.95].entries()) {
    solid(w, x, 1.45, -39.31, 1.53, 2.82, .97, m.enamel);
    w._coverBox(x, .15, -39.31, 1.58, .23, 1.09, m.darkSteel);
    w._coverBox(x, 2.88, -39.31, 1.61, .12, 1.13, m.steel);
    w._box(x, 1.59, -38.805, 1.31, 1.91, .06, m.darkSteel);
    for (let row = 0; row < 4; row++) {
      const y = 1.05 + row * .32;
      w._box(x, y, -38.757, 1.17, .22, .057, m.steel, .77);
      for (let pin = 0; pin < 5; pin++) {
        const px = x - .42 + pin * .21;
        w._box(px, y + .04, -38.72, .1, .10, .065, m.porcelain);
        w._box(px, y + .04, -38.68, .052, .054, .035, m.grime);
      }
      const offset = ((row + i) % 3 - 1) * .21;
      const px=x+offset, drop=.18+.075*((row*3+i)%4);
      conduit(w,[[px,y+.04,-38.67],[px-.022,y,-38.54],[px+.024,y-drop,-38.50],
        [px+.17,y-drop-.03,-38.49],[px+.222,y,-38.52],[px+.21,y+.04,-38.67]],
        .019,(i+row)%3===0?m.red:m.copper,14);
    }
    for (let j = 0; j < 5; j++) w._box(x, .36 + .08 * j, -38.8, 1.14, .04, .078, m.grime);
    w._sign(['FERNLINIE', 'VERTEILER', 'ERDUNG'][i], 'POST  /  ' + (i + 1), x, 2.54, -38.738, 1.19, .36, 0, { style: 'equipment' });
  }
  for (const z of [-24.6, -28.1, -31.6]) {
    solid(w, -13.67, 1.1, z, .64, 2.12, 1.5, m.enamel);
    w._box(-13.324, 1.12, z, .06, 1.89, 1.24, m.steel);
    for (let j = 0; j < 7; j++) w._box(-13.277, .56 + j * .115, z, .065, .065, .93, m.grime);
    w._box(-13.26, 1.77, z, .07, .19, .58, m.ochre);
  }
  w._sign('SENDEHALLE  →', 'GLEIS 1', -10.52, 3.28, -39.90, 3.38, .54, 0, { style: 'wayfinding', mount: { standoff: .10 } });
}

// The ventilation plant fills the end elevation above the turnaround. Its two
// impellers have separate cowls, pitched blades and guards that cast real silhouettes.
function ventilationPlant(w) {
  const a=w.receiving, m=w.mat;
  sheet(w,.20,3.12,-39.974,8.57,6.16,a.plaster,0,2.7);
  w._coverBox(.62,3.16,-39.78,6.82,3.66,.30,a.enamel);
  for (const x of [-1.04,2.22]) {
    const y=3.25;
    disc(w,x,y,-39.56,1.43,.24,a.oxide,32);
    disc(w,x,y,-39.40,1.29,.16,a.seal,32);
    rim(w,x,y,-39.267,1.31,.085,a.worn,32);
    for (let i=0;i<7;i++) {
      const blade=new THREE.Shape();
      blade.moveTo(.12,-.12);blade.lineTo(.76,-.32);
      blade.quadraticCurveTo(1.16,-.38,1.18,-.04);
      blade.lineTo(1.12,.24);blade.quadraticCurveTo(.62,.11,.16,.12);blade.closePath();
      const mesh=w._mesh(new THREE.ExtrudeGeometry(blade,{depth:.056,bevelEnabled:false,curveSegments:4}),
        a.iron,x,y,-39.305);
      mesh.rotation.z=i*Math.PI*2/7+.22;
    }
    disc(w,x,y,-39.21,.27,.18,a.brass,16);
    for(const r of [.47,.79,1.10]) rim(w,x,y,-39.10,r,.022,a.cast,32);
    for(let i=0;i<6;i++) {
      const t=i*Math.PI/3+.18;
      w._pipe([x,y,-39.10],[x+Math.cos(t)*1.32,y+Math.sin(t)*1.32,-39.11],.021,a.cast);
    }
    w._boxSurface(x,y,-39.23,2.54,2.54,.31,0,'steel');
    w._coverBox(x,5.26,-39.72,1.69,.62,.50,a.oxide);
    for(let k=-2;k<=2;k++)w._box(x+k*.32,5.26,-39.44,.047,.60,.07,a.brass);
  }
  for(const y of [1.38,5.0]) w._coverBox(.62,y,-39.53,6.98,.12,.25,a.cast);
  w._sign('ABLUFTWERK', 'MASCHINENSATZ  1  /  2',.64,1.02,-39.87,2.37,.46,0,{ style: 'equipment', mount: { standoff: .11 } });
  // Cooler daylight high above the fans reads past the warm transmitter from the gate.
  for (let j=0;j<8;j++) {
    const x=-2.45+j*.86;
    w._coverBox(x,5.91,-39.82,.81,.68,.15,a.cast);
    w._box(x,5.91,-39.725,.69,.54,.043,m.coldGlass,.42);
    w._box(x,5.91,-39.69,.69,.074,.06,a.iron);
  }
}

function cableTestBench(w) {
  const a=w.receiving, m=w.mat;
  // The bench is against the divider. Its cable reels are seen end-on from the personnel door.
  for(const z of [-28.56,-31.77])for(const x of [-7.49,-6.55]){
    w._coverBox(x,.55,z,.14,1.03,.15,a.enamel);
    w._solid(x,z,.15,.16,1.08,0,true);
  }
  w._coverBox(-7.02,1.12,-30.16,1.22,.17,3.50,a.timber);
  w._solid(-7.02,-30.16,1.22,3.50,1.21,0,true);
  w._coverBox(-7.02,.34,-30.16,1.02,.09,3.28,a.tread);
  for(const [z,r] of [[-29.23,.39],[-30.75,.49]]) {
    const x=-7.02,y=1.25+r;
    for(const pz of [z-.36,z+.36]){
      disc(w,x,y,pz,r,.077,a.timber,24);
      disc(w,x,y,pz+.045,r*.28,.05,a.brass,12);
      for(let k=0;k<3;k++){
        const t=k*Math.PI/3;
        const dx=r*.85*Math.cos(t),dy=r*.85*Math.sin(t);
        strut(w,[x-dx,y-dy,pz+.04],[x+dx,y+dy,pz+.04],.053,.031,a.cast);
      }
    }
    disc(w,x,y,z,r*.75,.66,a.oxide,20);
    for(let k=0;k<8;k++) rim(w,x,y,z-.28+k*.080,r*.71,.039,a.cable,20);
    w._boxSurface(x,y,z,1.7*r,1.7*r,.78,0,'wood');
  }
  // Glazed enamel running low along the west wall anchors the cabinets and catches the work lights.
  for(const [start,end] of [[-22.5,-25.7],[-25.72,-29.95],[-29.97,-34.2],[-34.22,-39.91]]) {
    sheet(w,-13.985,1.80,(start+end)/2,start-end,3.45,a.plaster,Math.PI/2,(start-end)/3.5);
    w._box(-13.92,1.38,(start+end)/2,.13,.075,start-end,a.ochre);
  }
  w._coverBox(-6.30,2.19,-30.14,.13,1.50,1.94,a.timber);
  plate(w,-6.375,2.19,-30.14,1.78,1.35,'blueprint',-Math.PI/2);
  for(const z of [-24.6,-28.1,-31.6]) {
    for(const dz of [-.63,.63]) w._box(-13.25,1.09,z+dz,.12,2.07,.072,a.oxide);
    w._pipe([-13.62,2.17,z],[-13.62,2.43,z],.073,m.porcelain);
    w._pipe([-13.29,1.16,z+.46],[-13.21,1.16,z+.46],.044,a.brass);
    w._pipe([-13.21,1.16,z+.46],[-13.21,1.45,z+.46],.044,a.brass);
  }
  for(const x of [-12.17,-10.56,-8.95]){
    w._coverBox(x,2.98,-39.30,.67,.13,.52,a.cast);
    for(const dx of [-.19,.19]) {
      w._pipe([x+dx,3.03,-39.3],[x+dx,3.43,-39.3],.032,a.cable);
      w._pipe([x+dx,3.43,-39.3],[x+dx,3.43,-39.94],.032,a.cable);
    }
  }
  w._coverBox(-4.57,2.0,-39.83,1.46,1.64,.20,a.enamel);
  plate(w,-4.57,2.0,-39.718,1.31,1.45,'diagram');
}

function easternGantry(w) {
  const a=w.receiving,m=w.mat;
  // The narrow maintenance staging follows the east elevation over the aisle.
  const inboard=6.63, outer=8.29;
  for(const x of [inboard,outer]) {
    w._coverBox(x,2.74,-31.18,.12,.25,10.62,a.oxide);
    w._coverBox(x,2.61,-31.18,.21,.06,10.70,a.iron);
  }
  for(let i=0;i<7;i++) {
    const z=-26.1-i*1.70;
    w._coverBox(7.48,2.78,z,1.78,.14,.10,a.iron);
    strut(w,[8.37,1.63,z],[inboard,2.69,z],.095,.10,a.oxide);
    w._boxSurface(7.48,2.51,z,.44,.31,.10,0,'steel');
    w._pipe([inboard,2.88,z],[inboard,3.71,z],.040,a.oxide);
  }
  for(let j=0;j<63;j++)w._box(7.46,2.91,-25.98-j*.167,1.77,.062,.085,a.tread);
  w._boxSurface(7.46,2.91,-31.16,1.77,.062,10.48,0,'steel');
  for(const y of [3.33,3.71])w._pipe([inboard,y,-25.99],[inboard,y,-36.37],.038,a.ochre);
  for(const z of [-26.1,-36.30])for(const y of [3.33,3.71])
    w._pipe([inboard,y,z],[outer,y,z],.041,a.ochre);
  for(const z of [-37.11,-36.49]) w._coverBox(8.12,1.82,z,.09,3.53,.082,a.oxide);
  for(let k=0;k<9;k++)w._pipe([8.12,.31+k*.34,-37.11],[8.12,.31+k*.34,-36.49],.036,a.worn);
  // Guarded aisle lamps supply visible wayfinding between the external light banks.
  for(const z of [-26.10,-31.20,-36.30]) {
    w._coverBox(inboard,2.69,z,.30,.32,.30,a.enamel);
    w._box(inboard-.16,2.69,z,.041,.17,.19,m.lamp,.68);
    w._box(inboard-.19,2.69,z,.027,.20,.03,a.iron);
  }
}


function carriageRear(w) {
  const a=w.receiving;
  // Twin heat exchangers and bent return pipes break up the blank back of the radio wagon.
  for(const x of [-1.04,1.04]){
    w._coverBox(x,1.72,-34.47,1.67,1.34,.18,a.cast);
    for(let i=0;i<9;i++) w._box(x-.72+i*.18,1.74,-34.63,.067,1.13,.28,a.oxide);
    for(const y of [1.18,2.28]) {
      w._pipe([x-.76,y,-34.79],[x+.76,y,-34.79],.077,a.brass);
      w._pipe([x-.76,y,-34.79],[x-.76,y,-34.52],.08,a.brass);
    }
  }
  for(const x of [-1.61,1.61]){
    w._pipe([x,2.27,-34.76],[x,2.83,-34.76],.075,a.oxide);
    w._pipe([x,2.83,-34.76],[x,2.83,-33.76],.075,a.oxide);
  }
}


// Each shade throws a small pool onto equipment or the route around it. The
// hall between the pools belongs to the torch and the infrared illuminator.
const FITTINGS = [
  { x: -1.85, y: 4.89, z: -28.05, color: 0xe9aa70, intensity: 21, reach: 7.6, roof: 6.59, target: [-.8,1.5,-32] },
  { x: 4.44, y: 4.62, z: -35.89, color: 0xb4d2dd, intensity: 22, reach: 6.6, roof: 6.59, target: [3.5,2.5,-39.85] },
  { x: -3.95, y: 4.41, z: -35.34, color: 0xe4bd8d, intensity: 26, reach: 7.8, roof: 6.59, target: [-.94,2.73,-39.6] },
  { x: -8.48, y: 3.01, z: -28.94, color: 0xc2ccbc, intensity: 8, reach: 4.2, roof: 3.65, target: [-6.72,1.51,-30.56] },
  { x: -9.42, y: 3.16, z: -36.0, color: 0xe8ab73, intensity: 13, reach: 5.6, roof: 3.65, target: [-10.8,1.0,-39] },
  { x: -12.42, y: 2.96, z: -25.48, color: 0xbfa785, intensity: 18, reach: 6.6, roof: 3.65, target: [-10.9,1.25,-29.4] },
];

function pendant(w, f) {
  const { x, y, z, roof } = f, m = w.mat;
  w._box(x, roof - .04, z, .42, .09, .42, m.darkSteel);
  w._pipe([x, y + .14, z], [x, roof, z], .036, m.grime);
  w._mesh(new THREE.CylinderGeometry(.14, .35, .19, 12), m.enamel, x, y + .12, z);
  const globe=w._mesh(new THREE.SphereGeometry(.139,14,8),f.color===0xb4d2dd?m.coldGlass:m.lamp,x,y-.021,z);
  globe.castShadow=false;
  for(let i=0;i<6;i++){
    const t=i*Math.PI/3;
    const dx=Math.cos(t)*.153,dz=Math.sin(t)*.153;
    w._pipe([x+dx,y+.04,z+dz],[x+dx*.86,y-.16,z+dz*.86],.011,m.darkSteel);
  }
  for(const h of [-.075,-.16])rim(w,x,y+h,z,h===-.16?.131:.153,.013,m.darkSteel,14).rotation.x=Math.PI/2;
}

export function lightNorthWing(w) {
  // Faint fill from the clerestory picks out the trolley flank and the catwalk grating.
  const spill=new THREE.PointLight(0xa8c6da,5,8,2);
  spill.position.set(5.82,4.48,-30.65);
  w.scene.add(spill);
  for (const f of FITTINGS) {
    const light = new THREE.SpotLight(f.color, f.intensity, f.reach, .74, .74, 2);
    light.position.set(f.x, f.y - .19, f.z);
    light.target.position.set(...f.target);
    w.fixedSpots.push(light);
    w.scene.add(light, light.target);
  }
}

export function buildNorthWing(w) {
  wallJambs(w);
  wingShell(w);
  floorsAndFrames(w);
  transmitterCarriage(w);
  galleryEquipment(w);
  ventilationPlant(w);
  cableTestBench(w);
  carriageRear(w);
  easternGantry(w);
  for (const f of FITTINGS) pendant(w, f);
}
