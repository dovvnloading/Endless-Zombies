import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { createWavePlan, HordeDirector, WARNING_SECONDS, ALIVE_CAP } from '../src/wave-director.js';
import { HordeTactics, WARDEN_SIGNAL_TIME, WARDEN_ARMOR, SPECIAL_SPACING } from '../src/horde-tactics.js';
import { getAnatomy, SPECIES } from '../src/infected-anatomy.js';
import { sampleInfectedPose } from '../src/infected-motion.js';
import { createAwareness } from '../src/enemy-perception.js';
import { hordeHud } from '../src/horde-hud.js';
test('special utility selection is order-independent, credits missed grants and preserves the commitment gate',()=>{
  const t=new HordeTactics('hunt'),k9={id:1},mutant={id:2},other={id:3};
  const list=[k9,mutant,other],intent=e=>({kind:e===mutant?'heave':'coil',utility:e===k9?1.6:1});
  const first=t.selectSpecial([...list].reverse(),intent);
  assert.equal(first.winner,k9);
  assert.equal(t.claimSpecial(mutant,'heave',list,first),false,'only the selected creature owns the token');
  assert.equal(t.claimSpecial(k9,'coil',list,first),true);
  assert.equal(t.selectSpecial(list,()=>{throw Error('gate must skip eligibility work');}),null);
  k9.action='coil';t.tick(SPECIAL_SPACING+1);
  assert.equal(t.selectSpecial(list,intent),null,'an ongoing tell retains the token');
  k9.action='recover';
  const second=t.selectSpecial(list,intent);
  assert.equal(second.winner,mutant,'missed grant outweighs a small fitness advantage');
  assert.equal(t.claimSpecial(mutant,'heave',list,second),true);
  t.tick(SPECIAL_SPACING);mutant.dead=true;k9.action=null;
  const third=t.selectSpecial(list,intent);
  assert.equal(third.winner,other,'waiting eligible specials cannot be starved by array order');
  assert.equal(t.claimSpecial(other,'coil',list,third),true);
  assert.equal(t.specialWait.has(mutant),false);
  assert.equal(t.debug().lastSpecial.id,other.id);
});

test('bounded fairness services every continuously eligible special in a six-requester stress contest',()=>{
  const t=new HordeTactics('containment'),enemies=Array.from({length:6},(_,i)=>({id:i+1}));
  // Artificial worst-case repeated requests, including a permanently
  // high-utility Warden, more demanding than one real signal per wave.
  const intent=e=>({kind:e.id===1?'signal':e.id<=4?'coil':'heave',utility:e.id===1?3:e.id===6?1:1.6});
  const grants=new Map();
  for(let tick=0;tick<36;tick++){
    const order=tick%2?[...enemies].reverse():enemies;
    const selection=t.selectSpecial(order,intent);
    assert.ok(selection);
    const winner=selection.winner;
    assert.equal(t.claimSpecial(winner,selection.kind,order,selection),true);
    if(grants.has(winner))assert.ok(tick-grants.get(winner)<=12,'eligible creature waited too many grants');
    grants.set(winner,tick);
    assert.ok([...t.specialWait.values()].every(v=>v<=8));
    t.tick(SPECIAL_SPACING);
  }
  assert.equal(grants.size,6);
  for(const last of grants.values())assert.ok(36-last<=12);
});


function fixture(){
  const events=[],sim=new Simulation({directorSeed:42,random:()=>.5,onEvent:e=>events.push(e),world:{
    bounds:{minX:-15,maxX:15,minZ:-95,maxZ:15},obstacles:[],stations:[],playerStart:{x:0,z:0},
    spawnPoints:[{x:0,z:9},{x:9,z:0},{x:-9,z:0},{x:0,z:-9}]}});
  sim.start();sim.round=9;sim._nextWave();
  const w=sim._spawnEnemy();assert.ok(w);assert.equal(w.warden,true);assert.equal(w.type,'brute');
  Object.assign(w,{x:0,z:5,y:0,yaw:Math.PI,arrival:0,speed:0,stagger:0});
  w.awareness=createAwareness(w);Object.assign(w.awareness,{state:'track',lastKnown:{x:0,z:0},goal:{x:0,z:0},scan:10});
  const slot=sim._director.plan.groups[0].end;
  sim.waveSlot=slot;sim._director.accepted=slot;sim.unspawned=sim._director.plan.total-slot;sim._syncRemaining();sim.spawnTimer=4;
  return {sim,events,w};
}
function advance(sim,seconds){for(let t=0;t<seconds-1e-8;t+=.04)sim._updateEnemies(Math.min(.04,seconds-t));}
test('milestone Warden is one normal-stat brute in the finite plan, with gore-independent shared armor',()=>{
  const {sim,w}=fixture();const model=getAnatomy(w),ordinary=getAnatomy({...w,warden:false,variant:undefined});
  assert.equal(w.maxHealth,Math.round(SPECIES.brute.health*(1+9*.12)));
  assert.equal(model.cells.length,ordinary.cells.length);
  assert.ok(model.cells.some(c=>c.color===WARDEN_ARMOR&&!c.gore));
  for(const round of [10,20,30,100])assert.equal(createWavePlan(round).groups[0].species[0],'brute');
  sim._updateEnemies(.04);assert.equal(w.action,'reinforce');
  advance(sim,.4);const pose=sampleInfectedPose(model,w,0,false);
  assert.ok(pose[model.parts.rightArm].rx<-1.5);
});
test('milestone signal shortens only one pending lull and leaves full warning and finite budget',()=>{
  const {sim,events,w}=fixture(),pending=sim.unspawned;
  sim._updateEnemies(.04);assert.equal(w.action,'reinforce');assert.equal(w.actionTime,WARDEN_SIGNAL_TIME);
  advance(sim,.9);assert.ok(!events.some(e=>e.type==='wardenrally'));
  advance(sim,.48);assert.equal(sim._director.horde.warden,'spent');
  assert.ok(sim.spawnTimer>=WARNING_SECONDS);assert.ok(sim.spawnTimer<4);assert.equal(sim.unspawned,pending);
  assert.equal(events.filter(e=>e.type==='wardenrally').length,1);
  advance(sim,3);assert.equal(events.filter(e=>e.type==='wardensignal').length,1);
});
test('hit, loss of sight and vault pulse cancel the milestone signal without changing its pending budget',()=>{
  for(const method of ['hit','sight','vault']){
    const {sim,events,w}=fixture();if(method==='vault'){
      w.z=-80;sim.player.z=-75;w.yaw=0;
      w.awareness.lastKnown={x:0,z:-75};w.awareness.goal={x:0,z:-75};
    }
    sim._updateEnemies(.04);assert.equal(w.action,'reinforce',method);
    const timer=sim.spawnTimer,budget=sim.unspawned;
    if(method==='hit')sim._damageEnemy(w,1,{source:'pistol'});
    else if(method==='sight'){sim.player.x=14;sim._updateEnemies(.04);}
    else {sim.vault.pulse=2;sim._updateEnemies(.04);}
    assert.equal(sim._director.horde.warden,'jammed',method);
    assert.equal(sim.spawnTimer,timer);assert.equal(sim.unspawned,budget);
    assert.ok(events.some(e=>e.type==='wardenjam'&&e.reason===method));
    assert.ok(!events.some(e=>e.type==='wardenrally'));
  }
});
test('utility arbiter prioritizes a genuine finite reinforcement window, and frozen commitments do not block other rooms',()=>{
  const {sim,w}=fixture();
  const hound=sim._spawnEnemy();assert.ok(hound);
  Object.assign(hound,SPECIES.k9,{type:'k9',x:0,z:-3,y:0,yaw:0,arrival:0,action:null,specialCooldown:0,stagger:0});
  hound.awareness=createAwareness(hound);Object.assign(hound.awareness,{state:'track',scan:10});
  // Direct spawn fixture advanced the slot; restore the genuine lull.
  sim.waveSlot=sim._director.plan.groups[0].end;
  const a=sim._specials.selectSpecial([hound,w],e=>sim._specialOpportunity(e));
  assert.equal(a.winner,w);assert.equal(a.kind,'reinforce');
  const frozen={id:99,action:'coil',listening:true};
  assert.ok(new HordeTactics().canCommit([frozen,hound]));
});
test('normal Warden never duplicates the milestone brute, and Stalker unlock remains intact',()=>{
  const {sim}=fixture();sim.round=19;sim._nextWave();
  const w=sim._spawnEnemy();assert.equal(w.warden,true);
  sim.waveSlot=7;const other=sim._spawnEnemy();assert.ok(other);assert.notEqual(other.variant,'warden');
  sim.waveSlot=3;const s=sim._spawnEnemy();assert.equal(s.variant,'stalker');
});
test('directed HUD reports correct Warden status without promising a spawn during capacity holds',()=>{
  const {sim}=fixture();
  const hud=hordeHud(sim.snapshot().horde,null);assert.match(hud.primary,/LEFT.*ACTIVE/);assert.equal(hud.warden,'WARDEN ACTIVE');
  const view=sim._director.view(sim.waveSlot,1,ALIVE_CAP);
  assert.match(hordeHud(view,null).secondary,/HOLD$/);
});

test('a selected special receives first execution opportunity ahead of ordinary melee',()=>{
  const {sim,w}=fixture();
  sim._director.horde.warden='jammed';w.dead=true;
  const walker=sim._spawnEnemy(),hound=sim._spawnEnemy();
  assert.ok(walker&&hound);
  Object.assign(walker,SPECIES.shambler,{type:'shambler',x:0,z:.9,y:0,yaw:Math.PI,arrival:0,attackTimer:0,stagger:0});
  Object.assign(hound,SPECIES.k9,{type:'k9',x:0,z:-3,y:0,yaw:0,arrival:0,attackTimer:0,specialCooldown:0,stagger:0});
  hound.awareness=createAwareness(hound);Object.assign(hound.awareness,{state:'track',scan:10});
  sim._attackCursorId=null;sim._attackStartGap=0;
  sim._updateEnemies(.04);
  assert.equal(hound.action,'coil');assert.equal(sim._specials.lastSpecial.id,hound.id);
  assert.notEqual(walker.action,'swipe');
});
