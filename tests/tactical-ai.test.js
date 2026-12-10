import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';
import { routeWaypoint, sidestepTarget, flankGoal } from '../src/tactical-navigation.js';

function arena(obstacles=[],playerStart={x:0,z:0}) {
  const events=[];
  const sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{
    bounds:{minX:-15,maxX:15,minZ:-15,maxZ:15},obstacles,stations:[],playerStart,
    spawnPoints:[{x:0,z:12},{x:12,z:0},{x:-12,z:0}]
  }});
  sim.start();sim.round=7;sim.phase='wave';sim.unspawned=0;
  return {sim,events};
}
function enemy(sim,type,x,z){
  const e=sim._spawnEnemy();assert.ok(e);
  return Object.assign(e,SPECIES[type],{type,x,z,y:0,arrival:0,attackTimer:0,health:500,maxHealth:500});
}
test('tactical routes navigate around cover and every segment has swept clearance',()=>{
  const {sim}=arena([{minX:-2,maxX:2,minZ:-.5,maxZ:.5}]);
  const from={x:0,z:-4,radius:.32},goal={x:0,z:4};
  assert.equal(sim._pathOpen(from,goal,from.radius),false);
  const points=sim._planTacticalRoute(from,goal);
  assert.ok(points&&points.length>2);assert.deepEqual(points.at(-1),goal);
  let p=from;
  for(const q of points){assert.ok(sim._pathOpen(p,q,from.radius));p=q;}
  assert.ok(points.some(p=>Math.abs(p.x)>2.32));
});
test('tactical route cannot cross an isolated map or a solid goal',()=>{
  const {sim}=arena([{minX:-15,maxX:15,minZ:-.5,maxZ:.5}]);
  const from={x:0,z:-4,radius:.32};
  assert.equal(sim._planTacticalRoute(from,{x:0,z:4}),null);
  assert.equal(sim._planTacticalRoute(from,{x:0,z:0}),null);
});
test('runner obtains an actual route to a forecast behind intervening cover',()=>{
  const {sim}=arena([{minX:-.5,maxX:.5,minZ:-2,maxZ:2}],{x:4,z:0});
  const e=enemy(sim,'runner',-4,0);
  sim._playerVelocity={x:0,z:4};
  sim._updateEnemies(.04);
  const route=sim._tacticalRoutes.get(e.id);
  assert.ok(route);assert.equal(route.role,'intercept');assert.ok(route.goal.z>0);
  assert.equal(sim._pathOpen({x:-4,z:0},route.goal,.32),false);
  assert.ok(route.points.length>1);
  for(let i=0;i<50;i++){sim._updateEnemies(.04);assert.ok(sim._walkable(e.x,e.z,e.radius));}
  assert.ok(e.z>0,'runner should travel toward the upper passage');
});
test('flank detachment reserves distinct positions and leaves most infected on pursuit',()=>{
  const {sim}=arena();
  for(let i=0;i<8;i++)enemy(sim,'shambler',-3+i*.85,-6);
  sim._updateEnemies(.04);
  const routes=[...sim._tacticalRoutes.values()];
  assert.equal(routes.length,2);assert.ok(routes.every(r=>r.role==='flank'));
  assert.ok(Math.hypot(routes[0].goal.x-routes[1].goal.x,routes[0].goal.z-routes[1].goal.z)>=1.35);
});
test('waypoint lookahead never chooses an obstructed shortcut and sidestep stays legal',()=>{
  const enemy={x:0,z:0,radius:.32,id:1},route={goal:{x:3,z:0},cursor:0,points:[{x:0,z:1},{x:1,z:1},{x:3,z:0}]};
  assert.deepEqual(routeWaypoint(route,enemy,(_,p)=>p.z===1),{x:1,z:1});
  assert.deepEqual(sidestepTarget(enemy,{x:1,z:0},(_,p)=>p.z<0,()=>false),{x:Math.cos(-Math.PI/2)*.8,z:-.8});
  assert.equal(sidestepTarget(enemy,{x:1,z:0},()=>false,()=>false),null);
  assert.equal(flankGoal(enemy,{x:0,z:2},1,[],()=>false),null);
});
test('attack starts are staggered with at most two nearby commitments',()=>{
  const {sim,events}=arena();
  for(let i=0;i<4;i++){const angle=i*Math.PI/2;enemy(sim,'brute',Math.cos(angle),Math.sin(angle));}
  sim._updateEnemies(.04);
  assert.equal(events.filter(e=>e.type==='meleetell').length,1);
  for(let i=0;i<12;i++){
    sim._updateEnemies(.04);
    assert.ok(sim.enemies.filter(e=>e.action==='swipe').length<=2);
  }
  assert.equal(sim.enemies.filter(e=>e.action==='swipe').length,2);
});
test('a nearby concealed fallback spawn still receives a warning from round seven',()=>{
  const {sim}=arena([],{x:0,z:0,yaw:0});
  sim.world.spawnPoints=[{x:0,z:2.5}];
  const e=sim._spawnEnemy();assert.ok(e);
  assert.equal(e.arrival,.65);assert.ok(e.y<0);
  const before=e.z;sim._updateEnemies(.04);assert.equal(e.z,before);
});
test('world change and reset discard tactical route reservations',()=>{
  const {sim}=arena();
  sim._tacticalRoutes.set(1,{});
  sim.setWorld(sim.world);assert.equal(sim._tacticalRoutes.size,0);
  sim._tacticalRoutes.set(1,{});sim._attackStartGap=.18;
  sim.reset();assert.equal(sim._tacticalRoutes.size,0);assert.equal(sim._attackStartGap,0);
});
