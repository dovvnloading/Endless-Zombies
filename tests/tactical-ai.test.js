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

test('a stalled runner suppresses interception and makes a legal sidestep',()=>{
  const {sim}=arena();
  const e=enemy(sim,'runner',0,-5);sim._playerVelocity={x:4,z:0};
  const move=sim._move.bind(sim);
  // Model temporary crowd blockage without altering the static nav graph.
  sim._move=(body,dx,dz,r)=>{if(body!==e)move(body,dx,dz,r);};
  for(let i=0;i<16;i++)sim._updateEnemies(.04);
  assert.ok(e.aiReplanDelay>0);assert.equal(sim._tacticalRoutes.has(e.id),false);
  assert.ok(e.aiRecoveryTime>0);assert.ok(e.aiRecoveryTarget);
  assert.ok(sim._pathOpen(e,e.aiRecoveryTarget,e.radius));
  sim._move=move;
  const before={x:e.x,z:e.z};
  sim._updateEnemies(.04);
  assert.ok(Math.hypot(e.x-before.x,e.z-before.z)>0);
  assert.ok(sim._walkable(e.x,e.z,e.radius));
});
test('a thirty-enemy mixed horde preserves route budgets, collision and finite state',()=>{
  const {sim}=arena([
    {minX:-1,maxX:1,minZ:-4,maxZ:4},
    {minX:-9,maxX:-5,minZ:-1,maxZ:1},
    {minX:5,maxX:9,minZ:-1,maxZ:1}
  ],{x:3,z:8});
  const types=Object.keys(SPECIES);
  // Exactly thirty live actors with separated, legal start positions.
  for(let i=0;i<30;i++){
    const x=-12+(i%10)*2.6,z=-12+Math.floor(i/10)*2.1;
    enemy(sim,types[i%types.length],x,z);
  }
  sim.player.health=sim.player.maxHealth=100000;
  let total=0,previous=0;
  const plan=sim._planTacticalRoute.bind(sim);
  sim._planTacticalRoute=(...args)=>{total++;return plan(...args);};
  for(let i=0;i<200;i++){
    sim._playerVelocity={x:0,z:3};
    sim._updateEnemies(.04);
    assert.ok(total-previous<=4);previous=total;
    assert.ok(sim._tacticalRoutes.size<=4);
    for(const e of sim.enemies){
      assert.ok(Number.isFinite(e.x+e.z+e.yaw+e.motion+e.attackTimer));
      assert.ok(sim._walkable(e.x,e.z,e.radius));
    }
  }
  assert.ok(total>0,'stress scenario must exercise tactical planning');
  assert.equal(sim.enemies.length,30);
});

test('stationary flank destinations are reused across planning cycles',()=>{
  const {sim}=arena();
  for(let i=0;i<6;i++)enemy(sim,'shambler',-3+i*.85,-6);
  let searches=0;const plan=sim._planTacticalRoute.bind(sim);
  sim._planTacticalRoute=(...args)=>{searches++;return plan(...args);};
  sim._updateEnemies(.04);
  const entries=[...sim._tacticalRoutes.entries()];
  assert.equal(entries.length,2);
  const before=searches;
  for(let i=0;i<12;i++)sim._updateEnemies(.04);
  assert.equal(searches,before);
  for(const [id,route] of entries)assert.equal(sim._tacticalRoutes.get(id),route);
});
test('attack-slot arbitration gives later ready enemies a turn',()=>{
  const {sim,events}=arena();
  for(let i=0;i<6;i++){const a=i*Math.PI/3;enemy(sim,'runner',Math.cos(a),Math.sin(a));}
  sim.player.health=sim.player.maxHealth=100000;
  for(let i=0;i<45;i++)sim._updateEnemies(.04);
  const first=events.filter(e=>e.type==='meleetell').slice(0,6).map(e=>e.enemyId);
  assert.equal(new Set(first).size,6);
});
