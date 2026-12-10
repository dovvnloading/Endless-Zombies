import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES, getAnatomy } from '../src/infected-anatomy.js';
import { damageGait, stanceHeight } from '../src/infected-damage.js';
import { sampleInfectedPose } from '../src/infected-motion.js';
import { VAULT } from '../src/vault-layout.js';
import { personalityFor, personalityProfile, canSeePlayer, advanceAwareness, createAwareness,
  movementPace, turnToward, NOISE_LIMIT } from '../src/enemy-perception.js';

function arena(overrides={}){
  const events=[];
  const sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{
    bounds:{minX:-20,maxX:20,minZ:-20,maxZ:20},obstacles:[],stations:[],
    playerStart:{x:0,z:0},spawnPoints:[{x:0,z:15},{x:15,z:0},{x:-15,z:0}],...overrides
  }});
  sim.start();sim.round=9;sim.phase='wave';sim.unspawned=3;
  return {sim,events};
}
function add(sim,type,x,z,extra={}){
  const e=sim._spawnEnemy();assert.ok(e);
  Object.assign(e,SPECIES[type],{type,x,z,y:0,yaw:Math.atan2(sim.player.x-x,sim.player.z-z),
    arrival:0,health:500,maxHealth:500,attackTimer:3,...extra});
  return e;
}
function advance(sim,seconds){
  for(let t=0;t<seconds-1e-8;t+=.04)sim._updateEnemies(Math.min(.04,seconds-t));
}
const wall={minX:-.5,maxX:.5,minZ:-5,maxZ:5,minY:0,maxY:4};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('species vision respects facing, close awareness, power and physical cover',()=>{
  const enemy={id:1,type:'shambler',x:0,z:0,yaw:0};
  assert.equal(canSeePlayer(enemy,{x:0,z:10},false,()=>true),false);
  assert.equal(canSeePlayer(enemy,{x:0,z:10},true,()=>true),true);
  assert.equal(canSeePlayer(enemy,{x:0,z:-5},true,()=>true),false);
  assert.equal(canSeePlayer(enemy,{x:0,z:-2},false,()=>true),true);
  assert.equal(canSeePlayer(enemy,{x:0,z:2},true,()=>false),false);
  assert.equal(canSeePlayer({...enemy,type:'k9'},{x:0,z:13},false,()=>true),true);
  const {sim}=arena({obstacles:[wall],playerStart:{x:4,z:0}});
  const e=add(sim,'shambler',-4,0);
  assert.equal(sim._visionClear(e,sim.player),false);
  advance(sim,.4);assert.equal(e.awareness.state,'listen');assert.equal(e.awareness.lastKnown,null);
});
test('low silhouette has a different visual ray from an upright infected',()=>{
  const {sim}=arena({obstacles:[{minX:-2,maxX:2,minZ:-3.3,maxZ:-2.7,minY:0,maxY:1.05}]});
  const crawler=add(sim,'crawler',0,-6),walker=add(sim,'shambler',.7,-6);
  assert.equal(sim._visionClear(crawler,sim.player),false);
  assert.equal(sim._visionClear(walker,sim.player),true);
});
test('lost visual contact remembers the old point rather than the moving hidden player',()=>{
  const {sim}=arena({obstacles:[wall],playerStart:{x:-3,z:0}});
  const e=add(sim,'shambler',-7,0,{aiPersonality:'relentless'});
  advance(sim,.4);assert.equal(e.awareness.state,'track');
  const last={...e.awareness.lastKnown};
  Object.assign(sim.player,{x:4,z:2});
  advance(sim,.5);
  assert.ok(['investigate','search'].includes(e.awareness.state));
  assert.deepEqual(e.awareness.lastKnown,last);assert.notDeepEqual(e.awareness.lastKnown,{x:4,z:2});
  assert.notEqual(e.awareness.lastKnown,sim.player);
  assert.equal(sim._isTracking(e),false);
});
test('gunfire reaches an infected through attenuating cover; quiet steps do not',()=>{
  const {sim}=arena({obstacles:[wall],playerStart:{x:4,z:0}});
  const e=add(sim,'shambler',-4,0,{aiPersonality:'relentless'});
  sim._recordNoise(sim.player,'walk');advance(sim,.4);
  assert.equal(e.awareness.lastKnown,null);
  assert.equal(sim.shoot({direction:{x:0,y:0,z:1}}),true);
  assert.ok(sim._noises.some(n=>n.kind==='pistol'&&n.x===4&&n.z===0));
  advance(sim,.4);assert.equal(e.awareness.state,'investigate');
  assert.deepEqual(e.awareness.lastKnown,{x:4,z:0});
});
test('a grenade stimulus investigates its source rather than the hidden player',()=>{
  const {sim}=arena({obstacles:[wall],playerStart:{x:9,z:4}});
  const e=add(sim,'shambler',-4,0,{aiPersonality:'relentless'});
  sim._emit('explosion',{x:3,z:-2,y:.5});
  advance(sim,.4);assert.deepEqual(e.awareness.lastKnown,{x:3,z:-2});
  assert.notDeepEqual(e.awareness.lastKnown,{x:9,z:4});
});
test('actual movement, not merely pressed keys, creates footstep noise',()=>{
  const {sim}=arena({obstacles:[{minX:-20,maxX:20,minZ:-2,maxZ:-.31}],playerStart:{x:0,z:0}});
  add(sim,'shambler',0,10);
  sim.unspawned=0;
  for(let i=0;i<16;i++)sim.update(.04,{forward:1,sprint:true,yaw:0});
  assert.equal(sim._noises.filter(n=>n.kind==='sprint').length,0);
  const {sim:open}=arena();add(open,'shambler',0,10);open.unspawned=0;
  for(let i=0;i<16;i++)open.update(.04,{forward:1,sprint:true,yaw:0});
  assert.ok(open._noises.some(n=>n.kind==='sprint'));
});
test('memory route uses actual legal detour around cover',()=>{
  const {sim}=arena({obstacles:[{...wall,minZ:-2,maxZ:2}],playerStart:{x:12,z:10}});
  const e=add(sim,'runner',-4,0,{aiPersonality:'aggressive'});
  sim._recordNoise({x:4,z:0},'explosion');
  advance(sim,.55);
  const route=sim._tacticalRoutes.get(e.id);
  assert.ok(route);assert.equal(route.role,'investigate');assert.deepEqual(route.stimulus,{x:4,z:0});
  assert.ok(route.points.length>1);
  const before={x:e.x,z:e.z};
  for(let i=0;i<35;i++){sim._updateEnemies(.04);assert.ok(sim._walkable(e.x,e.z,e.radius));}
  assert.ok(dist(e,before)>.25);
});
test('search points are finite and bounded; cleanup returns to pursuit even with noise',()=>{
  const enemy={id:1,type:'shambler',radius:.32,x:0,z:0,yaw:0,aiPersonality:'relentless'};
  enemy.awareness=createAwareness(enemy);enemy.awareness.scan=0;
  const env={player:{x:10,z:10},powered:false,now:0,noises:[{id:1,x:.5,z:0,time:0,radius:25}],
    visionClear:()=>false,hearingClear:()=>true,pathOpen:()=>true,coverNearby:()=>false,cleanup:false};
  advanceAwareness(enemy,.04,env);assert.equal(enemy.awareness.state,'search');assert.equal(enemy.awareness.searchStep,1);
  for(let i=0;i<2;i++){Object.assign(enemy,enemy.awareness.goal);env.now+=.3;advanceAwareness(enemy,.3,env);}
  assert.equal(enemy.awareness.searchStep,2);assert.equal(enemy.awareness.goal,null);
  env.cleanup=true;
  for(let i=0;i<12;i++){env.now+=.25;env.noises=[{id:i+2,x:1,z:1,time:env.now,radius:25}];advanceAwareness(enemy,.25,env);}
  assert.equal(enemy.awareness.state,'rally');assert.equal(enemy.awareness.goal,null);
});
test('a fresh sound can engage an initially undetected rallying infected',()=>{
  const {sim}=arena({obstacles:[wall],playerStart:{x:12,z:0}});
  const e=add(sim,'shambler',-4,0,{aiPersonality:'relentless'});
  advance(sim,1.7);assert.equal(e.awareness.state,'rally');
  sim._recordNoise({x:-3,z:4},'pistol');
  advance(sim,.3);assert.ok(['investigate','search'].includes(e.awareness.state));
  assert.deepEqual(e.awareness.lastKnown,{x:-3,z:4});
});
test('an ambusher crawler waits near cover, then breaks into pursuit on reacquisition',()=>{
  const {sim}=arena({obstacles:[{minX:-.25,maxX:.25,minZ:-2,maxZ:2,minY:0,maxY:4}],playerStart:{x:1.2,z:0}});
  const e=add(sim,'crawler',-1.3,0,{aiPersonality:'ambusher'});
  sim._recordNoise(sim.player,'pistol');
  advance(sim,.3);assert.equal(e.awareness.state,'ambush');
  const before={x:e.x,z:e.z};
  advance(sim,.4);assert.equal(dist(e,before),0);
  Object.assign(sim.player,{x:-1.3,z:2.1});
  advance(sim,.32);assert.equal(e.awareness.state,'track');assert.ok(e.awareness.surge>0);
  assert.ok(sim._walkable(e.x,e.z,e.radius));
});
test('mutant call is positional, cooldown-limited, and hearing does not chain calls',()=>{
  const {sim,events}=arena({obstacles:[{minX:1.5,maxX:2.5,minZ:-7,maxZ:-1.5,minY:0,maxY:4}]});
  const m=add(sim,'mutant',0,-5,{aiPersonality:'caller'});
  const listener=add(sim,'mutant',4,-5,{aiPersonality:'caller'});
  add(sim,'mutant',-2,-6,{aiPersonality:'caller'});
  advance(sim,.6);
  const calls=events.filter(e=>e.type==='infectedcall');
  assert.equal(calls.length,1);assert.equal(calls[0].enemyId,m.id);
  assert.deepEqual(listener.awareness.lastKnown,{x:calls[0].x,z:calls[0].z});
  assert.notEqual(listener.awareness.state,'track');
});
test('personalities are deterministic and acceleration and turn speed are bounded',()=>{
  const names=new Set();
  for(const type of Object.keys(SPECIES))for(let id=1;id<=40;id++){
    const e={type,id,appearanceSeed:17};
    const name=personalityFor(e);names.add(name);assert.equal(personalityFor({...e}),name);
    e.aiPersonality=name;e.awareness=createAwareness(e);
    const t=personalityProfile(e),pace=movementPace(e,.04);
    assert.ok(pace>0&&pace<=t.accel*.04+1e-8);
  }
  assert.equal(names.size,8);
  assert.ok(Math.abs(turnToward(0,Math.PI,.12))<=.12+1e-8);
  const {sim}=arena();
  const e=add(sim,'brute',0,-5,{yaw:Math.PI,aiPersonality:'heavy'});
  advance(sim,.04);assert.ok(Math.abs(Math.atan2(Math.sin(e.yaw-Math.PI),Math.cos(e.yaw-Math.PI)))<=2.6*.04+1e-8);
});
test('vault and pause freeze individual awareness, and expired noise is discarded',()=>{
  const {sim}=arena({bounds:{minX:-20,maxX:20,minZ:-95,maxZ:20},playerStart:{x:0,z:VAULT.join-10}});
  const e=add(sim,'shambler',0,VAULT.join-15);
  advance(sim,.4);assert.equal(e.awareness.state,'track');
  const before=JSON.stringify(e.awareness),position={x:e.x,z:e.z};
  sim.vault.pulse=5;sim._recordNoise({x:8,z:VAULT.join-15},'explosion');
  advance(sim,1.6);assert.equal(JSON.stringify(e.awareness),before);assert.equal(dist(e,position),0);
  assert.equal(sim._noises.length,0);
  sim.pause(true);const clock=sim._senseTime;sim.update(.2);assert.equal(sim._senseTime,clock);sim.pause(false);
  sim.vault.pulse=0;advance(sim,.3);assert.ok(e.awareness.clock>JSON.parse(before).clock);
  assert.notDeepEqual(e.awareness.lastKnown,{x:8,z:VAULT.join-15});
});
test('sound buffer, route searches and movement remain bounded for thirty infected',()=>{
  const {sim}=arena({obstacles:[{minX:-1,maxX:1,minZ:-4,maxZ:4}],playerStart:{x:3,z:8}});
  const types=Object.keys(SPECIES);
  for(let i=0;i<30;i++)add(sim,types[i%types.length],-12+(i%10)*2.6,-12+Math.floor(i/10)*2.1);
  sim.player.health=sim.player.maxHealth=100000;sim.unspawned=0;
  for(let i=0;i<60;i++)sim._recordNoise({x:-3,z:3},'pistol');
  assert.equal(sim._noises.length,NOISE_LIMIT);
  let searches=0;const plan=sim._planTacticalRoute.bind(sim);
  sim._planTacticalRoute=(...args)=>{searches++;return plan(...args);};
  for(let i=0;i<180;i++){
    searches=0;
    if(i%10===0)sim._recordNoise({x:3,z:6},'pistol');
    sim._updateEnemies(.04);
    assert.ok(searches<=4);assert.ok(sim._tacticalRoutes.size<=4);assert.ok(sim._noises.length<=NOISE_LIMIT);
    for(const e of sim.enemies){
      assert.ok(Number.isFinite(e.x+e.z+e.yaw+e.awareness.clock+e.awareness.pace));
      assert.ok(sim._walkable(e.x,e.z,e.radius));
    }
  }
  assert.equal(sim.enemies.length,30);
  sim.reset();assert.equal(sim._noises.length,0);assert.equal(sim._senseTime,0);
});
test('early waves do not allocate perception or record sensory noise',()=>{
  const {sim}=arena();sim.round=8;
  const e=add(sim,'shambler',0,-5);sim._emit('shoot',{weapon:'pistol',origin:sim.player});
  advance(sim,.4);assert.equal(e.awareness,undefined);assert.equal(sim._noises.length,0);
});

test('injured infected retain their anatomical locomotion under personality steering',()=>{
  const {sim}=arena({playerStart:{x:0,z:5}});
  const e=add(sim,'shambler',0,-3,{aiPersonality:'relentless'}),m=getAnatomy(e);
  for(const side of ['left','right'])sim._damageEnemy(e,90,{source:'pistol',direction:{x:0,y:0,z:1},
    contact:{bone:m.parts[side+'Shin'],region:side+'Leg',gear:0,x:0,y:-.15,z:0,nx:0,ny:0,nz:1,side:side==='left'?-1:1}});
  advance(sim,.8);
  assert.equal(damageGait(m,e).mode,'crawl');assert.equal(e.damagePoseBlend,1);
  assert.ok(e.awareness);assert.ok(stanceHeight(e)<.8);
  assert.ok(sampleInfectedPose(m,e)[m.parts.pelvis].y<.4);
  assert.equal(e.dead,false);assert.ok(sim._walkable(e.x,e.z,e.radius));
  assert.equal(sim._tacticalRoutes.get(e.id)?.role==='flank',false);
});

test('visual tracking remains valid above low cover without granting a direct movement path',()=>{
  const {sim}=arena({obstacles:[{minX:-2,maxX:2,minZ:-3.3,maxZ:-2.7,minY:0,maxY:1.05}]});
  const e=add(sim,'shambler',.7,-6);
  advance(sim,.3);
  assert.equal(e.awareness.state,'track');assert.equal(sim._isTracking(e),true);
  assert.equal(sim._pathOpen(e,sim.player,e.radius),false);
  const start={x:e.x,z:e.z};
  advance(sim,1.2);assert.ok(dist(e,start)>.4);
  assert.ok(sim._walkable(e.x,e.z,e.radius));
});
test('visual prediction uses consecutive local observations, never the hidden player velocity',()=>{
  const e={id:1,type:'runner',radius:.32,x:0,z:0,yaw:0,aiPersonality:'aggressive'};
  e.awareness=createAwareness(e);e.awareness.scan=0;
  let visible=true;
  const env={player:{x:0,z:5},powered:true,now:0,noises:[],visionClear:()=>visible,hearingClear:()=>false,
    pathOpen:()=>true,coverNearby:()=>false,cleanup:false};
  advanceAwareness(e,.04,env);assert.deepEqual(e.awareness.observedVelocity,{x:0,z:0});
  env.player.z=6;env.now+=.25;advanceAwareness(e,.25,env);
  assert.ok(e.awareness.observedVelocity.z>3);
  visible=false;env.player.x=5;env.now+=.25;advanceAwareness(e,.25,env);
  assert.deepEqual(e.awareness.observedVelocity,{x:0,z:0});
  visible=true;env.player.x=1;env.now+=.25;advanceAwareness(e,.25,env);
  assert.deepEqual(e.awareness.observedVelocity,{x:0,z:0});
});
test('a remembered point across a thin wall is not treated as reached by proximity alone',()=>{
  const e={id:1,type:'shambler',radius:.32,x:-.4,z:0,yaw:Math.PI/2,aiPersonality:'relentless'};
  e.awareness=createAwareness(e);e.awareness.scan=0;
  const env={player:{x:5,z:0},powered:true,now:0,
    noises:[{id:1,x:.4,z:0,time:0,radius:25}],visionClear:()=>false,hearingClear:()=>false,
    pathOpen:()=>true,coverNearby:()=>false,cleanup:false};
  advanceAwareness(e,.04,env);
  assert.equal(e.awareness.state,'investigate');assert.equal(e.awareness.searchStep,0);
  assert.deepEqual(e.awareness.goal,{x:.4,z:0});
});
test('repeated sounds at the same position do not restart a local search',()=>{
  const e={id:1,type:'shambler',radius:.32,x:0,z:0,yaw:0,aiPersonality:'relentless'};
  e.awareness=createAwareness(e);e.awareness.scan=0;
  const env={player:{x:15,z:15},powered:true,now:0,noises:[{id:1,x:.5,z:0,time:0,radius:25}],
    visionClear:()=>false,hearingClear:()=>true,pathOpen:()=>true,coverNearby:()=>false,cleanup:false};
  advanceAwareness(e,.04,env);const first={...e.awareness.goal};
  env.now+=.25;env.noises=[{id:2,x:.5,z:0,time:env.now,radius:25}];advanceAwareness(e,.25,env);
  assert.equal(e.awareness.searchStep,1);assert.deepEqual(e.awareness.goal,first);
});
test('live tracking rechecks range and cone between perception samples',()=>{
  const {sim}=arena();
  const e=add(sim,'runner',0,-5);
  advance(sim,.3);assert.ok(sim._isTracking(e));
  Object.assign(sim.player,{x:0,z:-15});
  assert.equal(sim._isTracking(e),false);
  Object.assign(sim.player,{x:0,z:18});
  assert.equal(sim._isTracking(e),false);
});
test('a heavy infected rotates before moving rather than translating backward',()=>{
  const {sim}=arena();
  const e=add(sim,'brute',0,-5,{yaw:Math.PI,aiPersonality:'heavy'});
  e.awareness=createAwareness(e);e.awareness.state='rally';e.awareness.scan=10;
  const before={x:e.x,z:e.z};
  advance(sim,.4);
  assert.equal(dist(e,before),0);
  assert.ok(Math.abs(e.yaw-Math.PI)>.5);
  advance(sim,1.3);
  assert.ok(dist(e,before)>.2);
});
