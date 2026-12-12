import * as THREE from '../vendor/three.module.js';
import { GoggleMount, goggleOptics } from './goggles.js';
import { GoggleHardware } from './goggle-hardware.js';
import { bunkerFog } from './bunker-visibility.js';

const vertex = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const deferResolve = {deferTargetResolve:true};
const presetScale = { ultra: 1.75, high: 1.25, low: .8 };
const positive = (value, fallback = 1) => Number.isFinite(value) && value > 0 ? value : fallback;
// Three marks point and spot lights invisible when their contribution is zero.
// Reuse that result to skip evaluating the material response for those lights.
const localLighting = THREE.ShaderChunk.lights_fragment_begin.split('#pragma unroll_loop_start')
  .map(loop => /get(?:Point|Spot)LightInfo\(/.test(loop)
    ? loop.replace(/^(\s*)RE_Direct\(/m, '$1if ( directLight.visible ) RE_Direct(')
    : loop)
  .join('#pragma unroll_loop_start');

function targetLayout(width, height, scale, hdr, samples) {
  const w = Math.max(1, Math.floor(width * scale));
  const h = Math.max(1, Math.floor(height * scale));
  const bloomWidth = Math.max(1, Math.round(w / 3));
  const bloomHeight = Math.max(1, Math.round(h / 3));
  const color = hdr ? 8 : 4;
  // Allow for RGBA8 + depth in the default buffer, color and depth in the
  // scene target, explicit multisample attachments, and both bloom textures.
  const bytes = w * h * (8 + (color + 4) * (1 + samples)) + 2 * bloomWidth * bloomHeight * color;
  return { width: w, height: h, bloomWidth, bloomHeight, scale, hdr, samples, bytes };
}

// Bound the main targets to the estimated footprint of a 4K HDR frame.
// This is a configurable allocation budget, independent of available VRAM.
const defaultTargetBudget = targetLayout(3840, 2160, 1, true, 0).bytes;

export function targetSampleCounts(color, depth) {
  return [...new Set(color)].filter(n => n >= 2 && n <= 4 && depth.includes(n)).sort((a, b) => b - a);
}

export function planRenderTargets(width, height, dpr, quality, limits, budget = defaultTargetBudget) {
  width = positive(width);
  height = positive(height);
  budget = Math.max(24, positive(budget, defaultTargetBudget));
  const requestedScale = Math.min(positive(dpr), presetScale[quality] ?? presetScale.high);
  const deviceScale = Math.min(requestedScale, limits.width / width, limits.height / height);
  const samples = quality === 'ultra' ? limits.samples : [];
  const candidates = [];
  function add(scale, hdr, count) {
    const target = targetLayout(width, height, scale, hdr, count);
    if (target.bytes > budget) return;
    if (!candidates.some(c => c.width === target.width && c.height === target.height && c.hdr === hdr && c.samples === count)) {
      candidates.push(target);
    }
  }
  for (const count of [...samples, 0]) add(deviceScale, limits.hdr, count);
  // Bound retry work and release the failed candidate before trying the next.
  // A budget-constrained LDR pass keeps the viewport aspect at small scales.
  const ldrPixels = Math.floor(budget / 24);
  const fallbackScale = Math.min(deviceScale, presetScale.low, Math.sqrt(ldrPixels / width / height),
    ldrPixels / width, ldrPixels / height);
  add(fallbackScale, false, 0);
  add(fallbackScale * .5, false, 0);
  return { requestedScale, candidates };
}

const blur = `uniform sampler2D source;uniform vec2 stepSize;uniform float threshold;varying vec2 vUv;
vec3 tap(vec2 uv){vec3 c=texture2D(source,uv).rgb;return c*max(0.,max(max(c.r,c.g),c.b)-threshold)/max(.0001,max(max(c.r,c.g),c.b));}
void main(){vec3 c=tap(vUv)*.227027;c+=tap(vUv+stepSize*1.384615)*.316216;c+=tap(vUv-stepSize*1.384615)*.316216;c+=tap(vUv+stepSize*3.230769)*.070270;c+=tap(vUv-stepSize*3.230769)*.070270;gl_FragColor=vec4(c,1.);}`;
// Store the incoming direction at contact. Turning after the hit must not
// pin the stain to the wrong side of the screen or track a moving enemy.
export function impactBearing(out,delta,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return out.set(delta.x*c-delta.y*s,-delta.x*s-delta.y*c).normalize();
}

const composite = `uniform sampler2D source;uniform sampler2D bloom;uniform float time;uniform float exposure;uniform float hurt;uniform float grain;uniform float bloomStrength;varying vec2 vUv;
uniform vec2 incoming;
// A softer toe lets the cold bounce separate dark shapes. Keep true black.
vec3 aces(vec3 x){return clamp((x*(2.51*x+.086))/(x*(2.43*x+.63)+.14),0.,1.);}
float noise(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time*1.31)*43758.5453);}
vec3 unaidedView(vec2 uv);
${goggleOptics}
vec3 unaidedView(vec2 uv){vec2 d=uv-.5;float edge=dot(d,d);
vec3 c=texture2D(source,uv).rgb;
if(bloomStrength>0.)c+=texture2D(bloom,uv).rgb*bloomStrength;
c=linearToOutputTexel(vec4(aces(c*exposure),1.)).rgb;
float luma=dot(c,vec3(.2126,.7152,.0722));
c=mix(c,vec3(luma),.065);
c*=mix(vec3(.91,1.01,1.075),vec3(1.024,1.,.961),smoothstep(.04,.62,luma));
c*=1.-smoothstep(.08,.49,edge)*.37;
c+=vec3(noise(gl_FragCoord.xy)-.5)*grain;return c;}
void main(){vec2 d=vUv-.5;
vec3 c=mountPosition>0. ? throughEyepiece(vUv) : unaidedView(vUv);
if(hurt>0.){
  vec2 edge=vec2(d.x*viewAspect,d.y);
  float side=dot(edge,incoming)/max(.001,length(edge));
  float rim=smoothstep(.20,.53,max(abs(d.x),abs(d.y)));
  float stain=.15+.76*smoothstep(-.32,.98,side);
  c=mix(c,vec3(.35,.014,.009),hurt*rim*stain);
}
gl_FragColor=vec4(c,1.);}`;

export class RenderEngine {
  constructor(canvas,{quality='high',brightness=1,targetBudget=defaultTargetBudget}={}) {
    this.canvas=canvas;
    const options={antialias:false,alpha:false,stencil:false,powerPreference:'high-performance'};
    const context=canvas.getContext('webgl2',options);
    if(!context)throw new Error('Dead Signal requires WebGL 2. Try a current browser with hardware acceleration enabled.');
    THREE.ShaderChunk.lights_fragment_begin=localLighting;
    THREE.ShaderChunk.fog_fragment=bunkerFog;
    this.renderer=new THREE.WebGLRenderer({canvas,context,...options});
    // A failed link can otherwise leave an interactive HUD over a black
    // framebuffer. Route it to the same startup failure UI as a bad target.
    this.renderer.debug.onShaderError=(gl,program,vs,fs)=>{
      if(gl.isContextLost())return;
      const detail=gl.getShaderInfoLog(vs)||gl.getShaderInfoLog(fs)||gl.getProgramInfoLog(program);
      throw new Error('Could not prepare the bunker lighting. '+(detail||'Shader linking failed.').slice(0,350));
    };
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.NoToneMapping;
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.targetBudget=targetBudget;
    this.scene=new THREE.Scene();this.scene.matrixAutoUpdate=false;
    this.camera=new THREE.PerspectiveCamera(76,1,.065,180);this.camera.rotation.order='YXZ';this.scene.add(this.camera);
    this.shadowBakeCamera=new THREE.OrthographicCamera(-1,1,1,-1,.1,1);
    this.shadowBakeCamera.layers.set(2);
    // Keep the color frustum outside the bunker. Shadow casters are culled
    // against each light's frustum, sharing only the bake camera's layer mask.
    this.shadowBakeCamera.position.y=512;
    this.shadowBakeSetup=new THREE.Group();
    this.viewScene=new THREE.Scene();
    this.viewCamera=new THREE.PerspectiveCamera();this.viewCamera.layers.set(1);
    this.camera.userData.viewScene=this.viewScene;
    this.sceneTarget=new THREE.WebGLRenderTarget(1,1,{depthBuffer:true});
    this.bloomA=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
    this.bloomB=this.bloomA.clone();
    this.postScene=new THREE.Scene();this.postCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    this.blurMaterial=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:blur,depthTest:false,depthWrite:false,uniforms:{source:{value:null},stepSize:{value:new THREE.Vector2()},threshold:{value:.9}}});
    this.finalMaterial=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:composite,depthTest:false,depthWrite:false,uniforms:{source:{value:this.sceneTarget.texture},bloom:{value:this.bloomB.texture},time:{value:0},exposure:{value:brightness*1.1},hurt:{value:0},grain:{value:.022},bloomStrength:{value:.22}}});
    this.goggles=new GoggleMount();
    this.impactDelta=new THREE.Vector2();
    this.finalMaterial.uniforms.incoming={value:new THREE.Vector2()};
    this.goggleHardware=new GoggleHardware();
    Object.assign(this.finalMaterial.uniforms,{mountPosition:{value:0},viewAspect:{value:1},lensLayout:{value:new THREE.Vector2()},steadyOptics:{value:false}});
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.finalMaterial);this.quad.frustumCulled=false;this.postScene.add(this.quad);
    this.readLimits();
    this.setQuality(quality);
  }
  get contextLost(){return this.renderer.getContext().isContextLost();}
  readLimits() {
    if(this.contextLost)return;
    const gl=this.renderer.getContext(), viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const attachment=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const hdr=this.renderer.extensions.has('EXT_color_buffer_float');
    const color=gl.getInternalformatParameter(gl.RENDERBUFFER,hdr?gl.RGBA16F:gl.RGBA8,gl.SAMPLES);
    const depth=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES);
    this.targetLimits={width:Math.min(attachment,viewport[0]),height:Math.min(attachment,viewport[1]),hdr,
      samples:targetSampleCounts(color ?? [],depth ?? [])};
    this.sizeKey='';
  }
  resize() {
    if(this.contextLost)return false;
    const w=positive(window.innerWidth),h=positive(window.innerHeight),dpr=positive(window.devicePixelRatio);
    const key=`${w}:${h}:${dpr}:${this.quality}`;
    if(this.sizeKey===key)return false;
    const {requestedScale,candidates}=planRenderTargets(w,h,dpr,this.quality,this.targetLimits,this.targetBudget);
    const allocated=candidates.find(candidate=>this.allocateTargets(candidate));
    if(!allocated){
      if(this.contextLost)return false;
      throw new Error('The graphics device could not allocate a render target. Try a smaller window or reload the game.');
    }
    this.effectiveTargets={...allocated,requestedScale,
      limited:allocated.scale<requestedScale||allocated.hdr!==this.targetLimits.hdr||
        (this.quality==='ultra'&&allocated.samples<4)};
    this.sizeKey=key;
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.finalMaterial.uniforms.viewAspect.value=w/h;
    this.goggleHardware.resize(w/h,this.finalMaterial.uniforms.lensLayout.value);
    this.frameReady=false;
    return true;
  }
  allocateTargets({width,height,bloomWidth,bloomHeight,hdr,samples}) {
    const r=this.renderer,gl=r.getContext();
    const type=hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
    // Use physical pixels at every attachment, including the drawing buffer.
    r.setSize(width,height,false);
    this.sceneTarget.setSize(width,height);
    this.bloomA.setSize(bloomWidth,bloomHeight);this.bloomB.setSize(bloomWidth,bloomHeight);
    const targets=[this.sceneTarget,this.bloomA,this.bloomB];
    for(const target of targets){
      const count=target===this.sceneTarget?samples:0;
      if(target.texture.type!==type||target.samples!==count){
        target.dispose();target.texture.type=type;target.samples=count;
      }
    }
    let complete=false;
    try{
      if(gl.drawingBufferWidth!==width||gl.drawingBufferHeight!==height)return false;
      for(const target of targets){
        r.setRenderTarget(target);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return false;
      }
      complete=gl.getError()===gl.NO_ERROR;
      return complete;
    }finally{
      r.setRenderTarget(null);
      if(!complete){
        for(const target of targets)target.dispose();
        // Do not let an error from this attempt reject the next candidate.
        for(let i=0;i<8;i++){
          if(gl.getError()===gl.NO_ERROR)break;
        }
      }
    }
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
  bakeStaticShadows() {
    const r=this.renderer, target=r.getRenderTarget(), cameraMask=this.camera.layers.mask;
    r.setRenderTarget(this.sceneTarget);
    try{
      r.render(this.scene,this.shadowBakeCamera,deferResolve);
      // The next shadow pass reads the existing scene light state before
      // setting up its own lights. Prime it for the world camera after the bake.
      this.camera.layers.set(0);
      r.compile(this.shadowBakeSetup,this.camera,this.scene);
    }finally{
      this.camera.layers.mask=cameraMask;
      r.setRenderTarget(target);
    }
  }
  prepareCombatEffects(actors, weapon, signal) {
    const r=this.renderer, target=r.getRenderTarget(), cameraMask=this.camera.layers.mask;
    const rig=weapon.lightingRig, visible=rig.visible;
    const flash=new THREE.Mesh(weapon.flash.geometry,weapon.flash.material);
    const melee=weapon.meleeView, meleeVisible=melee.visible;
    rig.visible=true; melee.visible=true;
    try{
      this.camera.layers.set(0);
      r.setRenderTarget(this.sceneTarget);
      return Promise.all([
        r.compileAsync(actors.combatEffectPrograms(),this.camera,this.scene,signal),
        r.compileAsync(flash,this.viewCamera,this.viewScene,signal),
        r.compileAsync(melee,this.viewCamera,this.viewScene,signal),
      ]);
    }finally{
      rig.visible=visible; melee.visible=meleeVisible;
      this.camera.layers.mask=cameraMask;
      r.setRenderTarget(target);
    }
  }
  compileQuality(quality, signal, objects=[this.scene]) {
    const r=this.renderer, target=r.getRenderTarget();
    const cameraMask=this.camera.layers.mask, shadows=r.shadowMap.enabled;
    try{
      this.camera.layers.set(0);
      r.shadowMap.enabled=quality!=='low';
      r.setRenderTarget(this.sceneTarget);
      return Promise.all(objects.map(object=>r.compileAsync(object,this.camera,this.scene,signal)));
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
    this.present(time,damage);
    this.frameReady=true;
  }
  present(time,damage=0) {
    const r=this.renderer;
    if(damage>0)impactBearing(this.finalMaterial.uniforms.incoming.value,this.impactDelta,this.camera.rotation.y);
    this.finalMaterial.uniforms.mountPosition.value=this.goggles.position;
    this.quad.material=this.finalMaterial;this.finalMaterial.uniforms.time.value=time;this.finalMaterial.uniforms.hurt.value=damage;
    r.setRenderTarget(null);r.render(this.postScene,this.postCamera);
    this.goggleHardware.draw(r,this.goggles);
  }
}
