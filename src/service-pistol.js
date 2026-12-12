// Authored procedural service-pistol viewmodel. Dimensions are scene-space art
// units, not physical specifications. The faceted silhouette belongs to the
// bunker’s voxel world; narrow bevels and material response carry the close-up.
import * as THREE from '../vendor/three.module.js';

const TAU = Math.PI * 2;
const PALETTE = Object.freeze({
  blue: 0x35444a, frame: 0x394347, edge: 0x687477, shadow: 0x161e21,
  iron: 0x4e5859, silver: 0x8a9290, black: 0x111719,
  wood: 0x60402b, woodDark: 0x40291e, woodLight: 0x825538,
  leather: 0x393c32, leatherEdge: 0x555546, cloth: 0x38433b,
  seam: 0x626355, brass: 0xb79a56, copper: 0x97684a, ivory: 0xc7c3a5,
});
const SURFACES = Object.freeze({
  steel: { roughness: .43, metalness: .77 },
  wear: { roughness: .30, metalness: .82 },
  recess: { roughness: .76, metalness: .25 },
  wood: { roughness: .77, metalness: .03 },
  leather: { roughness: .88, metalness: .015 },
  cloth: { roughness: .98, metalness: 0 },
  brass: { roughness: .40, metalness: .70 },
});
const PARTS = ['body', 'slide', 'magazine', 'hands', 'supportHand',
  'pump', 'bolt', 'shell', 'cartridge', 'ejecta'];
const partNames = {
  body: 'M1911 / forged frame', slide: 'M1911 / slide and sight line',
  magazine: 'M1911 / detachable magazine', hands: 'M1911 / firing hand',
  supportHand: 'M1911 / support hand', pump: 'Unused pump', bolt: 'Unused bolt',
  shell: 'Unused loading shell', cartridge: 'Magazine cartridge detail',
  ejecta: 'M1911 / cosmetic ejection',
};

function bevelGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-.44, -.44); shape.lineTo(.44, -.44);
  shape.lineTo(.44, .44); shape.lineTo(-.44, .44); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: .88, bevelEnabled: true, bevelSize: .06, bevelThickness: .06,
    bevelSegments: 1, steps: 1, curveSegments: 1,
  });
  geometry.translate(0, 0, -.44);
  // ExtrudeGeometry emits two material groups. A single surface is used here.
  geometry.clearGroups();
  return geometry;
}

// One instance draw per part/surface/primitive, not a separate mesh per rivet.
// The same authored parts are reused for the rack model, without hands/effects.
export function buildServicePistol(rackMaterial = null) {
  const mounted = rackMaterial !== null;
  const group = new THREE.Group();
  group.name = mounted ? 'M1911 / rack display' : 'M1911 / service pistol';
  const rig = Object.fromEntries(PARTS.map(name => {
    const part = new THREE.Group(); part.name = partNames[name];
    return [name, part];
  }));
  const geometries = {
    bevel: bevelGeometry(),
    cylinder: new THREE.CylinderGeometry(.5, .5, 1, 10, 1),
  };
  const materials = mounted ? {} : Object.fromEntries(Object.entries(SURFACES)
    .map(([name, options]) => [name, new THREE.MeshStandardMaterial(options)]));
  const batches = new Map(), transform = new THREE.Object3D();
  const instanceMeshes = [];
  function add(part, surface, color, center, size, rotation = [0, 0, 0], shape = 'bevel') {
    if (mounted && !['body', 'slide', 'magazine'].includes(part)) return;
    const key = [part, mounted ? 'rack' : surface, shape].join('/');
    if (!batches.has(key)) batches.set(key, { part, surface, shape, cells: [] });
    transform.position.set(...center); transform.scale.set(...size);
    transform.rotation.set(...rotation); transform.updateMatrix();
    batches.get(key).cells.push({ matrix: transform.matrix.clone(), color: new THREE.Color(color) });
  }
  const box = add;
  const disk = (part, surface, color, x, y, z, diameter, depth) =>
    add(part, surface, color, [x,y,z], [diameter,depth,diameter], [Math.PI / 2,0,0], 'cylinder');

  const p = PALETTE;
  // Stable frame, shaped dust cover, grip, and a genuinely open guard silhouette.
  box('body','steel',p.frame,[0,.007,-.105],[.098,.060,.344]);
  box('body','steel',p.blue,[0,-.026,-.196],[.087,.036,.156]);
  box('body','wear',p.edge,[0,.033,-.115],[.101,.008,.326]);
  box('body','steel',p.iron,[0,-.025,.043],[.103,.063,.117]);
  box('body','steel',p.frame,[0,-.107,.044],[.080,.213,.123],[.10,0,0]);
  box('body','recess',p.shadow,[0,-.213,.052],[.072,.031,.102]);
  box('body','steel',p.blue,[0,-.063,-.139],[.091,.086,.021],[.20,0,0]);
  box('body','steel',p.blue,[0,-.110,-.089],[.095,.022,.119],[-.06,0,0]);
  box('body','steel',p.frame,[0,-.081,-.026],[.089,.072,.027],[-.32,0,0]);
  box('body','wear',p.iron,[0,-.048,-.080],[.028,.066,.020],[-.25,0,0]);
  box('body','steel',p.iron,[0,.048,.092],[.032,.068,.038],[-.24,0,0]);
  box('body','steel',p.shadow,[0,-.092,.108],[.083,.163,.021],[.10,0,0]);
  disk('body','steel',p.iron,0,.050,-.252,.065,.125);
  disk('body','wear',p.silver,0,.050,-.309,.064,.015);
  disk('body','recess',p.black,0,.050,-.319,.046,.004);
  box('body','steel',p.silver,[0,.068,-.082],[.070,.039,.082]);

  for (const s of [-1,1]) {
    // Separate walnut scales, inset checkering, screws and subdued edge wear.
    box('body','wood',p.woodDark,[s*.045,-.105,.045],[.016,.179,.100],[.10,0,0]);
    box('body','wood',p.wood,[s*.055,-.104,.044],[.010,.163,.085],[.10,0,0]);
    for (let row=0;row<9;row++) for(let col=0;col<4;col++) {
      if ((row===0 || row===8) && (col===0 || col===3)) continue;
      const y=-.043-row*.015, z=.020+col*.016+(row%2)*.004;
      box('body','wood',(row+col)%3===0?p.woodLight:p.woodDark,
        [s*.061,y,z],[.0038,.010,.010],[Math.PI/4,0,0]);
    }
    for (const y of [-.035,-.181]) {
      add('body','wear',p.iron,[s*.062,y,.048],[.016,.005,.016],[0,0,Math.PI/2],'cylinder');
      box('body','recess',p.black,[s*.065,y,.048],[.003,.002,.010]);
    }
    box('body','steel',p.iron,[s*.053,.015,.018],[.012,.021,.065]);
    box('body','wear',p.edge,[s*.061,.016,.036],[.006,.017,.022]);
    box('body','recess',p.shadow,[s*.054,-.010,-.035],[.008,.014,.020]);
  }
  // Moving slide, recessed side port, continuous roof and readable sight notch.
  box('slide','steel',p.blue,[0,.084,-.201],[.108,.069,.182]);
  box('slide','steel',p.blue,[0,.084,.022],[.108,.069,.096]);
  box('slide','steel',p.frame,[-.047,.083,-.080],[.014,.069,.085]);
  box('slide','steel',p.blue,[.047,.055,-.080],[.014,.013,.085]);
  box('slide','steel',p.blue,[0,.112,-.080],[.102,.013,.085]);
  box('slide','recess',p.shadow,[.044,.077,-.079],[.004,.023,.078]);
  for (const s of [-1,1]) {
    box('slide','wear',p.edge,[s*.051,.114,-.198],[.006,.005,.172]);
    box('slide','wear',p.edge,[s*.051,.114,.018],[.006,.005,.088]);
    box('slide','wear',p.iron,[s*.054,.055,-.195],[.004,.006,.170]);
    for (let i=0;i<7;i++) {
      const z=-.015+i*.012;
      box('slide','recess',p.shadow,[s*.055,.085,z],[.004,.047,.005],[.12,0,0]);
      box('slide','wear',p.edge,[s*.057,.085,z+.004],[.003,.043,.002],[.12,0,0]);
    }
    // Small stamped service marks and worn shoulders, not noisy random cubes.
    for (let i=0;i<5;i++) box('slide','wear',p.iron,
      [s*.055,.078,-.243+i*.011],[.002,.006,.006]);
  }
  box('slide','wear',p.edge,[.055,.103,-.082],[.006,.009,.071]);
  disk('slide','steel',p.iron,0,.050,-.299,.083,.018);
  disk('slide','recess',p.shadow,0,.050,-.310,.066,.006);
  box('slide','steel',p.frame,[0,.118,.043],[.096,.012,.038]);
  for(const s of [-1,1]) {
    box('slide','steel',p.iron,[s*.033,.134,.043],[.025,.026,.031]);
    box('slide','wear',p.ivory,[s*.032,.135,.060],[.009,.009,.003]);
  }
  box('slide','steel',p.iron,[0,.126,-.254],[.016,.022,.026]);
  box('slide','wear',p.ivory,[0,.132,-.239],[.008,.008,.003]);

  // Removable magazine with a sculpted heel, dark top and distinct contents.
  box('magazine','steel',p.iron,[0,-.113,.044],[.062,.221,.084],[.10,0,0]);
  box('magazine','steel',p.blue,[0,-.229,.056],[.085,.019,.111]);
  box('magazine','wear',p.edge,[0,-.220,.055],[.082,.005,.100]);
  box('magazine','recess',p.black,[0,-.003,.032],[.048,.012,.071]);
  for(const s of [-1,1]) {
    box('magazine','wear',p.edge,[s*.032,-.115,.020],[.004,.178,.007],[.10,0,0]);
    for(let i=0;i<5;i++) box('magazine','recess',p.shadow,
      [s*.033,-.045-i*.031,.046+i*.003],[.003,.009,.013]);
  }
  disk('cartridge','brass',p.brass,0,.005,.035,.019,.050);
  disk('cartridge','brass',p.copper,0,.005,.008,.018,.013);

  // Hand forms are intentionally faceted but anatomically layered: palm,
  // segmented fingers, knuckle pads, thumb, cuff, fabric folds and seam.
  box('hands','leather',p.leather,[.026,-.161,.091],[.112,.114,.134],[-.06,0,-.12]);
  for(let i=0;i<4;i++) {
    const y=-.122-i*.024;
    box('hands','leather',p.leather,[.058,y,.030],[.059,.022,.068],[.08,0,-.10]);
    box('hands','leather',p.leatherEdge,[.077,y,.060],[.027,.017,.043],[0,0,-.12]);
    box('hands','recess',p.shadow,[.065,y-.011,.037],[.032,.003,.039]);
  }
  box('hands','leather',p.leatherEdge,[.005,-.102,-.006],[.041,.036,.091],[-.25,0,-.2]);
  box('hands','leather',p.leather,[-.023,-.116,.081],[.048,.041,.079],[.15,0,.3]);
  box('hands','cloth',p.cloth,[.078,-.246,.227],[.153,.146,.269],[.18,0,-.13]);
  box('hands','leather',p.leather,[.052,-.209,.143],[.151,.107,.041],[.18,0,-.13]);
  for(let i=0;i<4;i++) box('hands','cloth',p.seam,[.100,-.194-i*.013,.172+i*.029],[.068,.006,.014],[.18,0,-.13]);
  box('supportHand','leather',p.leather,[-.078,-.176,.064],[.095,.108,.131],[.08,0,.13]);
  for(let i=0;i<4;i++) {
    const y=-.134-i*.022;
    box('supportHand','leather',p.leatherEdge,[-.077,y,.003],[.067,.019,.065],[.13,0,.15]);
    box('supportHand','recess',p.shadow,[-.081,y-.010,.018],[.055,.003,.040]);
  }
  box('supportHand','leather',p.leatherEdge,[-.049,-.114,.047],[.041,.037,.084],[.16,0,.35]);
  box('supportHand','cloth',p.cloth,[-.151,-.254,.225],[.142,.144,.278],[.18,0,.22]);
  box('supportHand','leather',p.leather,[-.120,-.216,.135],[.137,.106,.043],[.18,0,.22]);
  for(let i=0;i<4;i++) box('supportHand','cloth',p.seam,[-.173,-.204-i*.012,.165+i*.031],[.061,.006,.014],[.18,0,.22]);
  // A cosmetic spent case, carried by a presentation-only time sample.
  disk('ejecta','brass',p.brass,0,0,0,.018,.043);
  disk('ejecta','wear',p.iron,0,0,-.022,.015,.003);
  disk('ejecta','recess',p.shadow,0,0,.022,.012,.003);

  for(const {part,surface,shape,cells} of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometries[shape], mounted ? rackMaterial : materials[surface], cells.length);
    mesh.name = partNames[part] + ' / ' + (mounted ? 'rack' : surface);
    cells.forEach((cell,i)=>{mesh.setMatrixAt(i,cell.matrix);mesh.setColorAt(i,cell.color);});
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = mounted; mesh.castShadow = mounted; mesh.receiveShadow = mounted;
    rig[part].add(mesh); instanceMeshes.push(mesh);
  }
  group.add(rig.body,rig.slide,rig.magazine);
  if(!mounted) {
    group.add(rig.hands,rig.supportHand,rig.pump,rig.bolt,rig.ejecta);
    rig.supportHand.add(rig.shell); rig.magazine.add(rig.cartridge);
    rig.shell.visible = false; rig.ejecta.visible = false; rig.cartridge.visible = false;
  }
  group.userData = {
    ...rig, mesh: rig.body, muzzleY: .05, muzzleZ: -.321, instanceMeshes,
    ownedMaterials: Object.values(materials), ownedGeometries: Object.values(geometries),
  };
  return group;
}

export function disposeServicePistol(model) {
  for(const mesh of model.userData.instanceMeshes) mesh.dispose();
  for(const material of model.userData.ownedMaterials) material.dispose();
  for(const geometry of model.userData.ownedGeometries) geometry.dispose();
}

// This object never affects ammunition, hit rays, or collision. It is sampled
// from shot age, so a skipped frame cannot leave a persistent particle.
export function samplePistolEjecta(age) {
  const t = Number.isFinite(age) ? age : -1;
  const visible = t >= .014 && t < .19;
  const a = Math.max(0, Math.min(.176, t-.014));
  return {
    visible, x: .058 + a*.88, y: .079 + a*.74 - 4.8*a*a,
    z: -.073 + a*.49, pitch: a*TAU*3, yaw: a*TAU*2, roll: a*TAU*4,
  };
}
