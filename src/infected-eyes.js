import * as THREE from '../vendor/three.module.js';

// The eye is a convex wet meniscus cut by both lids. Its UV field remains
// continuous across the iris, regardless of the aperture or head orientation.
function cornea() {
  const positions=[0,0,.5],uv=[.5,.5],indices=[];
  const sides=12;
  for(let i=0;i<sides;i++){
    const a=i*Math.PI*2/sides, x=.5*Math.cos(a),y=.5*Math.sin(a)*(1-.68*Math.abs(x));
    positions.push(x,y,-.23);
    uv.push(x+.5,y+.5);
    indices.push(0,i+1,(i+1)%sides+1);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
export const eyeSurface=cornea();

export function infectedEyeMaterial(lamp={value:1}) {
  const material=new THREE.MeshBasicMaterial({toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.uniforms.lamp=lamp;
    const common='#include <common>\nvarying vec2 corneaUv;\nvarying vec3 reflection;';
    shader.vertexShader=shader.vertexShader.replace('#include <common>',common+'\nuniform float lamp;')
      .replace('#include <project_vertex>',`#include <project_vertex>
        corneaUv=uv;
        vec3 toLight=normalize(-mvPosition.xyz);
        vec3 gaze=normalize(mat3(modelViewMatrix)*instanceMatrix[2].xyz);
        float incidence=smoothstep(.09,.95,dot(toLight,gaze));
        float beam=lamp*smoothstep(.76,.995,toLight.z);
        reflection=vec3((toLight.xy-gaze.xy)*.24,incidence*(.078+.922*beam));`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',common)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=corneaUv-.5;
        vec2 q=p*vec2(1.92,1.);
        float r=length(q);
        float iris=1.-smoothstep(.34,.41,r);
        float pupil=1.-smoothstep(.105,.158,r);
        float gleam=1.-smoothstep(.013,.097,length(q-vec2(-.112,.142)-reflection.xy));
        float fibres=sin(atan(q.y,q.x)*23.+r*5.);
        vec3 milky=diffuseColor.rgb*(.18+.13*iris+.035*fibres*iris);
        milky*=1.-.84*pupil;
        milky*=1.-.76*smoothstep(.14,.43,abs(p.y));
        // Preserve a faint point of eyeshine below the size of the pupil.
        float distant=smoothstep(.24,1.1,fwidth(p.y));
        vec3 reflex=mix(milky+gleam*vec3(1.34,1.26,1.13),diffuseColor.rgb*.58,distant);
        diffuseColor.rgb=reflex*reflection.z+milky*.028;`);
  };
  return material;
}
