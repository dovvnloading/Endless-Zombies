import * as THREE from '../vendor/three.module.js';
import { atlasWidth,cells,lampFrames,listY,tileSize } from './lamp-layout.js';

// Baked depths and the conservative light list share one non-colour RG8
// texture. Integer fetches never filter depth bytes or spill across tiles.
const fields=new WeakMap();
const declarations=`
uniform highp sampler2D lampSheet;
uniform vec4 socketPosition[15],socketAxis[15],socketRight[15],socketFlux[15];
uniform bool useFixedLamps;
int fixedWord(ivec2 p){
  ivec2 bytes=ivec2(texelFetch(lampSheet,p,0).rg*255.+.5);
  return bytes.x*256+bytes.y;
}
int socketsAt(vec3 p){
  ivec3 cell=ivec3(floor(p))-ivec3(${cells.x},${cells.y},${cells.z});
  if(any(lessThan(cell,ivec3(0)))||any(greaterThanEqual(cell,ivec3(${cells.width},${cells.height},${cells.depth}))))return 0;
  return fixedWord(ivec2(cell.x+(cell.y%7)*${cells.width},${listY}+cell.z+(cell.y/7)*${cells.depth}));
}
float lampVisibility(int i,vec2 uv,float z,float reach,float facing){
  int side=i==14?${3*tileSize}:${tileSize};
  ivec2 tile=i==14?ivec2(2,2):(i<10?ivec2(i%5,i/5):ivec2(i%2,2+(i-10)/2));
  vec2 st=clamp(uv*float(side)-.5,vec2(0.),vec2(float(side)-1.001));
  ivec2 t=tile*${tileSize}+ivec2(st);
  vec2 f=fract(st);
  vec4 depths=vec4(float(fixedWord(t)),float(fixedWord(t+ivec2(1,0))),
                   float(fixedWord(t+ivec2(0,1))),float(fixedWord(t+ivec2(1))))*(reach/65535.);
  // A receiver tilted away from the emitter covers more depth per texel.
  float pixel=z/float(side);
  float bias=.006+pixel*mix(4.4,1.,facing);
  vec4 lit=smoothstep(vec4(z-bias-1.6*pixel),vec4(z-bias+.5*pixel),depths);
  float visible=mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y);
  return mix(.055,1.,visible);
}`;

// Preserve the stock physical diffuse and specular response. Only evaluate
// cones reaching this cell. The changing beam, emergency signals and live
// moon shadows remain on the renderer's ordinary lighting path.
const illuminate=`
if(useFixedLamps){
  vec3 atSocket=cameraPosition-vViewPosition*mat3(viewMatrix);
  int bits=socketsAt(atSocket);
  for(int j=0;j<15 && bits!=0;j++){
    int k=int(log2(float(bits & -bits))+.5);
    bits=bits & (bits-1);
    vec4 origin=socketPosition[k],axis=socketAxis[k],right=socketRight[k];
    vec3 diff=atSocket-origin.xyz;
    float d2=dot(diff,diff),z=dot(diff,axis.xyz);
    if(d2>=origin.w*origin.w || z<=0.)continue;
    float invD=inversesqrt(max(d2,1.e-7));
    float cone=getSpotAttenuation(axis.w,right.w,z*invD);
    if(cone<=0.)continue;
    vec3 wi=mat3(viewMatrix)*(-diff*invD);
    float facing=dot(wi,geometryNormal);
    if(facing<=0.)continue;
    float taper=1.-pow2(d2/(origin.w*origin.w));
    float falloff=cone*taper*taper/max(d2,.01);
    vec2 uv=vec2(dot(diff,right.xyz),dot(diff,cross(right.xyz,axis.xyz)))/z+.5;
    float shade=receiveShadow?lampVisibility(k,uv,z,origin.w,facing):1.;
    directLight.visible=true;
    directLight.direction=wi;
    directLight.color=socketFlux[k].rgb*(falloff*shade);
    RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  }
}`;

export function bindFixedLamps(scene,material){
  const field=fields.get(scene);
  if(!field||!material?.isMeshStandardMaterial||field.bound.has(material))return;
  field.bound.add(material);
  const setup=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    setup.call(this,shader,renderer);
    Object.assign(shader.uniforms,field.uniforms);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+declarations)
      .replace('#include <lights_fragment_begin>','#include <lights_fragment_begin>\n'+illuminate);
  };
  material.customProgramCacheKey=()=>key+'/fixed-lamps';
}

export function installFixedLamps(world){
  const frames=lampFrames(world);
  const positions=new Float32Array(60),axes=new Float32Array(60),right=new Float32Array(60);
  const flux=new Float32Array(60);
  const enabled={value:true};
  for(const [i,f] of frames.entries()){
    const k=i*4;
    f.position.toArray(positions,k);positions[k+3]=f.reach;
    f.axis.toArray(axes,k);axes[k+3]=f.cone;
    f.right.toArray(right,k);right[k+3]=f.inner;
    f.light.color.toArray(flux,k);
    for(let j=k;j<k+3;j++)flux[j]*=f.light.intensity;
    f.light.layers.disable(0);f.light.layers.disable(2);
    f.light.castShadow=false;
  }
  for(let j=0;j<world.practicals.length;j++)world.practicals[j].fluxIndex=4*(world.fixedSpots.length+j);
  function restore(){
    // Missing or stale sheet. Revert to native lighting instead of leaving
    // stations black. Loading finishes before the first shader warmup.
    enabled.value=false;
    for(const {light} of frames)light.layers.enable(0);
    world.receivingSkylight.layers.enable(2);
    world.setQuality(world.quality);
  }
  const sheet=new THREE.TextureLoader().load(new URL('../assets/bunker-materials/lamps.png',import.meta.url).href,
    tex=>{if(tex.image.width!==atlasWidth||tex.image.height!==atlasWidth)restore();},undefined,restore);
  sheet.format=THREE.RGFormat;sheet.flipY=false;sheet.generateMipmaps=false;
  sheet.minFilter=sheet.magFilter=THREE.NearestFilter;
  const uniforms={lampSheet:{value:sheet},socketPosition:{value:positions},socketAxis:{value:axes},
    socketRight:{value:right},socketFlux:{value:flux},useFixedLamps:enabled};
  fields.set(world.scene,{uniforms,bound:new WeakSet()});
  return {enabled,flux,sheet};
}
