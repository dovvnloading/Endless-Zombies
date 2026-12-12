import * as THREE from '../vendor/three.module.js';
import { Imprints, distressedEdge, transferMaterial } from './passage-art.js';
import { passageTime, swell } from './passage-cues.js';
import { conduit } from './rigging.js';
import { screens,banks } from './district-layout.js';

// Mist moves behind the nearer trees and in front of the second stand.
// The entire skyline shares one clock. No second camera or depth pass.
function stormBank(w){
  const glow=w.receiving.storm;
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.BackSide,
    uniforms:{gust:glow,grit:{value:w.receiving.pavement.map},seconds:w.air?.time||{value:0}},
    vertexShader:`
      varying vec3 p;
      void main(){
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 p;
      uniform sampler2D grit;
      uniform float seconds, gust;
      void main(){
        float height=p.y+15.;
        vec2 uv=vec2(p.x-p.z*.78,height);
        float noise=texture2D(grit,uv*vec2(.023,.068)+seconds*vec2(.004,.002)).r;
        float wind=texture2D(grit,uv*vec2(.087,.17)-vec2(seconds*.006,0.)).g;
        float veil=smoothstep(.0,8.,height)*(1.-smoothstep(9.,30.,height+noise*11.));
        float bloom=pow(max(0.,dot(normalize(p.xz),normalize(vec2(.65,.72)))),4.);
        float mass=clamp(.46+noise*1.51+wind*.82,.32,1.);
        vec3 sky=vec3(.022,.048,.069)*mass+vec3(.15,.21,.29)*gust*mass*(.21+.79*bloom);
        gl_FragColor=vec4(sky,.91*veil);
      }`,
  });
  const storm=w._mesh(new THREE.CylinderGeometry(36,36,30,48,1,true),material,36,15,0);
  storm.castShadow=false;storm.userData.dynamic=true;storm.renderOrder=-3;
  const firs=new Imprints();
  for(let j=0;j<57;j++){
    const t=-.48+j*.048+.023*Math.sin(3.76*j);
    const d=(j%2?30.39:33.36)+.91*Math.sin(j*1.9424);
    const h=13.66+1.97*Math.cos(j*7.43)+2.26*Math.sin(j*1.386);
    const x=36+d*Math.sin(t),z=d*Math.cos(t);
    // Start the eastern stand outside the reachable rail line as well.
    if(x>52&&z<-16)continue;
    const tint=j%2?0x0e1b24:0x1a2a35;
    const spread=(.396+.089*Math.cos(j*2.31))*(Math.sin(7.33*j)<0?-1:1);
    const silhouette=j%7===3?12:Math.cos(j*1.71)<0?6:7;
    firs.mark(silhouette,x,h*.5+1,z,h*spread,h,t+Math.PI,tint);
  }
  const boughs=transferMaterial(new THREE.MeshBasicMaterial({
    alphaMap:w.imprints,vertexColors:true,alphaTest:.36,side:THREE.DoubleSide,fog:false,
  }));
  // Veil the lower trunks with the same lightning pulse as the sky. No
  // vertex buffers to update, no transparent quads over the players.
  const cutout=boughs.onBeforeCompile;
  boughs.onBeforeCompile=shader=>{
    cutout(shader);
    shader.uniforms.gust=glow;
    shader.vertexShader='uniform float gust;\n'+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      float groundMist=1.-smoothstep(4.,17.,position.y);
      vColor.rgb+=vec3(.5,.76,1.)*mix(.001+.004*gust,.012+.037*gust,groundMist);`);
  };
  const wood=firs.build(w,boughs);
  wood.renderOrder=0;
  // Preserve the fourth colour channel. The static merger only packs RGB.
  wood.userData.dynamic=true;
  // Human scale on the high wall. A handful of witnesses behind the wire
  // become legible against the thunderhead while their bodies remain dark.
  const coat=new THREE.MeshBasicMaterial({color:0x091014,fog:false});
  for(const [j,x] of [33.1,35.36,37.13,43.19,45.81,47.1].entries()){
    const z=21.62,y=5.553,lean=.13*Math.cos(j*7.98);
    const parts=[[.937,.204,.37,.14,.08],[1.291,.266,.214,.147,.12],[1.625,.117,.163,.123,.91]];
    for(const [h,sx,sy,sz,bend] of parts){
      const p=w._mesh(new THREE.SphereGeometry(1,11,8),coat,x+bend*lean,y+h,z-.093*bend);
      p.scale.set(sx,sy,sz);p.rotation.z=lean*3*bend;p.castShadow=false;
    }
    w._pipe([x,y+1.298,z],[x+lean,y+1.62,z-.085],.087,coat).castShadow=false;
    for(const side of [-1,1]){
      w._pipe([x+side*.116,y,z],[x+side*.094,y+.84,z],.093,coat).castShadow=false;
      conduit(w,[[x+side*.181,y+1.337,z],[x+side*.294,y+1.067,z-.111],
        [x+side*.293+lean,y+.728,z-.146]],.061,coat,5,6).castShadow=false;
    }
  }
  const rain=w.courtRain;
  w.passageUpdates.push((route,reduced,x,z)=>{
    const t=passageTime(route,'thunder',reduced);
    const nearby=route?.stage>=6&&x>16&&z>-39;
    glow.value=nearby?swell(t,.11,.43,.59,1.92):0;
    storm.visible=wood.visible=nearby;
    if(nearby&&rain)rain.material.uniforms.flash.value=glow.value;
  });
}

export function stormEdge(w){
  const a=w.receiving;
  stormBank(w);
  const grime=new Imprints(),sedges=new Imprints();
  // Runoff collects beside the wall and at breaks in the ring. Restrict
  // crossed clumps to cracks, pillar bases and the battery of transformers.
  for(const [x,z,angle,length] of [[36,21.387,Math.PI,35],[53.988,0,-Math.PI/2,42],[18.735,4,Math.PI/2,32]]){
    const c=Math.cos(angle),s=Math.sin(angle);
    const spot=(u,v)=>[x+u*c+v*s,z-u*s+v*c];
    for(let j=0;j<9;j++){
      const [px,pz]=spot(length*((j+.5)/9-.5),0);
      distressedEdge(grime,px,pz,length/9,angle,5.53);
      const [dx,dz]=spot(length*((j+.5)/9-.5),.64);
      grime.ground(10,dx,dz,1.74,length/7.93,angle+Math.PI/2,0x141d15,.86,.045);
    }
    for(let j=0;j<85;j++){
      const p=j*8.37+x,m=.32+.37*Math.cos(p*.7);
      if(m<.07)continue;
      const [px,pz]=spot(length*(j/85-.5),.42+.32*Math.sin(p));
      const width=.68+.346*Math.cos(p),h=m+.193;
      sedges.mark(13,px,.035+h*.5,pz,width,h,angle+.9*Math.sin(p),0x4a4930);
      sedges.mark(13,px,.035+h*.42,pz,width*.81,h*.864,angle+.88,0x302e1b);
    }
  }
  for(const [x,z] of screens){
    for(const side of [-1,1])distressedEdge(grime,x,z+.352*side,6.18,side<0?Math.PI:0,1.44);
    for(let i=0;i<7;i++){
      const h=.15+.071*Math.cos(7*i);
      sedges.mark(13,x+2.53*Math.sin(i*7),.031+h,z+.476,.53,h*2,.23*i,0x63532e);
    }
  }
  for(const [x,z] of banks){
    // Two lines of porcelain bushings and a curling, cloth-bound return.
    const end=Math.sign(x-36);
    const u=x+end*1.114;
    conduit(w,[[x+.39*end,2.54,z],[u,2.61,z+.07],[u+.41*end,1.948,z+.12],
      [u+.46*end,.438,z-.46],[u+.77*end,.092,z+.57],[u+.42*end,.079,z+1.71],[u,.12,z+2.26]],.049,a.cable,27,7);
    for(const side of [-1,1]){
      grime.ground(8,x+.21,z+side*2.33,3.63,1.09,.132,0x303427,.87,.052);
      grime.ground(4,x+1.49*side,z-1.56,2.9,3.42,Math.sin(x+z),0x111510,.95,.048);
    }
  }
  grime.build(w);
  const straw=transferMaterial(new THREE.MeshStandardMaterial({
    alphaMap:w.imprints,alphaTest:.39,side:THREE.DoubleSide,vertexColors:true,roughness:.94,
  }));
  const weeds=sedges.build(w,straw);
  weeds.userData.dynamic=true;
  w.passageUpdates.push((route,reduced,x,z)=>{
    weeds.visible=x>13&&z>-32&&route?.stage>=6;
  });
}
