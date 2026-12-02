import * as THREE from '../vendor/three.module.js';
import { mountedWeapon } from './actors.js';
import { clockwork, disc, plate, rim, strut } from './receiving-hall.js';

function generator(w) {
  const a = w.receiving, m = w.mat;
  // A paired generator on a common skid. The circular end bells face the operator.
  for (const x of [-14.82, -13.18]) {
    w._coverBox(x, .41, -17.5, .95, .17, 2.13, a.oxide);
    disc(w, x, 1.47, -17.25, .76, 1.58, a.cast, 24);
    for (let i = 0; i < 7; i++) disc(w, x, 1.47, -18.08 + i * .19, .81, .068, a.enamel, 24);
    disc(w, x, 1.47, -16.59, .72, .22, a.enamel, 24);
    rim(w, x, 1.47, -16.448, .58, .056, a.oxide, 28);
    disc(w, x, 1.47, -16.50, .53, .16, a.seal, 24);
    // Slotted guard, raised boss and individually seated fixings.
    for (let i = -3; i <= 3; i++) {
      const dy = i * .13;
      w._box(x, 1.47 + dy, -16.40, 2 * Math.sqrt(.49 ** 2 - dy ** 2), .047, .064, a.worn);
    }
    disc(w, x, 1.47, -16.354, .17, .075, a.brass, 14);
    for (let i = 0; i < 8; i++) {
      const t = i * Math.PI / 4;
      disc(w, x + .65 * Math.cos(t), 1.47 + .65 * Math.sin(t), -16.454, .044, .065, a.worn, 6);
    }
    w._coverBox(x, 2.19, -17.45, .67, .47, 1.11, a.cast);
    for (let i = 0; i < 5; i++) w._box(x, 2.43, -17.86 + i * .20, .74, .08, .085, a.brass, .77);
    w._pipe([x, 2.45, -17.73], [x, 2.89, -17.73], .11, a.oxide);
    w._pipe([x, 2.89, -17.73], [x, 2.89, -18.95], .11, a.oxide);
    w._boxSurface(x, 1.48, -16.51, 1.15, 1.23, .25, 0, 'steel');
    w._boxSurface(x, 2.22, -17.45, .74, .5, 1.15, 0, 'steel');
    w._coverBox(x, 1.68, -17.20, .10, 3.2, .13, a.iron);
  }
  w._coverBox(-14, 3.00, -17.19, 2.72, .85, .14, a.oxide);
  w._coverBox(-14, 1.55, -16.56, .46, 1.02, .23, a.enamel);
  clockwork(w, -14, 1.60, -16.42, .144, false);
  w._pipe([-14, 1.28, -16.42], [-13.98, 1.38, -16.24], .034, a.brass);
  w._box(-13.98, 1.38, -16.25, .24, .063, .065, m.red);
  // Lagged exhaust header and silencer rise behind the machine.
  w._pipe([-14.82, 2.89, -18.95], [-13.18, 2.89, -18.95], .16, a.cast);
  w._pipe([-14, 2.89, -18.95], [-14, 6.6, -18.95], .19, a.oxide);
  w._pipe([-14, 3.58, -18.95], [-14, 4.99, -18.95], .39, a.cast);
  for (const y of [3.54, 3.71, 4.83, 5.02, 6.48])
    w._pipe([-14, y, -18.95], [-14, y+.07, -18.95], y > 6 ? .26 : .41, a.oxide);
  w._pipe([-14, 6.57, -18.95], [-16.12, 6.57, -18.95], .19, a.oxide);
}

function issueRack(w, side, z, id) {
  const a = w.receiving;
  const x = side < 0 ? -17.17 : 16.52, inward = -side;
  const angle = inward * Math.PI / 2, height = id === 'smg' ? 2.8 : 3;
  function board(depth, y, offset, thickness, h, width, mat) {
    w._coverBox(x + inward * depth, y, z + offset, thickness, h, width, mat);
  }
  // An oilcloth liner gives the displayed weapon a quiet field behind its silhouette.
  board(-.016, 1.67, 0, .15, 1.54, 2.52, a.cloth);
  for(const dz of [-1.19,1.19]) board(.067,1.69,dz,.025,1.33,.044,a.oxide);
  for (const dz of [-1.36, 1.36]) {
    board(-.10, 1.66, dz, .18, 3.17, .13, a.enamel);
    board(-.10, .15, dz, .31, .19, .26, a.cast);
    for (const y of [.28, 1.04, 2.40]) board(.006, y, dz, .043, .085, .092, a.brass);
  }
  board(-.06, height, 0, .08, .85, 2.81, a.oxide);
  for (const y of [.91, 2.42]) board(.04, y, 0, .15, .09, 2.83, a.cast);
  board(.16, .79, 0, .50, .11, 2.78, a.timber);
  for (const dz of [-.70, .47]) {
    w._pipe([x, 1.63, z+dz], [x+inward*.27, 1.63, z+dz], .034, a.brass);
    w._pipe([x+inward*.27, 1.63, z+dz], [x+inward*.27, 1.81, z+dz], .034, a.brass);
  }
  const item = mountedWeapon(id, w.mat.porcelain);
  item.position.set(x+inward*.20, 1.77, z + (id === 'smg' ? .35 : .53));
  item.scale.setScalar(1.52);
  item.rotation.x = -.055;
  w.root.add(item);
  plate(w, x+inward*.07, 1.18, z+.83, .53, .29, 'manifest', angle);
}

function coilPress(w) {
  const a = w.receiving, m = w.mat;
  w._coverBox(-16.1,.72,2.8,1.64,.16,1.96,a.tread);
  w._coverBox(-16.1,2.22,2.8,1.48,.18,1.84,a.enamel);
  for (const z of [2.17,3.43]) {
    w._coverBox(-15.47,1.53,z,.16,1.41,.15,a.oxide);
    // The coils are freestanding. Ceramic collars separate them from the copper bus overhead.
    for (let i=0;i<4;i++) {
      const y=2.44+i*.24;
      w._mesh(new THREE.CylinderGeometry(.17,.24,.09,16),m.porcelain,-16.1,y,z<2.8?2.24:3.36);
    }
    w._pipe([-16.1,3.46,z<2.8?2.24:3.36],[-16.1,3.68,z<2.8?2.24:3.36],.069,a.brass);
  }
  w._pipe([-16.1,3.68,2.24],[-16.1,3.68,3.36],.083,a.brass);
  w._coverBox(-15.47,1.37,2.8,.068,1.0,1.10,a.enamel);
  for (const y of [1.39,1.74]) w._box(-15.419,y,2.8,.04,.054,.71,a.brass);
  for (const z of [2.38,3.22]) {
    w._pipe([-15.45,1.1,z],[-15.29,1.13,z],.088,a.cast);
    w._pipe([-15.30,1.13,z],[-15.27,1.30,z+.057],.035,a.dial);
  }
  for(const z of [2.40,3.20]) {
    w._box(-15.41,1.82,z,.11,.21,.13,a.cast);
    w._pipe([-15.36,1.88,z],[-15.28,1.97,z],.026,a.brass);
  }
  w._coverBox(-16.82,4.24,2.8,.12,.86,2.72,a.oxide);
  for (const z of [1.58,4.02]) w._coverBox(-16.82,2.12,z,.12,4.20,.11,a.iron);
}

function stores(w) {
  const a=w.receiving;
  for (const x of [12.72,15.87]) {
    for(const z of [18.46,19.26]) {
      w._coverBox(x,1.51,z,.13,2.97,.14,a.oxide);
      w._coverBox(x,.13,z,.28,.17,.27,a.cast);
      w._solid(x,z,.18,.18,2.98,0,true);
    }
    strut(w,[x,.32,18.48],[x,1.58,19.23],.07,.08,a.iron);
  }
  w._coverBox(14.29,2.2,18.4,2.73,.84,.11,a.oxide);
  for (const y of [1.56,2.91]) {
    w._coverBox(14.29,y,18.87,3.32,.12,1.08,a.timber);
    w._coverBox(14.29,y-.095,18.45,3.36,.12,.085,a.enamel);
  }
  // Stencilled transport chests and the exposed carrying bails and clasps on the issue tins.
  for (const [x,h,width] of [[13.31,.51,.91],[14.46,.68,1.14],[15.43,.38,.59]]) {
    w._coverBox(x,2.99+h/2,18.92,width,h,.75,a.timber);
    for (const dx of [-.32,.32]) {
      w._box(x+dx*width,2.99+h/2,18.53,.06,h,.04,a.cast);
      w._box(x+dx*width,3.0+h,18.92,.062,.04,.80,a.cast);
    }
    plate(w,x,3.0+h*.49,18.522,width*.35,.19,'manifest',Math.PI);
  }
  for(const x of [13.6,14.3,15]) {
    w._coverBox(x,.92,17.919,.58,.38,.046,a.enamel);
    w._box(x,1.16,17.882,.60,.052,.056,a.worn);
    for(const dx of [-.19,.19]) w._box(x+dx,1.07,17.867,.057,.13,.037,a.brass);
    w._pipe([x-.10,1.23,18.30],[x-.10,1.31,18.30],.017,a.worn);
    w._pipe([x-.10,1.31,18.30],[x+.10,1.31,18.30],.017,a.worn);
    w._pipe([x+.10,1.31,18.30],[x+.10,1.23,18.30],.017,a.worn);
  }
}

function repairWindow(w) {
  const a=w.receiving;
  for(const z of [5.07,8.93]) {
    w._coverBox(-17.36,2.69,z,.34,3.14,.22,a.timber);
    for(const y of [1.40,2.54,3.78]) w._box(-17.165,y,z,.071,.17,.26,a.oxide);
  }
  w._coverBox(-17.31,1.36,7,.53,.14,4.12,a.tread);
  w._coverBox(-17.34,4.26,7,.32,.83,2.73,a.oxide);
  // Hinge straps and sill are fixed to the jamb. The removable boards remain independent.
  for(const z of [5.12,8.88]) {
    w._coverBox(-17.23,3.78,z,.26,.25,.37,a.iron);
    w._pipe([-17.19,2.02,z],[-17.19,3.40,z],.057,a.brass);
  }
  // A caged inspection lamp hangs from its own bent arm, off the moving planks.
  w._pipe([-17.4,4.64,8.77],[-16.72,4.64,8.77],.042,a.iron);
  w._pipe([-16.72,4.64,8.77],[-16.72,4.18,8.77],.032,a.cable);
  w._mesh(new THREE.CylinderGeometry(.115,.23,.12,16),a.oxide,-16.72,4.14,8.77);
  w._mesh(new THREE.SphereGeometry(.104,12,8),w.mat.lamp,-16.72,3.99,8.77);
  for(let i=0;i<5;i++) {
    const t=i*Math.PI*2/5,x=-16.72+.14*Math.cos(t),z=8.77+.14*Math.sin(t);
    w._pipe([x,4.09,z],[x,3.85,z],.014,a.iron);
  }
  w._coverBox(-17.49,2.73,9.52,.18,.96,.79,a.timber);
  plate(w,-17.38,2.73,9.52,.67,.84,'schedule',Math.PI/2);
}

export function buildServiceBays(w) {
  generator(w);
  issueRack(w,-1,15,'smg');
  issueRack(w,1,-5,'shotgun');
  coilPress(w);
  stores(w);
  repairWindow(w);
}
