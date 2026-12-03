// Position follows the flip-down mount. Reversing it midway retraces the
// remaining travel. The infrared contact closes just before the rubber seats.
const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = t => t * t * (3 - 2 * t);
export const mountLift = .94;

export class GoggleMount {
  progress = 0;
  push = 0;
  worn = false;
  reducedMotion = false;

  get position() { return clamp01((this.progress - .22) / .56); }
  get grip() { return smooth(clamp01(this.progress / .22)) * smooth(clamp01((1 - this.progress) / .22)); }
  get infrared() { return this.position >= .87; }

  setWorn(worn, snap = false) {
    this.worn = worn;
    if (this.progress === 0 || this.progress === 1) this.push = worn ? 0 : 1;
    if (snap || this.reducedMotion) this.progress = worn ? 1 : 0;
  }

  advance(dt) {
    const previous = this.infrared;
    const travel = this.worn ? dt / .94 : -dt / .82;
    this.progress = clamp01(this.progress + travel);
    this.push += ((this.worn ? 0 : 1) - this.push) * (1 - Math.exp(-dt * 18));
    return previous !== this.infrared;
  }
}

// Render both eyecups over a single aligned scene. The shared field behind
// the bridge keeps a distant target at the crosshair in either lighting mode.
export const goggleOptics = `
uniform float mountPosition;
uniform float viewAspect;
uniform vec2 lensLayout;
uniform bool steadyOptics;

vec3 throughEyepiece(vec2 uv) {
  float seated=smoothstep(0.,1.,mountPosition);
  vec2 p=uv-.5;
  p.x*=viewAspect;
  p.y-=(1.-seated)*${mountLift.toFixed(2)};
  vec2 ocular=vec2(sqrt(p.x*p.x+.00016)-lensLayout.x,p.y);
  float radius=length(ocular)/lensLayout.y;
  float lens=1.-smoothstep(.985,1.013,radius);
  float seatedShade=smoothstep(.55,.865,mountPosition);
  vec3 outside=vec3(.003,.004,.004);
  if(lens<1. && seatedShade<1.) outside=mix(unaidedView(uv),outside,seatedShade);
  if(radius>1.18) return outside;
  float angle=atan(ocular.y,ocular.x);

  // A stepped retaining ring and a corrugated rubber skirt catch a grazing
  // highlight from above. Only the outermost glass bends the image.
  if(lens<1.){
  float grazing=.26+.74*max(0.,dot(ocular/max(length(ocular),.001),vec2(-.46,.89)));
  float beadOffset=(radius-1.031)/.009;
  float metalOffset=(radius-1.064)/.013;
  float bead=exp(-beadOffset*beadOffset);
  float metal=exp(-metalOffset*metalOffset);
  float slot=smoothstep(.90,.99,cos(12.*angle+.55));
  float folds=(.5+.5*cos((radius-1.076)*214.))*smoothstep(1.068,1.09,radius);
  vec3 rubber=vec3(.015,.019,.018)+grazing*vec3(.058,.067,.063)*
    (bead+1.62*metal*(1.-slot)+.34*folds);
  outside=mix(outside,rubber,1.-smoothstep(1.146,1.18,radius));
  }
  if(lens<=0.) return outside;

  float rim=smoothstep(.61,1.,radius);
  vec2 glassUV=clamp(uv+(uv-.5)*(.022*rim*rim),vec2(.001),vec2(.999));
  vec3 scene=texture2D(source,glassUV).rgb;
  float light=dot(scene,vec3(.26,.64,.10))*exposure;
  float halo=dot(texture2D(bloom,glassUV).rgb,vec3(.26,.64,.10));
  float phosphor=1.-exp(-.42*log2(1.+116.*light+26.*halo));
  float fixedGrain=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453)-.5;
  float scintillation=steadyOptics ? fixedGrain : noise(gl_FragCoord.xy)-.5;
  phosphor=clamp(phosphor+(.019*fixedGrain+.030*scintillation)*(1.-phosphor),0.,1.);
  vec3 image=mix(vec3(.004,.018,.009),vec3(.69,.96,.64),phosphor);
  image*=1.-.63*smoothstep(.71,1.,radius);
  // The tube wakes behind opaque glass once the switch makes contact.
  vec3 reflection=vec3(.010,.017,.015)*(.22+.63*rim+.14*cos(angle*2.-.6))+
    vec3(.012,.018,.013)*smoothstep(.70,.99,radius);
  image=mix(reflection,image,smoothstep(.86,1.,mountPosition));
  return mix(outside,image,lens);
}
`;
