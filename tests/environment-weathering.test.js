import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {weatheringPixels, weatheringGeometry, buildWeathering} from '../src/environment-weathering.js';

const slab=(x,z,sx,sz,sy,top)=>({x,y:top-sy/2,z,sx,sy,sz});
const fixtures={
  freight:[slab(0,0,36,44,.10,.039)],
  transmitter:[slab(-2.75,-31,22.5,18,.042,.043)],
  pump:[slab(-2.75,-43,22.5,6,.035,.0455),slab(-2.75,-60.5,22.5,5,.035,.0455),
    slab(-11,-52,6,12,.035,.0455),slab(5.25,-52,6.5,12,.035,.0455)],
  archive:[slab(0,-83.5,35.2,41,.028,.033)]
};

test('weathering atlas is deterministic with eight visible masks and clear gutters',()=>{
  const {pixels,width,height}=weatheringPixels();
  assert.equal(width,512);assert.equal(height,384);
  assert.deepEqual(pixels,weatheringPixels().pixels);
  for(let kind=0;kind<8;kind++){
    let visible=0;
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      const a=pixels[((2-Math.floor(kind/4))*128+y)*width*4+(kind%4*128+x)*4+3];
      if(x<4||x>=124||y<4||y>=124)assert.equal(a,0);
      if(a>20)visible++;
    }
    assert.ok(visible>300,'mask '+kind+' must be visible');
  }
});

test('all sectors have bounded deterministic transfers on their authored floor and wall faces',()=>{
  for(const [sector,receivers] of Object.entries(fixtures)){
    const g=weatheringGeometry(sector,receivers);
    assert.deepEqual(g,weatheringGeometry(sector,receivers));
    assert.ok(g.positions.length>200 && g.positions.length<18000,sector);
    assert.equal(g.positions.length,g.normals.length);
    assert.equal(g.positions.length/3,g.uvs.length/2);
    assert.ok(g.positions.every(Number.isFinite));
    assert.ok(g.uvs.every(v=>v>=-1e-7&&v<=1+1e-7));
    let floor=0,wall=0;
    for(let i=0;i<g.positions.length;i+=3){
      const [x,y,z]=g.positions.slice(i,i+3);
      if(g.normals[i+1]===1){
        floor++;
        assert.ok(receivers.some(c=>Math.abs(x-c.x)<=c.sx/2+1e-7
          && Math.abs(z-c.z)<=c.sz/2+1e-7
          && Math.abs(y-(c.y+c.sy/2+.0012))<1e-7));
        if(sector==='pump')assert.ok(x<=-8+1e-7||x>=2-1e-7||z>=-46-1e-7||z<=-58+1e-7);
      }else{
        wall++;assert.ok(Math.abs(g.normals[i])===1 && y>=0 && y<=6.6);
      }
    }
    assert.ok(floor>0&&wall>0,sector);
  }
});

test('projectors follow individual tiles, never a missing slab or an unrelated fixture',()=>{
  const tiles=[slab(4.5,-50,2,2,.035,.0455),slab(4.5,-52.02,2,2,.035,.0455)];
  const extra=slab(4.5,-54,2,2,.2,.0455);
  const g=weatheringGeometry('pump',[...tiles,extra]);
  const floors=[];
  for(let i=0;i<g.positions.length;i+=3)if(g.normals[i+1]===1)floors.push(g.positions.slice(i,i+3));
  assert.ok(floors.length>0);
  for(const [x,,z] of floors)assert.ok(tiles.some(t=>Math.abs(x-t.x)<=1+1e-7&&Math.abs(z-t.z)<=1+1e-7));
});

test('weathering shares one texture and adds only four static, non-shadow-casting meshes',()=>{
  const root=new THREE.Group(),world={root};
  for(const [sector,receivers] of Object.entries(fixtures))buildWeathering(world,sector,receivers);
  assert.equal(root.children.length,4);
  for(const mesh of root.children){
    assert.equal(mesh.material,world.weatheringMaterial);
    assert.equal(mesh.castShadow,false);assert.equal(mesh.receiveShadow,true);
    assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.material.transparent,true);
    assert.equal(mesh.matrixAutoUpdate,false);
    assert.ok(mesh.geometry.boundingSphere.radius>0);
    mesh.geometry.dispose();
  }
  world.weatheringMaterial.map.dispose();world.weatheringMaterial.dispose();
});
