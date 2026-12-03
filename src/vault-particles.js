import * as THREE from '../vendor/three.module.js';

// A single particle draw with interleaved families so all quality levels retain each effect.
// Motion is evaluated from immutable seeds, so pausing never accumulates spawn debt.
export class VaultParticles {
  constructor(parent) {
    const count=2100, seeds=new Float32Array(count*3), families=new Float32Array(count);
    let state=117;
    const unit=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
    for(let i=0;i<count;i++){
      families[i]=i%6;
      for(let j=0;j<3;j++)seeds[i*3+j]=unit();
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(seeds,3));
    geometry.setAttribute('family',new THREE.BufferAttribute(families,1));
    const material=new THREE.ShaderMaterial({
      uniforms:{clock:{value:0},pulse:{value:0},cuts:{value:new THREE.Vector2()},density:{value:1}},
      transparent:true,depthWrite:false,
      vertexShader:`
        attribute float family;
        uniform float clock,pulse,density;
        uniform vec2 cuts;
        varying vec3 pigment;
        varying float alpha,shape;
        const float tau=6.2831853;
        void main(){
          vec3 s=position,p; float phase=s.x*tau;
          float size=1.0; shape=family;
          if(family<1.5){
            // Grains gathering on the nodes of an acoustic standing wave.
            float t=fract(s.y+clock*(.035+s.z*.025));
            float turn=phase+sin(t*tau*2.0+clock*.37)*.32;
            float r=.25+3.7*pow(t,1.6)+.18*sin(turn*6.0+clock*.54);
            p=vec3(r*cos(turn),3.75+t*.96+r*sin(turn),-90.1+6.9*t);
            alpha=.22+.68*sin(t*3.14159);
            pigment=mix(vec3(.43,.19,.048),vec3(1.0,.66,.26),s.z);size=2.3+s.z*2.4;
          }else if(family<2.5){
            // Stylus shavings arc off each spinning cylinder, then fall back to the bench.
            bool east=s.x>.5; float armed=east?cuts.y:cuts.x;
            float t=fract(s.y+clock*(.29+.32*armed));
            p=vec3(east?12.24:-11.76,2.08,east?-91.65:-78.65);
            p+=vec3(t*(s.z-.48)*1.64+.09*sin(phase+t*13.0),t*(1.85+s.z)-3.20*t*t,.12+t*.64);
            pigment=vec3(.9,.48,.18);alpha=(.12+.78*armed)*(1.0-t);size=3.2;
          }else if(family<3.5){
            // Pale lint describes the return air above the aisles at resting pressure.
            p=vec3((s.x-.5)*32.0,1.8+fract(s.y+clock*.015)*5.4,-66.0-s.z*34.0);
            p.x+=.42*sin(phase+clock*.33+p.z*.24);
            pigment=vec3(.63,.66,.78);alpha=.28;size=1.8+s.y*1.8;
          }else if(family>4.5){
            // On playback, the filed voices occupy the two empty listening chairs.
            // A deformed ellipsoid provides a nose, sockets, lips and a receding jaw.
            float side=s.x<.5?-1.0:1.0;
            float lat=(s.y-.5)*3.14159, lon=s.z*tau;
            float h=sin(lat),u=cos(lat)*cos(lon),v=cos(lat)*sin(lon);
            float front=max(0.0,v);
            float nose=exp(-48.0*u*u-7.0*(h+.05)*(h+.05));
            float eyes=exp(-18.0*(abs(u)-.38)*(abs(u)-.38)-50.0*(h-.19)*(h-.19));
            float lips=exp(-20.0*u*u-120.0*(h+.37)*(h+.37));
            float gather=smoothstep(0.0,.75,5.0-pulse)*smoothstep(0.0,1.05,pulse);
            p=vec3(side*6.88+u*.42*(.84+.16*h),1.94+h*.61,-84.85+v*.37+front*(.18*nose-.08*eyes+.06*lips));
            p+=vec3(cos(phase+clock),s.y-.5,sin(phase-clock))*(1.0-gather)*2.1;
            pigment=vec3(.85,.71,.52);alpha=.85*gather;size=2.8;
          }else{
            // Three expanding, corrugated pressure fronts displace dust through the chamber.
            float age=clamp(5.0-pulse,0.0,5.0)-floor(s.y*3.0)*.43;
            float r=max(0.0,age)*5.3+.4+s.z*.37;
            p=vec3(cos(phase)*r,1.25+sin(phase*6.0+r)*.26+s.z*1.6,-84.0+sin(phase)*r);
            pigment=mix(vec3(.63,.38,.15),vec3(.93,.83,.57),s.z);
            alpha=step(.001,pulse)*step(0.0,age)*(1.0-smoothstep(2.8,4.9,age));size=4.4;
          }
          vec4 mv=modelViewMatrix*vec4(p,1.0);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(size*12.0/max(1.0,-mv.z),1.0,7.0);
          alpha*=density;
        }`,
      fragmentShader:`
        varying vec3 pigment;
        varying float alpha,shape;
        void main(){
          vec2 xy=gl_PointCoord*2.0-1.0;
          if(shape>1.5 && shape<2.5)xy.x*=1.9;
          float a=(1.0-smoothstep(.18,1.0,length(xy)))*alpha;
          if(a<.015)discard;
          gl_FragColor=vec4(pigment,a);
        }`
    });
    this.points=new THREE.Points(geometry,material);
    this.points.frustumCulled=false;
    parent.add(this.points);
    this.uniforms=material.uniforms;
  }
  quality(level){this.points.geometry.setDrawRange(0,level==='low'?450:level==='high'?1350:2100);}
  update(dt,reduced,state){
    if(!reduced)this.uniforms.clock.value+=dt;
    this.uniforms.density.value=reduced?.48:1;
    this.uniforms.pulse.value=reduced?0:state?.pulse||0;
    this.uniforms.cuts.value.set(Number(state?.westCut||false),Number(state?.eastCut||false));
  }
}
