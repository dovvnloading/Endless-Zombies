import * as THREE from '../vendor/three.module.js';

// Local moving assemblies reuse the static merger once during construction.
// Keep their local transforms out of the stationary light and contact bakes.
export function assembly(w,x,y,z,build){
  const root=w.root,part=new THREE.Group();
  part.position.set(x,y,z);
  root.add(part);
  w.root=part;
  try{
    build();
    w._mergeStaticMeshes();
  }finally{w.root=root;}
  part.traverse(o=>{o.userData.dynamic=true;o.castShadow=false;});
  return part;
}

export function initPassages(w){
  w.passageUpdates=[];
  const mask=new THREE.TextureLoader().load(new URL('../assets/bunker-materials/imprints.png',import.meta.url).href);
  mask.format=THREE.RedFormat;
  mask.anisotropy=4;
  w.imprints=mask;
  w.deposit=transferMaterial(new THREE.MeshStandardMaterial({
    alphaMap:mask,vertexColors:true,roughness:.78,transparent:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }));
}

export function transferMaterial(m){
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphamap_fragment>',
      'diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).r;');
  };
  return m;
}

// xy is a vertical quad, with +Z pointing into the room. Laying it flat
// puts its top toward -Z. Bake tint, opacity, normals and UVs per corner.
export class Imprints {
  constructor(){
    this.position=[];this.uv=[];this.color=[];this.index=[];
  }
  mark(slot,x,y,z,width,height,angle,tint,alpha=1,flat=false){
    const c=Math.cos(angle),s=Math.sin(angle);
    const i=this.position.length/3,rgb=new THREE.Color(tint);
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const a=(u-.5)*width,b=(v-.5)*height;
      this.position.push(x+c*a-(flat?s*b:0),flat?y:y+b,z-s*a-(flat?c*b:0));
      this.uv.push((slot%4+.018+.964*u)/4,1-(Math.floor(slot/4)+.982-.964*v)/4);
      this.color.push(rgb.r,rgb.g,rgb.b,alpha);
    }
    this.index.push(i,i+1,i+2,i,i+2,i+3);
  }
  ground(slot,x,z,width,height,angle,tint,alpha=1,y=.049){
    this.mark(slot,x,y,z,width,height,angle,tint,alpha,true);
  }
  build(w,mat=w.deposit){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.position,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.color,4));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.setIndex(this.index);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    const mesh=w._mesh(geo,mat,0,0,0);
    mesh.castShadow=false;
    mesh.renderOrder=1;
    return mesh;
  }
}

export function distressedEdge(stains,x,z,len,angle,height=3){
  // Both endpoints of the wall carry more deposits than the painted centre.
  const c=Math.cos(angle),s=Math.sin(angle);
  for(let j=0;j<4;j++){
    const t=(j-1.5)*len/4;
    const h=height*(.52+.31*Math.cos(z*3+x+j*3.71));
    stains.mark(0,x+c*t,height-h/2,z-s*t,len*.35,h,angle,0x271b14,.69);
    stains.mark(1,x+c*t,.61,z-s*t,.41*len,1.23,angle,0x161914,.93);
  }
  stains.mark(8,x,.62,z,.91*len,1.16,angle,0xa19c83,.27);
}

export function footTrail(stains,x,z,y,angle,count){
  const c=Math.cos(angle),s=Math.sin(angle);
  for(let i=0;i<count;i++){
    const side=i%2?.11:-.11;
    stains.ground(2,x+s*i*.62+c*side,z+c*i*.62-s*side,.272,.367,angle-side,0x100f0a,.95-i*.036,y);
  }
}
