// M97 presentation asset. All coordinates are stylized scene-space art units.
// The faceted forms and restrained patina match the bunker environment.
import * as THREE from '../vendor/three.module.js';

const c=Object.freeze({
  steel:0x404b4d, blue:0x303b40, edge:0x7d8580, dark:0x141a1b,
  walnut:0x63452e, grain:0x412d21, warm:0x896344,
  glove:0x44463a, pad:0x63624e, canvas:0x354139, seam:0x77735b,
  brass:0xb49a59, red:0x923e30, spent:0x61382d, ivory:0xc7c3a0,
});
const surfaces={
  steel:{metalness:.63,roughness:.47}, wear:{metalness:.78,roughness:.32},
  recess:{metalness:.15,roughness:.83}, wood:{metalness:.02,roughness:.78},
  leather:{metalness:0,roughness:.87}, cloth:{metalness:0,roughness:.98},
  brass:{metalness:.67,roughness:.4}, paper:{metalness:0,roughness:.86},
};
const names={
  body:'M97 / receiver and walnut stock',pump:'M97 / ribbed fore-end',
  bolt:'M97 / moving action',hands:'M97 / firing hand',
  supportHand:'M97 / support hand',shell:'M97 / loading shell',
  ejecta:'M97 / spent shell',slide:'Unused slide',magazine:'Unused magazine',
};
const rackParts=new Set(['body','pump','bolt']);

function beveledBox(){
  const outline=new THREE.Shape();
  outline.moveTo(-.44,-.44);outline.lineTo(.44,-.44);
  outline.lineTo(.44,.44);outline.lineTo(-.44,.44);outline.closePath();
  const geometry=new THREE.ExtrudeGeometry(outline,{depth:.88,bevelEnabled:true,
    bevelThickness:.06,bevelSize:.06,bevelSegments:1,steps:1,curveSegments:1});
  geometry.translate(0,0,-.44);geometry.clearGroups();return geometry;
}
function ring(){
  const outline=new THREE.Shape(),hole=new THREE.Path();
  // A faceted, visibly open muzzle rather than a black decal on a solid cube.
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,x=.5*Math.cos(a),y=.5*Math.sin(a);
    if(i===0)outline.moveTo(x,y);else outline.lineTo(x,y);
  }
  outline.closePath();
  for(let i=11;i>=0;i--){
    const a=i*Math.PI/6,x=.34*Math.cos(a),y=.34*Math.sin(a);
    if(i===11)hole.moveTo(x,y);else hole.lineTo(x,y);
  }
  hole.closePath();outline.holes.push(hole);
  const geometry=new THREE.ExtrudeGeometry(outline,{depth:1,bevelEnabled:false,
    steps:1,curveSegments:1});
  geometry.translate(0,0,-.5);geometry.clearGroups();return geometry;
}

export function buildTrenchShotgun(rackMaterial=null){
  const mounted=rackMaterial!==null,group=new THREE.Group();
  group.name=mounted?'M97 / rack display':'M97 / trench shotgun';
  const rig=Object.fromEntries(Object.entries(names).map(([key,name])=>{
    const node=new THREE.Group();node.name=name;return [key,node];
  }));
  const geometry={box:beveledBox(),tube:new THREE.CylinderGeometry(.5,.5,1,12,1),
    ring:ring()};
  const materials=mounted?{}:Object.fromEntries(Object.entries(surfaces)
    .map(([key,value])=>[key,new THREE.MeshStandardMaterial(value)]));
  const batches=new Map(),transform=new THREE.Object3D(),instanceMeshes=[];
  function box(part,surface,color,center,size,rotation=[0,0,0],shape='box'){
    if(mounted&&!rackParts.has(part))return;
    const key=[part,mounted?'rack':surface,shape].join('/');
    if(!batches.has(key))batches.set(key,{part,surface,shape,cells:[]});
    transform.position.set(...center);transform.scale.set(...size);
    transform.rotation.set(...rotation);transform.updateMatrix();
    batches.get(key).cells.push({matrix:transform.matrix.clone(),color:new THREE.Color(color)});
  }
  const tube=(part,surface,color,x,y,z,diameter,length)=>box(part,surface,color,
    [x,y,z],[diameter,length,diameter],[Math.PI/2,0,0],'tube');
  const pin=(part,surface,color,x,y,z,diameter,depth)=>box(part,surface,color,
    [x,y,z],[diameter,depth,diameter],[0,0,Math.PI/2],'tube');

  // Receiver silhouette, layered side plates, controlled edge highlights.
  box('body','steel',c.blue,[0,.005,-.145],[.120,.146,.295]);
  box('body','steel',c.steel,[0,.074,-.147],[.111,.030,.284]);
  box('body','steel',c.steel,[0,-.069,-.147],[.104,.022,.282]);
  for(const s of [-1,1]){
    box('body','wear',c.edge,[s*.058,.068,-.149],[.006,.008,.265]);
    box('body','wear',c.steel,[s*.060,-.055,-.145],[.006,.008,.262]);
    for(const z of [-.037,-.251])pin('body','wear',c.edge,s*.062,-.018,z,.016,.006);
    for(let i=0;i<4;i++)box('body','wear',c.steel,[s*.062,.010,-.226+i*.011],[.002,.008,.006]);
  }
  box('body','recess',c.dark,[.062,.026,-.123],[.006,.065,.140]);
  box('body','wear',c.edge,[.067,.060,-.123],[.005,.007,.143]);
  box('body','steel',c.steel,[.066,-.009,-.123],[.005,.009,.143]);
  box('body','recess',c.dark,[0,-.083,-.135],[.070,.004,.130]);
  box('bolt','wear',c.edge,[.070,.027,-.149],[.012,.044,.083]);
  box('bolt','steel',c.steel,[.078,.025,-.120],[.007,.025,.027]);

  // Long dark silhouette, open muzzle, warm stock with longitudinal grain.
  tube('body','steel',c.blue,0,.061,-.606,.070,.657);
  tube('body','steel',c.steel,0,-.027,-.552,.057,.596);
  tube('body','wear',c.edge,0,.061,-.305,.092,.034);
  tube('body','steel',c.steel,0,.061,-.923,.075,.037);
  box('body','wear',c.edge,[0,.061,-.948],[.075,.075,.019],[0,0,0],'ring');
  tube('body','recess',c.dark,0,.061,-.937,.048,.004);
  tube('body','steel',c.steel,0,-.027,-.854,.065,.026);
  box('body','steel',c.steel,[0,.058,.018],[.100,.052,.066]);
  box('body','wood',c.walnut,[0,-.026,.102],[.107,.145,.224],[.17,0,0]);
  box('body','wood',c.walnut,[0,-.075,.243],[.124,.182,.225],[.10,0,0]);
  box('body','wood',c.warm,[0,.005,.260],[.112,.041,.188],[.10,0,0]);
  for(const s of [-1,1]){
    for(let i=0;i<5;i++)box('body','wood',i%2?c.grain:c.warm,
      [s*.063,-.031-i*.026,.245],[.003,.004,.175-i*.009],[.10,0,0]);
    pin('body','steel',c.steel,s*.064,-.086,.295,.018,.005);
  }
  box('body','steel',c.blue,[0,-.078,.353],[.126,.178,.018],[.10,0,0]);
  for(let i=0;i<6;i++)box('body','recess',c.dark,[0,-.145+i*.026,.364],[.111,.007,.004],[.10,0,0]);
  box('body','steel',c.blue,[0,-.139,-.035],[.085,.018,.127]);
  box('body','steel',c.blue,[0,-.109,-.090],[.084,.065,.020],[.15,0,0]);
  box('body','steel',c.blue,[0,-.114,.020],[.083,.066,.019],[-.25,0,0]);
  box('body','wear',c.edge,[0,-.104,-.035],[.023,.054,.020],[-.27,0,0]);

  // Front bead and rear shoulder leave the center of the sight picture open.
  box('body','steel',c.steel,[0,.085,-.084],[.108,.020,.081]);
  for(const x of [-.039,.039])box('body','steel',c.steel,[x,.105,-.085],[.018,.024,.025]);
  box('body','steel',c.steel,[0,.098,-.875],[.023,.019,.027]);
  tube('body','brass',c.ivory,0,.112,-.875,.016,.016);

  // Ribbed fore-end with contrasting grooves. One moving group owns the
  // entire silhouette, so all details follow the same animation.
  tube('pump','wood',c.walnut,0,-.005,-.478,.120,.249);
  for(let i=0;i<8;i++){
    const z=-.371-i*.030;
    tube('pump','wood',c.grain,0,-.005,z,.123,.009);
    tube('pump','wood',c.warm,0,-.005,z-.009,.124,.006);
  }
  for(const s of [-1,1])box('pump','steel',c.steel,[s*.050,-.028,-.299],[.011,.019,.319]);
  tube('pump','wood',c.warm,0,-.005,-.606,.122,.012);
  tube('pump','wood',c.grain,0,-.005,-.354,.122,.012);

  // Hands and sleeves have separate matte material response and sculpted
  // segments; the front hand travels exactly with the fore-end during cycling.
  box('hands','leather',c.glove,[.023,-.111,.083],[.134,.115,.146],[.13,0,-.14]);
  for(let i=0;i<4;i++){
    const y=-.083-i*.025;
    box('hands','leather',c.glove,[.061,y,.031],[.063,.021,.078],[.13,0,-.12]);
    box('hands','leather',c.pad,[.083,y,.056],[.026,.018,.041],[.13,0,-.12]);
  }
  box('hands','leather',c.pad,[.012,-.068,-.003],[.039,.036,.087],[-.22,0,-.18]);
  box('hands','leather',c.glove,[-.030,-.072,.089],[.045,.041,.081],[.14,0,.25]);
  box('hands','cloth',c.canvas,[.079,-.205,.239],[.157,.147,.282],[.20,0,-.12]);
  box('hands','leather',c.glove,[.054,-.169,.153],[.150,.112,.043],[.20,0,-.12]);
  for(let i=0;i<4;i++)box('hands','cloth',c.seam,[.102,-.153-i*.016,.183+i*.029],[.065,.005,.015],[.20,0,-.12]);
  box('supportHand','leather',c.glove,[-.032,-.105,-.475],[.153,.104,.171],[.08,0,.16]);
  for(let i=0;i<4;i++){
    const z=-.532+i*.035;
    box('supportHand','leather',c.glove,[-.082,-.052,z],[.046,.086,.027],[0,0,-.13]);
    box('supportHand','leather',c.pad,[-.105,-.039,z],[.019,.035,.023]);
  }
  box('supportHand','leather',c.pad,[.033,-.081,-.509],[.052,.040,.079],[.14,0,-.23]);
  box('supportHand','cloth',c.canvas,[-.148,-.226,-.303],[.157,.150,.306],[.39,0,.19]);
  box('supportHand','leather',c.glove,[-.109,-.162,-.408],[.135,.114,.045],[.39,0,.19]);
  for(let i=0;i<5;i++)box('supportHand','cloth',c.seam,[-.172,-.176-i*.012,-.387+i*.030],[.061,.005,.015],[.39,0,.19]);

  // Cosmetic fresh shell is attached to the hand; spent shell is independent.
  const shell=(part,x,y,z,spent)=>{
    tube(part,'paper',spent?c.spent:c.red,x,y,z,.037,.075);
    tube(part,'brass',c.brass,x,y,z+.041,.040,.018);
    tube(part,'wear',c.edge,x,y,z+.051,.043,.005);
    tube(part,'recess',spent?c.dark:c.grain,x,y,z-.040,.032,.004);
    for(let i=0;i<2;i++)tube(part,'paper',spent?c.dark:c.warm,x,y,z-.025+i*.008,.038,.003);
  };
  shell('shell',-.025,-.045,-.47,false);
  shell('ejecta',0,0,0,true);

  for(const {part,surface,shape,cells} of batches.values()){
    const mesh=new THREE.InstancedMesh(geometry[shape],mounted?rackMaterial:materials[surface],cells.length);
    mesh.name=names[part]+' / '+(mounted?'rack':surface);
    cells.forEach((cell,i)=>{mesh.setMatrixAt(i,cell.matrix);mesh.setColorAt(i,cell.color);});
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    mesh.frustumCulled=mounted;mesh.castShadow=mounted;mesh.receiveShadow=mounted;
    rig[part].add(mesh);instanceMeshes.push(mesh);
  }
  group.add(rig.body,rig.pump,rig.bolt);
  if(!mounted){
    group.add(rig.hands,rig.supportHand,rig.ejecta,rig.slide,rig.magazine);
    rig.supportHand.add(rig.shell);rig.shell.visible=rig.ejecta.visible=false;
  }
  group.userData={...rig,mesh:rig.body,muzzleY:.061,muzzleZ:-.960,
    instanceMeshes,ownedGeometries:Object.values(geometry),ownedMaterials:Object.values(materials)};
  return group;
}

export function disposeTrenchShotgun(model){
  const rig=model.userData;
  for(const mesh of rig.instanceMeshes)mesh.dispose();
  for(const material of rig.ownedMaterials)material.dispose();
  for(const geometry of rig.ownedGeometries)geometry.dispose();
}
