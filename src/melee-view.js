// Original close-up melee art in the game's faceted, low-poly style.
// All dimensions are arbitrary viewmodel coordinates, not fabrication data.
import * as THREE from '../vendor/three.module.js';

function bevel(){
  const s=new THREE.Shape();
  s.moveTo(-.44,-.44);s.lineTo(.44,-.44);s.lineTo(.44,.44);s.lineTo(-.44,.44);s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth:.88,bevelEnabled:true,bevelSize:.06,
    bevelThickness:.06,bevelSegments:1,steps:1,curveSegments:1});
  g.translate(0,0,-.44);g.clearGroups();return g;
}
function bladeArt(){
  const s=new THREE.Shape();
  s.moveTo(-.040,.045);s.lineTo(.045,.045);s.lineTo(.043,.178);
  s.lineTo(.012,.263);s.lineTo(-.039,.211);s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth:.012,bevelEnabled:true,bevelThickness:.004,
    bevelSize:.004,bevelSegments:1,curveSegments:1,steps:1});
  g.translate(0,0,-.006);g.clearGroups();return g;
}
const palette={steel:0x65706e,edge:0x9da49b,dark:0x273232,
  wrap:0x51483a,wear:0x796d52,glove:0x43483e,pad:0x64664f,
  canvas:0x374238,stitch:0x827b62};
export function buildMeleeView(){
  const root=new THREE.Group();root.name='Melee / field blade';root.visible=false;
  const wrist=new THREE.Group();wrist.name='Melee / wrist';root.add(wrist);
  const arm=new THREE.Group();arm.name='Melee / forearm';root.add(arm);
  const geometries=[bevel(),bladeArt()];
  const materials={
    steel:new THREE.MeshStandardMaterial({color:palette.steel,metalness:.69,roughness:.43}),
    edge:new THREE.MeshStandardMaterial({metalness:.77,roughness:.33}),
    dark:new THREE.MeshStandardMaterial({metalness:.2,roughness:.8}),
    wrap:new THREE.MeshStandardMaterial({metalness:0,roughness:.86}),
    glove:new THREE.MeshStandardMaterial({metalness:0,roughness:.91}),
    canvas:new THREE.MeshStandardMaterial({metalness:0,roughness:.98}),
  };
  const blade=new THREE.Mesh(geometries[1],materials.steel);blade.name='Melee / blade silhouette';wrist.add(blade);
  const bins=new Map(),transform=new THREE.Object3D(),meshes=[];
  function cell(part,material,color,position,scale,rotation=[0,0,0]){
    const id=part.name+'/'+material;
    if(!bins.has(id))bins.set(id,{part,material,cells:[]});
    transform.position.set(...position);transform.scale.set(...scale);transform.rotation.set(...rotation);
    transform.updateMatrix();bins.get(id).cells.push({matrix:transform.matrix.clone(),color:new THREE.Color(color)});
  }
  // Restrained edge highlights and marks create a readable close-up silhouette.
  cell(wrist,'edge',palette.edge,[.041,.115,.008],[.006,.130,.006]);
  cell(wrist,'edge',palette.edge,[.025,.220,.008],[.007,.073,.006],[0,0,.34]);
  for(let i=0;i<3;i++)cell(wrist,'dark',palette.dark,[-.019+i*.008,.083,.009],[.004,.017,.002],[0,0,-.28]);
  cell(wrist,'dark',palette.dark,[0,.038,0],[.119,.022,.048]);
  cell(wrist,'edge',palette.steel,[0,.043,0],[.104,.005,.042]);
  cell(wrist,'wrap',palette.wrap,[0,-.045,0],[.061,.147,.053]);
  for(let i=0;i<7;i++)cell(wrist,'wrap',i%2?palette.wear:palette.wrap,[0,-.104+i*.018,0],[.065,.008,.057],[0,0,.10]);
  cell(wrist,'dark',palette.dark,[0,-.122,0],[.078,.018,.066]);
  // The glove encloses the handle; its wrist joint moves separately from
  // the canvas forearm so the pose reads as a hand, not a rotating prop.
  cell(wrist,'glove',palette.glove,[-.041,-.043,.026],[.107,.111,.088],[0,0,-.12]);
  for(let i=0;i<4;i++){
    const y=-.089+i*.023;
    cell(wrist,'glove',palette.glove,[.025,y,.026],[.056,.021,.077],[0,0,-.13]);
    cell(wrist,'glove',palette.pad,[.043,y,.052],[.023,.016,.033],[0,0,-.13]);
  }
  cell(wrist,'glove',palette.pad,[-.036,.011,.025],[.040,.057,.079],[0,0,.45]);
  cell(wrist,'glove',palette.glove,[-.046,-.101,.061],[.103,.054,.096],[.28,0,-.1]);
  cell(arm,'canvas',palette.canvas,[-.077,-.209,.161],[.152,.237,.186],[.52,0,-.16]);
  cell(arm,'glove',palette.glove,[-.054,-.133,.096],[.146,.057,.116],[.40,0,-.13]);
  for(let i=0;i<5;i++)cell(arm,'canvas',palette.stitch,[-.119,-.157-i*.028,.130+i*.019],[.008,.018,.010],[.52,0,-.16]);

  for(const {part,material,cells} of bins.values()){
    const mesh=new THREE.InstancedMesh(geometries[0],materials[material],cells.length);
    mesh.name=part.name+' / '+material;mesh.frustumCulled=false;
    cells.forEach((item,i)=>{mesh.setMatrixAt(i,item.matrix);mesh.setColorAt(i,item.color);});
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    part.add(mesh);meshes.push(mesh);
  }
  root.traverse(node=>node.layers.set(1));
  root.userData={wrist,arm,blade,instanceMeshes:meshes,ownedGeometries:geometries,ownedMaterials:Object.values(materials)};
  return root;
}
export function poseMeleeView(root,pose,enabled=true){
  root.visible=!!enabled&&pose.visible;
  if(!root.visible){
    root.position.set(0,0,0);root.rotation.set(0,0,0);
    root.userData.wrist.rotation.set(0,0,0);return;
  }
  root.position.set(pose.x,pose.y,pose.z);root.rotation.set(pose.pitch,pose.yaw,pose.roll);
  root.userData.wrist.rotation.x=pose.wrist;
}
export function disposeMeleeView(root){
  for(const mesh of root.userData.instanceMeshes)mesh.dispose();
  for(const material of root.userData.ownedMaterials)material.dispose();
  for(const geometry of root.userData.ownedGeometries)geometry.dispose();
}
