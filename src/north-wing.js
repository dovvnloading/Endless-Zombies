import * as THREE from '../vendor/three.module.js';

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
  w._sign('KABELGANG', 'WEST  /  RÜCKLEITUNG', -10.5, 3.89, -21.56, 3.35, .69);
  w._sign('MASCHINENRAUM', 'ZUM GENERATOR', -10.5, 3.09, -22.51, 2.8, .30, Math.PI);
}

function wingShell(w) {
  const { west, east, north, join, divider, crossover } = WING;
  const m = w.mat, z = (north + join) / 2, depth = join - north;
  const width = east - west, centre = (east + west) / 2;
  const hallRoof = 6.6, galleryRoof = 3.65;
  w._coverBox(centre, -.16, z, width, .39, depth, m.floor);
  solid(w, west - .22, galleryRoof / 2, z, .44, galleryRoof, depth, m.concrete);
  solid(w, east + .22, hallRoof / 2, z, .44, hallRoof, depth, m.concrete);
  solid(w, centre, hallRoof / 2, north - .22, width + .88, hallRoof, .44, m.concrete);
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
  solid(w, 0, 1.69, -32.5, 4.28, 1.64, 3.74, m.enamel);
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
    for (let i = 0; i < 5; i++) drum(w, x, 2.83 + i * .103, z, .263, .034, m.fire);
    drum(w, x, 3.36, z, .27, .18, m.darkSteel);
    const envelope = w._mesh(new THREE.SphereGeometry(.35, 12, 8), m.valveGlass, x, 3.22, z);
    envelope.scale.set(1, 1.58, 1);
    w._cylinderSurface(x, z, .33, 2.81, 3.60);
    drum(w, x, 3.76, z, .095, .16, m.copper);
    w._pipe([x, 3.82, z], [x, 3.82, z - .6], .04, m.copper);
  }

  // Faceplate, porcelain selector handles and the slotted tuning wheel.
  w._coverBox(-.69, 1.79, -30.582, 2.47, 1.13, .09, m.darkSteel);
  instrumentPlate(w, -.69, 1.91, -30.528);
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

function drum(w, x, y, z, radius, height, material) {
  w._mesh(new THREE.CylinderGeometry(radius, radius, height, 16), material, x, y, z);
  w._cylinderSurface(x, z, radius, y - height / 2, y + height / 2);
}

function instrumentPlate(w, x, y, z) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 224;
  const c = canvas.getContext('2d');
  c.fillStyle = '#23332f'; c.fillRect(0, 0, 768, 224);
  c.strokeStyle = '#91876a'; c.lineWidth = 4; c.strokeRect(6, 6, 756, 212);
  c.textAlign = 'center'; c.fillStyle = '#d7c69e'; c.font = 'bold 26px monospace';
  c.fillText('KALTVAR   •   KURZWELLENSENDER  IV', 384, 41);
  for (const [cx, caption, reading] of [[143, 'ANODE', .61], [384, 'GITTER', .35], [625, 'ABSTIMMUNG', .78]]) {
    c.fillStyle = '#111814'; c.fillRect(cx - 100, 56, 200, 118);
    c.fillStyle = '#d1bc8f'; c.fillRect(cx - 94, 62, 188, 106);
    const needle = t => Math.PI * (1.20 + .6 * t);
    const cy = 173;
    c.strokeStyle = '#39362b'; c.beginPath(); c.arc(cx, cy, 85, needle(0), needle(1)); c.stroke();
    for (let i = 0; i <= 20; i++) {
      const a = needle(i / 20), inner = i % 5 === 0 ? 68 : 77;
      c.beginPath(); c.moveTo(cx + inner * Math.cos(a), cy + inner * Math.sin(a));
      c.lineTo(cx + 88 * Math.cos(a), cy + 88 * Math.sin(a)); c.lineWidth = i % 5 === 0 ? 3 : 2; c.stroke();
    }
    c.strokeStyle = '#8b3c28'; c.lineWidth = 4; c.beginPath(); c.moveTo(cx, cy - 6);
    c.lineTo(cx + 83 * Math.cos(needle(reading)), cy + 83 * Math.sin(needle(reading))); c.stroke();
    c.fillStyle = '#e1cd9e'; c.font = 'bold 18px monospace'; c.fillText(caption, cx, 200);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: .6, emissiveMap: texture, emissive: 0x60563b });
  w._mesh(new THREE.PlaneGeometry(2.29, .68), mat, x, y, z).castShadow = false;
}

function floorsAndFrames(w) {
  const m = w.mat;
  // Individual slab edges give the floor a real-world scale while the continuous slab catches impacts.
  for (let i = 0; i < 15; i++) for (let j = 0; j < 12; j++) {
    const x = WING.west + .75 + i * 1.5, z = WING.join - .75 - j * 1.5;
    w._box(x, .022, z, 1.485, .042, 1.485, m.floor, .68 + ((i * 17 + j * 13) % 9) * .035);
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
      w._pipe([x, y, z], mid, .061, k === 1 ? m.copper : m.darkSteel);
      w._pipe(mid, [x, y, z - 3.36], .061, k === 1 ? m.copper : m.darkSteel);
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
      w._pipe([x + offset, y + .04, -38.665], [x + offset + .07, y - .17, -38.53], .024, m.copper);
      w._pipe([x + offset + .07, y - .17, -38.53], [x + offset + .21, y + .04, -38.66], .024, m.copper);
    }
    for (let j = 0; j < 5; j++) w._box(x, .36 + .08 * j, -38.8, 1.14, .04, .078, m.grime);
    w._sign(['FERNLINIE', 'VERTEILER', 'ERDUNG'][i], 'POST  /  ' + (i + 1), x, 2.54, -38.78, 1.19, .36);
  }
  for (const z of [-24.6, -28.1, -31.6]) {
    solid(w, -13.67, 1.1, z, .64, 2.12, 1.5, m.enamel);
    w._box(-13.324, 1.12, z, .06, 1.89, 1.24, m.steel);
    for (let j = 0; j < 7; j++) w._box(-13.277, .56 + j * .115, z, .065, .065, .93, m.grime);
    w._box(-13.26, 1.77, z, .07, .19, .58, m.ochre);
  }
  w._sign('SENDEHALLE  →', 'GLEIS 1', -10.52, 3.2, -39.90, 3.38, .54);
}

function serviceHatch(w) {
  const m = w.mat, x = 6.13;
  solid(w, x, 1.51, -39.87, 2.65, 3.02, .26, m.darkSteel);
  w._coverBox(x, 1.48, -39.69, 2.22, 2.72, .12, m.enamel);
  for (const dx of [-.97, .97]) w._box(x + dx, 1.48, -39.59, .12, 2.56, .09, m.steel);
  for (let j = 0; j < 6; j++) w._box(x, 2.05 + j * .09, -39.58, 1.25, .04, .11, m.grime);
  w._coverBox(x, 1.27, -39.52, 1.92, .12, .15, m.rust);
  w._sign('PRÜFSTAND IV', 'TRÄGERWELLE  /  4,8 MHz', 5.80, 3.62, -39.95, 3.62, .72);
}

// Each shade throws a pool onto equipment or the route around it.
const FITTINGS = [
  { x: -1.85, y: 4.89, z: -28.05, color: 0xe9aa70, intensity: 17, reach: 6.9, roof: 6.59, target: [-.8,1.5,-32] },
  { x: 4.74, y: 4.32, z: -36.75, color: 0x91aebb, intensity: 7, reach: 5.6, roof: 6.59, target: [3.9,.5,-38] },
  { x: -9.42, y: 3.16, z: -36.0, color: 0xe8ab73, intensity: 9, reach: 5.6, roof: 3.65, target: [-10.8,1.0,-39] },
  { x: -12.42, y: 2.96, z: -25.48, color: 0xbfa785, intensity: 7, reach: 4.7, roof: 3.65, target: [-12.1,.2,-26.8] },
];

function pendant(w, f) {
  const { x, y, z, roof } = f, m = w.mat;
  w._box(x, roof - .04, z, .42, .09, .42, m.darkSteel);
  w._pipe([x, y + .14, z], [x, roof, z], .036, m.grime);
  w._mesh(new THREE.CylinderGeometry(.14, .35, .19, 12), m.enamel, x, y + .12, z);
  w._mesh(new THREE.CylinderGeometry(.20, .12, .20, 12), f.color === 0x9ed8e7 ? m.coldGlass : m.lamp, x, y - .055, z);
  for (const dx of [-.15, .15]) w._box(x + dx, y - .07, z, .035, .24, .036, m.darkSteel);
  w._box(x, y - .19, z, .32, .03, .04, m.darkSteel);
}

export function lightNorthWing(w) {
  for (const f of FITTINGS) {
    const light = new THREE.SpotLight(f.color, f.intensity, f.reach, .55, .76, 2);
    light.position.set(f.x, f.y - .19, f.z);
    light.target.position.set(...f.target);
    w.scene.add(light, light.target);
  }
}

export function buildNorthWing(w) {
  wallJambs(w);
  wingShell(w);
  floorsAndFrames(w);
  transmitterCarriage(w);
  galleryEquipment(w);
  serviceHatch(w);
  for (const f of FITTINGS) pendant(w, f);
}
