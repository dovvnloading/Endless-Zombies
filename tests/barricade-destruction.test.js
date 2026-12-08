import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Simulation} from '../src/simulation.js';
import {ActorSystem} from '../src/actors.js';
import {plankFragments} from '../src/plank-fragments.js';

const plank={barrierId:'fixture',plankIndex:0,soundMaterial:'wood',minX:1.95,maxX:2.05,minY:.75,maxY:1.05,minZ:-1.5,maxZ:1.5,
  debrisShape:{sx:.1,sy:.22,sz:3,tilt:.035}};
function fixture(blocked=false){
  const events=[],sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{
    bounds:{minX:-10,maxX:10,minZ:-10,maxZ:10},playerStart:{x:0,z:8},
    stations:[{id:'fixture',type:'barricade',x:2,z:0,integrity:1,maxIntegrity:1}],
    shotObstacles:[plank],obstacles:blocked?[{minX:.9,maxX:1.1,minY:0,maxY:3,minZ:-3,maxZ:3}]:[]}});
  sim.start();return {sim,events};
}
test('clear nearby blast removes one existing plank, while cover blocks structural damage',()=>{
  for(const blocked of [false,true]){
    const {sim,events}=fixture(blocked),points=sim.player.points;
    sim._explode({id:1,x:0,y:.9,z:0});
    assert.equal(sim.barricades[0].integrity,blocked?1:0);
    assert.equal(sim.player.points,points);
    assert.equal(events.filter(e=>e.type==='barricadehit').length,blocked?0:1);
    if(!blocked){
      const ev=events.find(e=>e.type==='barricadehit');
      assert.equal(ev.surface.plankIndex,0);assert.equal(ev.source,'grenade');
      sim._explode({id:2,x:0,y:.9,z:0});
      assert.equal(events.filter(e=>e.type==='barricadehit').length,1);
      sim.barricades[0].integrity=1;
      assert.equal(sim._surfaceActive(sim.world.shotObstacles[0]),true);
    }
  }
});
test('physical plank pieces retain authored tilt and remain visible in clean mode',()=>{
  const parts=plankFragments(plank);
  assert.ok(parts.length>=2&&parts.length<=5);
  assert.ok(parts.every(p=>p.environment&&p.cells.length===3));
  assert.ok(parts[0].cells[0].basis[5]>0);
  const {sim,events}=fixture();
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim,gore:false});
  try{
    sim._explode({id:1,x:0,y:.9,z:0});
    actors.event(events.find(e=>e.type==='barricadehit'));actors.update(0,{});
    assert.equal(actors.fragments.pieces.length,parts.length);
    assert.ok(actors.fragments.mesh.count>0);
    actors.setGore(true);actors.setGore(false);
    assert.ok(actors.fragments.pieces.every(p=>p.environment));
    assert.ok(actors.fragments.mesh.count>0);
    actors.reset();assert.equal(actors.fragments.mesh.count,0);
  }finally{actors.dispose();}
});

test('enemy-broken plank dust originates at the removed board, not the attacker',()=>{
  const {sim}=fixture();
  const actors=new ActorSystem(new THREE.Scene(),{simulation:sim});
  try{
    const enemy={id:7,x:3.8,y:0,z:0};
    const event={type:'barricadehit',source:'enemy',enemy,surface:sim.world.shotObstacles[0]};
    let center;
    actors._smoke=pos=>{center=pos.clone();};
    actors.event(event);
    assert.ok(center);assert.equal(center.x,2);assert.ok(Math.abs(center.y-.9)<1e-9);
  }finally{actors.dispose();}
});
