import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld } from '../src/world.js';
import { probes,tileOrigin } from '../src/irradiance-grid.js';
import { installBounce } from '../src/bunker-bounce.js';
import { dialFace } from '../src/receiving-hall.js';
import { conduit,curtain } from '../src/rigging.js';
import { rubble } from '../src/spall.js';
import { kiln } from '../src/plant-effects.js';
import { BunkerVisibility,blockedByWall } from '../src/bunker-visibility.js';
import { NORTH_PORTALS,WING } from '../src/north-wing.js';
import { WATERWORKS,pumpDoors } from '../src/waterworks.js';
import { VAULT,vaultDoors } from '../src/vault-layout.js';

function workshop(){
  return Object.assign(Object.create(BunkerWorld.prototype),{
    root:new THREE.Group(),
    mat:{wood:new THREE.MeshStandardMaterial(),concrete:new THREE.MeshStandardMaterial()},
    receiving:{timber:new THREE.MeshStandardMaterial(),iron:new THREE.MeshStandardMaterial(),brass:new THREE.MeshStandardMaterial()},
  });
}

test('doors retain visible corners on both approaches, even when a box center is behind masonry',()=>{
  const vec=(...p)=>new THREE.Vector3(...p);
  for(const [z,doors] of [[WING.join,NORTH_PORTALS],[WATERWORKS.join-.22,pumpDoors],[VAULT.join-.2,vaultDoors]]){
    const wall={z,left:-14,right:8.5,height:6.6,doors};
    for(const {x,width,height} of doors)for(const approach of [-1,1]){
      const eye=vec(x,1.7,z+approach*6);
      const box=(px,y,pz=z-approach*6)=>new THREE.Box3().setFromCenterAndSize(vec(px,y,pz),vec(.6,.4,.3));
      assert.ok(!blockedByWall(eye,box(x,1.7),wall));
      assert.ok(!blockedByWall(eye,box(x+width+.16,1.7),wall));
      assert.ok(blockedByWall(eye,box(x+width+1,1.7),wall));
      assert.ok(blockedByWall(eye,box(x,2*height-1.7+1.1),wall));
      assert.ok(!blockedByWall(eye,box(x+width+1,1.7,z),wall));
      assert.ok(!blockedByWall(eye,box(x+width+1,1.7,z+approach),wall));
    }
  }
});

test('a camera draw trims occluded ends while shadow geometry and individual sign transforms survive',()=>{
  const w=workshop(),camera=new THREE.PerspectiveCamera(76,1.7,.065,180);
  camera.position.set(0,1.7,-12);
  const wheel=new THREE.TorusGeometry(.25,.025,6,18);
  for(const x of [-10,-.2,.2,10])w._mesh(wheel,w.receiving.iron,x,1.7,-32);
  w._mergeStaticMeshes();
  const [mesh]=w.mergedBatches;
  const sign=w._mesh(new THREE.PlaneGeometry(.4,.5),w.receiving.timber,10,1.7,-32);
  sign.userData.dynamic=true;sign.userData.redrawSign=()=>{};
  sign.layers.enable(2);
  const set=new BunkerVisibility([mesh,sign],[{z:-22,left:-18.7,right:18.7,height:9,doors:NORTH_PORTALS}]);
  set.update(camera);
  assert.equal(sign.layers.isEnabled(0),false);
  assert.equal(sign.layers.isEnabled(2),true);
  const {drawRange}=mesh.geometry;
  mesh.onBeforeRender();
  assert.equal(drawRange.start,wheel.index.count);
  assert.equal(drawRange.count,2*wheel.index.count);
  mesh.onAfterRender();
  assert.deepEqual(drawRange,{start:0,count:Infinity});
  camera.position.z=-23;
  set.update(camera);
  assert.ok(sign.layers.isEnabled(0));
  mesh.onBeforeRender();
  assert.equal(drawRange.count,4*wheel.index.count);
  mesh.onAfterRender();
});

test('the shipped light field covers every elevation and has local light and occlusion',()=>{
  const png=readFileSync(new URL('../assets/bunker-materials/return.png',import.meta.url));
  const {width,height,depth,columns}=probes;
  const w=width*columns,h=depth*height/columns;
  assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
  assert.deepEqual([...png.subarray(24,26)],[8,6]);
  const tiles=new Set();
  for(let y=0;y<height;y++){
    const [x,z]=tileOrigin(y);
    assert.ok(x>=0&&z>=0&&x+width<=w&&z+depth<=h);
    tiles.add(x+w*z);
  }
  assert.equal(tiles.size,height);
  const payload=[];
  for(let i=8;i<png.length;){
    const bytes=png.readUInt32BE(i);
    if(png.toString('ascii',i+4,i+8)==='IDAT')payload.push(png.subarray(i+8,i+8+bytes));
    i+=bytes+12;
  }
  const raster=inflateSync(Buffer.concat(payload)),stride=1+w*4;
  assert.equal(raster.length,h*stride);
  const [start,z0]=tileOrigin(8);
  let darkest=255,brightest=0,occluded=255,open=0;
  for(let z=z0;z<z0+depth;z+=4){
    const row=raster.subarray(z*stride,(z+1)*stride);
    assert.equal(row[0],1);
    for(let i=5;i<stride;i++)row[i]+=row[i-4];
    for(let x=start;x<start+width;x+=2){
      const j=1+x*4;
      darkest=Math.min(darkest,row[j]);brightest=Math.max(brightest,row[j]);
      occluded=Math.min(occluded,row[j+3]);open=Math.max(open,row[j+3]);
    }
  }
  assert.ok(brightest-darkest>60&&open-occluded>60);
});

test('lighting retains the original material hook and confines sheet UVs to stock',()=>{
  const map=new THREE.Texture(),oxide=new THREE.Texture(),keys=[];
  for(const scale of [0,.7]){
    const material=new THREE.MeshStandardMaterial();
    material.onBeforeCompile=shader=>{shader.uniforms.undercoat={value:1};};
    installBounce(material,map,oxide,scale);
    const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,
      fragmentShader:THREE.ShaderLib.standard.fragmentShader};
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.undercoat.value,1);
    assert.equal(shader.uniforms.lightProbes.value,map);
    assert.equal(shader.uniforms.millScale.value,oxide);
    assert.ok(shader.fragmentShader.includes('bounced=indirectLight(cell)'));
    assert.equal(shader.vertexShader.includes('vMapUv=q*stockScale'),scale>0);
    assert.equal(shader.fragmentShader.includes('vSheet'),scale>0);
    keys.push(material.customProgramCacheKey());
  }
  assert.notEqual(keys[0],keys[1]);
});

test('instrument faces and archive labels stay inside their own atlas cells',()=>{
  for(let slot=0;slot<8;slot++){
    const {uv}=dialFace(.22,slot).attributes;
    for(let i=0;i<uv.count;i++){
      assert.equal(Math.floor(4*uv.getX(i)),slot%4);
      assert.equal(Math.floor(2*uv.getY(i)),1-Math.floor(slot/4));
    }
  }
});

test('static batching preserves nonuniformly scaled normals, UVs and shared source positions',()=>{
  const w=workshop(),link=new THREE.TorusGeometry(.1,.01,4,12);
  const before=link.attributes.position.array.slice(),expected=[];
  for(const angle of [.5,1.73]){
    const mesh=w._mesh(link,w.receiving.iron,3,2+angle,2.56);
    mesh.rotation.y=angle;mesh.scale.y=1.67;mesh.updateMatrix();
    expected.push(link.clone().applyMatrix4(mesh.matrix));
  }
  w._mergeStaticMeshes();
  assert.deepEqual(link.attributes.position.array,before);
  assert.equal(w.mergedBatches.length,1);
  const shape=w.mergedBatches[0].geometry;
  for(const attribute of ['position','normal','uv']){
    const result=shape.attributes[attribute].array;
    const original=expected.flatMap(g=>[...g.attributes[attribute].array]);
    assert.equal(result.length,original.length);
    assert.ok(result.every((v,i)=>Math.abs(v-original[i])<1e-6));
  }
});

test('cables keep their physical sector and canvas clears the floor',()=>{
  const w=workshop(),a=w.receiving;
  const lead=conduit(w,[[1,3,-47],[2,2,-48],[3,3,-49]],.02,a.iron);
  assert.equal(lead.position.z,-47);
  curtain(w,8.21,8.04,-77.82,4.23,4.62,-.19,a.timber,.89);
  const drape=w.root.children.find(o=>o.material===a.timber);
  const bounds=new THREE.Box3().setFromObject(drape);
  assert.ok(bounds.min.y>3&&bounds.max.y<=8.05);
  assert.ok(bounds.max.z<-76);
});

test('slabs fracture into grounded, batched pieces and the kiln keeps a single clock',()=>{
  const w=workshop(),chips=rubble(w,()=>.52);
  for(const x of [-1,1])chips.add(x,.08,.12,.06,.1,.16,w.mat.concrete,.7,1.1);
  chips.finish();
  assert.equal(w.root.children.length,1);
  const fragment=w.root.children[0];
  const bounds=new THREE.Box3().setFromObject(fragment);
  assert.ok(Math.abs(bounds.min.y-.08)<1e-6&&bounds.max.y<=.18);
  assert.ok(fragment.geometry.attributes.normal.array.every(Number.isFinite));
  assert.equal(fragment.castShadow,false);
  const time=kiln(w);
  const fire=w.root.children.at(-1);
  assert.equal(fire.material.uniforms.seconds,time);
  assert.equal(fire.geometry.index.count,6);
  assert.equal(fire.frustumCulled,true);
});
