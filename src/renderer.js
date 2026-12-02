import * as THREE from '../vendor/three.module.js';
import { GoggleMount, goggleOptics } from './goggles.js';
import { GoggleHand } from './goggle-hand.js';

const vertex = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const blur = `uniform sampler2D source;uniform vec2 stepSize;uniform float threshold;varying vec2 vUv;
vec3 tap(vec2 uv){vec3 c=texture2D(source,uv).rgb;return c*max(0.,max(max(c.r,c.g),c.b)-threshold)/max(.0001,max(max(c.r,c.g),c.b));}
void main(){vec3 c=tap(vUv)*.227027;c+=tap(vUv+stepSize*1.384615)*.316216;c+=tap(vUv-stepSize*1.384615)*.316216;c+=tap(vUv+stepSize*3.230769)*.070270;c+=tap(vUv-stepSize*3.230769)*.070270;gl_FragColor=vec4(c,1.);}`;
const composite = `uniform sampler2D source;uniform sampler2D bloom;uniform float time;uniform float exposure;uniform float hurt;uniform float grain;uniform float bloomStrength;varying vec2 vUv;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float noise(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time*1.31)*43758.5453);}
${goggleOptics}
void main(){vec2 uv=vUv;vec2 d=uv-.5;float edge=dot(d,d);float shift=.00045+hurt*.0018;
vec3 c=texture2D(source,uv).rgb;c.r=texture2D(source,uv+d*shift).r;c.b=texture2D(source,uv-d*shift).b;
c+=texture2D(bloom,uv).rgb*bloomStrength;
c=linearToOutputTexel(vec4(aces(c*exposure),1.)).rgb;
c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.08);c*=vec3(.97,1.015,1.025);c*=1.-smoothstep(.06,.46,edge)*.48;
c+=vec3(noise(gl_FragCoord.xy)-.5)*grain;
if(mountPosition>0.) c=throughEyepiece(uv,c);
c=mix(c,vec3(.32,.012,.008),hurt*smoothstep(.05,.35,edge)*.7);gl_FragColor=vec4(c,1.);}`;

export class RenderEngine {
  constructor(canvas,{quality='high',brightness=1}={}) {
    this.canvas=canvas;this.quality=quality;
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.NoToneMapping;
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    // Floating-point textures must also be renderable and filterable. Devices
    // without that capability retain the complete game through an LDR target.
    const ext=this.renderer.extensions;
    this.hdrSupported=this.renderer.capabilities.isWebGL2
      ? ext.has('EXT_color_buffer_float')
      : ext.has('EXT_color_buffer_half_float')&&ext.has('OES_texture_half_float')&&ext.has('OES_texture_half_float_linear');
    const targetType=this.hdrSupported?THREE.HalfFloatType:THREE.UnsignedByteType;
    this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(76,1,.065,180);this.camera.rotation.order='YXZ';this.scene.add(this.camera);
    this.sceneTarget=new THREE.WebGLRenderTarget(1,1,{type:targetType,depthBuffer:true});
    this.bloomA=new THREE.WebGLRenderTarget(1,1,{type:targetType,depthBuffer:false});
    this.bloomB=this.bloomA.clone();
    this.postScene=new THREE.Scene();this.postCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    this.blurMaterial=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:blur,depthTest:false,depthWrite:false,uniforms:{source:{value:null},stepSize:{value:new THREE.Vector2()},threshold:{value:.9}}});
    this.finalMaterial=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:composite,depthTest:false,depthWrite:false,uniforms:{source:{value:this.sceneTarget.texture},bloom:{value:this.bloomB.texture},time:{value:0},exposure:{value:brightness*1.1},hurt:{value:0},grain:{value:.022},bloomStrength:{value:.22}}});
    this.goggles=new GoggleMount();
    this.goggleHand=new GoggleHand();
    Object.assign(this.finalMaterial.uniforms,{mountPosition:{value:0},viewAspect:{value:1},lensLayout:{value:new THREE.Vector2()},steadyOptics:{value:false}});
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.finalMaterial);this.quad.frustumCulled=false;this.postScene.add(this.quad);
    this.setQuality(quality);
  }
  resize() {
    const w=window.innerWidth,h=window.innerHeight;
    const ratio=Math.min(window.devicePixelRatio||1,this.quality==='ultra'?1.75:this.quality==='high'?1.25:.8);
    this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);
    this.sceneTarget.setSize(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)));
    this.bloomA.setSize(Math.max(1,Math.round(w*ratio/3)),Math.max(1,Math.round(h*ratio/3)));this.bloomB.setSize(this.bloomA.width,this.bloomA.height);
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.finalMaterial.uniforms.viewAspect.value=w/h;
    this.goggleHand.resize(w/h,this.finalMaterial.uniforms.lensLayout.value);
  }
  setQuality(q){
    this.quality=q;this.renderer.shadowMap.enabled=q!=='low';
    const samples=q==='ultra'?Math.min(4,this.renderer.capabilities.maxSamples||0):0;
    if(this.sceneTarget.samples!==samples){
      // Dispose only GPU allocations so switching presets rebuilds the target
      // even when the physical canvas dimensions happen to remain unchanged.
      this.sceneTarget.dispose();this.sceneTarget.samples=samples;
    }
    this.finalMaterial.uniforms.bloomStrength.value=q==='low'?.09:.22;this.resize();
  }
  setBrightness(n){this.finalMaterial.uniforms.exposure.value=n*1.1;}
  setReducedMotion(on){
    this.finalMaterial.uniforms.grain.value=on?.008:.022;
    this.finalMaterial.uniforms.steadyOptics.value=on;
    this.goggles.reducedMotion=on;
    this.goggles.setWorn(this.goggles.worn);
  }
  render(time,damage=0) {
    const r=this.renderer;
    const cameraMask=this.camera.layers.mask;
    r.setRenderTarget(this.sceneTarget);
    this.camera.layers.set(0);
    try{
      r.clear();r.render(this.scene,this.camera);
      if(this.camera.userData.viewModelRoot?.visible){
        // Three.js selects lights against the camera's layers, not the mesh's.
        // A separate pass isolates the close gun from the world flashlight.
        const autoClear=r.autoClear,background=this.scene.background;
        const shadows=r.shadowMap.enabled,shadowAutoUpdate=r.shadowMap.autoUpdate,shadowNeedsUpdate=r.shadowMap.needsUpdate;
        try{
          r.autoClear=false;this.scene.background=null;this.camera.layers.set(1);
          r.shadowMap.enabled=false;r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=false;
          r.clearDepth();r.render(this.scene,this.camera);
        }finally{
          r.autoClear=autoClear;this.scene.background=background;
          r.shadowMap.enabled=shadows;r.shadowMap.autoUpdate=shadowAutoUpdate;r.shadowMap.needsUpdate=shadowNeedsUpdate;
        }
      }
    }finally{this.camera.layers.mask=cameraMask;}
    this.finalMaterial.uniforms.mountPosition.value=this.goggles.position;
    this.quad.material=this.blurMaterial;this.blurMaterial.uniforms.source.value=this.sceneTarget.texture;this.blurMaterial.uniforms.threshold.value=this.goggles.infrared ? .19 : .8;this.blurMaterial.uniforms.stepSize.value.set(1.8/this.bloomA.width,0);
    r.setRenderTarget(this.bloomA);r.render(this.postScene,this.postCamera);
    this.blurMaterial.uniforms.source.value=this.bloomA.texture;this.blurMaterial.uniforms.threshold.value=0;this.blurMaterial.uniforms.stepSize.value.set(0,1.8/this.bloomA.height);
    r.setRenderTarget(this.bloomB);r.render(this.postScene,this.postCamera);
    this.quad.material=this.finalMaterial;this.finalMaterial.uniforms.time.value=time;this.finalMaterial.uniforms.hurt.value=damage;
    r.setRenderTarget(null);r.render(this.postScene,this.postCamera);
    this.goggleHand.draw(r,this.goggles);
  }
}
