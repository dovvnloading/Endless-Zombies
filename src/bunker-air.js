import * as THREE from '../vendor/three.module.js';

// Profile in the aperture plane of the hand lamp. A worn reflector makes
// a concentrated core, a split shoulder and much weaker off-axis spill.
// Both modes keep a map bound, preserving a single lighting program.
export function reflector(white=true) {
  const size=white?128:1;
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(x+y*size)*4;
    const u=(2*x+1)/size-1,v=(2*y+1)/size-1;
    const a=Math.atan2(v,u);
    const r=Math.sqrt(u*u+v*v)*(1+.012*Math.sin(7*a)+.009*Math.cos(13*a));
    const hot=Math.exp(-18*r*r);
    const ring=Math.exp(-350*(r-.323)**2);
    const spill=.118*Math.exp(-4.3*r*r)+.016;
    const energy=.866*hot+spill+.039*ring;
    data[i]=white?Math.round(255*energy):255;
    data[i+1]=white?Math.round(255*(energy-.014*ring)):255;
    data[i+2]=white?Math.round(255*(energy-.029*ring)):255;
    data[i+3]=255;
  }
  const map=new THREE.DataTexture(data,size,size);
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function setIlluminator(light,air,white,infrared){
  light.map=infrared?air.infrared:air.white;
  light.shadow.camera.near=.045;
  light.angle=infrared?.97:.765;
  light.penumbra=infrared?.55:.56;
  light.intensity=infrared?25:white?76:0;
  light.decay=infrared?1.32:1.03;
  light.distance=infrared?44:49;
  air.lamp.value=infrared?.3:white?1:0;
}

export function createAir(){
  return {time:{value:0},lamp:{value:0},white:reflector(),infrared:reflector(false)};
}

// Tile the motes around the viewer in world space. The camera only moves
// the wrap boundary, never the dust itself. Attenuate before every boundary.
export function airborneDust(air,positions,speeds){
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('drift',new THREE.BufferAttribute(speeds,1));
  const material=new THREE.ShaderMaterial({
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
    uniforms:{elapsed:air.time,lamp:air.lamp},
    vertexShader:`
      uniform float elapsed,lamp;
      attribute float drift;
      varying vec3 light;
      void main(){
        vec3 p=position;
        float phase=elapsed*drift*2.3+position.x*8.;
        p.x+=.23*sin(phase);
        p.z+=.16*sin(phase*.73);
        p.y=mod(p.y+drift*elapsed,6.);
        p.xz=cameraPosition.xz+mod(p.xz-cameraPosition.xz+7.,14.)-7.;
        vec4 view=viewMatrix*vec4(p,1.);
        float dist=length(view.xyz);
        float beam=smoothstep(.857,.994,-view.z/max(dist,.01));
        float visibility=smoothstep(.25,1.25,dist)*(1.-smoothstep(4.5,6.97,dist))
          *smoothstep(0.,.4,p.y)*(1.-smoothstep(5.1,6.,p.y));
        light=vec3(.86,.92,.87)*(.025+lamp*beam*.49)*visibility;
        gl_PointSize=clamp((.7+drift*9.)*4.2/max(.3,dist),1.,8.);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec3 light;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float softness=max(0.,1.-dot(p,p));
        gl_FragColor=vec4(light,softness*softness);
      }`,
  });
  const points=new THREE.Points(geometry,material);
  points.name='Suspended dust / lamp backscatter';
  points.frustumCulled=false;
  return points;
}

// A light volume uses a tapered hull with radial falloff. Both sides are
// accumulated in a single draw. The near fade avoids a plane crossing the lens.
export function shaftMaterial(air,tint,opacity){
  return new THREE.ShaderMaterial({
    uniforms:{uColor:{value:new THREE.Color(tint)},uOpacity:{value:opacity},elapsed:air.time},
    vertexShader:`
      varying vec3 local,eye,surface;
      varying float height;
      void main(){
        vec4 pos=modelViewMatrix*vec4(position,1.);
        local=position;
        height=uv.y;
        eye=-pos.xyz;
        surface=normalMatrix*normal;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      uniform vec3 uColor;
      uniform float uOpacity,elapsed;
      varying vec3 local,eye,surface;
      varying float height;
      void main(){
        float dist=length(eye);
        float edge=abs(dot(normalize(surface),eye/max(.001,dist)));
        float volume=edge*edge*smoothstep(0.,.31,height)*(1.-smoothstep(.80,1.,height));
        volume*=smoothstep(.38,2.6,dist)*(1.-smoothstep(17.,39.,dist));
        float strata=sin(local.y*6.1+local.z*1.74+elapsed*.41);
        float billow=sin(local.x*3.8+local.z*5.2+elapsed*.20+strata*.79);
        float veil=.74+.091*strata+.16*billow;
        gl_FragColor=vec4(uColor,volume*veil*uOpacity);
      }`,
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
    side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false,
  });
}
