import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { SPECIES,getAnatomy } from '../src/infected-anatomy.js';
import { sampleInfectedPose } from '../src/infected-motion.js';
import { createAwareness } from '../src/enemy-perception.js';
import { eliteForSlot,appendObservation,cutoffForecast,commitmentValid,anticipateSwipe,concealGoal,signalRecipients,receiveSignal,SIGNAL_TELL } from '../src/advanced-infected.js';
function arena(round=15,options={}){
  const events=[],sim=new Simulation({random:()=>.5,onEvent:e=>events.push(e),world:{bounds:{minX:-20,maxX:20,minZ:-20,maxZ:20},obstacles:[],stations:[],playerStart:{x:0,z:0},spawnPoints:[{x:0,z:15},{x:15,z:0},{x:-15,z:0}]},...options});
  sim.start();sim.round=round;sim.phase='wave';sim.unspawned=8;return {sim,events};
}
function add(sim,type,x,z,extra={}){
  const e=sim._spawnEnemy();assert.ok(e);
  Object.assign(e,SPECIES[type],{type,x,z,y:0,yaw:Math.atan2(sim.player.x-x,sim.player.z-z),arrival:0,health:500,maxHealth:500,attackTimer:3,...extra});return e;
}
function advance(sim,seconds){for(let t=0;t<seconds-1e-8;t+=.04)sim._updateEnemies(Math.min(.04,seconds-t));}
function observed(e,p,v){
  e.awareness=createAwareness(e);Object.assign(e.awareness,{state:'track',everDetected:true,goal:{...p},lastKnown:{...p},lastSeen:{...p},observedVelocity:{...v},lastSeenClock:1,clock:1,scan:10});
}
test('elite unlocks, caps, ordinary fallback and rollback',()=>{
  assert.equal(eliteForSlot(12,3,[]),null);
  assert.deepEqual(eliteForSlot(13,3,[]),{type:'runner',variant:'stalker'});
  assert.equal(eliteForSlot(13,13,[{variant:'stalker'}]),null);
  assert.equal(eliteForSlot(14,7,[]),null);
  assert.deepEqual(eliteForSlot(15,7,[]),{type:'mutant',variant:'warden'});
  assert.equal(eliteForSlot(15,7,[{type:'mutant'},{type:'mutant'}]),null);
  assert.equal(eliteForSlot(15,7,[],2),null);
  const {sim}=arena(15,{intelligenceEnabled:false});sim.round=14;sim._nextWave();sim.waveSlot=3;
  const e=sim._spawnEnemy();assert.ok(e);assert.equal(e.variant,undefined);
  sim.intelligenceEnabled=true;sim.waveSlot=3;const stalker=sim._spawnEnemy();
  assert.equal(stalker?.variant,'stalker');assert.equal(stalker.type,'runner');
});
test('observation storage is bounded and copies points',()=>{
  const s={clock:0};const p={x:0,z:0};
  for(let i=0;i<50;i++){s.clock=i;p.x=i;appendObservation(s,p);}
  assert.equal(s.observations.length,24);p.x=1000;assert.equal(s.observations.at(-1).x,49);
});
test('cutoff forecast is legal, observed, bounded and cancelled on fresh reversal',()=>{
  const e={x:4,z:-3,yaw:0,speed:4.2,radius:.32};observed(e,{x:0,z:0},{x:4,z:0});
  const f=cutoffForecast(e,1.25,5,()=>true);
  assert.ok(f);assert.ok(f.goal.x>2);assert.ok(f.horizon<=2);
  assert.equal(cutoffForecast(e,1.25,5,()=>false),null);
  const route={...f,role:'cutoff',expires:3,sampleClock:1};
  assert.equal(commitmentValid(route,e,1.5,false),true);
  e.awareness.lastSeenClock=1.3;e.awareness.observedVelocity={x:-4,z:0};
  assert.equal(commitmentValid(route,e,1.5,false),true);
  assert.equal(commitmentValid(route,e,1.5,true),false);
  assert.equal(commitmentValid(route,e,3,false),false);
  e.lameSide=1;assert.equal(commitmentValid(route,e,1.5,false),false);
});
test('anticipated melee lands only when crossing actually enters normal reach',()=>{
  for(const dodge of [false,true]){
    const {sim,events}=arena(13);
    Object.assign(sim.player,{x:0,z:1.85});
    const e=add(sim,'runner',0,0,{yaw:0,attackTimer:0,aiPersonality:'aggressive'});
    observed(e,sim.player,{x:0,z:-4.5});
    const q=anticipateSwipe(e,1.25,.22,()=>true);assert.ok(q);
    sim._updateEnemies(.04);
    assert.equal(e.action,'swipe');assert.ok(events.some(v=>v.type==='meleetell'&&v.anticipated));
    sim.player.z=dodge?3:1;
    advance(sim,.24);
    assert.equal(sim.player.health,dodge?100:84);
  }
});
test('stalker cover goal is actually concealed and cannot cross a wall',()=>{
  const e={x:0,z:0,radius:.32},known={x:0,z:6};
  assert.ok(concealGoal(e,known,()=>true,()=>true));
  assert.equal(concealGoal(e,known,()=>false,()=>true),null);
  assert.equal(concealGoal(e,known,()=>true,()=>false),null);
});
test('warden signal requires the full tell, preserves its copied target and caps recipients',()=>{
  const {sim,events}=arena();
  Object.assign(sim.player,{x:0,z:5});
  const w=add(sim,'mutant',0,0,{variant:'warden',eliteCooldown:0});
  const allies=[];
  for(let i=0;i<8;i++){const e=add(sim,'shambler',-4+i*.8,-3,{yaw:Math.PI});e.awareness=createAwareness(e);e.awareness.scan=10;allies.push(e);}
  observed(w,sim.player,{x:0,z:0});sim._updateEnemies(.04);
  assert.equal(w.action,'signal');assert.equal(w.actionTime,SIGNAL_TELL);
  assert.deepEqual(w.signalPoint,{x:0,z:5});sim.player.z=9;
  advance(sim,.6);assert.equal(events.some(e=>e.type==='elitecall'),false);
  advance(sim,.28);
  const call=events.find(e=>e.type==='elitecall');assert.ok(call);assert.equal(call.delivered,6);
  const informed=allies.filter(e=>e.awareness.lastKnown?.z===5);assert.equal(informed.length,6);
  assert.ok(informed.every(e=>e.awareness.lastKnown!==w.signalPoint));
});
test('a damaging hit during the Warden tell cancels delivery',()=>{
  const {sim,events}=arena();const w=add(sim,'mutant',0,-5,{variant:'warden',eliteCooldown:0});
  const e=add(sim,'shambler',-3,-7);e.awareness=createAwareness(e);e.awareness.scan=10;
  observed(w,sim.player,{x:0,z:0});sim._updateEnemies(.04);assert.equal(w.action,'signal');
  sim._damageEnemy(w,1,{source:'pistol'});assert.equal(w.action,'recover');assert.equal(w.signalPoint,null);
  advance(sim,1);assert.ok(events.some(e=>e.type==='eliteinterrupt'));assert.ok(!events.some(e=>e.type==='elitecall'));
});
test('signal does not overwrite a tracking ally or affect dead, frozen or elite enemies',()=>{
  const w={id:1,x:0,z:0},others=Array.from({length:10},(_,i)=>({id:i+2,x:i*.4,z:0,awareness:{state:'listen'}}));
  others[0].awareness.state='track';others[1].dead=true;others[2].listening=true;others[3].variant='stalker';
  const r=signalRecipients(w,others,()=>true);assert.equal(r.length,6);assert.ok(!r.some(e=>others.slice(0,4).includes(e)));
  assert.equal(signalRecipients(w,others,()=>true,true).length,0);
  const report={x:2,z:3};assert.ok(receiveSignal(r[0],report));report.z=9;assert.equal(r[0].awareness.goal.z,3);
});
test('elite markings and signal pose are part of shared anatomical cells',()=>{
  const ordinary={id:1,type:'runner',appearanceSeed:7},stalker={...ordinary,variant:'stalker'};
  const a=getAnatomy(ordinary),b=getAnatomy(stalker);
  assert.notEqual(a.uniform[0],b.uniform[0]);assert.ok(b.cells.some(c=>c.color===0xc1bda7&&!c.gore));
  const w={id:2,type:'mutant',variant:'warden',action:'signal',actionTime:.2};
  const model=getAnatomy(w),pose=sampleInfectedPose(model,w,0,false);
  assert.ok(pose[model.parts.rightArm].rx<-1.5);
  assert.ok(model.cells.some(c=>c.color===0xa39a74&&!c.gore));
});
test('AI diagnostics return detached route summaries',()=>{
  const {sim}=arena();const e=add(sim,'runner',0,-5);observed(e,sim.player,{x:3,z:0});
  sim._tacticalRoutes.set(e.id,{role:'cutoff',goal:{x:1,z:2},expires:3});
  const s=sim.aiSnapshot();s.routes[0].goal.x=99;
  assert.equal(sim._tacticalRoutes.get(e.id).goal.x,1);
});


test('a pre-freeze signal cannot deliver its stale report on thaw',()=>{
  const {sim,events}=arena(15,{world:{bounds:{minX:-20,maxX:20,minZ:-95,maxZ:20},obstacles:[],stations:[],
    playerStart:{x:0,z:-80},spawnPoints:[{x:0,z:-90},{x:10,z:-80},{x:-10,z:-80}]}});
  const w=add(sim,'mutant',0,-85,{variant:'warden',eliteCooldown:0});
  const ally=add(sim,'shambler',-4,-87);ally.awareness=createAwareness(ally);ally.awareness.scan=10;
  observed(w,sim.player,{x:0,z:0});sim._updateEnemies(.04);assert.equal(w.action,'signal');
  const remaining=w.actionTime;sim.vault.pulse=5;advance(sim,1);
  assert.equal(w.actionTime,remaining);assert.equal(w.aiWasFrozen,true);
  sim.player.x=8;sim.vault.pulse=0;sim._updateEnemies(.04);
  assert.equal(w.action,'recover');assert.equal(w.signalPoint,null);
  advance(sim,1);assert.ok(!events.some(e=>e.type==='elitecall'));
});
test('intelligent planning retains a legal committed cutoff on loss of visual contact',()=>{
  const {sim}=arena(15);
  const e=add(sim,'runner',4,-3,{speed:4.2,yaw:0,aiPersonality:'aggressive'});
  observed(e,sim.player,{x:4,z:0});
  sim._refreshTacticalRoutes();
  const r=sim._tacticalRoutes.get(e.id);
  assert.equal(r?.role,'cutoff');assert.ok(r.points.length>0);
  // Hide without advancing the observation clock or supplying a new observation.
  const goal={...r.goal};e.awareness.state='investigate';sim.player.x=-12;sim.player.z=12;
  sim._refreshTacticalRoutes();
  assert.equal(sim._tacticalRoutes.get(e.id),r);assert.deepEqual(r.goal,goal);
  sim._senseTime=r.expires;sim._refreshTacticalRoutes();
  assert.ok(sim._tacticalRoutes.get(e.id)?.role!=='cutoff');
});
test('world replacement clears an outstanding signal and its copied location',()=>{
  const {sim}=arena();const w=add(sim,'mutant',0,-5,{variant:'warden',action:'signal',actionTime:.4,signalPoint:{x:1,z:2}});
  sim.setWorld(sim.world);assert.equal(w.action,null);assert.equal(w.signalPoint,null);
});
