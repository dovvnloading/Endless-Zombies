import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { createWavePlan, HordeDirector, WARNING_SECONDS, ALIVE_CAP } from '../src/wave-director.js';
import { HordeTactics, WARDEN_SIGNAL_TIME, WARDEN_ARMOR, SPECIAL_SPACING } from '../src/horde-tactics.js';
import { getAnatomy, SPECIES } from '../src/infected-anatomy.js';
import { sampleInfectedPose } from '../src/infected-motion.js';
import { cellPresent, damageGait, partMissing } from '../src/infected-damage.js';
import { hordeHud } from '../src/horde-hud.js';

const world={bounds:{minX:-15,maxX:15,minZ:-15,maxZ:15},obstacles:[],stations:[],
  playerStart:{x:0,z:0},spawnPoints:[{x:0,z:9},{x:9,z:0},{x:-9,z:0},{x:0,z:-9}]};
function arena(round=10,overrides={}){
  const events=[],sim=new Simulation({world:{...world,...overrides},directorSeed:42,random:()=>.5,onEvent:e=>events.push(e)});
  sim.start();sim.round=round-1;sim._nextWave();
  return {sim,events};
}
function advance(sim,time){
  for(let t=0;t<time-1e-8;t+=.04)sim.update(Math.min(.04,time-t));
}
function signalFixture(){
  const {sim,events}=arena();
  const warden=sim._spawnEnemy();
  assert.equal(warden.warden,true);
  Object.assign(warden,{x:0,z:8,y:0,arrival:0,speed:0});
  // Isolate a genuine scheduled lull with an already accepted opening group.
  sim.waveSlot=sim.director.plan.groups[0].end;
  sim.unspawned=sim.director.plan.total-sim.waveSlot;
  sim.remaining=sim.unspawned+1;sim.spawnTimer=4;
  return {sim,events,warden};
}
test('every tenth wave inserts one Warden slot without changing count, species stats or normal deck',()=>{
  for(const round of [10,20,30,100,1000]){
    const plan=createWavePlan(round,17);
    assert.equal(plan.encounter.id,'containment');
    assert.equal(plan.groups[0].species[0],'brute');
    assert.equal(plan.total,Math.min(60,6+3*(round-1)));
    const d=new HordeDirector(plan);
    const leader={type:'brute'};d.assignWarden(0,leader);
    assert.equal(leader.warden,true);
    const other={type:'brute'};d.assignWarden(1,other);
    assert.equal(other.warden,undefined);
    assert.equal(d.warden,'active');
    const fallback=new HordeDirector(plan),walker={type:'shambler'};
    fallback.assignWarden(0,walker);
    assert.equal(fallback.warden,'absent');
    assert.equal(walker.warden,undefined);
  }
  const {sim}=arena();
  const e=sim._spawnEnemy();
  assert.equal(e.health,Math.round(SPECIES.brute.health*(1+9*.12)));
  assert.equal(e.speed,SPECIES.brute.speed*(1+9*.035));
  assert.equal(e.radius,SPECIES.brute.radius);
  assert.equal(sim.director.warden,'active');
});

test('Warden materials retain the ordinary shared collision geometry and readable non-gore armor',()=>{
  const plain={id:7,type:'brute',appearanceSeed:123},special={...plain,warden:true};
  const normal=getAnatomy(plain),model=getAnatomy(special);
  assert.equal(model.cells.length,normal.cells.length);
  assert.ok(model.cells.filter(c=>c.color===WARDEN_ARMOR&&!c.gore).length>=2);
  assert.deepEqual(model.cells.map(({x,y,z,w,h,d,bone})=>({x,y,z,w,h,d,bone})),
    normal.cells.map(({x,y,z,w,h,d,bone})=>({x,y,z,w,h,d,bone})));
  const idle=sampleInfectedPose(model,special,0).map(p=>({...p}));
  special.action='signal';special.actionTime=WARDEN_SIGNAL_TIME*.5;
  const raised=sampleInfectedPose(model,special,0);
  assert.ok(raised[model.parts.rightArm].rx<idle[model.parts.rightArm].rx-1);
  assert.ok(raised[model.parts.leftArm].rx<idle[model.parts.leftArm].rx-1);
});

test('a completed signal advances only the pending group and retains the full inbound warning',()=>{
  const {sim,events,warden}=signalFixture(),slot=sim.waveSlot,budget=sim.unspawned;
  sim.update(.04);
  assert.equal(warden.action,'signal');
  assert.equal(sim.director.warden,'signaling');
  assert.equal(events.filter(e=>e.type==='wardensignal').length,1);
  const start=sim.elapsed;
  advance(sim,WARDEN_SIGNAL_TIME+.04);
  assert.equal(sim.director.warden,'spent');
  assert.equal(sim.waveSlot,slot);
  assert.equal(sim.unspawned,budget);
  assert.ok(sim.spawnTimer>=WARNING_SECONDS-.05);
  assert.equal(events.filter(e=>e.type==='wardenrally').length,1);
  advance(sim,WARNING_SECONDS+.10);
  assert.ok(sim.waveSlot>slot);
  assert.equal(events.filter(e=>e.type==='wardensignal').length,1);
  const warning=events.find(e=>e.type==='hordewarning');
  assert.ok(warning);
  assert.ok(sim.elapsed-start>=WARDEN_SIGNAL_TIME+WARNING_SECONDS);
});

test('damage interrupts signal permanently, without bonus rewards or extra contacts; death and reset clean up',()=>{
  const {sim,events,warden}=signalFixture();
  sim.update(.04);const timer=sim.spawnTimer,budget=sim.unspawned;
  sim._damageEnemy(warden,1,{source:'pistol',direction:{x:0,y:0,z:1}});
  assert.equal(sim.director.warden,'jammed');
  assert.equal(warden.action,'recover');
  assert.equal(sim.spawnTimer,timer);
  assert.equal(sim.unspawned,budget);
  assert.equal(events.filter(e=>e.type==='wardenjam').length,1);
  advance(sim,1.6);
  assert.equal(events.filter(e=>e.type==='wardenrally').length,0);
  assert.equal(sim.director.warden,'jammed');
  sim._damageEnemy(warden,warden.health+100,{source:'melee',direction:{x:0,y:0,z:1}});
  assert.equal(sim.director.warden,'eliminated');
  assert.equal(events.filter(e=>e.type==='wardendown').length,1);
  assert.equal(sim.kills,1);
  sim.start();assert.equal(sim.tactics,null);assert.equal(sim.director,null);
});

test('Warden needs a surviving forearm for its non-gore signal tell, but one arm remains sufficient',()=>{
  for(const missing of [['leftForearm'],['rightForearm'],['leftForearm','rightForearm']]){
    const {sim,events,warden}=signalFixture(),model=getAnatomy(warden);
    const budget=sim.unspawned,slot=sim.waveSlot;
    for(const name of missing){
      const contact={bone:model.parts[name],region:name.startsWith('left')?'leftArm':'rightArm',
        x:0,y:0,z:.12,nx:0,ny:0,nz:1,side:name.startsWith('left')?-1:1,gear:0};
      // A real nonlethal part-damage transaction, not a fabricated pose flag.
      sim._damageEnemy(warden,110,{contact,source:'pistol'});
      assert.equal(partMissing(model,warden,name),true);
    }
    assert.equal(warden.dead,false);
    assert.ok(warden.health>0);
    assert.equal(damageGait(model,warden).mode,'walk');
    advance(sim,.20);
    if(missing.length===2){
      assert.equal(damageGait(model,warden).support,0);
      assert.equal(warden.action,null);
      assert.equal(sim.director.warden,'active');
      assert.equal(sim.tactics.specialGap,0,'an unreadable signal must not consume the commitment gate');
      advance(sim,WARDEN_SIGNAL_TIME+.10);
      assert.equal(events.filter(e=>e.type==='wardensignal'||e.type==='wardenrally').length,0);
    }else{
      assert.equal(warden.action,'signal');
      const intact=missing[0]==='leftForearm'?'right':'left';
      advance(sim,.44);
      const forearm=model.bones[model.parts[intact+'Forearm']];
      assert.ok(forearm.cells.some(c=>cellPresent(c,warden,false)),'raised forearm must retain non-gore geometry');
      const raised=sampleInfectedPose(model,warden,0);
      assert.ok(raised[model.parts[intact+'Arm']].rx<-1.8,'remaining arm retains the visible signal pose');
      assert.equal(events.filter(e=>e.type==='wardensignal').length,1);
    }
    assert.equal(sim.waveSlot,slot);
    assert.equal(sim.unspawned,budget);
  }
});

test('signal cannot bypass a capacity hold, blocked slot or lost sight; no repeated attempt',()=>{
  const plan=createWavePlan(10),slot=plan.groups[0].end;
  for(const condition of ['cap','blocked','warning','wrong-group']){
    const d=new HordeDirector(plan);d.assignWarden(0,{type:'brute'});
    assert.equal(d.canSignal(slot,4,0),true);
    d.beginSignal(slot);
    let nextSlot=slot,alive=0,visible=true,timer=2.5;
    if(condition==='cap')alive=ALIVE_CAP;
    if(condition==='blocked')d.rejectSpawn();
    if(condition==='warning')timer=WARNING_SECONDS;
    if(condition==='wrong-group')nextSlot++;
    assert.deepEqual(d.finishSignal(nextSlot,timer,alive,visible),{timer,rallied:false});
    assert.equal(d.warden,'jammed');
    assert.equal(d.canSignal(slot,4,0),false);
  }
  const {sim,warden,events}=signalFixture();sim.update(.04);
  sim.player.z=-12;sim.update(.04);
  assert.equal(sim.director.warden,'jammed');
  assert.equal(warden.action,'recover');
  assert.equal(events.find(e=>e.type==='wardenjam').reason,'sight');
  // Reappearing during the old window cannot revive a cancelled signal.
  sim.player.z=0;advance(sim,WARDEN_SIGNAL_TIME+.04);
  assert.equal(events.filter(e=>e.type==='wardenrally').length,0);
});

test('pause freezes Warden signal; resume completes only the remaining simulation time',()=>{
  const {sim,warden,events}=signalFixture();sim.update(.04);
  const time=warden.actionTime,timer=sim.spawnTimer;
  sim.pause(true);advance(sim,2);
  assert.equal(warden.actionTime,time);assert.equal(sim.spawnTimer,timer);
  sim.pause(false);advance(sim,WARDEN_SIGNAL_TIME+.04);
  assert.equal(events.filter(e=>e.type==='wardenrally').length,1);
});

test('interceptors are capped, use observed motion, and abandon blocked, stale or damaged predictions',()=>{
  const t=new HordeTactics('hunt'),enemy={type:'runner',x:0,z:6,radius:.32};
  const e2={type:'runner'},e3={type:'runner'};
  t.assign(enemy,0,[]);t.assign(e2,2,[enemy]);t.assign(e3,4,[enemy,e2]);
  assert.equal(enemy.tactic,'intercept');assert.equal(e2.tactic,'intercept');assert.equal(e3.tactic,undefined);
  for(let i=0;i<20;i++)t.observe(.12,0,.04);
  const player={x:0,z:0};
  const target=t.intercept(enemy,player,()=>true);
  assert.ok(target.x>0&&target.x<=2.4);assert.equal(target.z,0);
  assert.equal(t.intercept(enemy,player,(a,b,r)=>r!==.3),null);
  assert.equal(t.intercept(enemy,player,(a,b,r)=>r!==.32),null);
  enemy.lameSide=1;assert.equal(t.intercept(enemy,player,()=>true),null);
  enemy.lameSide=0;t.observe(0,0,.04);assert.equal(t.intercept(enemy,player,()=>true),null);
  const ordinary=new HordeTactics('frequency'),runner={type:'runner'};
  ordinary.assign(runner,0,[]);assert.equal(runner.tactic,undefined);
});

test('directed specials share one commitment and cooldown; corpse or recovery cannot hold the gate forever',()=>{
  const t=new HordeTactics('hunt'),k9={type:'k9'},mutant={type:'mutant'};
  assert.equal(t.tryCommit(k9,[k9,mutant]),true);
  k9.action='coil';
  t.tick(SPECIAL_SPACING+1);
  assert.equal(t.tryCommit(mutant,[k9,mutant]),false);
  k9.action='recover';
  assert.equal(t.tryCommit(mutant,[k9,mutant]),true);
  mutant.action='heave';mutant.dead=true;
  assert.equal(t.tryCommit(k9,[k9,mutant]),false);
  t.tick(SPECIAL_SPACING);
  assert.equal(t.tryCommit(k9,[k9,mutant]),true);
});

test('real directed enemies cannot begin simultaneous K9 pounces or mutant heaves',()=>{
  const {sim,events}=arena(5);
  const a=sim._spawnEnemy(),b=sim._spawnEnemy(),c=sim._spawnEnemy();
  for(const [e,type,x,z] of [[a,'k9',-3,0],[b,'k9',3,0],[c,'mutant',0,1.4]]){
    Object.assign(e,SPECIES[type],{type,x,z,y:0,arrival:0,speed:0,attackTimer:0,action:null,specialCooldown:0,stagger:0});
  }
  sim._updateEnemies(.04);
  assert.equal(events.filter(e=>e.type==='creaturetell').length,1);
  assert.equal(sim.enemies.filter(e=>['coil','heave','bound'].includes(e.action)).length,1);
  sim.player.health=10000;sim.player.maxHealth=10000;
  for(let i=0;i<150;i++){
    sim._updateEnemies(.04);
    assert.ok(sim.enemies.filter(e=>['coil','heave','bound'].includes(e.action)).length<=1);
  }
  assert.ok(events.filter(e=>e.type==='creaturetell').length>1);
});

test('containment HUD exposes every Warden state without hiding the ordinary remaining count',()=>{
  const d=new HordeDirector(createWavePlan(10));
  const expected={queued:'WARDEN INBOUND',active:'WARDEN ACTIVE',signaling:'SIGNAL · INTERRUPT',
    jammed:'SIGNAL DISRUPTED',spent:'SIGNAL SENT',eliminated:'WARDEN DOWN',absent:'NO WARDEN CONTACT'};
  for(const [state,label] of Object.entries(expected)){
    d.warden=state;
    const hud=hordeHud(d.view(1,1,2),null);
    assert.equal(hud.warden,label);assert.equal(hud.wardenState,state);assert.match(hud.primary,/LEFT · 2 ACTIVE/);
  }
});


test('the actual archive interaction interrupts a Warden inside its held region without advancing its group',()=>{
  const stations=[
    {id:'westCut',type:'cutter',x:-2,z:-80,cost:0},
    {id:'eastCut',type:'cutter',x:2,z:-80,cost:0},
    {id:'playback',type:'playback',x:0,z:-80,cost:0}
  ];
  const {sim,events}=arena(10,{bounds:{minX:-15,maxX:15,minZ:-100,maxZ:-64},
    playerStart:{x:0,z:-80},stations,spawnPoints:[{x:0,z:-72,vault:true}]});
  const warden=sim._spawnEnemy();
  Object.assign(warden,{x:0,z:-72,y:0,arrival:0,speed:0});
  sim.waveSlot=sim.director.plan.groups[0].end;
  sim.unspawned=sim.director.plan.total-sim.waveSlot;
  sim.remaining=sim.unspawned+1;sim.spawnTimer=4;
  for(const station of stations.slice(0,2)){
    Object.assign(sim.player,{x:station.x,z:station.z});
    assert.equal(sim.interact().ok,true);
  }
  sim.player.x=0;sim.update(.04);
  assert.equal(warden.action,'signal');
  assert.equal(sim.director.warden,'signaling');
  const budget=sim.unspawned,timer=sim.spawnTimer;
  assert.equal(sim.interact().ok,true);
  assert.equal(sim.vault.pulse,5);
  sim.update(.04);
  assert.equal(warden.listening,true);
  assert.equal(warden.action,'recover');
  assert.equal(sim.director.warden,'jammed');
  assert.equal(events.find(e=>e.type==='wardenjam').reason,'vault');
  assert.equal(sim.unspawned,budget);
  assert.ok(Math.abs(sim.spawnTimer-(timer-.04))<1e-8);
  advance(sim,5.2);
  assert.equal(events.filter(e=>e.type==='wardenrally').length,0);
});

test('observed movement affects actual pursuit of a directed interceptor, not ordinary runners',()=>{
  function scenario(intercept){
    const {sim}=arena(5),runner=sim._spawnEnemy();
    assert.equal(runner.tactic,'intercept');
    if(!intercept)delete runner.tactic;
    Object.assign(runner,{x:0,z:7,y:0,arrival:0,stagger:0,action:null});
    sim.spawnTimer=10;
    for(let i=0;i<2;i++)sim.update(.25,{strafe:1,yaw:0});
    assert.ok(sim._walkable(runner.x,runner.z,runner.radius));
    return {runner,player:sim.player};
  }
  const hunter=scenario(true),ordinary=scenario(false);
  assert.equal(hunter.player.x,ordinary.player.x);
  assert.ok(hunter.runner.x>ordinary.runner.x+.05,'interceptor must actually lead movement');
});

test('a wall crossing cancels a live Warden signal immediately, even before its timer expires',()=>{
  const {sim,warden,events}=signalFixture();sim.update(.04);
  assert.equal(warden.action,'signal');
  sim.world.obstacles=[{minX:-10,maxX:10,minZ:3,maxZ:4,minY:0,maxY:4}];
  // Rebuild collision caches through the public world setter, preserving run state.
  sim.setWorld(sim.world);
  const timer=sim.spawnTimer;
  sim.update(.04);
  assert.equal(sim.director.warden,'jammed');
  assert.equal(events.find(e=>e.type==='wardenjam').reason,'sight');
  assert.ok(Math.abs(sim.spawnTimer-(timer-.04))<1e-8);
});
