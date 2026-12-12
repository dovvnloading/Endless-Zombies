// MP40 presentation asset for the faceted Dead Signal art direction.
// All geometry and animation values are local game-space art coordinates.
import * as THREE from '../vendor/three.module.js';

const colors = Object.freeze({
  blue:0x354247, steel:0x465354, edge:0x76817c, black:0x141b1c,
  bakelite:0x46342a, warm:0x624737, dark:0x302820,
  leather:0x414539, pad:0x60604d, canvas:0x354239, seam:0x71715b,
  brass:0xbba365, copper:0x906247, sight:0xb8b9a1,
});
const surfaces = {
  steel:{metalness:.72,roughness:.46}, wear:{metalness:.85,roughness:.31},
  recess:{metalness:.18,roughness:.83}, polymer:{metalness:.01,roughness:.73},
  leather:{metalness:0,roughness:.89}, cloth:{metalness:0,roughness:.98},
  brass:{metalness:.75,roughness:.37},
};
const names = {
  body:'MP40 / receiver, furniture and sights', bolt:'MP40 / moving action',
  magazine:'MP40 / magazine', hands:'MP40 / firing hand',
  supportHand:'MP40 / support hand', slide:'Unused slide', pump:'Unused pump',
  shell:'Unused shell', cartridge:'MP40 / magazine contents',
};
const poolSize = 3;
const mountParts = new Set(['body','bolt','magazine']);

function bevelBox() {
  const s = new THREE.Shape();
  s.moveTo(-.44,-.44); s.lineTo(.44,-.44); s.lineTo(.44,.44);
  s.lineTo(-.44,.44); s.closePath();
  const geometry = new THREE.ExtrudeGeometry(s,{depth:.88,bevelEnabled:true,
    bevelThickness:.06,bevelSize:.06,bevelSegments:1,steps:1,curveSegments:1});
  geometry.translate(0,0,-.44); geometry.clearGroups();
  return geometry;
}

export function buildMP40(rackMaterial = null) {
  const mounted = rackMaterial !== null, group = new THREE.Group();
  group.name = mounted ? 'MP40 / rack display' : 'MP40 / submachine gun';
  const rig = Object.fromEntries(Object.entries(names).map(([key,name])=>{
    const g = new THREE.Group(); g.name = name; return [key,g];
  }));
  const geometry = {box:bevelBox(), tube:new THREE.CylinderGeometry(.5,.5,1,12,1)};
  const materials = mounted ? {} : Object.fromEntries(Object.entries(surfaces)
    .map(([name,params])=>[name,new THREE.MeshStandardMaterial(params)]));
  const batches = new Map(), transform = new THREE.Object3D(), instanceMeshes = [];
  const c=colors;
  function add(part,surface,color,center,size,rotation=[0,0,0],shape='box') {
    if(mounted&&!mountParts.has(part))return;
    const key=[part,mounted?'rack':surface,shape].join('/');
    if(!batches.has(key))batches.set(key,{part,surface,shape,cells:[]});
    transform.position.set(...center); transform.scale.set(...size);
    transform.rotation.set(...rotation); transform.updateMatrix();
    batches.get(key).cells.push({matrix:transform.matrix.clone(),color:new THREE.Color(color)});
  }
  const box=add;
  const tube=(part,surface,color,x,y,z,diameter,length)=>add(part,surface,color,
    [x,y,z],[diameter,length,diameter],[Math.PI/2,0,0],'tube');
  const pin=(part,surface,color,x,y,z,diameter,depth)=>add(part,surface,color,
    [x,y,z],[diameter,depth,diameter],[0,0,Math.PI/2],'tube');

  // Long faceted receiver, separate side recess, dark furniture and a stock
  // silhouette. Wear is authored on exposed corners, not randomized noise.
  tube('body','steel',c.blue,0,.035,-.185,.123,.392);
  box('body','steel',c.steel,[0,-.025,-.185],[.116,.054,.368]);
  box('body','polymer',c.bakelite,[0,-.055,-.245],[.110,.048,.240]);
  for(const side of [-1,1]){
    box('body','polymer',c.warm,[side*.055,-.050,-.251],[.009,.032,.222]);
    for(let i=0;i<5;i++)box('body','polymer',c.dark,[side*.061,-.050,-.340+i*.041],[.004,.020,.006]);
    box('body','wear',c.edge,[side*.053,.077,-.194],[.006,.008,.340]);
    box('body','steel',c.steel,[side*.052,-.004,.006],[.020,.047,.074]);
    pin('body','wear',c.edge,side*.064,-.005,.009,.016,.006);
    pin('body','steel',c.steel,side*.062,-.025,-.243,.016,.006);
    box('body','steel',c.steel,[side*.061,-.012,.178],[.018,.026,.321]);
    box('body','wear',c.edge,[side*.069,-.002,.174],[.005,.006,.305]);
  }
  tube('body','steel',c.steel,0,.035,.016,.132,.055);
  tube('body','steel',c.blue,0,.045,-.538,.066,.366);
  tube('body','wear',c.edge,0,.045,-.363,.091,.031);
  tube('body','steel',c.steel,0,.045,-.393,.086,.043);
  tube('body','steel',c.blue,0,.045,-.728,.091,.075);
  tube('body','wear',c.edge,0,.045,-.785,.094,.028);
  tube('body','recess',c.black,0,.045,-.802,.055,.010);
  box('body','steel',c.blue,[0,-.002,-.567],[.027,.023,.277]);
  box('body','steel',c.steel,[0,-.005,-.699],[.060,.034,.046]);

  // Readable sight silhouette: notch, blade and protective arch leave a clear
  // central aperture at the established .145 game-space aim height.
  box('body','steel',c.steel,[0,.107,-.042],[.111,.031,.080]);
  for(const x of [-.033,.033]){
    box('body','steel',c.steel,[x,.139,-.041],[.024,.040,.032]);
    box('body','wear',c.edge,[x,.151,-.026],[.013,.008,.003]);
  }
  box('body','steel',c.steel,[0,.094,-.680],[.087,.039,.046]);
  for(const x of [-.043,.043]){
    box('body','steel',c.steel,[x,.135,-.680],[.017,.065,.033]);
    box('body','wear',c.edge,[x,.154,-.663],[.008,.028,.003]);
  }
  box('body','steel',c.steel,[0,.174,-.680],[.090,.017,.034]);
  box('body','wear',c.sight,[0,.126,-.681],[.014,.037,.024]);
  box('body','wear',c.edge,[0,.183,-.680],[.066,.003,.031]);

  // Recessed dark action slot and moving highlighted action detail.
  // The visual rig is independent of gameplay timing and hit detection.
  box('body','recess',c.black,[.061,.042,-.151],[.006,.044,.183]);
  box('body','wear',c.edge,[.065,.066,-.150],[.005,.006,.178]);
  box('body','steel',c.steel,[.064,.018,-.150],[.006,.007,.176]);
  box('bolt','wear',c.edge,[.068,.043,-.167],[.009,.027,.081]);
  box('bolt','steel',c.steel,[.092,.042,-.112],[.064,.023,.025]);
  pin('bolt','steel',c.blue,.129,.042,-.112,.035,.023);
  pin('bolt','wear',c.edge,.143,.042,-.112,.022,.003);
  for(let i=0;i<4;i++)box('body','wear',c.edge,[-.062,.022,-.096-i*.014],[.002,.007,.008]);

  // Sculpted grip, open trigger guard, magazine collar, and stock heel.
  box('body','polymer',c.bakelite,[0,-.127,.068],[.098,.215,.125],[.15,0,0]);
  for(const s of [-1,1]){
    box('body','polymer',c.warm,[s*.051,-.119,.066],[.009,.171,.091],[.15,0,0]);
    for(let i=0;i<6;i++)box('body','polymer',c.dark,[s*.057,-.056-i*.025,.068],[.003,.007,.078],[.15,0,0]);
    pin('body','wear',c.edge,s*.059,-.187,.070,.014,.005);
  }
  box('body','steel',c.steel,[0,-.239,.084],[.103,.018,.119]);
  box('body','steel',c.blue,[0,-.092,-.018],[.086,.020,.122]);
  box('body','steel',c.blue,[0,-.063,-.078],[.086,.060,.018],[.18,0,0]);
  box('body','wear',c.edge,[0,-.050,-.033],[.024,.058,.020],[-.28,0,0]);
  box('body','steel',c.steel,[0,-.048,-.171],[.110,.073,.132]);
  box('body','wear',c.edge,[0,-.086,-.171],[.103,.012,.123]);
  box('body','steel',c.blue,[0,-.014,.349],[.154,.084,.022]);
  for(let i=0;i<4;i++)box('body','recess',c.black,[0,-.041+i*.018,.362],[.132,.005,.004]);

  // Separate magazine with pressed ribs, dark floor plate and a readable top.
  box('magazine','steel',c.blue,[0,-.203,-.171],[.078,.293,.103]);
  box('magazine','wear',c.edge,[0,-.056,-.171],[.082,.014,.108]);
  box('magazine','recess',c.black,[0,-.047,-.171],[.063,.005,.080]);
  box('magazine','steel',c.steel,[0,-.352,-.171],[.090,.018,.118]);
  for(const s of [-1,1]){
    for(const z of [-.201,-.141])box('magazine','wear',c.edge,[s*.040,-.199,z],[.005,.252,.007]);
    for(let i=0;i<5;i++)box('magazine','recess',c.black,[s*.043,-.109-i*.045,-.171],[.003,.011,.014]);
  }
  tube('cartridge','brass',c.brass,0,-.042,-.175,.017,.062);
  tube('cartridge','brass',c.copper,0,-.042,-.210,.015,.014);

  // Original faceted glove and canvas sleeve forms, with separate knuckles,
  // thumbs and seams. The support grip is posed independently during reload.
  box('hands','leather',c.leather,[.027,-.166,.098],[.120,.116,.139],[.13,0,-.09]);
  for(let i=0;i<4;i++){
    const y=-.126-i*.025;
    box('hands','leather',c.leather,[.064,y,.036],[.055,.022,.067],[.12,0,-.12]);
    box('hands','leather',c.pad,[.081,y,.055],[.026,.018,.041],[.12,0,-.12]);
    box('hands','recess',c.black,[.065,y-.011,.040],[.027,.003,.038]);
  }
  box('hands','leather',c.pad,[.009,-.099,-.007],[.038,.034,.078],[-.25,0,-.18]);
  box('hands','leather',c.leather,[-.021,-.117,.084],[.046,.039,.080],[.14,0,.28]);
  box('hands','cloth',c.canvas,[.081,-.245,.237],[.154,.151,.268],[.19,0,-.12]);
  box('hands','leather',c.leather,[.052,-.209,.155],[.148,.113,.041],[.19,0,-.12]);
  for(let i=0;i<4;i++)box('hands','cloth',c.seam,[.104,-.191-i*.016,.185+i*.025],[.063,.005,.015],[.19,0,-.12]);
  box('supportHand','leather',c.leather,[-.035,-.108,-.297],[.157,.099,.163],[.08,0,.18]);
  for(let i=0;i<4;i++){
    const z=-.350+i*.033;
    box('supportHand','leather',c.leather,[-.085,-.054,z],[.045,.078,.025],[0,0,-.12]);
    box('supportHand','leather',c.pad,[-.104,-.045,z],[.019,.034,.022]);
  }
  box('supportHand','leather',c.pad,[.028,-.082,-.335],[.054,.041,.076],[.18,0,-.28]);
  box('supportHand','cloth',c.canvas,[-.150,-.231,-.133],[.151,.150,.285],[.40,0,.22]);
  box('supportHand','leather',c.leather,[-.110,-.169,-.232],[.135,.112,.043],[.40,0,.22]);
  for(let i=0;i<5;i++)box('supportHand','cloth',c.seam,[-.174,-.174-i*.012,-.213+i*.030],[.061,.005,.015],[.40,0,.22]);

  for(const {part,surface,shape,cells} of batches.values()){
    const mesh=new THREE.InstancedMesh(geometry[shape],mounted?rackMaterial:materials[surface],cells.length);
    mesh.name=names[part]+' / '+(mounted?'rack':surface);
    cells.forEach((cell,i)=>{mesh.setMatrixAt(i,cell.matrix);mesh.setColorAt(i,cell.color);});
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    mesh.frustumCulled=mounted;mesh.castShadow=mounted;mesh.receiveShadow=mounted;
    rig[part].add(mesh);instanceMeshes.push(mesh);
  }
  group.add(rig.body,rig.magazine,rig.bolt);
  const cases=[];
  if(!mounted){
    group.add(rig.hands,rig.supportHand,rig.slide,rig.pump);
    rig.supportHand.add(rig.shell);rig.shell.visible=false;
    rig.magazine.add(rig.cartridge);rig.cartridge.visible=false;
    // Reuse shared mesh resources for a fixed pool of overlapping shot effects.
    for(let i=0;i<poolSize;i++){
      const g=new THREE.Group();g.name='MP40 / cosmetic case '+i;
      for(const [surface,z,diameter,length] of [['brass',0,.016,.039],['wear',-.020,.015,.004],['recess',.020,.010,.003]]){
        const mesh=new THREE.Mesh(geometry.tube,materials[surface]);
        // Instance colors apply to the weapon geometry; use the material's
        // neutral base here and tint the entire case via dedicated material.
        mesh.scale.set(diameter,length,diameter);mesh.rotation.x=Math.PI/2;mesh.position.z=z;
        g.add(mesh);
      }
      group.add(g);g.visible=false;cases.push(g);
    }
    const caseMaterials=[
      new THREE.MeshStandardMaterial({...surfaces.brass,color:c.brass}),
      new THREE.MeshStandardMaterial({...surfaces.wear,color:c.edge}),
      new THREE.MeshStandardMaterial({...surfaces.recess,color:c.black}),
    ];
    for(const g of cases)g.children.forEach((mesh,i)=>{mesh.material=caseMaterials[i];});
    materials.caseBrass=caseMaterials[0];materials.caseRim=caseMaterials[1];materials.caseMouth=caseMaterials[2];
  }
  group.userData={...rig,mesh:rig.body,muzzleZ:-.812,muzzleY:.045,
    cases,instanceMeshes,ownedGeometries:Object.values(geometry),ownedMaterials:Object.values(materials)};
  return group;
}

export function disposeMP40(model){
  const rig=model.userData;
  for(const mesh of rig.instanceMeshes)mesh.dispose();
  for(const material of rig.ownedMaterials)material.dispose();
  for(const geometry of rig.ownedGeometries)geometry.dispose();
}

// Pure age-based trajectory: moving to a different pool slot on the next
// shot cannot change the previous case's path.
export function sampleMP40Case(age){
  const t=Number.isFinite(age)?age:-1;
  const a=Math.max(0,Math.min(.183,t-.012));
  return {visible:t>=.012&&t<.195,
    x:.071+a*1.23,y:.044+a*.82-4.1*a*a,z:-.157+a*.52,
    pitch:a*23,yaw:a*17,roll:a*31};
}
