import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {BunkerWorld} from '../src/world.js';
import {buildEnvironmentLayer,isMicroDetail,detailBatchOrder} from '../src/environment-quality.js';

function fixture(){
  const world=Object.create(BunkerWorld.prototype);
  world.root=new THREE.Group();
  world.batches=new Map();
  world.collision={obstacles:[],shotObstacles:[]};
  world.mat={concrete:new THREE.MeshStandardMaterial()};
  world.receiving={pavement:new THREE.MeshStandardMaterial(),iron:new THREE.MeshStandardMaterial()};
  return world;
}
test('optional trim uses a stable suffix without removing any original or projectile-bearing geometry',()=>{
  const w=fixture(),iron=w.receiving.iron;
  // An original tiny fastener must stay at every quality.
  w._box(1,1,1,.05,.05,.05,iron);
  buildEnvironmentLayer(w,world=>{
    world._box(2,1,1,.05,.05,.05,iron);
    world._coverBox(3,1,1,.05,.05,.05,iron);
    world._box(4,1,1,.60,.10,.30,iron);
  });
  const cells=w.batches.get(iron);
  assert.deepEqual(cells.map(c=>c.microDetail),[false,true,false,false]);
  const ordered=detailBatchOrder(cells);
  assert.equal(ordered.essential,3);
  assert.deepEqual(ordered.cells.map(c=>c.x),[1,3,4,2]);
  assert.equal(w.collision.shotObstacles.length,1);
  assert.equal(w.collision.obstacles.length,0);
  const blood=[],pavement=[];
  w._flushBatches(blood,pavement);
  assert.equal(w.detailBatches.length,1);
  const {mesh,essential,full}=w.detailBatches[0];
  assert.equal(essential,3);assert.equal(full,4);
  const matrix=new THREE.Matrix4();
  mesh.getMatrixAt(1,matrix);assert.equal(matrix.elements[12],3);
  mesh.getMatrixAt(3,matrix);assert.equal(matrix.elements[12],2);
  const buffer=mesh.instanceMatrix,bounds=mesh.boundingSphere;
  w._setDetailQuality(true);
  assert.equal(mesh.count,3);
  assert.equal(mesh.instanceMatrix,buffer);
  assert.equal(mesh.boundingSphere,bounds);
  assert.deepEqual(blood.map(c=>c.x),[1,3,4]);
  w._setDetailQuality(false);
  assert.equal(mesh.count,4);
  assert.equal(mesh.instanceMatrix,buffer);
  assert.equal(mesh.boundingSphere,bounds);
  assert.equal(pavement.length,0);
});
test('all-optional batches can be hidden and restored without touching gameplay data',()=>{
  const w=fixture();
  buildEnvironmentLayer(w,world=>world._box(2,1,1,.05,.05,.05,w.receiving.iron));
  w._flushBatches();
  const {mesh}=w.detailBatches[0];
  w._setDetailQuality(true);assert.equal(mesh.count,0);assert.equal(mesh.visible,false);
  w._setDetailQuality(false);assert.equal(mesh.count,1);assert.equal(mesh.visible,true);
});
test('pavement receivers come only from the actual paving material, never lookalike metal covers',()=>{
  const w=fixture();
  w._box(1,.02,1,1,.035,1,w.receiving.pavement);
  w._box(2,.02,1,1,.035,1,w.receiving.iron);
  w._box(3,.02,1,1,.035,1,w.receiving.pavement,1,.2);
  const blood=[],pavement=[];
  w._flushBatches(blood,pavement);
  assert.deepEqual(pavement.map(c=>c.x),[1]);
  assert.deepEqual(blood.map(c=>c.x),[1,2]);
});
test('detail scope restores its previous state even when nested or throwing',()=>{
  const w=fixture();
  assert.throws(()=>buildEnvironmentLayer(w,world=>{
    assert.equal(world.environmentDetailPass,true);
    buildEnvironmentLayer(world,inner=>assert.equal(inner.environmentDetailPass,true));
    assert.equal(world.environmentDetailPass,true);
    throw Error('test');
  }),/test/);
  assert.equal(w.environmentDetailPass,undefined);
  assert.equal(isMicroDetail(.06,.06,.06),true);
  assert.equal(isMicroDetail(.014,.05,.30),true);
  assert.equal(isMicroDetail(.18,.18,.18),false);
  assert.equal(isMicroDetail(.02,.20,1.0),false);
});
