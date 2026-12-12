import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld } from '../src/world.js';
import { lampFrames,atlasWidth,atlasHeight,cells,listPixel,lampMask,zoneFrames,zones,regional,regionalMask,regionalPixel } from '../src/lamp-layout.js';
import { assignDistrictLights } from '../src/district.js';
import { updateWaterworksLights } from '../src/waterworks.js';
import { installFixedLamps,bindFixedLamps } from '../src/fixed-lighting.js';
import { projectCaster } from '../scripts/bake-lamps.mjs';
import { staticCasters } from '../scripts/static-casters.mjs';
import { coverageGrid } from '../scripts/bake-cavity.mjs';
import { probes } from '../src/irradiance-grid.js';

function rig(){
  const w=Object.assign(Object.create(BunkerWorld.prototype),{
    scene:new THREE.Scene(),lights:[],mat:{},receiving:{skyMap:null},waterworks:{water:{}},
    _mesh:()=>({rotation:{}}),_pipe(){},buriedFaceBatches:[],instancedMaterials:new Map(),
  });
  w._lighting();
  assignDistrictLights(w);
  return w;
}

function words(){
  const png=readFileSync(new URL('../assets/bunker-materials/lamps.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),atlasWidth);assert.equal(png.readUInt32BE(20),atlasHeight);
  assert.deepEqual([...png.subarray(24,26)],[8,2]);
  const chunks=[];
  for(let i=8;i<png.length;){
    const n=png.readUInt32BE(i);
    if(png.toString('ascii',i+4,i+8)==='IDAT')chunks.push(png.subarray(i+8,i+8+n));
    i+=n+12;
  }
  const raster=inflateSync(Buffer.concat(chunks)),stride=1+3*atlasWidth;
  for(let y=0;y<atlasHeight;y++){
    const row=raster.subarray(y*stride,(y+1)*stride);
    assert.equal(row[0],1);
    for(let x=4;x<row.length;x++)row[x]+=row[x-3];
  }
  return p=>raster.readUInt16BE(1+3*p+Math.floor(p/atlasWidth));
}

test('the shipped lamp list agrees with the actual fixtures in every metre of the grid',()=>{
  const read=words(),frames=lampFrames(rig());
  let used=0;
  for(let y=0;y<cells.height;y++)for(let z=0;z<cells.depth;z++)for(let x=0;x<cells.width;x++){
    const mask=read(listPixel(x,y,z));
    assert.equal(mask,lampMask(frames,cells.x+x+.5,cells.y+y+.5,cells.z+z+.5));
    used|=mask;
  }
  assert.equal(used,2**frames.length-1);
  for(const {position,light,tile:[u,v,w],axis,right,up} of frames){
    assert.ok(u>=0&&v>=0&&u+w<=atlasWidth&&v+w<=atlasWidth);
    assert.ok(Math.abs(axis.dot(right))+Math.abs(axis.dot(up))<1e-6);
    const i=frames.findIndex(f=>f.light===light);
    for(const k of [.1,.5,.9]){
      const p=position.clone().lerp(light.target.position,k).floor();
      const mask=read(listPixel(p.x-cells.x,p.y-cells.y,p.z-cells.z));
      assert.ok(mask&(1<<i),'missing centre of cone '+i);
    }
    let lo=65535,hi=0;
    for(let y=1;y<w;y+=11)for(let x=1;x<w;x+=11){
      const depth=read(u+x+atlasWidth*(v+y));
      lo=Math.min(lo,depth);hi=Math.max(hi,depth);
    }
    assert.ok(lo>0&&hi>lo);
  }
});

test('the regional light list covers every rig and all six directions of the furnace',()=>{
  const read=words(),w=rig(),sets=zones.map(name=>zoneFrames(w,name));
  let used=0;
  for(let y=0;y<regional.height;y++)for(let z=0;z<regional.depth;z++)for(let x=0;x<regional.width;x++){
    const mask=(read(regionalPixel(x,y,z))>>(y%2?0:8))&255;
    assert.equal(mask,regionalMask(sets,w.fireLight,x+regional.x+.5,y+regional.y+.5,z+regional.z+.5));
    used|=mask;
  }
  assert.equal(used,31);
  for(const rig of sets)for(const {tile:[u,v,s]} of rig)
    assert.ok(read(u+Math.floor(s/2)+(v+Math.floor(s/2))*atlasWidth)>0);
});

test('a fixed lamp sees the nearest surface and clips geometry behind its emitter',()=>{
  const f={axis:new THREE.Vector3(0,0,1),position:new THREE.Vector3(),right:new THREE.Vector3(.5,0,0),
    up:new THREE.Vector3(0,.5,0),tile:[0,0,32],near:.15,reach:10};
  const g=new THREE.PlaneGeometry(2,2),depth=new Float32Array(32*32).fill(10);
  for(const z of [2,4,-.1])projectCaster(f,depth,g,new THREE.Matrix4().makeTranslation(0,0,z));
  assert.equal(depth[16*32+16],2);
  assert.equal(depth[0],10);
  projectCaster(f,depth,g,new THREE.Matrix4().makeRotationY(1.2));
  assert.ok(depth.every(n=>n>=.14999&&n<=10));
});

test('only static surfaces occlude and a concave corner is darker than a flat receiver',()=>{
  const root=new THREE.Group(),mat=new THREE.MeshStandardMaterial();
  const panel=new THREE.Mesh(new THREE.BoxGeometry(.09,2,2),mat);
  panel.castShadow=true;
  const moving=panel.clone(),plank=panel.clone(),assembly=new THREE.Group();
  assembly.userData.dynamic=true;assembly.add(moving);
  plank.userData.dynamicShadow=true;
  const point=new THREE.Vector3(.125,1.125,.125);
  panel.position.copy(point);panel.position.x-=.19;
  root.add(panel,assembly,plank);root.updateMatrixWorld();
  const grid=coverageGrid();
  let n=0;
  staticCasters({root,mat:{}},(g,m)=>{n++;grid.stamp(g,m);});
  assert.equal(n,1);
  const sample=()=>grid.visibility(...[point.x-probes.x,point.y-probes.y,point.z-probes.z].map(v=>Math.floor(v*probes.scale)));
  const flat=sample();
  grid.stamp(new THREE.BoxGeometry(2,.09,2),new THREE.Matrix4().makeTranslation(point.x,point.y-.19,point.z));
  assert.ok(sample()<flat&&flat>.92);
});

test('native fallback and baked quality switches cannot illuminate the same socket twice',t=>{
  let fail;
  t.mock.method(THREE.TextureLoader.prototype,'load',(url,loaded,progress,error)=>{fail=error;return new THREE.Texture();});
  const w=rig(),frames=lampFrames(w);
  w.fixedField=installFixedLamps(w);
  const material=new THREE.MeshStandardMaterial();
  bindFixedLamps(w.scene,material);bindFixedLamps(w.scene,material);
  const shader={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.lampSheet.value,w.fixedField.sheet);
  assert.equal(shader.fragmentShader.match(/int socketsAt/g).length,1);
  for(const q of ['high','low','ultra','high']){
    w.setQuality(q);
    for(const {light} of frames)assert.ok(!light.layers.isEnabled(0)&&!light.castShadow);
    assert.equal(w.moon.castShadow,q!=='low');
    assert.equal(w.fireLight.castShadow,false);
    assert.ok(w.pumpLightPairs.slice(0,4).every(p=>!p.light.layers.isEnabled(0)));
  }
  for(const [i,[x,z]] of [[0,5],[0,-45],[0,-80],[35,-80],[35,-40],[35,-6]].entries()){
    updateWaterworksLights(w,z,x);w.fixedField.sync();
    assert.equal(shader.uniforms.lampZone.value,i);
    for(let j=0;j<4;j++){
      const k=4*(15+j),light=w.pumpLightPairs[j].light;
      assert.ok(Math.abs(shader.uniforms.socketPosition.value[k]-light.position.x)<1e-4);
      assert.ok(Math.abs(shader.uniforms.socketFlux.value[k+3]-light.intensity)<1e-4);
    }
  }
  w.fireLight.intensity=12;
  w.practicals[4].light.intensity=3;
  w.fixedField.sync();
  assert.equal(shader.uniforms.socketFlux.value[79],12);
  assert.equal(shader.uniforms.socketFlux.value[4*13+3],3);
  fail();
  assert.equal(shader.uniforms.useFixedLamps.value,false);
  assert.ok(frames.every(({light})=>light.layers.isEnabled(0)));
  assert.equal(w.shadowLights().filter(l=>l.castShadow).length,8);
});
