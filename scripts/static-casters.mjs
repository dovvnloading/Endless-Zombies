import * as THREE from '../vendor/three.module.js';

// Keep temporary joints, shutters, occupied bedsheets, splashes, optional
// gore and destructible planks out of every offline lighting pass.
export function staticCasters(world,visit){
  const matrix=new THREE.Matrix4(),bounds=new THREE.Box3();
  function walk(obj){
    if(obj.userData.dynamic||obj.userData.dynamicShadow)return;
    if(obj.isMesh&&obj.castShadow&&obj.material.isMeshStandardMaterial&&!obj.material.transparent&&
       obj.material!==world.mat.blood&&obj.material!==world.mat.goreBone&&!obj.geometry.morphAttributes.position){
      const g=obj.geometry;
      if(!g.boundingBox)g.computeBoundingBox();
      for(let i=0;i<(obj.isInstancedMesh?obj.count:1);i++){
        if(obj.isInstancedMesh){obj.getMatrixAt(i,matrix);matrix.premultiply(obj.matrixWorld);}
        else matrix.copy(obj.matrixWorld);
        bounds.copy(g.boundingBox).applyMatrix4(matrix);
        visit(g,matrix,bounds,obj);
      }
    }
    for(const child of obj.children)walk(child);
  }
  walk(world.root);
}
