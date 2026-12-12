import * as THREE from '../vendor/three.module.js';
import { indexBloodReceivers, projectBlood } from './blood-projection.js';
import { buildRouteRemains } from './route-remains.js';
import { assetUrl } from './asset-url.js';

// All painted transfers share one atlas and one draw. Dimensions are the full
// transfer including its transparent margin. The spill is placed against each
// receiver individually so that open doors, windows and switches stay clear.
const IMPACT = 0, ARC = 1, DRAG = 2, POOL = 3, PALM = 4, BOOT = 5;
const SLIDE = 6, CURTAIN = 7, SEEP = 8, GAUZE = 9, WAKE = 10, HEEL = 11;

export function buildAftermath(receivers) {
  const root = new THREE.Group();
  root.name = 'Aftermath / triage, freight line and cable gallery';
  const positions = [], normals = [], uvs = [];
  const output = { positions, normals, uvs };
  const candidates = indexBloodReceivers(receivers);
  function stamp(type, x, y, z, width, height, normal, roll, mirror = false) {
    projectBlood(candidates,output,type,x,y,z,width,height,normal,roll,mirror);
  }
  const floor = (type,x,z,width,depth,angle=0,mirror=false,level=.057) =>
    stamp(type,x,level,z,width,depth,[0,1,0],angle,mirror);
  const wall = (type,x,y,z,width,height,nx,nz,angle=0,mirror=false) =>
    stamp(type,x,y,z,width,height,[nx,0,nz],angle,mirror);

  // The casualty station leads to the track bed. One boot tracks out of a pool
  // by the trolley, then the prints thin and a double drag takes over.
  floor(POOL,3.95,17.5,5.9,5.2,-.59);
  floor(DRAG,3.05,13.1,2.85,8.9,-.15);
  floor(ARC,1.24,9.6,5.8,3.1,.66);
  for (let i=0;i<7;i++) floor(BOOT,4.92+.13*i+(i%2?.16:-.16),16.5-i*.72,.83,1.02,-.36+i%3*.11,!!(i%2));
  floor(POOL,-3.4,3.2,6.8,4.2,.25);
  floor(DRAG,-2.95,.48,2.9,7.4,-.27);
  floor(ARC,9.3,-10.7,5.3,3.1,-1);
  floor(POOL,5.7,-13.0,5.4,3.89,.56);
  floor(DRAG,2.05,-18.65,2.6,8.3,-.38);
  floor(POOL,-12.85,7.62,5.2,4.7);
  floor(ARC,-14.0,-16.75,4.5,2.8,.32);
  wall(IMPACT,4.65,1.39,21.683,5.8,3.4,0,-1,-.10);
  wall(ARC,-4.05,1.55,21.683,6.3,3.2,0,-1,.18);
  wall(PALM,1.39,1.17,21.683,.92,1.49,0,-1,.1);
  wall(IMPACT,-17.675,1.43,10.62,4.2,3.55,1,0,-.18);
  wall(ARC,-17.675,2.25,3.8,5.0,2.85,1,0,.1);
  wall(IMPACT,17.675,1.39,-13.61,5.2,3.4,-1,0,.11,true);
  wall(ARC,17.675,1.4,10.81,6.3,3.0,-1,0,-.25);
  wall(IMPACT,-5.89,1.65,-21.679,5.1,3.7,0,1,.04);
  wall(ARC,4.95,2.10,-21.679,3.2,2.75,0,1,.15,true);

  // Spray catches three faces of the north-west column, with a transfer at hand height.
  wall(ARC,-10.5,1.82,-11.466,1.02,2.5,0,1,-.08);
  wall(IMPACT,-9.969,1.23,-12,1.02,1.75,1,0);
  wall(PALM,-10.5,1.48,-12.532,.88,1.45,0,-1,.23);

  // The dispatcher's last handhold. Project only on the inside of the
  // west pane, keeping the counter and its paperwork clear behind it.
  const pane=[{x:5.326,y:2.19,z:4.06,sx:.002,sy:1.28,sz:1.44}];
  projectBlood(pane,output,PALM,5.326,1.94,3.94,.61,.85,[-1,0,0],-.21,true);
  projectBlood(pane,output,SLIDE,5.326,1.55,4.04,.53,.72,[-1,0,0],.12,false);

  // Freight incident. The drag enters on the rails, bends off the trolley,
  // and terminates in a pool at the base of the divider.
  floor(POOL,.3,-22.25,5.50,3.7,-.23,false,.058);
  floor(DRAG,-.76,-24.68,3.46,6.0,.31);
  floor(DRAG,-2.81,-27.80,3.76,5.95,.64,true);
  floor(POOL,-4.22,-29.63,5.5,4.65,-.61);
  floor(ARC,-3.89,-31.18,4.4,3.0,.15);
  floor(POOL,3.61,-33.4,3.7,4.0,.68);
  floor(DRAG,4.68,-35.45,2.1,4.5,-.22);
  floor(ARC,5.56,-38.20,5.3,3.2,.82);
  wall(IMPACT,-5.706,1.60,-29.48,6.9,3.81,1,0,-.10);
  wall(ARC,-5.706,2.01,-25.41,5.18,2.5,1,0,.15,true);
  wall(PALM,-5.706,1.30,-31.89,.82,1.52,1,0,.06);
  wall(IMPACT,8.419,1.39,-34.48,5.75,3.43,-1,0,.12);
  wall(ARC,8.419,2.2,-31.30,5.3,2.86,-1,0);
  wall(IMPACT,2.95,1.48,-39.982,5.9,3.68,0,1,-.13,true);
  wall(PALM,6.84,1.22,-39.618,.76,1.36,0,1,-.20);
  wall(ARC,.1,1.14,-30.572,3.9,1.35,0,1,.09);
  wall(IMPACT,-.68,.59,-29.792,4.7,.38,0,1,0);
  floor(POOL,-1.56,-30.06,1.96,.50,.04,false,.875);
  wall(IMPACT,-6.234,1.34,-25.17,5.6,3.08,-1,0,-.1);
  wall(PALM,-6.234,1.53,-27.84,.77,1.34,-1,0,-.21,true);
  wall(ARC,-13.982,1.62,-34.74,4.9,2.9,1,0,.12);
  wall(IMPACT,-13.27,1.25,-28.10,1.47,2.09,1,0,-.04);
  floor(POOL,-12.78,-27.87,4.5,3.7,.69);
  floor(DRAG,-11.64,-30.29,2.73,5.94,-.47);
  floor(ARC,-9.65,-33.31,4.12,2.3,.4);
  for (let i=0;i<6;i++) floor(BOOT,-9.75-.10*i+(i%2?.13:-.13),-34.01-i*.65,.76,1.05,.07*i,!!(i%2));
  floor(POOL,-7.43,-37.2,3.8,3.4,.53);
  wall(ARC,-10.57,1.43,-38.651,4.46,1.97,0,1,.01);

  // A porter fell across the sleepers. A coat-width rub narrows into heel streaks.
  floor(WAKE,-.84,6.33,5.9,4.5,-.33);
  floor(GAUZE,-.19,5.45,1.84,2.2,.58);
  floor(SLIDE,-.34,3.19,6.24,2.89,1.21);
  floor(HEEL,.56,1.15,1.59,3.1,-.33);
  floor(HEEL,.89,-1.62,1.17,2.29,-.48,true);
  floor(ARC,.62,-3.72,5.08,3.58,1.04);
  floor(SEEP,1.04,-6.7,3.65,5.55,.22);
  floor(WAKE,2.06,-9.76,5.99,4.38,.61);
  floor(DRAG,1.4,-13.47,3.44,6.74,-.39,true);
  floor(HEEL,.27,-16.47,1.65,2.63,.19);
  wall(CURTAIN,5.4,1.87,-15.43,4.1,3.29,0,1);
  wall(SLIDE,4.31,1.46,-16.82,3.18,1.87,-1,0,-.17);
  wall(GAUZE,3.18,.56,-14.45,1.51,1.22,0,1,-.25);
  floor(SEEP,4.51,-14.95,3.45,2.23,.43,false,.48);
  wall(CURTAIN,10.5,1.47,7.53,2.15,2.78,0,1);
  wall(SLIDE,-10.5,1.31,7.53,2.27,1.84,0,1,-.23);
  wall(CURTAIN,-17.7,1.77,-2.03,7.1,4.62,1,0,.025);
  wall(SLIDE,17.7,1.45,.9,7.02,3.25,-1,0,.12,true);
  wall(CURTAIN,4.22,1.71,-21.7,5.34,4.08,0,1);
  wall(SLIDE,-4.28,1.21,-21.7,4.72,2.29,0,1,.19);
  wall(CURTAIN,-1.69,4.40,-21.76,4.29,1.43,0,1);
  floor(SEEP,-1.23,-20.43,3.82,4.17,-.09);

  // Gloves caught the louvres as the crew rounded the carriage. Blood runs
  // down the rim and gathers against the stops behind the rear bogie.
  wall(CURTAIN,-2.23,1.75,-32.31,3.28,2.09,-1,0);
  wall(GAUZE,-2.23,1.74,-33.61,1.66,1.31,-1,0,.31);
  wall(SLIDE,.63,1.40,-34.39,3.49,1.5,0,-1,-.15);
  floor(WAKE,-1.43,-34.82,2.14,1.22,-.27,false,.87);
  wall(CURTAIN,-1.44,.61,-35.2,2.42,.9,0,-1);
  floor(SEEP,-3.63,-33.52,3.04,5.21,.07);
  floor(WAKE,-3.72,-36.38,4.61,3.71,-.63);
  floor(SLIDE,-6.43,-36.69,5.46,2.46,.18);
  floor(HEEL,-8.69,-37.16,1.41,2.75,1.38);
  wall(CURTAIN,-3.68,1.78,-40,6.86,3.92,0,1,-.025);
  wall(SLIDE,-.35,1.29,-40,4.46,1.96,0,1,.21,true);
  wall(CURTAIN,-5.78,1.78,-33.51,4.74,3.57,1,0);
  wall(SLIDE,8.5,1.35,-37.19,3.95,2.17,-1,0,-.21);
  floor(WAKE,5.52,-37.38,4.31,3.69,-.51);

  // The seated cable technician left a high contact stain, then a long slide
  // to the skirting. The leaking pool crosses the trench towards the exit.
  wall(CURTAIN,-14,1.53,-37.19,5.87,3.82,1,0);
  wall(SLIDE,-14,.79,-36.42,2.98,1.65,1,0,-.48);
  floor(WAKE,-12.61,-36.74,4.97,3.35,.64);
  floor(SEEP,-10.71,-35.05,4.31,4.97,.65);
  wall(CURTAIN,-6.22,1.61,-33.70,5.51,3.54,-1,0);
  wall(SLIDE,-6.22,1.20,-30.53,5.03,2.12,-1,0,-.15);
  floor(GAUZE,-10.17,-31.55,2.72,3.89,-.64);
  floor(SLIDE,-9.95,-28.70,5.74,2.84,-1.15);
  floor(SEEP,-9.60,-26.15,4.16,4.11,2.19);
  wall(GAUZE,-13.26,1.32,-24.68,1.66,1.81,1,0,.19);
  floor(WAKE,-10.58,-23.76,4.76,3.57,-.42);
  wall(CURTAIN,-8.26,1.70,-22.45,5.08,3.67,0,-1);
  wall(SLIDE,-12.88,1.26,-22.45,4.13,2.63,0,-1,-.36);
  wall(PALM,-12.66,1.53,-22.45,1.18,1.51,0,-1,.19);
  floor(HEEL,-10.47,-21.31,1.12,2.45,2.95);
  floor(DRAG,-9.61,-18.60,3.23,5.07,2.57,true);

  // The return cuts inside the west piers. Alternating prints leave a pool,
  // lose pigment through the turn and pick up again beside the triage rails.
  floor(WAKE,-8.18,-13.16,4.76,3.38,.53);
  wall(CURTAIN,-10.5,1.58,-12.53,2.40,2.69,0,-1);
  wall(PALM,-9.97,1.19,-11.96,.84,1.26,1,0,.27);
  for (let i=0;i<8;i++) floor(BOOT,-7.61+.084*i+(i%2?.17:-.17),-11.24+i*.76,
    .72-i*.023,1.04-i*.025,Math.PI+.09*(i%3-1),!!(i%2));
  floor(ARC,-7.62,-4.18,5.04,3.39,-.63);
  floor(WAKE,-7.40,-7.86,4.57,2.89,-.58);
  floor(HEEL,-7.78,-8.73,1.04,2.47,2.62);
  floor(SEEP,-8.33,-6.66,2.86,3.03,-1.08);
  wall(CURTAIN,-17.7,1.52,-11.89,5.61,3.70,1,0);
  wall(GAUZE,-17.7,.97,-10.50,1.70,1.57,1,0,.36);
  wall(SLIDE,-17.7,1.36,1.06,4.12,2.15,1,0,-.18);
  floor(SEEP,-6.45,-1.05,4.37,4.83,-.16);
  floor(SLIDE,-6.87,2.78,5.10,2.56,-1.04);
  floor(HEEL,-5.15,5.98,1.48,2.78,-2.48);
  wall(CURTAIN,-10.5,1.60,6.48,2.33,2.98,0,-1);
  wall(SLIDE,-9.98,1.23,7.05,1.75,2.22,1,0,-.46);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  const loader = new THREE.TextureLoader();
  function loadAtlas(filename) {
    const url = assetUrl(filename);
    const texture = loader.load(url.href);
    texture.anisotropy = 8;
    return texture;
  }
  const atlas = loadAtlas('blood-traces.png');
  atlas.colorSpace = THREE.SRGBColorSpace;
  const finish = loadAtlas('blood-roughness.png');
  const transfers = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    map:atlas, transparent:true, alphaTest:.045, depthWrite:false, roughness:1, roughnessMap:finish, metalness:.015,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
  }));
  transfers.renderOrder=1; transfers.receiveShadow=true; root.add(transfers);

  // Low sculpted remains break the highlight across the pools. The fabric,
  // exposed bone and tissue share one instanced draw and the same gore toggle.
  const pieces=[], strips=[], stripColors=[];
  for (const [x,z,angle,ribs] of [[-4.46,-29.76,.64,true],[4.11,17.7,-.91,false],
    [-12.92,-27.8,2.05,false],[-13.4,7.95,2.69,true]]) {
    const point = ([dx,y,dz]) => new THREE.Vector3(x+dx*Math.cos(angle)+dz*Math.sin(angle),y,z-dx*Math.sin(angle)+dz*Math.cos(angle));
    const add = (dx,dz,y,sx,sy,sz,roll,tint) => pieces.push({
      x:x+dx*Math.cos(angle)+dz*Math.sin(angle), z:z-dx*Math.sin(angle)+dz*Math.cos(angle),
      y, sx,sy,sz, angle:angle+roll, tint,
    });
    function fold(points,width,height,color) {
      // A tapered four-sided strip follows the fold, with an angular ridge on the lit side.
      const rings=points.map((p,i)=>{
        const pos=point(p), tangent=point(points[Math.min(i+1,points.length-1)]).sub(point(points[Math.max(i-1,0)]));
        const side=new THREE.Vector3(tangent.z,0,-tangent.x).normalize().multiplyScalar(width*(i===0?.66:i===points.length-1?.33:1));
        return [pos.clone().add(side),pos.clone().add(new THREE.Vector3(0,height*.7,0)),
          pos.clone().sub(side),pos.clone().add(new THREE.Vector3(0,-height*.6,0))];
      });
      const tint=new THREE.Color(color);
      for (let i=1;i<rings.length;i++) for (let k=0;k<4;k++) {
        const n=(k+1)%4;
        for (const p of [rings[i-1][k],rings[i][k],rings[i-1][n],rings[i-1][n],rings[i][k],rings[i][n]]) {
          strips.push(p.x,p.y,p.z);stripColors.push(tint.r,tint.g,tint.b);
        }
      }
    }
    // Twisted, flattened strips of uniform with damp lining exposed along a torn seam.
    fold([[-.46,.07,-.38],[-.23,.12,-.27],[-.18,.10,-.09],[.08,.08,.13],[.32,.07,.32]],.175,.078,0x38392d);
    fold([[-.33,.09,-.43],[-.4,.14,-.14],[-.25,.09,.06],[-.35,.075,.24]],.09,.055,0x575345);
    for (let j=0;j<10;j++) {
      const dz=-.19+j*.048;
      add(.06*Math.sin(j*1.7),dz,.11+.023*(j%3),.12+(j%3)*.036,.057+(j%2)*.034,.09,.99*j,j%3?0x561419:0x67252a);
    }
    if (ribs) {
      for (let j=0;j<5;j++) {
        const dz=-.20+j*.083, reach=.23-j*.009;
        fold([[-.13,.12,dz],[-.035,.215,dz-.03],[.095,.241,dz-.045],[reach,.18,dz-.02],[reach+.015,.11,dz+.016]],.018,.025,0xa87d66);
      }
    } else {
      fold([[-.06,.09,-.41],[.06,.20,-.26],[.10,.23,-.15],[.17,.16,.07],[.34,.07,.26]],.062,.043,0x997866);
      fold([[.2,.07,-.31],[.26,.11,-.09],[.15,.21,.01],[-.08,.16,.05],[-.25,.08,.24]],.052,.04,0x70564b);
    }
    fold([[.1,.09,.19],[.27,.13,.28],[.35,.12,.18],[.39,.09,.28],[.30,.11,.40],[.17,.10,.44],
      [.14,.12,.52],[.24,.11,.59],[.35,.10,.53],[.46,.08,.59],[.49,.065,.7]],.041,.043,0x6c272a);
    for (let j=0;j<8;j++) add(Math.sin(j*2.3)*(.32+j*.036),Math.cos(j*1.88)*(.38+j*.06),.075,
      .05+(j%3)*.022,.032+(j%2)*.022,.08,.56*j,j%3?0x570c12:0x4c3e33);
  }
  const tissue=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshStandardMaterial({roughness:.63,metalness:.02,flatShading:true}),pieces.length);
  const transform=new THREE.Object3D();
  pieces.forEach((p,i)=>{
    transform.position.set(p.x,p.y,p.z);transform.scale.set(p.sx,p.sy,p.sz);
    transform.rotation.set(0,p.angle,0);transform.updateMatrix();
    tissue.setMatrixAt(i,transform.matrix);tissue.setColorAt(i,new THREE.Color(p.tint));
  });
  tissue.receiveShadow=true;root.add(tissue);
  const tornGeometry=new THREE.BufferGeometry();
  tornGeometry.setAttribute('position',new THREE.Float32BufferAttribute(strips,3));
  tornGeometry.setAttribute('color',new THREE.Float32BufferAttribute(stripColors,3));
  tornGeometry.computeVertexNormals();
  const torn=new THREE.Mesh(tornGeometry,new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.69,side:THREE.DoubleSide,
  }));
  const garmentAtlas=loadAtlas('casualty-fabric.jpg');
  garmentAtlas.colorSpace=THREE.SRGBColorSpace;
  torn.receiveShadow=true;root.add(torn,buildRouteRemains(garmentAtlas));
  return root;
}
