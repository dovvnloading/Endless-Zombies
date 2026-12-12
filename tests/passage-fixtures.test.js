import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld } from '../src/world.js';
import { pierGeometry, revetment } from '../src/freight-work.js';
import { padding, recorderFeed, buildPassages } from '../src/passage-details.js';
import { serviceWindows, returnLeak } from '../src/plant-effects.js';

function room(){
  const mat = new THREE.MeshStandardMaterial();
  const cloth = new THREE.MeshStandardMaterial({vertexColors:true});
  return Object.assign(Object.create(BunkerWorld.prototype),{
    mat:{hessian:cloth,porcelain:mat},random:()=>.5,batches:new Map(),root:new THREE.Group(),
    receiving:{brass:mat,seal:mat,cast:mat,iron:mat,cable:mat,oxide:mat,worn:mat,cloth:mat},
    vault:{padding:cloth,paper:mat},air:{time:{value:0}},
    collision:{obstacles:[],shotObstacles:[]},
  });
}
function checkSkin(g){
  const {position,normal,uv}=g.attributes;
  assert.equal(normal.count,position.count);
  assert.equal(uv.count,position.count);
  for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
  for(const i of g.index.array)assert.ok(i<position.count);
  g.computeBoundingBox();
  return g.boundingBox;
}

test('sack seams, loaded edges and vertex shade survive the static sector merge',()=>{
  const w=room();
  revetment(w,1);
  const first=w.root.children[0].geometry;
  const bounds=checkSkin(first);
  assert.ok(bounds.max.z>.27&&bounds.min.z<-.27);
  assert.ok(bounds.min.y<-.14&&bounds.max.y>.14);
  const shade=first.attributes.color.array.slice();
  assert.ok(Math.min(...shade)<.5*Math.max(...shade));
  w._mergeStaticMeshes();
  assert.equal(w.root.children.length,1);
  const merged=w.root.children[0].geometry;
  const all=checkSkin(merged);
  assert.deepEqual(merged.attributes.color.array.subarray(0,shade.length),shade);
  assert.ok(all.min.y<.045&&all.min.y>-.05);
  assert.ok(all.max.y>.9&&all.max.y<1.05);
  assert.ok(all.min.z>1.6&&all.max.z<2.4);
});

test('support corners recede and recorder tails reach the concrete without crossing it',()=>{
  for(const corner of [0,1]){
    const pier=pierGeometry(.52,corner),bounds=checkSkin(pier);
    assert.ok(Math.abs(bounds.max.x-.85)<.001);
    const pos=pier.attributes.position;
    let broken=false;
    for(let i=0;i<pos.count;i++){
      if(pos.getY(i)>1&&pos.getY(i)<3&&pos.getZ(i)>.52&&Math.abs(pos.getX(i))<.35)broken=true;
    }
    assert.ok(broken);
  }
  const w=room();
  padding(w,7.9,-74.6,-1,6.4);
  const face=w.root.children[0].geometry;
  const bounds=checkSkin(face);
  assert.ok(bounds.max.x-bounds.min.x>.06);
  assert.equal(face.attributes.color.count,face.attributes.position.count);
  recorderFeed(w,-80.3);
  const rolls=w.root.children.filter(mesh=>mesh.material===w.vault.paper&&mesh.geometry.type==='BufferGeometry');
  assert.equal(rolls.length,3);
  const falls=rolls.map(m=>checkSkin(m.geometry).min.y);
  assert.equal(falls.filter(h=>h<.1).length,1);
  assert.ok(falls.every(h=>h>.033));
  buildPassages(w);
  assert.deepEqual(w.collision,{obstacles:[],shotObstacles:[]});
});

test('the pressure leak and window shadows use the reduced-motion air clock',()=>{
  const w=room();
  serviceWindows(w);
  returnLeak(w);
  const pane=w.root.children[0],spray=w.root.children.at(-1);
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};
  pane.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.seconds,w.air.time);
  assert.equal(spray.material.uniforms.seconds,w.air.time);
  assert.ok(spray.geometry.boundingSphere.containsPoint(new THREE.Vector3(-.72,-1.6,0)));
  assert.equal(spray.castShadow,false);
  assert.ok(w.root.children.slice(0,-1).every(m=>m.material===pane.material));
});

test('ground contact sheet covers the whole hall at 32 texels per metre in one channel',()=>{
  const png=readFileSync(new URL('../assets/bunker-materials/contact.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),76*32);
  assert.equal(png.readUInt32BE(20),128*32);
  assert.equal(png[24],8);
  assert.equal(png[25],0);
});
