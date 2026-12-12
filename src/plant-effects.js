import * as THREE from '../vendor/three.module.js';

// Seamless value noise. Keep this independent of the layout random stream.
function turbulence(){
  const data=new Uint8Array(64*64);
  let seed=8723;
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const noise=new THREE.DataTexture(data,64,64,THREE.RedFormat);
  noise.wrapS=noise.wrapT=THREE.RepeatWrapping;
  noise.minFilter=noise.magFilter=THREE.LinearFilter;
  noise.needsUpdate=true;
  return noise;
}

export function kiln(w){
  const time={value:0};
  const material=new THREE.ShaderMaterial({
    uniforms:{turbulence:{value:turbulence()},seconds:time},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D turbulence;
      uniform float seconds;
      float noise(vec2 p){return texture2D(turbulence,p/64.).r;}
      void main(){
        vec2 p=st*vec2(4.16,1.5);
        float t=seconds;
        // Nested rising eddies stretch into thin films as the gas cools.
        float lift=noise(p*vec2(2.8,1.6)-vec2(.22*t,1.93*t));
        vec2 jet=p+vec2((lift-.5)*(.07+.34*p.y),-1.4*t);
        float roll=noise(jet*vec2(6.3,2.4)+lift*1.7);
        float curl=noise(jet*vec2(17.,6.)-roll*2.+vec2(0.,.57*t));
        float height=.11+.74*lift+.53*roll+.27*curl;
        float glow=height-p.y-.17*pow(abs(st.x*2.-1.),4.);
        float heat=smoothstep(-.13,.3,glow);
        float core=smoothstep(.16,.84,glow)*(.5+.5*roll);
        vec3 light=vec3(.165,.009,.0005)*smoothstep(-.66,.05,glow)
                  +heat*vec3(1.06,.128,.009)+core*vec3(1.45,.91,.26);
        // Black clinker with incandescent fissures along the lip.
        float coal=noise(p*vec2(8.,16.)+noise(p*32.));
        float crust=1.-smoothstep(.05,.30,p.y-.08*coal);
        light*=1.-crust*smoothstep(.19,.47,coal)*.97;
        light*=1.-smoothstep(.92,1.,st.y);
        gl_FragColor=vec4(light,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh=w._mesh(new THREE.PlaneGeometry(4.16,1.50),material,7,1.46,-15.19);
  mesh.castShadow=mesh.receiveShadow=false;
  return time;
}

// Condensation channels are vertical at every pane orientation. Only the
// instanced glazing uses this finish, leaving the signal lenses alone.
export function weatherGlass(glass){
  const noise=turbulence();
  glass.onBeforeCompile=shader=>{
    shader.uniforms.moisture={value:noise};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 pane;').replace('#include <project_vertex>',`
      #include <project_vertex>
      #ifdef USE_INSTANCING
        pane=(instanceMatrix*vec4(position,1.)).xyz;
      #else
        pane=position;
      #endif`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 pane;\nuniform sampler2D moisture;').replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 sheet=vec2(pane.x+pane.z,pane.y);
      float stain=texture2D(moisture,sheet*.046).r;
      float runs=texture2D(moisture,sheet*vec2(.83,.018)+stain*.018).r;
      float film=texture2D(moisture,sheet*vec2(.17,.12)).r;
      diffuseColor.rgb*=vec3(.51,.58,.64)*(.26+.67*stain+.36*film+.21*runs);
    `);
  };
}
