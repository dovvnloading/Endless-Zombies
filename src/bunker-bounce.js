import * as THREE from '../vendor/three.module.js';
import { probes as grid } from './irradiance-grid.js';
import { bindFixedLamps,installFixedLamps } from './fixed-lighting.js';

// XZ slices use half-texel clamps. In particular, interpolation near the
// pump room wall must never sample a different elevation in the next tile.
const fieldCode=`
uniform sampler2D lightProbes;
uniform sampler2D millScale;
vec4 probeSlice(vec2 xz,float layer) {
  vec2 tile=vec2(mod(layer,${grid.columns}.),floor(layer/${grid.columns}.));
  vec2 st=(xz+tile*vec2(${grid.width}.,${grid.depth}.))
            /vec2(${grid.width*grid.columns}.,${grid.depth*grid.height/grid.columns}.);
  return texture2D(lightProbes,st);
}
vec4 indirectLight(vec3 pos){
  vec3 grid=(pos-vec3(${grid.x}.,${grid.y},${grid.z}.))*${grid.scale}.;
  grid=clamp(grid,vec3(.5),vec3(${grid.width-.5},${grid.height-.5},${grid.depth-.5}));
  float y=grid.y-.5,l=floor(y);
  vec4 field=mix(probeSlice(grid.xz,l),probeSlice(grid.xz,min(l+1.,${grid.height-1}.)),fract(y));
  return vec4(field.rgb*field.rgb*${grid.ceiling},field.a);
}`;
const corrosion=`
  // A continuous oxidised undercoat crosses parts with unrelated or absent
  // UVs. Use its red/green ratio to separate remaining paint from rust.
  if(metalnessFactor>.09){
    vec3 surfacePoint=cameraPosition-vViewPosition*mat3(viewMatrix);
    vec2 patchUv=surfacePoint.xy+surfacePoint.z*vec2(.73,.37);
    vec3 oxide=texture2D(millScale,patchUv*vec2(.64,.51)).rgb;
    float pitting=smoothstep(.16,.36,oxide.g/(.009+oxide.r));
    float scaleLoss=.26+.55*smoothstep(.10,.4,metalnessFactor);
    float scaleCoverage=pitting*scaleLoss;
    diffuseColor.rgb*=clamp(.62+2.86*oxide.r,.55,1.19);
    diffuseColor.rgb=mix(diffuseColor.rgb,oxide*vec3(.63,.67,.64),scaleCoverage*.78);
    roughnessFactor=mix(roughnessFactor,.94,scaleCoverage);
    metalnessFactor*=1.-scaleCoverage;
  }
`;
const indirect=`
  // Sample just outside the receiver to avoid embedding it in its own
  // blocker. The occlusion term also seats surfaces under the moving torch.
  vec3 cell=cameraPosition+(.22*normal-vViewPosition)*mat3(viewMatrix);
  vec4 bounced=indirectLight(cell);
  // Retain the dark valleys in the finish under a close, bright lamp.
  float hotSpot=max(0.,dot(outgoingLight,vec3(.21,.72,.07))-.24);
  outgoingLight*=bounced.a/(1.+hotSpot*.69);
  float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
  float gloss=metalnessFactor*(1.-roughnessFactor);
  vec3 sheen=vec3(.32+grazing*grazing)*gloss;
  outgoingLight+=(diffuseColor.rgb+sheen)*bounced.rgb;
`;

// Standard instanced unit boxes normally stretch one entire texture over
// each face, including a twenty-metre girder and every small rivet. Project
// sheet stock, timber and stone in metres, retaining the old printed UVs.
const stockVertex=`
  vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
  vec2 span=abs(normal.x)>.5 ? size.zy : (abs(normal.y)>.5 ? size.xz : size.xy);
  vSheet=vec4(uv-.5,span);
  vec3 along=abs(normal.y)>.5 ? vec3(1.,0.,0.) : vec3(normal.z,0.,-normal.x);
  vAlong=normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*along);
  #ifdef USE_MAP
    vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
    vec3 n=normalize(mat3(instanceMatrix)*normal);
    vec2 q=abs(n.y)>.5 ? p.xz : vec2(dot(p.xz,vec2(n.z,-n.x)),p.y);
    vMapUv=q*stockScale;
    #ifdef USE_BUMPMAP
      vBumpMapUv=vMapUv;
    #endif
  #endif
`;
const wear=`
  vec2 margin=(.5-abs(vSheet.xy))*vSheet.zw;
  float rim=min(margin.x,margin.y);
  float pixel=max(.001,fwidth(rim));
  float reach=1.-smoothstep(7.,19.,vViewPosition.z);
  float lip=(1.-smoothstep(.001,.009+pixel,rim))*min(1.,.009/pixel)*reach;
  // Loss of paint on exposed corners. Use the material's own colour
  // variation so neighbouring strips do not all fail the same way.
  float bare=lip*clamp(.36+diffuseColor.r*3.,.38,1.);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.22,.18),bare*.35);
  roughnessFactor=mix(roughnessFactor,.38,bare);
`;
// Roll the shading normal across a narrow cut edge. Use the physical
// face span so even tiny metal straps keep a flat centre. Fade sub-pixel
// bevels before they can shimmer. This uses no additional texture reads.
const bevel=`
  float radius=min(.019,min(vSheet.z,vSheet.w)*.17);
  vec2 roll=clamp(1.-margin/max(radius,.0001),0.,1.);
  roll=roll*roll*sign(vSheet.xy)*reach*min(1.,radius/pixel);
  normal=normalize(normal+.84*(roll.x*vAlong+roll.y*cross(normal,vAlong)));
`;

export function installBounce(material,map,oxide,scale=0) {
  const setup=material.onBeforeCompile,program=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    setup.call(this,shader,renderer);
    shader.uniforms.lightProbes={value:map};
    shader.uniforms.millScale={value:oxide};
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\n'+fieldCode)
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+corrosion)
      .replace('#include <opaque_fragment>',indirect+'\n#include <opaque_fragment>');
    if(!scale)return;
    shader.uniforms.stockScale={value:scale};
    const common='#include <common>\nvarying vec4 vSheet;\nvarying vec3 vAlong;';
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',common+'\nuniform float stockScale;')
      .replace('#include <uv_vertex>','#include <uv_vertex>\n'+stockVertex);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',common)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+wear)
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+bevel);
  };
  material.customProgramCacheKey=()=>program+(scale?'/rolled':'/plain')+'/probes';
}

export function lightBunker(world){
  world.fixedField=installFixedLamps(world);
  const map=new THREE.TextureLoader().load(new URL('../assets/bunker-materials/return.png',import.meta.url).href);
  map.flipY=false;map.generateMipmaps=false;map.minFilter=map.magFilter=THREE.LinearFilter;
  const a=world.receiving,m=world.mat;
  const scales=new Map();
  for(const [density,finishes] of [
    [.5,[m.masonry]],
    [.37,[m.concrete,m.floor,a.plaster]],
    [.58,[m.wood,m.sandbag,a.timber,a.oxide,a.enamel,a.cast,a.tread]],
    [.91,[m.steel,m.darkSteel,m.rust,m.copper,m.ochre,m.red,m.enamel,a.worn,a.iron,a.brass,a.ochre]],
  ])for(const mat of finishes)scales.set(world.instancedMaterials.get(mat)||mat,density);
  const sheets=new Set(world.instances.map(mesh=>mesh.material));
  const visited=new Set();
  world.root.traverse(obj=>{
    const mat=obj.material;
    if(!mat?.isMeshStandardMaterial||visited.has(mat))return;
    visited.add(mat);
    if(!mat.transparent&&mat.fog)installBounce(mat,map,a.oxide.map,sheets.has(mat)?scales.get(mat):0);
    bindFixedLamps(world.scene,mat);
  });
  return map;
}
