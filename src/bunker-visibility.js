import * as THREE from '../vendor/three.module.js';

// Finish the exponential falloff smoothly before rejecting whole batches.
// View depth (not distance to the camera) matches Three's fog vertex chunk.
export const fogEnd=46;
export const bunkerFog=THREE.ShaderChunk.fog_fragment.replace(
  'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
  `float extinction=exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
   float fogFactor=1.-extinction*(1.-smoothstep(34.,${fogEnd.toFixed(1)},vFogDepth));`);

// A sphere enclosing a whole wall is usually in the frustum, even if every
// brick is behind the viewer. Cache the tight extents while *all* trim is
// resident. Layer two must remain available to the independent shadow bake.
export class BunkerVisibility {
  constructor(meshes) {
    this.batches=[];
    this.matrix=new THREE.Matrix4();
    this.frustum=new THREE.Frustum();
    this.forward=new THREE.Vector3();
    for(const mesh of meshes){
      if(!mesh.material.fog || mesh.material.isShaderMaterial)continue;
      if(mesh.isInstancedMesh){
        if(!mesh.boundingBox)mesh.computeBoundingBox();
      }else if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
      const bounds=mesh.isInstancedMesh?mesh.boundingBox:mesh.geometry.boundingBox;
      this.batches.push({mesh,bounds});
    }
  }
  update(camera,shadowVolume){
    camera.getWorldDirection(this.forward);
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    // Plane 4 is the far plane of a Three r160 projection frustum.
    const far=this.frustum.planes[4];
    far.normal.copy(this.forward).negate();
    far.constant=fogEnd+this.forward.dot(camera.position);
    for(const {mesh,bounds} of this.batches){
      // Offscreen architecture can still cast into an active moonlit pool.
      if(this.frustum.intersectsBox(bounds)||shadowVolume?.intersectsBox(bounds))mesh.layers.enable(0);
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
