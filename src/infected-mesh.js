import * as THREE from '../vendor/three.module.js';
import { getAnatomy } from './infected-anatomy.js';
import { MAX_WOUNDS, sampleInfectedPose } from './infected-motion.js';
import { cellPresent, partMissing, infectedSurfaceTile } from './infected-damage.js';
import { contourFor } from './infected-contours.js';
import { eyeSurface } from './infected-eyes.js';

const dummy=new THREE.Object3D(), matrix=new THREE.Matrix4();
function rigidSkin(shader) {
  shader.vertexShader=shader.vertexShader.replace('#include <skinbase_vertex>','mat4 boneMatX=getBoneMatrix(skinIndex.x);')
    .replace('#include <skinnormal_vertex>','objectNormal=mat3(boneMatX)*objectNormal;')
    .replace('#include <skinning_vertex>','transformed=(boneMatX*vec4(transformed,1.)).xyz;');
}
const shadowDepth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
const shadowDistance=new THREE.MeshDistanceMaterial();
shadowDepth.onBeforeCompile=rigidSkin;
shadowDistance.onBeforeCompile=rigidSkin;

class RigidInfectedMesh extends THREE.SkinnedMesh {
  applyBoneTransform(index, vertex) {
    // The rigid shader uses the same joint, with identity inverse bindings.
    const joint = this.geometry.attributes.skinIndex.getX(index);
    return vertex.applyMatrix4(this.skeleton.bones[joint].matrixWorld);
  }
}

class InfectedSkeleton extends THREE.Skeleton {
  dirty = true;

  update() {
    if (!this.dirty) return;
    for (let i = 0; i < this.bones.length; i++) {
      this.boneMatrices.set(this.bones[i].matrixWorld.elements, i * 16);
    }
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
    this.dirty = false;
  }
}

export function loadInfectedSurfaces() {
  if(typeof Image==='undefined') return null;
  const url=new URL('../assets/infected-surfaces.png',import.meta.url);
  const map=new THREE.TextureLoader().load(url.href);
  map.anisotropy=2;
  return map;
}
const surfaceCode = `
varying vec3 vTissue;
varying vec3 vPlane;
varying vec3 vFinish;
varying vec3 vClean;
varying vec4 vOld;
uniform sampler2D tissueAtlas;
uniform float decayStage;
uniform float faceJoint;
uniform float showGore;
uniform int lesionCount;
uniform vec4 lesionData[${MAX_WOUNDS*2}];
vec3 tissueField(vec2 atlasTile,vec2 p){
  // Derivatives before wrapping keep the material sharp at tile seams.
  vec2 scale=vec2(.244,.488);
  return textureGrad(tissueAtlas,(atlasTile+.012)*vec2(.25,.5)+fract(p)*scale,
                     dFdx(p)*scale,dFdy(p)*scale).rgb;
}`;
const surfacePaint = `
vec3 site=vTissue+vec3(vFinish.x*.79,0.,0.);
vec3 axis=abs(vPlane);
float tile=floor(vFinish.z+.5);
vec2 tileIndex=vec2(mod(tile,4.),floor(tile*.25));
vec2 frequency=tile==5.?vec2(1.9,2.6):vec2(2.1,1.8);
vec3 weights=axis*axis;
weights*=weights;
weights/=max(.001,dot(weights,vec3(1.)));
vec3 field=tissueField(tileIndex,site.zy*frequency)*weights.x
          +tissueField(tileIndex,site.xz*frequency)*weights.y
          +tissueField(tileIndex,site.xy*frequency)*weights.z;
float irregular=clamp(.5+(field.g-.40)*.81+(field.r-.5)*.53,.03,.97);
float fleck=field.r;
float wetness=0., relief=0.;
diffuseColor.rgb=mix(vClean*diffuse,diffuseColor.rgb,showGore);
if(tile>=1. && tile<=4.){
  diffuseColor.rgb*=.11+.63*fleck+.41*field.g;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.52,.35,.59),field.b*(.60+.13*decayStage));
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.52,.65,.51),smoothstep(.43,.81,field.g)*.72);
  wetness=decayStage<1.5 ? .14*irregular : .043*irregular;
  if(abs(vFinish.x-faceJoint)<.25 && vTissue.z>.04){
    vec2 hollow=(vec2(abs(vTissue.x),vTissue.y)-vec2(.059,.132))*vec2(19.,25.);
    float orbit=1.-smoothstep(.18,1.55,dot(hollow,hollow));
    float lips=1.-smoothstep(.045,.080,vTissue.y);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.19,.095,.14),max(orbit,lips));
    // Dried folds and pooling under the eyes follow the skull in bone
    // space. Subtle asymmetry prevents both halves from reading as a mask.
    vec2 face=vTissue.xy;
    float side=abs(face.x);
    float y=face.y+.006*face.x+.007*(field.g-.48);
    float cheek=1.-smoothstep(.005,.043,abs(y-.084-.39*side));
    float temple=smoothstep(.084,.137,side);
    float pallor=smoothstep(.071,.26,y);
    float stain=smoothstep(.49,.67,field.g+field.b*.27-.16*(fleck-.5));
    float pitting=smoothstep(.27,.76,field.b+.67*(.51-fleck)+.18*stain);
    float fold=abs(y-.111-.65*(side-.058)*(side-.058)*19.+.0014*sin(143.*face.x));
    float lid=(1.-smoothstep(.001,.004,fold))*(1.-smoothstep(.023,.042,abs(side-.058)));
    float furrow=abs(sin(243.*(y-.34*side*side)+1.83*field.g));
    float line=(1.-smoothstep(.0,.48,furrow))*smoothstep(.168,.201,y)*(1.-smoothstep(.211,.245,y));
    diffuseColor.rgb*=vec3(.8,.683,.692)*(.94-.46*temple-.21*cheek-.14*pallor);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.45,.27,.36),stain*.75+pitting*.19);
    diffuseColor.rgb*=1.-.38*lid-.24*line;
    relief-=.0011*lid+.00085*line+.0018*pitting;
    wetness+=.064*(1.-pallor)*stain;
    float groove=abs(abs(vTissue.x)+.57*(vTissue.y-.071)-.044);
    float crease=(1.-smoothstep(.001,.009,groove))*(1.-smoothstep(.018,.041,abs(vTissue.y-.063)));
    diffuseColor.rgb*=1.-.48*crease;
    relief-=.0017*crease;
    wetness+=.14*orbit;
  }
  if(abs(vFinish.x-faceJoint-1.)<.25)
    diffuseColor.rgb*=vec3(.46,.35,.34)*(.58+.4*fleck);
}else if(tile==5.){
  diffuseColor.rgb*=.34+.90*fleck+.36*field.b;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.13,.72,.68),field.g*.65);
}else if(tile==7.){
  float oxides=smoothstep(.39,.79,field.g+field.b*.24);
  diffuseColor.rgb*=.34+.89*fleck+.38*irregular;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.074,.035,.017)*(.39+fleck),oxides*.81);
  float chip=smoothstep(.54,.73,field.b)*smoothstep(.34,.8,fleck);
  diffuseColor.rgb+=chip*vec3(.137,.129,.113);
  relief-=.0017*oxides+.0011*chip;
}else{
  diffuseColor.rgb*=.52+.58*fleck+.22*irregular;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.52,.46,.39),field.g*.65);
  diffuseColor.rgb+=vec3(.029,.025,.017)*field.b;
  if(tile==0. && faceJoint>=0. && abs(vFinish.x-faceJoint-.5)<.65){
    // Enamel discolours towards the root. Mask the small tooth row in
    // joint space to keep the same light response as the surrounding face.
    float row=abs(vFinish.x-faceJoint)<.25?.042:-.009;
    float root=smoothstep(.002,.009,abs(vTissue.y-row));
    if(vTissue.z>.07&&abs(vTissue.x)<.044&&abs(vTissue.y-row)<.011){
      diffuseColor.rgb*=mix(vec3(.63,.55,.43),vec3(.28,.132,.079),root)*(.32+fleck);
      wetness+=.14;
    }
  }
  if(tile==0. && faceJoint>=0. && abs(vFinish.x-faceJoint-.5)>.65){
    // Tension fans out from the armpit and waist. Cloth bunches at the
    // ends of each limb, leaving the stretched centre relatively smooth.
    float x=vTissue.x,y=vTissue.y;
    float stain=smoothstep(.43,.75,field.g+.18*field.b);
    float warp=(field.g-.37)*.011;
    float crease,shade;
    if(abs(vFinish.x-1.)<.25){
      float side=abs(x+.014);
      float tuck=abs(y-.047-.54*side+.27*x+warp);
      float pull=abs(y-.102-.43*side-.14*x+warp);
      float shoulder=abs(y-.34+.44*side+.15*x+warp);
      float seam=abs(x+.016+warp*.42);
      crease=(1.-smoothstep(.001,.016,min(tuck,pull)))*smoothstep(.02,.19,side);
      crease+=.72*(1.-smoothstep(.0,.011,shoulder))*smoothstep(.09,.20,side);
      crease+=.68*(1.-smoothstep(.001,.005,seam))*smoothstep(.1,.13,vTissue.z);
      float collar=smoothstep(.217,.366,y-.52*side);
      shade=.59*collar+.28*smoothstep(.163,.254,side);
      stain=max(stain,collar*.74);
    }else{
      float bend=abs(y+.211+.36*x+warp);
      float cuff=abs(y+.246-.16*x+.17*vTissue.z+warp);
      crease=(1.-smoothstep(.0,.012,min(bend,cuff)))*smoothstep(.018,.069,abs(vTissue.z)+abs(x));
      shade=.28*(1.-smoothstep(.01,.09,abs(y+.25)));
    }
    diffuseColor.rgb*=max(.19,.96-shade-.34*crease);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.34,.29,.25),stain);
    relief-=(.0022*crease+.0009*stain)*(1.-smoothstep(3.,8.,vViewPosition.z));
  }
}
if(vOld.w>0. && showGore>.5){
  vec3 injury=(vTissue-vOld.xyz)/vOld.w;
  float scar=length(injury*vec3(1.,.85,1.1))+.39*(irregular-.5)+.27*(fleck-.5);
  float downward=max(0.,-injury.y);
  float crust=(1.-smoothstep(.48,1.12,scar));
  float track=(1.-smoothstep(.04,.22,abs(injury.x+.09*sin(17.*injury.y)-.17)))*
               smoothstep(.23,.63,downward)*(1.-smoothstep(.76,2.1,downward))*(1.-smoothstep(.16,.63,abs(injury.z)));
  float dried=max(crust,track*.85);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.052,.014,.016)*(.54+.88*field.r),dried*(.67+.29*irregular));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.112,.044,.039),dried*field.b*.53);
  wetness=max(wetness,dried*.14);
}
for(int j=0;j<${MAX_WOUNDS};j++){
  if(j>=lesionCount) break;
  vec4 face=lesionData[j*2+1];
  if(abs(floor(face.w)-vFinish.x)>.1) continue;
  vec4 impact=lesionData[j*2];
  vec3 delta=vTissue-impact.xyz;
  float radius=impact.w, plane=dot(delta,face.xyz);
  if(abs(plane)>radius*1.04 || dot(vPlane,face.xyz)<-.26) continue;
  vec3 tangentOffset=delta-face.xyz*plane;
  vec3 tearAxis=normalize(abs(face.y)<.86 ? cross(face.xyz,vec3(.18,1.,.21)) : cross(face.xyz,vec3(1.,.1,.24)));
  float groove=dot(tangentOffset,tearAxis)/radius;
  float edge=length(tangentOffset-.19*dot(tangentOffset,tearAxis)*tearAxis)/radius
    +(irregular-.5)*.68+(fleck-.5)*.28+.085*sin(12.*groove+irregular*2.);
  float depth=fract(face.w)*10.;
  float stain=(1.-smoothstep(.83,1.48,edge))*(1.-smoothstep(.44,1.04,abs(plane)/radius));
  if(stain<=0.) continue;
  float well=1.-smoothstep(.28,.53,edge);
  float lip=1.-smoothstep(.09,.22,abs(edge-.66));
  float fibre=sin(dot(tangentOffset,vec3(132.,208.,93.))+irregular*4.)*.5+.5;
  if(tile==0.){
    // Fabric abrasion: dark lining, separated weave threads and a frayed
    // rim. The clean setting still shows wear without the red tint.
    float warp=abs(sin(dot(tangentOffset,tearAxis)*245.+irregular*4.));
    float weft=abs(sin(dot(tangentOffset,cross(face.xyz,tearAxis))*278.));
    float threads=max(smoothstep(.78,.99,warp),smoothstep(.88,1.,weft)*.58);
    float fray=lip*threads*(.55+.45*irregular);
    float lining=well*(.83+.14*field.g);
    vec3 fabric=diffuseColor.rgb;
    diffuseColor.rgb=mix(fabric,fabric*vec3(.44,.40,.35),stain*.72);
    diffuseColor.rgb=mix(diffuseColor.rgb,fabric*.16+vec3(.012),lining);
    diffuseColor.rgb=mix(diffuseColor.rgb,min(vec3(.34),fabric*1.6+vec3(.028)),fray*.82);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.092,.024,.024),showGore*stain*(1.-threads)*.38);
    wetness=max(wetness,showGore*stain*.19);
    relief+=stain*(fray*.0018-lining*.0035);
  }else if(tile==7.){
    // Hard equipment loses its finish locally rather than displaying the
    // same wound shading as the softer material below it.
    float scratch=pow(max(0.,sin(groove*86.+irregular*5.)),6.)*lip;
    vec3 worn=diffuseColor.rgb*.55+vec3(.055,.053,.045);
    diffuseColor.rgb=mix(diffuseColor.rgb,worn,stain*.52+scratch*.28);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.035,.034,.030),well*.75);
    relief+=stain*(scratch*.0018-well*.002);
  }else{
    vec3 stainColor=mix(diffuseColor.rgb*.44,vec3(.132,.019,.027),showGore);
    diffuseColor.rgb=mix(diffuseColor.rgb,stainColor,stain*(.69+.2*fleck));
    vec3 opening=mix(vec3(.061,.058,.046),mix(vec3(.118,.018,.025),vec3(.31,.074,.065),fibre),showGore);
    opening=mix(opening,mix(vec3(.18,.163,.123),vec3(.42,.142,.103),showGore),lip*(.52+.3*fleck));
    opening=mix(opening,mix(vec3(.021,.019,.017),vec3(.048,.007,.012),showGore),well*.90);
    diffuseColor.rgb=mix(diffuseColor.rgb,opening,stain*(1.-smoothstep(.70,.95,edge)));
    wetness=max(wetness,stain*showGore*(.48+.18*fibre));
    relief+=stain*(lip*.0024-well*(.0045+.0017*depth));
  }
}`;

function skinMaterial(model,atlas) {
  const material=new THREE.MeshStandardMaterial({ vertexColors:true,roughness:1,metalness:.035 });
  const uniforms={
    tissueAtlas:{value:atlas},decayStage:{value:model.rot},faceJoint:{value:model.type==='k9'?-1:model.parts.head},
    showGore:{value:1},lesionCount:{value:0},
    lesionData:{value:new Float32Array(MAX_WOUNDS*8),needsUpdate:false},
  };
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    // Every voxel is rigidly attached to one joint. Fetch exactly one transform per vertex.
    rigidSkin(shader);
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec2 surfaceFinish; attribute vec3 cleanTint; attribute vec4 oldTrauma; varying vec4 vOld;
      varying vec3 vTissue; varying vec3 vPlane; varying vec3 vFinish; varying vec3 vClean;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vTissue=position; vPlane=normal; vFinish=vec3(skinIndex.x,surfaceFinish); vClean=cleanTint; vOld=oldTrauma;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+surfaceCode)
      .replace('#include <color_fragment>','#include <color_fragment>\n'+surfacePaint)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(vFinish.y-wetness,.17,1.);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        // Fade subpixel relief before it becomes specular shimmer.
        float nearField=1.-smoothstep(2.,6.,vViewPosition.z);
        relief+=nearField*((fleck-.5)*.00175-.00065*field.b);
        {
          vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);
          vec3 r0=cross(q1,normal),r1=cross(normal,q0);
          float det=dot(q0,r0);
          normal=normalize(max(abs(det),1.e-10)*normal-sign(det)*(dFdx(relief)*r0+dFdy(relief)*r1));
        }`)
      .replace('#include <opaque_fragment>',`
        // Retain facial planes and fabric dyes in the near field of the 76-candela torch.
        vec3 irrad=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.004));
        float beam=dot(irrad,vec3(.2126,.7152,.0722));
        vec3 specularLight=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        float glint=mix(.009,.081,clamp((.77-vFinish.y+wetness)*1.9,0.,1.));
        // Preserve grazing shadows when the lamp is at arm's length. A
        // uniform compression of all lit surfaces washes out facial relief.
        vec3 incident=normalize(vViewPosition+vec3(-.12,.16,.0));
        float contour=.13+.87*max(0.,dot(normal,incident));
        float wrap=mix(1.,contour,smoothstep(.13,1.3,beam));
        outgoingLight=reflectedLight.indirectDiffuse+reflectedLight.directDiffuse*wrap/(1.+beam*1.10)
          +specularLight/(1.+max(max(specularLight.r,specularLight.g),specularLight.b)/glint)+totalEmissiveRadiance;
        #include <opaque_fragment>`);
  };
  return {material,uniforms};
}

// Bevel the larger voxels. The little edge facets catch side light along a
// cheek, helmet rim or shoulder without smoothing away the cut silhouette.
function facets(bevelled) {
  const result=[];
  const corner=(s,axis)=>({s:s.slice(),axis});
  function face(points,normal){
    const sample=p=>p.s.map((v,k)=>v*(p.axis===k||!bevelled?1:.84));
    const a=new THREE.Vector3(...sample(points[0])), b=new THREE.Vector3(...sample(points[1])), c=new THREE.Vector3(...sample(points[2]));
    if(b.sub(a).cross(c.sub(a)).dot(new THREE.Vector3(...normal))<0) points.reverse();
    const n=new THREE.Vector3(...normal).normalize().toArray(); result.push({points,n});
  }
  for(let axis=0;axis<3;axis++) for(const sign of [-1,1]){
    const normal=[0,0,0]; normal[axis]=sign;
    face([[-1,-1],[-1,1],[1,1],[1,-1]].map(([a,b])=>{
      const s=normal.slice();s[(axis+1)%3]=a;s[(axis+2)%3]=b;return corner(s,axis);
    }),normal);
  }
  if(bevelled){
    for(let k=0;k<3;k++) for(const a of [-1,1]) for(const b of [-1,1]){
      const i=(k+1)%3,j=(k+2)%3,n=[0,0,0];n[i]=a;n[j]=b;
      const low=n.slice(),high=n.slice();low[k]=-1;high[k]=1;
      face([corner(low,i),corner(low,j),corner(high,j),corner(high,i)],n);
    }
    for(const x of [-1,1]) for(const y of [-1,1]) for(const z of [-1,1]){
      const s=[x,y,z]; face([corner(s,0),corner(s,1),corner(s,2)],s);
    }
  }
  return result;
}
const square=facets(false), bevel=facets(true);
function bakeModel(model, gore) {
  const geometry=new THREE.BufferGeometry();
  const cells=model.cells.filter(c=>!c.interior&&(gore||!c.gore));
  let vertices=0,triIndices=0;
  for(const c of cells) {
    if(c.section) {
      const shape=contourFor(c.section);
      vertices+=shape.points.length;
      triIndices+=shape.indices.length;
      continue;
    }
    const chamfer=Math.min(c.w,c.h,c.d)>=.082;
    vertices+=chamfer?96:24;triIndices+=chamfer?132:36;
  }
  const position=new Float32Array(vertices*3),normal=new Int8Array(vertices*3);
  const color=new Uint16Array(vertices*3),clean=new Uint16Array(vertices*3);
  const finish=new Float32Array(vertices*2),scars=new Float32Array(vertices*4);
  const joints=new Uint8Array(vertices);
  const indices=vertices>65535?new Uint32Array(triIndices):new Uint16Array(triIndices),ranges=[];
  let vertex=0,index=0;
  const tint=new THREE.Color(),cleanTint=new THREE.Color();
  for(const c of cells) {
    const begin=index, b=c.basis, small=Math.min(c.w,c.h,c.d);
    const edge=small>=.082 ? Math.min(.008,small*.08) : 0;
    tint.setHex(c.color); cleanTint.setHex(c.clean??c.color);
    const skin=model.skin.includes(c.color) || (model.type==='k9' && c.finish>=.7);
    const surface=infectedSurfaceTile(model,c);
    const scar=model.scars[model.bones[c.bone].name]||[0,0,0,0];
    const roughness=skin ? (model.rot===3?.85:.63) : c.finish;
    if(c.section){
      const {x:cx,y:cy,z:cz,w,h,d}=c.section;
      const shape=contourFor(c.section);
      for(const offset of shape.indices)indices[index++]=vertex+offset;
      for(const point of shape.points){
        const x=point.x*w,y=point.y*h,z=point.z*d;
        const k=vertex*3;
        position[k]=cx+b[0]*x+b[3]*y+b[6]*z;
        position[k+1]=cy+b[1]*x+b[4]*y+b[7]*z;
        position[k+2]=cz+b[2]*x+b[5]*y+b[8]*z;
        const nx=point.nx/w,ny=point.ny/h,nz=point.nz/d;
        const unit=127/Math.sqrt(nx*nx+ny*ny+nz*nz);
        normal[k]=Math.round(unit*(b[0]*nx+b[3]*ny+b[6]*nz));
        normal[k+1]=Math.round(unit*(b[1]*nx+b[4]*ny+b[7]*nz));
        normal[k+2]=Math.round(unit*(b[2]*nx+b[5]*ny+b[8]*nz));
        const shade=point.shade*65535;
        color[k]=tint.r*shade;color[k+1]=tint.g*shade;color[k+2]=tint.b*shade;
        clean[k]=cleanTint.r*shade;clean[k+1]=cleanTint.g*shade;clean[k+2]=cleanTint.b*shade;
        finish[vertex*2]=roughness;finish[vertex*2+1]=surface;scars.set(scar,vertex*4);
        joints[vertex++]=c.bone;
      }
    }else for(const face of edge?bevel:square) {
      const first=vertex, [nx,ny,nz]=face.n;
      const normalX=Math.round(127*(b[0]*nx+b[3]*ny+b[6]*nz));
      const normalY=Math.round(127*(b[1]*nx+b[4]*ny+b[7]*nz));
      const normalZ=Math.round(127*(b[2]*nx+b[5]*ny+b[8]*nz));
      for(const {s,axis} of face.points) {
        const x=s[0]*(c.w*.5-(axis===0?0:edge)), y=s[1]*(c.h*.5-(axis===1?0:edge)), z=s[2]*(c.d*.5-(axis===2?0:edge));
        const k=vertex*3;
        position[k]=c.x+b[0]*x+b[3]*y+b[6]*z;position[k+1]=c.y+b[1]*x+b[4]*y+b[7]*z;position[k+2]=c.z+b[2]*x+b[5]*y+b[8]*z;
        normal[k]=normalX;normal[k+1]=normalY;normal[k+2]=normalZ;
        color[k]=tint.r*65535;color[k+1]=tint.g*65535;color[k+2]=tint.b*65535;
        clean[k]=cleanTint.r*65535;clean[k+1]=cleanTint.g*65535;clean[k+2]=cleanTint.b*65535;
        finish[vertex*2]=roughness;finish[vertex*2+1]=surface;scars.set(scar,vertex*4);
        joints[vertex++]=c.bone;
      }
      indices[index++]=first;indices[index++]=first+1;indices[index++]=first+2;
      if(face.points.length===4){indices[index++]=first;indices[index++]=first+2;indices[index++]=first+3;}
    }
    ranges.push({begin,end:index,gore:c.gore,gear:c.gear,hand:c.hand,stump:c.stump,mask:c.mask,cap:c.cap});
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(position,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(normal,3,true));
  geometry.setAttribute('color',new THREE.BufferAttribute(color,3,true));
  geometry.setAttribute('cleanTint',new THREE.BufferAttribute(clean,3,true));
  geometry.setAttribute('surfaceFinish',new THREE.BufferAttribute(finish,2));
  geometry.setAttribute('oldTrauma',new THREE.BufferAttribute(scars,4));
  geometry.setAttribute('skinIndex',new THREE.BufferAttribute(joints,1));
  geometry.setIndex(new THREE.BufferAttribute(indices.slice(),1));
  const full=indices;
  function expose(gore,broken,lostHands,lostParts=0) {
    const state={brokenGear:broken,lostHands,lostParts};
    const index=geometry.index.array;
    let count=0;
    for(const range of ranges) {
      if(!cellPresent(range,state,gore))continue;
      index.set(full.subarray(range.begin,range.end),count);count+=range.end-range.begin;
    }
    geometry.setDrawRange(0,count); geometry.index.needsUpdate=true;
  }
  return {geometry,expose};
}

export function createInfectedActor(enemy,eyeMaterial,atlas,gore=true) {
  const model=getAnatomy(enemy), bones={}, rig=new THREE.Group(), group=new THREE.Group();
  const skeletonBones=[];
  for(const part of model.bones){
    const b=new THREE.Bone(); b.position.set(part.x,part.y,part.z); b.name=part.name;
    (skeletonBones[part.parent]||rig).add(b);skeletonBones.push(b);bones[part.name]=b;
  }
  let baked=bakeModel(model,gore), hasGoreGeometry=gore;
  const {material,uniforms}=skinMaterial(model,atlas);
  const mesh=new RigidInfectedMesh(baked.geometry,material);
  mesh.customDepthMaterial=shadowDepth; mesh.customDistanceMaterial=shadowDistance;
  // Vertices are authored in individual bone space. Identity inverse binds
  // make those same coordinates available in the fragment shader for scars.
  const skeleton=new InfectedSkeleton(skeletonBones,skeletonBones.map(()=>new THREE.Matrix4()));
  mesh.bindMode=THREE.DetachedBindMode;mesh.bind(skeleton,new THREE.Matrix4());
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.94,0),1.72);
  mesh.castShadow=true;mesh.receiveShadow=true;
  // Three r160 shares instance bindings by geometry/program.
  const eyeGeometry=eyeSurface.clone();
  const eyes=new THREE.InstancedMesh(eyeGeometry,eyeMaterial,model.eyes.length);
  eyes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for(let i=0;i<model.eyes.length;i++) eyes.setColorAt(i,new THREE.Color(model.eyes[i].color));
  group.add(mesh,eyes);group.scale.setScalar(model.scale);
  return {id:enemy.id,type:model.type,model,group,rig,mesh,eyes,bones,skeletonBones,uniforms,
    deathAge:-1,fallSign:model.side,fallLimit:undefined,deathPose:null,poseDirty:true,
    expose(gore,broken,lost,parts){
      if(gore&&!hasGoreGeometry){
        const next=bakeModel(model,true);
        baked.geometry.dispose();
        baked=next;
        mesh.geometry=baked.geometry;
        mesh.boundingBox=null;
        hasGoreGeometry=true;
      }
      baked.expose(gore,broken,lost,parts);
    },
    dispose(){eyes.dispose();eyeGeometry.dispose();skeleton.dispose();baked.geometry.dispose();material.dispose();}};
}

export function syncInfectedHeadScale(actor,gore) {
  const scale=gore&&actor.headshot ? .48 : 1;
  if(actor.bones.head.scale.x===scale)return;
  actor.bones.head.scale.setScalar(scale);
  actor.poseDirty=true;
}

export function syncInfectedSurface(actor,enemy,gore) {
  const version=enemy?.woundVersion??actor.woundVersion??0, broken=enemy?.brokenGear??actor.brokenGear??0;
  const lost=enemy?.lostHands??actor.lostHands??0,parts=enemy?.lostParts??actor.lostParts??0;
  if(actor.gore!==gore || actor.brokenGear!==broken || actor.lostHands!==lost || actor.lostParts!==parts){
    actor.expose(gore,broken,lost,parts);actor.uniforms.showGore.value=Number(gore);
    syncInfectedHeadScale(actor,gore);
    actor.gore=gore;actor.brokenGear=broken;actor.lostHands=lost;actor.lostParts=parts;
    if(partMissing(actor.model,{lostParts:parts},'head'))actor.eyes.visible=false;
  }
  if(actor.woundVersion===version || !enemy) return;
  const wounds=enemy.wounds||[], u=actor.uniforms;
  const count=Math.min(wounds.length,MAX_WOUNDS), floats=count*8;
  u.lesionCount.value=count;
  // Clean actors never read this data. Wounded materials submit their active
  // prefix because other actors can overwrite the shared program uniforms.
  u.lesionData.needsUpdate=count>0;
  if(u.lesionData.value.length!==floats){
    u.lesionData.value=new Float32Array(u.lesionData.value.buffer,0,floats);
  }
  const values=u.lesionData.value;
  for(let j=0;j<count;j++){
    const w=wounds[j];
    const offset=j*8;
    values[offset]=w.x; values[offset+1]=w.y; values[offset+2]=w.z; values[offset+3]=w.radius;
    values[offset+4]=w.nx; values[offset+5]=w.ny; values[offset+6]=w.nz; values[offset+7]=w.bone+w.depth*.1;
  }
  actor.woundVersion=version;
}

export function poseInfectedActor(actor,enemy,time) {
  const poses=sampleInfectedPose(actor.model,enemy,time);
  for(let j=0;j<poses.length;j++){
    const p=poses[j], {position,rotation}=actor.skeletonBones[j];
    if(position.x!==p.x||position.y!==p.y||position.z!==p.z){
      position.set(p.x,p.y,p.z);actor.poseDirty=true;
    }
    if(rotation.x!==p.rx||rotation.y!==p.ry||rotation.z!==p.rz){
      rotation.set(p.rx,p.ry,p.rz);actor.poseDirty=true;
    }
  }
}
export function finishInfectedPose(actor) {
  if(!actor.poseDirty)return;
  actor.rig.updateMatrixWorld(true);
  actor.poseDirty=false;
  actor.mesh.skeleton.dirty=true;
  if(!actor.eyes.visible) return;
  for(let j=0;j<actor.model.eyes.length;j++) {
    const e=actor.model.eyes[j];
    dummy.position.set(e.x,e.y,e.z);dummy.scale.set(e.w,e.h,e.d);dummy.updateMatrix();
    actor.eyes.setMatrixAt(j,matrix.multiplyMatrices(actor.skeletonBones[e.bone].matrixWorld,dummy.matrix));
  }
  // Update the bound with the same final pose used by the eye instances.
  // The renderer can reject it before allocating or uploading instance buffers.
  actor.eyes.computeBoundingSphere();
  actor.eyes.instanceMatrix.needsUpdate=true;
}

// Minimum height of the actual visible voxel solids relative to the actor
// root. Bone matrices are in rig space; the root's current rotation and scale
// project each cell onto world Y. Missing parts do not hold the body aloft.
export function infectedFloorOffset(actor){
  finishInfectedPose(actor);
  actor.group.updateMatrix();
  const e=actor.group.matrix.elements;
  const ux=e[1],uy=e[5],uz=e[9];
  let min=Infinity;
  const state={lostParts:actor.lostParts||0,lostHands:actor.lostHands||0,brokenGear:actor.brokenGear||0};
  for(let i=0;i<actor.model.bones.length;i++){
    const part=actor.model.bones[i],m=actor.skeletonBones[i].matrixWorld.elements;
    const x=ux*m[0]+uy*m[1]+uz*m[2],y=ux*m[4]+uy*m[5]+uz*m[6],z=ux*m[8]+uy*m[9]+uz*m[10];
    const base=ux*m[12]+uy*m[13]+uz*m[14];
    for(const cell of part.cells){
      if(!cellPresent(cell,state,actor.gore))continue;
      const b=cell.basis,mid=base+x*cell.x+y*cell.y+z*cell.z;
      const half=.5*(Math.abs(x*b[0]+y*b[1]+z*b[2])*cell.w+Math.abs(x*b[3]+y*b[4]+z*b[5])*cell.h+
        Math.abs(x*b[6]+y*b[7]+z*b[8])*cell.d);
      min=Math.min(min,mid-half);
    }
  }
  return Number.isFinite(min)?Math.max(0,.038-min):0;
}
