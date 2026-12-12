import * as THREE from '../vendor/three.module.js';

// Finish the exponential falloff smoothly before rejecting whole batches.
// View depth (not distance to the camera) matches Three's fog vertex chunk.
export const fogEnd=46;
export const bunkerFog=THREE.ShaderChunk.fog_fragment.replace(
  'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
  `float extinction=exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
   float fogFactor=1.-extinction*(1.-smoothstep(34.,${fogEnd.toFixed(1)},vFogDepth));`);

// Project an entire box onto the solid section through a partition. Only
// reject it if every corner lands on masonry. The inflated openings err on
// the side of showing the object, including as the eye crosses the threshold.
export function blockedByWall(eye,{min,max},wall,stage=Infinity){
  const u=wall.side?eye.z:eye.x,v=wall.side?eye.x:eye.z;
  const l0=wall.side?min.z:min.x,r0=wall.side?max.z:max.x;
  const near=wall.side?min.x:min.z,far=wall.side?max.x:max.z;
  const dz=wall.z-v;
  if(!(dz<-.04&&far<wall.z-.01 || dz>.04&&near>wall.z+.01))return false;
  const a=dz/(near-v),b=dz/(far-v);
  const l=u+Math.min((l0-u)*a,(l0-u)*b)-.025;
  const r=u+Math.max((r0-u)*a,(r0-u)*b)+.025;
  const top=eye.y+Math.max((max.y-eye.y)*a,(max.y-eye.y)*b);
  const bottom=eye.y+Math.min((min.y-eye.y)*a,(min.y-eye.y)*b);
  if(l<=wall.left||r>=wall.right||top>=wall.height-.025||bottom<0)return false;
  for(const door of wall.doors){
    if(door.unlock>stage)continue;
    if(l<=door.x+door.width/2&&r>=door.x-door.width/2&&bottom<=door.height+.025)return false;
  }
  return true;
}

// A sphere enclosing a whole wall is usually in the frustum, even if every
// brick is behind the viewer. Cache the tight extents while *all* trim is
// resident. Layer two must remain available to the independent shadow bake.
export class BunkerVisibility {
  constructor(meshes,walls=[]) {
    this.batches=[];
    this.eye=new THREE.Vector3();
    this.walls=walls;
    this.matrix=new THREE.Matrix4();
    this.frustum=new THREE.Frustum();
    this.forward=new THREE.Vector3();
    for(const mesh of meshes){
      if(!mesh.isMesh||!mesh.material.fog||mesh.material.isShaderMaterial||mesh.userData.dynamicShadow||
        (mesh.userData.dynamic&&!mesh.userData.redrawSign))continue;
      if(mesh.isInstancedMesh){
        if(!mesh.boundingBox)mesh.computeBoundingBox();
      }else if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
      // Only direct children of the two identity sector roots participate.
      // A single sign can have a translated and rotated local plane.
      if(mesh.matrixAutoUpdate)mesh.updateMatrix();
      const bounds=(mesh.isInstancedMesh?mesh.boundingBox:mesh.geometry.boundingBox).clone().applyMatrix4(mesh.matrix);
      const spans=mesh.userData.spans;
      const batch={mesh,bounds,spans,start:0,count:Infinity};
      if(spans){
        // These are dedicated merged buffers. Restrict only the colour
        // draw and restore the complete geometry for every shadow pass.
        mesh.onBeforeRender=()=>mesh.geometry.setDrawRange(batch.start,batch.count);
        mesh.onAfterRender=()=>mesh.geometry.setDrawRange(0,Infinity);
      }
      this.batches.push(batch);
    }
  }
  visible(bounds){
    if(!this.frustum.intersectsBox(bounds))return false;
    // Keep sky silhouettes and threshold frames. Interior batches are
    // unnecessary until a door opens onto that part of the relief line.
    if(this.stage!==undefined&&bounds.max.y<8.6){
      if(this.stage<5&&bounds.min.x>18.71&&bounds.min.z>-62.7&&this.eye.z<-63)return false;
      if(this.stage<6&&bounds.min.x>18.71&&bounds.min.z>-21.7&&this.eye.z<-22)return false;
      if(this.stage<4&&this.eye.x<17.7&&bounds.min.x>18.71)return false;
      if(this.stage<3&&this.eye.z>-63&&bounds.max.z<-63.68)return false;
      if(this.stage<2&&this.eye.z>-40&&bounds.max.z<-40.68)return false;
      if(this.stage<1&&this.eye.z>-22&&bounds.max.z<-22.65)return false;
    }
    for(const wall of this.walls)if(blockedByWall(this.eye,bounds,wall,this.stage))return false;
    return true;
  }
  update(camera,shadowVolume){
    camera.getWorldDirection(this.forward);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    // Plane 4 is the far plane of a Three r160 projection frustum.
    const far=this.frustum.planes[4];
    far.normal.copy(this.forward).negate();
    far.constant=fogEnd+this.forward.dot(camera.position);
    for(const batch of this.batches){
      const {mesh,bounds,spans}=batch;
      let visible=this.visible(bounds);
      if(visible&&spans){
        // Trim ends only. Keep one draw even through multiple doors.
        let lo=0,hi=spans.length-1;
        while(lo<=hi&&!this.visible(spans[lo].bounds))lo++;
        while(hi>lo&&!this.visible(spans[hi].bounds))hi--;
        visible=lo<=hi;
        if(visible){
          batch.start=spans[lo].start;
          batch.count=spans[hi].end-batch.start;
        }
      }
      // Offscreen architecture can still cast into an active moonlit pool.
      if(visible||shadowVolume?.intersectsBox(bounds))mesh.layers.enable(0);
      else mesh.layers.disable(0);
    }
  }
}

// The north skylight is stationary. The only moving casters in its cone
// are actors and thrown objects. Keep one final refresh when it empties.
export function movingMoonCasters(volume,actors){
  for(const actor of actors.actors.values()){
    const p=actor.group.position;
    if(volume.containsPoint(p))return true;
  }
  for(const mesh of actors.grenades.values()){
    if(volume.containsPoint(mesh.position))return true;
  }
  return false;
}
