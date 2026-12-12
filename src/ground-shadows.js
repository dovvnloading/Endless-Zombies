import * as THREE from '../vendor/three.module.js';
import { partMissing } from './infected-damage.js';

// One pool of soft occlusion beneath each body and its two supports.
// Reserve space for the live horde plus the existing retained-body budget.
const maxContacts=(30+12)*3;
const probe=new THREE.Vector3();
const feet=['leftFoot','rightFoot'],hands=['leftHand','rightHand'];

export function groundShadows(wells){
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,-1,1,0,-1,1,0,1,-1,0,1],3));
  geometry.setIndex([0,2,1,0,3,2]);
  const contact=new THREE.InstancedBufferAttribute(new Float32Array(maxContacts*4),4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('contact',contact);
  geometry.instanceCount=0;
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{wells:{value:wells.map(w=>new THREE.Vector4(w.minX,w.minZ,w.maxX,w.maxZ))}},
    vertexShader:`
      attribute vec4 contact;
      varying vec2 localXZ,worldXZ;
      varying float strength;
      void main(){
        localXZ=position.xz;
        worldXZ=contact.xy+localXZ*contact.z;
        strength=contact.w;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldXZ.x,.049,worldXZ.y,1.);
      }`,
    fragmentShader:`
      uniform vec4 wells[${wells.length}];
      varying vec2 localXZ,worldXZ;
      varying float strength;
      void main(){
        for(int i=0;i<${wells.length};i++){
          if(all(greaterThan(worldXZ,wells[i].xy))&&all(lessThan(worldXZ,wells[i].zw)))discard;
        }
        float falloff=max(0.,1.-dot(localXZ,localXZ));
        gl_FragColor=vec4(.0,.0,.0,strength*falloff*falloff);
      }`,
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Infected ground contact';
  mesh.matrixAutoUpdate=false;mesh.frustumCulled=false;
  mesh.userData.dynamic=true;
  mesh.renderOrder=1;
  let count=0;
  function patch(actor,bone,radius,height,weight,fade){
    if(partMissing(actor.model,actor,bone)||count>=maxContacts)return;
    const {group}=actor;
    probe.setFromMatrixPosition(actor.bones[bone].matrixWorld).multiply(group.scale)
      .applyQuaternion(group.quaternion).add(group.position);
    const amount=1-THREE.MathUtils.smoothstep(probe.y,height,height+.28);
    if(amount<=0)return;
    contact.setXYZW(count++,probe.x,probe.z,radius*group.scale.x,weight*fade*amount);
  }
  function update(camera,actors,low){
    count=0;
    for(const actor of actors.values()){
      const {group}=actor;
      if(!group.visible||group.scale.x<.05)continue;
      const distance=group.position.distanceToSquared(camera.position);
      if(distance>=18*18)continue;
      const fade=1-THREE.MathUtils.smoothstep(distance,11*11,18*18);
      patch(actor,'pelvis',.62,actor.type==='k9'?.6:1.08,.61,fade);
      if(low||distance>=10*10)continue;
      const limbFade=fade*(1-THREE.MathUtils.smoothstep(distance,7*7,10*10));
      for(const name of actor.type==='crawler'?hands:feet)patch(actor,name,.255,.13,.73,limbFade);
    }
    geometry.instanceCount=count;
    mesh.visible=count>0;
    if(count){
      contact.clearUpdateRanges();contact.addUpdateRange(0,count*4);contact.needsUpdate=true;
    }
  }
  return {mesh,update};
}
