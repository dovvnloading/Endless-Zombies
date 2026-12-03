import * as THREE from '../vendor/three.module.js';
import { GoggleMount, goggleOptics } from './goggles.js';
import { GoggleHand } from './goggle-hand.js';

const vertex = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const deferResolve = {deferTargetResolve:true};
const blur = `uniform sampler2D source;uniform vec2 stepSize;uniform float threshold;varying vec2 vUv;
vec3 tap(vec2 uv){vec3 c=texture2D(source,uv).rgb;return c*max(0.,max(max(c.r,c.g),c.b)-threshold)/max(.0001,max(max(c.r,c.g),c.b));}
void main(){vec3 c=tap(vUv)*.227027;c+=tap(vUv+stepSize*1.384615)*.316216;c+=tap(vUv-stepSize*1.384615)*.316216;c+=tap(vUv+stepSize*3.230769)*.070270;c+=tap(vUv-stepSize*3.230769)*.070270;gl_FragColor=vec4(c,1.);}`;
const composite = `uniform sampler2D source;uniform sampler2D bloom;uniform float time;uniform float exposure;uniform float hurt;uniform float grain;uniform float bloomStrength;varying vec2 vUv;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float noise(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time*1.31)*43758.5453);}
vec3 unaidedView(vec2 uv){vec2 d=uv-.5;float edge=dot(d,d);float shift=.00045+hurt*.0018;
vec3 c=texture2D(source,uv).rgb;c.r=texture2D(source,uv+d*shift).r;c.b=texture2D(source,uv-d*shift).b;
c+=texture2D(bloom,uv).rgb*bloomStrength;
c=linearToOutputTexel(vec4(aces(c*exposure),1.)).rgb;
c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.08);c*=vec3(.97,1.015,1.025);c*=1.-smoothstep(.06,.46,edge)*.48;
c+=vec3(noise(gl_FragCoord.xy)-.5)*grain;return c;}
${goggleOptics}
void main(){vec2 d=vUv-.5;
vec3 c=mountPosition>0. ? throughEyepiece(vUv) : unaidedView(vUv);
c=mix(c,vec3(.32,.012,.008),hurt*smoothstep(.05,.35,dot(d,d))*.7);gl_FragColor=vec4(c,1.);}`;

export class RenderEngine {
  constructor(canvas,{quality='high',brightness=1}={}) {
    this.canvas=canvas;
    const options={antialias:false,alpha:false,stencil:false,powerPreference:'high-performance'};
    const context=canvas.getContext('webgl2',options);
    if(!context)throw new Error('Dead Signal requires WebGL 2. Try a current browser with hardware acceleration enabled.');
    this.renderer=new THREE.WebGLRenderer({canvas,context,...options});
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.NoToneMapping;
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.hdrSupported=this.renderer.extensions.has('EXT_color_buffer_float');
    const targetType=this.hdrSupported?THREE.HalfFloatType:THREE.UnsignedByteType;
    this.scene=new THREE.Scene();this.scene.matrixAutoUpdate=false;
    this.camera=new THREE.PerspectiveCamera(76,1,.065,180);this.camera.rotation.order='YXZ';this.scene.add(this.camera);
    this.viewScene=new THREE.Scene();
    this.viewCamera=new THREE.PerspectiveCamera();this.viewCamera.layers.set(1);
    this.camera.userData.viewScene=this.viewScene;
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
    this.readLimits();
    this.setQuality(quality);
  }
  readLimits() {
    const gl=this.renderer.getContext(), viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const attachment=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    this.maxWidth=Math.min(attachment,viewport[0]);
    this.maxHeight=Math.min(attachment,viewport[1]);
    const color=gl.getInternalformatParameter(gl.RENDERBUFFER,this.hdrSupported?gl.RGBA16F:gl.RGBA8,gl.SAMPLES);
    const depth=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES);
    this.ultraSamples=color.find(n=>n<=4&&depth.includes(n))||0;
    this.sizeKey='';
  }
  resize() {
    const w=Math.max(1,window.innerWidth),h=Math.max(1,window.innerHeight);
    const ratio=Math.min(window.devicePixelRatio||1,this.quality==='ultra'?1.75:this.quality==='high'?1.25:.8,this.maxWidth/w,this.maxHeight/h);
    const key=`${w}:${h}:${ratio}:${this.quality}`;
    if(this.sizeKey===key)return false;
    const samples=this.quality==='ultra'?this.ultraSamples:0;
    const type=this.hdrSupported?THREE.HalfFloatType:THREE.UnsignedByteType;
    const fallback=Math.min(ratio,.8);
    const sizes=[[ratio,type,samples]];
    if(samples)sizes.push([ratio,type,0]);
    sizes.push([fallback,THREE.UnsignedByteType,0]);
    let allocated=false;
    for(const [scale,color,sampleCount] of sizes){
      if(this.allocateTargets(w,h,scale,color,sampleCount)){allocated=true;break;}
    }
    if(!allocated)throw new Error('The graphics device could not allocate a render target. Try a smaller window or reload the game.');
    this.sizeKey=key;
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.finalMaterial.uniforms.viewAspect.value=w/h;
    this.goggleHand.resize(w/h,this.finalMaterial.uniforms.lensLayout.value);
    this.frameReady=false;
    return true;
  }
  allocateTargets(w,h,ratio,type,samples) {
    const r=this.renderer,gl=r.getContext();
    const width=Math.max(1,Math.floor(w*ratio)),height=Math.max(1,Math.floor(h*ratio));
    // Use physical pixels at every attachment, including the drawing buffer.
    r.setSize(width,height,false);
    this.sceneTarget.setSize(width,height);
    this.bloomA.setSize(Math.max(1,Math.round(w*ratio/3)),Math.max(1,Math.round(h*ratio/3)));this.bloomB.setSize(this.bloomA.width,this.bloomA.height);
    const targets=[this.sceneTarget,this.bloomA,this.bloomB];
    for(const target of targets){
      const count=target===this.sceneTarget?samples:0;
      if(target.texture.type!==type||target.samples!==count){
        target.dispose();target.texture.type=type;target.samples=count;
      }
    }
    try{
      for(const target of targets){
        r.setRenderTarget(target);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return false;
      }
      return true;
    }finally{r.setRenderTarget(null);}
  }
  setQuality(q){
    if(this.quality===q)return false;
    this.quality=q;this.renderer.shadowMap.enabled=q!=='low';
    this.resize();this.frameReady=false;return true;
  }
  setBrightness(n){this.finalMaterial.uniforms.exposure.value=n*1.1;}
  setReducedMotion(on){
    this.finalMaterial.uniforms.grain.value=on?.008:.022;
    this.finalMaterial.uniforms.steadyOptics.value=on;
    this.goggles.reducedMotion=on;
    this.goggles.setWorn(this.goggles.worn);
  }
  compilePerformance(signal) {
    const r=this.renderer, target=r.getRenderTarget();
    const cameraMask=this.camera.layers.mask, shadows=r.shadowMap.enabled;
    try{
      this.camera.layers.set(0);
      r.shadowMap.enabled=false;
      r.setRenderTarget(this.sceneTarget);
      return r.compileAsync(this.scene,this.camera,null,signal);
    }finally{
      this.camera.layers.mask=cameraMask;
      r.shadowMap.enabled=shadows;
      r.setRenderTarget(target);
    }
  }
  render(time,damage=0) {
    const r=this.renderer;
    const cameraMask=this.camera.layers.mask;
    r.setRenderTarget(this.sceneTarget);
    this.camera.layers.set(0);
    try{
      const showWeapon=this.camera.userData.viewModelRoot?.visible;
      // Both passes write the same attachments. Post-processing samples the
      // color texture only after the weapon pass has resolved it.
      r.render(this.scene,this.camera,showWeapon&&this.sceneTarget.samples>0?deferResolve:undefined);
      if(showWeapon){
        // Three.js selects lights against the camera's layers, not the mesh's.
        // A separate pass isolates the close gun from the world flashlight.
        const autoClear=r.autoClear,shadows=r.shadowMap.enabled;
        try{
          this.viewCamera.projectionMatrix.copy(this.camera.projectionMatrix);
          this.viewCamera.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
          r.autoClear=false;r.shadowMap.enabled=false;
          r.clearDepth();r.render(this.viewScene,this.viewCamera);
        }finally{
          r.autoClear=autoClear;r.shadowMap.enabled=shadows;
        }
      }
    }finally{this.camera.layers.mask=cameraMask;}
    const bloom=this.quality!=='low'||this.goggles.position>0;
    this.finalMaterial.uniforms.bloom.value=bloom?this.bloomB.texture:null;
    this.finalMaterial.uniforms.bloomStrength.value=this.quality==='low'?(bloom ? .09 : 0):.22;
    if(bloom){
      this.quad.material=this.blurMaterial;this.blurMaterial.uniforms.source.value=this.sceneTarget.texture;this.blurMaterial.uniforms.threshold.value=this.goggles.infrared ? .19 : .8;this.blurMaterial.uniforms.stepSize.value.set(1.8/this.bloomA.width,0);
      r.setRenderTarget(this.bloomA);r.render(this.postScene,this.postCamera);
      this.blurMaterial.uniforms.source.value=this.bloomA.texture;this.blurMaterial.uniforms.threshold.value=0;this.blurMaterial.uniforms.stepSize.value.set(0,1.8/this.bloomA.height);
      r.setRenderTarget(this.bloomB);r.render(this.postScene,this.postCamera);
    }
    this.frameReady=true;
    this.present(time,damage);
  }
  present(time,damage=0) {
    const r=this.renderer;
    this.finalMaterial.uniforms.mountPosition.value=this.goggles.position;
    this.quad.material=this.finalMaterial;this.finalMaterial.uniforms.time.value=time;this.finalMaterial.uniforms.hurt.value=damage;
    r.setRenderTarget(null);r.render(this.postScene,this.postCamera);
    this.goggleHand.draw(r,this.goggles);
  }
}
