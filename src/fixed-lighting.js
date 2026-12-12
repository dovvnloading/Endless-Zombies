import * as THREE from '../vendor/three.module.js';
import { atlasWidth,atlasHeight,cells,lampFrames,listY,tileSize,regional,localSize,zoneFrames,zones } from './lamp-layout.js';

// Baked depths and the conservative light list share one non-colour RG8
// texture. Integer fetches never filter depth bytes or spill across tiles.
const fields=new WeakMap();
const declarations=`
uniform highp sampler2D lampSheet;
uniform vec4 socketPosition[20],socketAxis[20],socketRight[20],socketFlux[20];
uniform int lampZone;
uniform bool useFixedLamps;
int fixedWord(ivec2 p){
  ivec2 bytes=ivec2(texelFetch(lampSheet,p,0).rg*255.+.5);
  return bytes.x*256+bytes.y;
}
int socketsAt(vec3 p){
  ivec3 cell=ivec3(floor(p))-ivec3(${regional.x},${regional.y},${regional.z});
  if(any(lessThan(cell,ivec3(0)))||any(greaterThanEqual(cell,ivec3(${regional.width},${regional.height},${regional.depth}))))return 0;
  ivec2 at=ivec2(cell.x+(cell.y/2)*${regional.width},${regional.listY}+cell.z);
  vec2 slots=texelFetch(lampSheet,at,0).rg;
  int mask=int(slots[cell.y%2]*255.+.5)<<15;
  cell.z-=${cells.z-regional.z};
  if(cell.x<${cells.width} && cell.z>=0 && cell.z<${cells.depth})
    mask+=fixedWord(ivec2(cell.x+(cell.y%7)*${cells.width},${listY}+cell.z+(cell.y/7)*${cells.depth}));
  return mask;
}
float lampVisibility(int i,int face,vec2 uv,float z,float reach,float facing){
  int side=i==14?${3*tileSize}:${tileSize};
  ivec2 tile=i==14?ivec2(2,2):(i<10?ivec2(i%5,i/5):ivec2(i%2,2+(i-10)/2));
  ivec2 origin=tile*${tileSize};
  if(i>=15){
    side=${localSize};
    origin=ivec2(0,${atlasWidth})+side*(i==19?ivec2(face,0):ivec2(lampZone,i-14));
  }
  vec2 st=clamp(uv*float(side)-.5,vec2(0.),vec2(float(side)-1.001));
  ivec2 t=origin+ivec2(st);
  vec2 f=fract(st);
  vec4 depths=vec4(float(fixedWord(t)),float(fixedWord(t+ivec2(1,0))),
                   float(fixedWord(t+ivec2(0,1))),float(fixedWord(t+ivec2(1))))*(reach/65535.);
  // A receiver tilted away from the emitter covers more depth per texel.
  float pixel=z/float(side);
  float bias=.006+pixel*mix(4.4,1.,facing);
  vec4 lit=smoothstep(vec4(z-bias-1.6*pixel),vec4(z-bias+.5*pixel),depths);
  float visible=mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y);
  return mix(i>=15&&i<19?.18:.055,1.,visible);
}`;

// Preserve the stock physical diffuse and specular response. Only evaluate
// cones reaching this cell. The beam and moving moon shadows remain on
// the renderer's ordinary lighting path.
const illuminate=`
if(useFixedLamps){
  vec3 atSocket=cameraPosition-vViewPosition*mat3(viewMatrix);
  int bits=socketsAt(atSocket);
  for(int j=0;j<20 && bits!=0;j++){
    int k=int(log2(float(bits & -bits))+.5);
    bits=bits & (bits-1);
    vec4 origin=socketPosition[k],axis=socketAxis[k],right=socketRight[k];
    vec3 diff=atSocket-origin.xyz;
    float d2=dot(diff,diff);
    if(d2>=origin.w*origin.w || socketFlux[k].w<=0.)continue;
    int face=0;
    if(k==19){
      vec3 a=abs(diff);
      int major=a.x>=max(a.y,a.z)?0:(a.y>=a.z?1:2);
      face=major*2+(diff[major]<0.?1:0);
      axis=vec4(0.);
      axis[major]=diff[major]<0.?-1.:1.;
      right.xyz=.5*(major==1?vec3(1.,0.,0.):vec3(-axis.z,0.,axis.x));
    }
    float z=dot(diff,axis.xyz);
    if(z<=0.)continue;
    float invD=inversesqrt(max(d2,1.e-7));
    float cone=k==19?1.:getSpotAttenuation(axis.w,right.w,z*invD);
    if(cone<=0.)continue;
    vec3 wi=mat3(viewMatrix)*(-diff*invD);
    float facing=dot(wi,geometryNormal);
    if(facing<=0.)continue;
    float taper=1.-pow2(d2/(origin.w*origin.w));
    float falloff=cone*taper*taper/max(d2,.01);
    vec2 uv=vec2(dot(diff,right.xyz),dot(diff,cross(right.xyz,axis.xyz)))/z+.5;
    float shade=receiveShadow?lampVisibility(k,face,uv,z,origin.w,facing):1.;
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
  const rigs=zones.map(name=>zoneFrames(world,name));
  const lights=frames.map(f=>f.light).concat(world.pumpLightPairs.slice(0,4).map(p=>p.light),world.fireLight);
  const positions=new Float32Array(80),axes=new Float32Array(80),right=new Float32Array(80);
  const flux=new Float32Array(80);
  const enabled={value:true},zone={value:-1};
  function put(f){
    const k=f.index*4;
    f.position.toArray(positions,k);positions[k+3]=f.reach;
    f.axis.toArray(axes,k);axes[k+3]=f.cone;
    f.right.toArray(right,k);right[k+3]=f.inner;
  }
  for(const f of frames)put(f);
  world.fireLight.position.toArray(positions,76);positions[79]=world.fireLight.distance;
  function setFlux(i){
    const light=lights[i],k=i*4,c=light.color,power=light.intensity;
    flux[k]=c.r*power;flux[k+1]=c.g*power;flux[k+2]=c.b*power;flux[k+3]=power;
  }
  function sync(){
    const selected=zones.indexOf(world.lightZone||'south');
    if(zone.value!==selected){
      zone.value=selected;
      for(const frame of rigs[selected])put(frame);
    }
    for(let i=world.fixedSpots.length;i<lights.length;i++)setFlux(i);
  }
  for(let i=0;i<world.fixedSpots.length;i++)setFlux(i);
  sync();
  function selectBaked(baked){
    enabled.value=baked;
    for(const light of lights){
      if(baked){
        light.layers.disable(0);light.layers.disable(2);light.castShadow=false;
      }else light.layers.enable(0);
    }
    if(!baked)world.receivingSkylight.layers.enable(2);
  }
  selectBaked(true);
  function restore(){
    // Loading finishes before shader warmup. A missing or mis-sized sheet
    // falls back to native illumination instead of leaving stations black.
    selectBaked(false);
    world.setQuality(world.quality);
  }
  const sheet=new THREE.TextureLoader().load(new URL('../assets/bunker-materials/lamps.png',import.meta.url).href,
    tex=>{if(tex.image.width!==atlasWidth||tex.image.height!==atlasHeight)restore();},undefined,restore);
  sheet.format=THREE.RGFormat;sheet.flipY=false;sheet.generateMipmaps=false;
  sheet.minFilter=sheet.magFilter=THREE.NearestFilter;
  const uniforms={lampSheet:{value:sheet},socketPosition:{value:positions},socketAxis:{value:axes},
    socketRight:{value:right},socketFlux:{value:flux},lampZone:zone,useFixedLamps:enabled};
  fields.set(world.scene,{uniforms,bound:new WeakSet()});
  return {enabled,sync,selectBaked,sheet};
}
