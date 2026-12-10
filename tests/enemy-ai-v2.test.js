import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';
import { selectInterceptors, interceptTarget, attackWithinArc, updateObservedVelocity, pounceContact } from '../src/enemy-ai.js';

function arena() {
  const events=[];
  const sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{
    bounds:{minX:-20,maxX:20,minZ:-20,maxZ:20},obstacles:[],stations:[],
    playerStart:{x:0,z:0},spawnPoints:[{x:0,z:10},{x:10,z:0},{x:-10,z:0}]
  }});
  sim.start(); sim.round=5; sim.phase='wave'; sim.unspawned=0;
  return {sim,events};
}
function add(sim,type,x,z) {
  const e=sim._spawnEnemy();
  assert.ok(e);
  Object.assign(e,SPECIES[type],{type,x,z,y:0,arrival:0,health:500,maxHealth:500,attackTimer:0});
  return e;
}
function advance(sim,seconds) {
  for(let t=0;t<seconds-1e-8;t+=.04) sim._updateEnemies(Math.min(.04,seconds-t));
}
test('interceptor allocation is stable, bounded and only includes living runners',()=>{
  const runners=Array.from({length:9},(_,i)=>({id:i+1,type:'runner',x:5,z:0}));
  runners[0].dead=true; runners[1].arrival=.5;
  assert.deepEqual([...selectInterceptors(runners,{x:0,z:0})],[3,4]);
  assert.deepEqual([...selectInterceptors([...runners].reverse(),{x:0,z:0})],[3,4]);
});
test('interception uses observed velocity and falls back when blocked or stationary',()=>{
  const player={x:0,z:0}, enemy={x:-3,z:5,id:1,radius:.32};
  const v=updateObservedVelocity({x:0,z:0},.16,0,.04);
  assert.ok(v.x>0 && v.x<4);
  const target=interceptTarget(enemy,player,{x:4,z:0},()=>true);
  assert.ok(target.x>0 && Math.hypot(target.x,target.z)<3);
  assert.equal(interceptTarget(enemy,player,{x:4,z:0},()=>false),null);
  assert.equal(interceptTarget(enemy,player,{x:0,z:0},()=>true),null);
});
test('ordinary attacks telegraph, commit, and miss when the player moves behind them',()=>{
  for(const dodge of [false,true]){
    const {sim,events}=arena(); const enemy=add(sim,'shambler',0,-1);
    sim._updateEnemies(.04);
    assert.equal(enemy.action,'swipe'); assert.equal(sim.player.health,100);
    assert.equal(events.at(-1).type,'meleetell');
    if(dodge){sim.player.x=0;sim.player.z=-2;}
    advance(sim,.36);
    assert.equal(sim.player.health,dodge?100:84);
    assert.equal(enemy.action,'recover');
    assert.equal(events.filter(e=>e.type==='attack').length,1);
  }
});
test('melee interrupts a new windup before damage',()=>{
  const {sim}=arena();const enemy=add(sim,'shambler',0,-1);
  sim._updateEnemies(.04);
  sim._damageEnemy(enemy,1,{source:'melee'});
  assert.equal(enemy.action,'recover');
  advance(sim,.4);assert.equal(sim.player.health,100);
});
test('two hounds cannot commit pounces at the same time',()=>{
  const {sim}=arena();const a=add(sim,'k9',0,-3),b=add(sim,'k9',3,0);
  sim._updateEnemies(.04);
  assert.equal([a,b].filter(e=>e.action==='coil').length,1);
  advance(sim,.48);
  assert.equal([a,b].filter(e=>['coil','bound'].includes(e.action)).length,1);
});
test('attack arc rejects behind and out-of-range targets',()=>{
  const enemy={x:0,z:0,yaw:0};
  assert.equal(attackWithinArc(enemy,{x:0,z:1},1.25),true);
  assert.equal(attackWithinArc(enemy,{x:0,z:-1},1.25),false);
  assert.equal(attackWithinArc(enemy,{x:0,z:2},1.25),false);
});

test('pounce only starts in reachable range and cannot bite a player behind the committed heading',()=>{
  const {sim}=arena();const e=add(sim,'k9',0,-4.55);
  sim._updateEnemies(.04);
  assert.notEqual(e.action,'coil','the previous maximum guaranteed a miss against a static target');
  assert.equal(pounceContact({x:0,z:0},{x:0,z:.35},{x:0,z:-.25},0),null);
  assert.ok(pounceContact({x:0,z:0},{x:0,z:.35},{x:0,z:.1},0));
  Object.assign(e,{x:0,z:0,yaw:0,action:'bound',actionTime:.12,boundSpeed:9});
  Object.assign(sim.player,{x:0,z:-.2});
  sim._updateEnemies(.04);
  assert.equal(sim.player.health,100);
});
