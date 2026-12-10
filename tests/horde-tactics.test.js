import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { createWavePlan, HordeDirector, WARNING_SECONDS, ALIVE_CAP } from '../src/wave-director.js';
import { HordeTactics, WARDEN_SIGNAL_TIME, WARDEN_ARMOR, SPECIAL_SPACING, ROLE_REFRESH, MAX_ROLE_CANDIDATES } from '../src/horde-tactics.js';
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

test('runner blackboard allocates distinct legal lanes deterministically and within a fixed query budget',()=>{
  const player={x:0,z:0},runners=Array.from({length:12},(_,i)=>({id:i+1,type:'runner',x:i%2?1:-1,z:i%2?5:-5,radius:.32}));
  const setup=order=>{
    const t=new HordeTactics('hunt');
    for(let i=0;i<20;i++)t.observe(.12,0,.04);
    let checks=0;t.refreshRoles(order,player,()=>{checks++;return true;});
    assert.ok(checks<=2+3*MAX_ROLE_CANDIDATES);
    assert.equal(t.debug().roleChecks,checks);
    assert.equal(t.roles.size,2);
    return t;
  };
  const t=setup(runners),reversed=setup([...runners].reverse());
  assert.deepEqual([...t.roles].map(([e,side])=>[e.id,side]).sort(),[...reversed.roles].map(([e,side])=>[e.id,side]).sort());
  const targets=[...t.roles].map(([e])=>t.intercept(e,player,()=>true));
  assert.ok(targets.every(p=>p.x>0&&Math.hypot(p.x,p.z)<=2.4));
  assert.ok(targets[0].z*targets[1].z<0,'complementary targets must not stack');
  const first=[...t.roles.keys()][0];
  assert.equal(t.intercept(first,player,(a,b,r)=>r!==.3),null);
  assert.equal(t.intercept(first,player,(a,b,r)=>r!==.32),null);
  first.lameSide=1;
  assert.equal(t.intercept(first,player,()=>true),null);
  t.refreshRoles(runners,player,()=>true);
  assert.equal(t.roles.has(first),false,'damage releases a role immediately');
  t.tick(ROLE_REFRESH);
  t.refreshRoles(runners,player,()=>true);
  assert.equal(t.roles.size,2,'another ready runner takes the vacant role');
  assert.ok(!t.roles.has(first));
  t.observe(0,0,.04);
  t.refreshRoles(runners,player,()=>true);
  assert.equal(t.roles.size,0);
  const ordinary=new HordeTactics('frequency');
  ordinary.observe(.5,0,.04);
  ordinary.refreshRoles(runners,player,()=>true);
  assert.equal(ordinary.roles.size,0);
});

test('runner allocation respects current cover, hold state and hysteresis without doing per-frame searches',()=>{
  const t=new HordeTactics('containment'),player={x:0,z:0};
  const a={id:1,type:'runner',x:-1,z:-5,radius:.32},b={id:2,type:'runner',x:1,z:5,radius:.32};
  const c={id:3,type:'runner',x:0,z:6,radius:.32};
  for(let i=0;i<20;i++)t.observe(.12,0,.04);
  t.refreshRoles([a,b,c],player,(from,to)=>from!==a,enemy=>enemy===c);
  assert.deepEqual([...t.roles.keys()],[b]);
  const side=t.roles.get(b);
  t.tick(.04);
  t.refreshRoles([a,b,c],player,()=>{throw Error('role refresh exceeded cadence');});
  assert.equal(t.roles.get(b),side);
  t.tick(ROLE_REFRESH);
  t.refreshRoles([a,b,c],player,()=>true);
  assert.equal(t.roles.size,2);
  assert.equal(t.roles.get(b),side);
  b.dead=true;
  assert.equal(t.intercept(b,player,()=>true),null);
  t.refreshRoles([a,b,c],player,()=>true);
  assert.ok(!t.roles.has(b));
  t.tick(ROLE_REFRESH);
  t.refreshRoles([a,b,c],player,()=>false);
  assert.equal(t.roles.size,0,'blocked routes fall back instead of cutting through geometry');
});

test('motion reversal drops stale lead and stop/start cannot bypass the allocation cadence',()=>{
  const t=new HordeTactics('hunt'),player={x:0,z:0},runner={id:1,type:'runner',x:0,z:6,radius:.32};
  for(let i=0;i<20;i++)t.observe(.12,0,.04);
  t.refreshRoles([runner],player,()=>true);
  assert.ok(t.intercept(runner,player,()=>true).x>0);
  const clock=t.roleClock;
  t.observe(-.12,0,.04);
  assert.ok(t.vx<=0,'old heading must not survive the reversal');
  assert.equal(t.intercept(runner,player,()=>true),null);
  t.refreshRoles([runner],player,()=>true);
  assert.equal(t.roles.size,0);
  assert.equal(t.roleClock,clock);
  for(let i=0;i<20;i++)t.observe(-.12,0,.04);
  t.refreshRoles([runner],player,()=>{throw Error('stop/start bypassed allocation cadence');});
  t.tick(ROLE_REFRESH);
  t.refreshRoles([runner],player,()=>true);
  assert.ok(t.intercept(runner,player,()=>true).x<0);
  t.observe(.01,0,.04);
  assert.equal(t.intercept(runner,player,()=>true),null,'slow wall motion invalidates prediction');
});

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

test('finite Warden signal opportunity outranks an otherwise ready K9 regardless of enemy array order',()=>{
  for(const reverse of [false,true]){
    const {sim,events,warden}=signalFixture(),dog=sim._spawnEnemy();
    Object.assign(dog,SPECIES.k9,{type:'k9',x:3,z:0,y:0,arrival:0,speed:0,action:null,specialCooldown:0,stagger:0});
    // Restore the pending group boundary after creating the additional fixture contact.
    sim.waveSlot=sim.director.plan.groups[0].end;
    sim.unspawned=sim.director.plan.total-sim.waveSlot;sim.spawnTimer=3.2;
    if(reverse)sim.enemies.reverse();
    sim._updateEnemies(.04);
    assert.equal(warden.action,'signal');
    assert.equal(dog.action,null);
    assert.equal(events.filter(e=>e.type==='wardensignal').length,1);
    assert.equal(sim.tactics.debug().lastSpecial.kind,'signal');
  }
});

test('special preselection rejects held, obstructed, arriving, cooling and staggered creatures',()=>{
  const {sim}=arena(5),a=sim._spawnEnemy(),b=sim._spawnEnemy();
  for(const [enemy,x] of [[a,-3],[b,3]])Object.assign(enemy,SPECIES.k9,{type:'k9',x,z:0,y:0,arrival:0,speed:0,action:null,specialCooldown:0,stagger:0});
  a.specialCooldown=1;assert.equal(sim._specialOpportunity(a,.04),null);a.specialCooldown=0;
  a.arrival=.1;assert.equal(sim._specialOpportunity(a,.04),null);a.arrival=0;
  a.stagger=.2;assert.equal(sim._specialOpportunity(a,.04),null);a.stagger=0;
  sim.vault.pulse=1;a.z=-80;assert.equal(sim._specialOpportunity(a,.04),null);a.z=0;sim.vault.pulse=0;
  sim.setWorld({...sim.world,obstacles:[{minX:-2,maxX:-1,minZ:-2,maxZ:2}]});
  sim._updateEnemies(.04);
  assert.equal(a.action,null);
  assert.equal(b.action,'coil');
});

test('an invalidated preselection neither starts a tell nor spends the token',()=>{
  const {sim,events}=arena(5),a=sim._spawnEnemy(),b=sim._spawnEnemy();
  for(const [e,x] of [[a,-3.1],[b,3.8]])Object.assign(e,SPECIES.k9,{type:'k9',x,z:0,y:0,arrival:0,speed:0,action:null,specialCooldown:0,stagger:0});
  const opportunity=sim._specialOpportunity.bind(sim);
  sim._specialOpportunity=(enemy,dt=0)=>{
    // Model an invalidated route between the common-snapshot query and
    // execution. All ordinary simulation action branches still run.
    if(enemy===a&&dt===0)return null;
    return opportunity(enemy,dt);
  };
  sim._updateEnemies(.04);
  assert.equal(events.filter(e=>e.type==='creaturetell').length,0);
  assert.equal(sim.tactics.specialGap,0);
  assert.equal(sim.tactics.specialWait.size,0);
  a.specialCooldown=1;
  sim._specialOpportunity=opportunity;
  sim._updateEnemies(.04);
  assert.equal(b.action,'coil','next substep can grant a newly legal request');
  assert.equal(events.filter(e=>e.type==='creaturetell').length,1);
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
    if(!intercept)sim.tactics.encounter='frequency';
    Object.assign(runner,{x:0,z:7,y:0,arrival:0,stagger:0,action:null});
    sim.spawnTimer=10;
    for(let i=0;i<2;i++)sim.update(.25,{strafe:1,yaw:0});
    assert.ok(sim._walkable(runner.x,runner.z,runner.radius));
    assert.equal(sim.tactics.roles.has(runner),intercept);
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
