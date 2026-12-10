import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { Simulation } from '../src/simulation.js';
import { SPECIES } from '../src/infected-anatomy.js';
import { MAX_INTERCEPTORS, MAX_ROLE_CANDIDATES, SPECIAL_SPACING } from '../src/horde-tactics.js';

function seededRandom(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

// Isolate a dense, valid late-wave population. The player has artificial
// survivability so this tests tactical invariants rather than human balance.
// Use real Simulation movement/attacks, not a replacement enemy loop.
function runScenario(seed){
  const grants=[],trace=[],samples=[];
  const sim=new Simulation({directorSeed:seed,random:seededRandom(seed),world:{
    bounds:{minX:-24,maxX:24,minZ:-24,maxZ:24},obstacles:[],stations:[],
    playerStart:{x:0,z:0},spawnPoints:[{x:0,z:18}]
  },onEvent:e=>{
    if(e.type==='creaturetell'||e.type==='wardensignal')
      grants.push({id:e.enemyId,kind:e.creature||'warden',time:Math.round(sim.elapsed*1000)});
  }});
  sim.start();sim.round=29;sim._nextWave();
  sim.waveSlot=sim.director.plan.total;sim.unspawned=0;sim.remaining=30;
  sim.player.health=sim.player.maxHealth=100000;
  const types=['k9','k9','k9','mutant','mutant','brute','brute',
    ...Array(11).fill('runner'),...Array(8).fill('shambler'),...Array(4).fill('crawler')];
  for(let i=0;i<types.length;i++){
    const type=types[i],profile=SPECIES[type];
    const near=i<5,r=near?(type==='mutant'?1.4:3.1):5.4+((i-5)%3)*1.4;
    const theta=near?i*2*Math.PI/5:(i-5)*2*Math.PI/25;
    sim.enemies.push({...profile,id:i+100,type,x:Math.cos(theta)*r,z:Math.sin(theta)*r,y:0,yaw:0,
      health:profile.health,maxHealth:profile.health,speed:profile.speed*1.525,
      phase:i*.17,appearanceSeed:seed+i,arrival:0,poseTime:0,hitFlash:0,stagger:0,
      impactTime:0,attackTimer:0,attackPose:0,action:null,actionTime:0,specialCooldown:0,
      stride:0,motion:0,deathAge:0,dead:false,wounds:[],woundVersion:0});
  }
  const committed=new Set(['coil','bound','heave','signal']);
  const route=[{strafe:1},{strafe:-1},{forward:1},{forward:-1},{},{strafe:1},{forward:1},{strafe:-1}];
  let peakRoles=0,peakRoleChecks=0,peakCommitted=0,roleTicks=0;
  for(let tick=0;tick<480;tick++){
    const input=route[Math.floor(tick/60)%route.length],start=performance.now();
    sim.update(.04,{...input,yaw:0});
    samples.push(performance.now()-start);
    const tactics=sim.tactics,stats=tactics.debug();
    const active=sim.enemies.filter(e=>!e.dead);
    const activeCommitments=active.filter(e=>committed.has(e.action)).length;
    peakRoles=Math.max(peakRoles,stats.roles);
    peakRoleChecks=Math.max(peakRoleChecks,stats.roleChecks);
    peakCommitted=Math.max(peakCommitted,activeCommitments);
    if(stats.roles)roleTicks++;
    assert.equal(active.length,30);
    assert.ok(stats.roles<=MAX_INTERCEPTORS);
    assert.ok(stats.roleChecks<=2+3*MAX_ROLE_CANDIDATES);
    assert.ok(activeCommitments<=1);
    for(const e of active){
      assert.ok(Number.isFinite(e.x+e.z+e.health));
      assert.ok(sim._walkable(e.x,e.z,e.radius),'enemy crossed world bounds or collision');
    }
    if(tick%8===0)trace.push({
      p:[sim.player.x,sim.player.z].map(v=>Math.round(v*1000)),
      roles:[...tactics.roles].map(([e,side])=>[e.id,side]).sort((a,b)=>a[0]-b[0]),
      special:stats.lastSpecial,
      contacts:active.map(e=>[e.id,Math.round(e.x*1000),Math.round(e.z*1000),e.action])
    });
  }
  assert.ok(peakRoles>0,'must actually exercise interception');
  assert.ok(peakRoleChecks>0);
  assert.equal(peakCommitted,1,'must actually exercise the special gate');
  assert.ok(grants.length>=2,'must exercise repeated real special grants');
  for(let i=1;i<grants.length;i++)
    assert.ok(grants[i].time-grants[i-1].time>=Math.round(SPECIAL_SPACING*1000),'specials overlapped their commitment spacing');
  samples.sort((a,b)=>a-b);
  return {trace,grants,summary:{
    seed,contacts:30,ticks:samples.length,peakRoles,peakRoleChecks,peakCommitted,
    roleTicks,specialGrants:grants.length,distinctSpecials:new Set(grants.map(e=>e.id)).size,
    headlessSimulationCpuP95Ms:Number(samples[Math.ceil(samples.length*.95)-1].toFixed(3))
  }};
}

test('dense late-wave tactics have bounded work, real coordinated attacks and a deterministic seeded trace',t=>{
  const first=runScenario(0xD34D),second=runScenario(0xD34D);
  assert.deepEqual(first.trace,second.trace);
  assert.deepEqual(first.grants,second.grants);
  // Timing is intentionally not a machine-dependent CI assertion.
  t.diagnostic(JSON.stringify(first.summary));
  t.diagnostic(JSON.stringify(second.summary));
});
