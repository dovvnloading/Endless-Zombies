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

// Frosted safety glass in the bricked-up service passages. All four
// lights share one opaque draw. The outline is projected behind the wire
// grid, so a sidestep moves the visitor relative to the window bars.
export function shadowGlass(w,carriage=false) {
  const material=new THREE.MeshBasicMaterial({color:0xffffff});
  if(carriage)material.defines={CARRIAGE_PANE:1};
  const mist=turbulence();
  material.onBeforeCompile=shader=>{
    shader.uniforms.seconds=w.air?.time||{value:0};
    shader.uniforms.mist={value:mist};
    shader.vertexShader='varying vec2 paneUv; varying vec3 panePoint;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        paneUv=uv; panePoint=(modelMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader=`
      uniform sampler2D mist;
      uniform float seconds;
      varying vec2 paneUv;
      varying vec3 panePoint;
      float haze(vec2 q){return texture2D(mist,q/64.).r;}
      float limb(vec2 p,vec2 a,vec2 b,float r,float tip){
        float s=clamp(dot(p-a,b-a)/dot(b-a,b-a),0.,1.);
        return length(p-mix(a,b,s))-mix(r,tip,s);
      }
      float visitor(vec2 p,float t,float blur){
        float slump=.102*sin(t*1.7)+.037*sin(t*3.47);
        // Sloping shoulders, slack neck and an abruptly dropped jaw.
        vec2 h=p-vec2(.063+slump,.193-.43*slump);
        h=mat2(.91,.41,-.41,.91)*h;
        float outline=length(h*vec2(1.,.81))-.129;
        outline=min(outline,limb(h,vec2(-.079,-.046),vec2(.031,-.165),.051,.054));
        outline=min(outline,limb(p,vec2(-.032,-.085),vec2(.025+slump,.125),.114,.071));
        outline=min(outline,limb(p,vec2(-.205,-.179),vec2(.189,-.078),.116,.121));
        outline=min(outline,limb(p,vec2(-.065,-.22),vec2(-.111,-1.56),.236,.213));
        outline=min(outline,limb(p,vec2(-.191,-.15),vec2(-.326,-.519),.114,.061));
        outline=min(outline,limb(p,vec2(.192,-.082),vec2(.389,-.242),.104,.062));
        outline=min(outline,limb(p,vec2(.389,-.242),vec2(.293,.556),.071,.039));
        vec2 hand=p-vec2(.293,.588);
        float fingers=length(hand*vec2(1.,.72))-.065;
        for(int j=0;j<4;j++){
          float x=float(j)-1.5;
          fingers=min(fingers,limb(hand,vec2(x*.031,.039),
            vec2(x*.058,.198-.027*x*x+.009*sin(t*4.+x)),.017,.011));
        }
        fingers=min(fingers,limb(hand,vec2(-.044,.012),vec2(-.123,.088),.024,.013));
        return min(smoothstep(-blur,blur,outline),smoothstep(-.014,.012,fingers));
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #ifdef CARRIAGE_PANE
        vec2 pane=(paneUv-.5)*vec2(1.02,.72);
      #else
        vec2 pane=(paneUv-.5)*vec2(3.59,2.23);
      #endif
      vec2 p=pane+panePoint.xz;
      float dirt=haze(p*3.)*.46+haze(p*15.)*.34+haze(p*67.)*.2;
      float t=seconds+panePoint.x*.71;
      float streaks=haze(p*vec2(47.,.83)+.24*dirt);
      float trail=haze(p*vec2(85.,2.)+vec2(0.,seconds*.21));
      float bloom=smoothstep(0.,.45,1.-max(abs(paneUv.x-.5),abs(paneUv.y-.5))*2.);
      float shade=1.;
      #ifdef CARRIAGE_PANE
        // Backlit gauze keeps the figure entirely behind the window lip.
        vec3 eye=cameraPosition-panePoint;
        vec2 local=pane+vec2(eye.z*sign(eye.x),-eye.y)*.102/max(1.,abs(eye.x));
        local.y+=.122;local.x+=.14+.067*sin(t*.64);
        float passenger=visitor(local+.073*(dirt-.5),t,.019+.046*streaks);
        shade=mix(.052+.21*dirt,1.,passenger);
      #else
      if(panePoint.x*panePoint.z<0.){
        vec3 eye=cameraPosition-panePoint;
        vec2 parallax=vec2(-sign(panePoint.x)*eye.z,-eye.y)*.26/max(1.,abs(eye.x));
        float away=smoothstep(.28,.91,sin(t*.61-1.79));
        vec2 local=pane-vec2(-.54+away*1.4,.095-.32*away)+parallax+.052*(dirt-.5);
        shade=visitor(local,t,.035+.13*away);
        shade=mix(shade,1.,.055+away*.67);
      }
      #endif
      vec2 pitch=vec2(pane.x+pane.y,pane.x-pane.y)*13.;
      vec2 wire=abs(fract(pitch)-.5)/max(fwidth(pitch),vec2(.001));
      float screen=1.-.44*(1.-smoothstep(.07,.71,min(wire.x,wire.y)))
        *(1.-smoothstep(.17,.72,fwidth(pitch.x)));
      float bleed=.25+.36*streaks+.66*dirt+.18*trail;
      vec3 tint=panePoint.z<0.?vec3(.101,.217,.282):vec3(.26,.141,.056);
      #ifdef CARRIAGE_PANE
        tint=vec3(.54,.287,.115);
        float blind=smoothstep(.67,.69,paneUv.y);
        diffuseColor.rgb=tint*(.13+.77*bloom)*bleed*(.16+.84*shade)*(1.-blind*.58);
      #else
        diffuseColor.rgb=tint*(.08+bloom)*bleed*screen*(.083+shade*.917);
      #endif
    `);
  };
  return material;
}

export function serviceWindows(w) {
  const material=shadowGlass(w);
  for(const side of [-1,1])for(const z of [-8.25,7]){
    const pane=w._mesh(new THREE.PlaneGeometry(3.59,2.23),material,side*17.873,2.57,z);
    pane.rotation.y=-side*Math.PI/2;
    pane.castShadow=pane.receiveShadow=false;
  }
}

// A single bounded draw for the split pump fitting. Reconstruct each
// ballistic strand and its contact ring entirely from the shared clock.
export function returnLeak(w){
  const pos=[],uv=[],idx=[];
  for(let i=0;i<96;i++){
    const k=i*4;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      pos.push(i/96,Math.sin(i*7.83),Math.cos(i*3.1));uv.push(u,v);
    }
    idx.push(k,k+1,k+2,k,k+2,k+3);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(idx);
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(-.48,-.84,0),1.28);
  const material=new THREE.ShaderMaterial({
    uniforms:{seconds:w.air.time},transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform float seconds;
      varying vec2 local;
      varying float ring;
      varying float opacity;
      void main(){
        float f=fract(seconds*(1.18+.067*position.y)+position.x*13.17);
        float a=position.y,b=position.z;
        vec3 speed=vec3(-1.24+.31*a,-1.31+.24*b,.30*b);
        float drop=(speed.y+sqrt(speed.y*speed.y+19.62*1.603))/9.81;
        float t=min(f*1.71,1.)*drop;
        vec3 p=speed*t-vec3(0.,4.905*t*t,0.);
        local=uv*2.-1.;
        ring=step(1.,f*1.71);
        if(ring>.5){
          float age=(f*1.71-1.)/.71;
          p.xz+=local*(.042+.24*age);
          p.y+=.003;
          opacity=.082*(1.-age)*(1.-age);
        }else{
          p.x+=a*.042;
          p.z+=b*.047;
          p+=(speed-vec3(0.,9.81*t,0.))*local.y*(.016+.006*b);
          p+=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x)*local.x*.012;
          opacity=.14-.056*a;
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 local;
      varying float ring;
      varying float opacity;
      void main(){
        float r=length(local);
        float a=ring>.5?1.-smoothstep(.01,.11,abs(r-.84)):1.-smoothstep(.14,1.,r);
        gl_FragColor=vec4(.24,.39,.46,a*opacity);
      }`
  });
  const mesh=w._mesh(geometry,material,7.29,1.66,-50.67);
  mesh.castShadow=mesh.receiveShadow=false;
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
