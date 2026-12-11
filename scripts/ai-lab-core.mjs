// Repeatable headless gameplay scenarios. This is deliberately separate from
// the runtime game: no telemetry, no network, no changes to live balancing.
import { Simulation } from '../src/simulation.js';
export const SCENARIOS=['camper','runner','ghost','aggressor','cornered','doorway'];
const round2=n=>Math.round(n*100)/100;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function seededRandom(seed){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
export function labArena(){
  return {bounds:{minX:-18,maxX:18,minZ:-18,maxZ:18},obstacles:[
    {minX:-2,maxX:2,minZ:-7,maxZ:7,minY:0,maxY:4},
    {minX:-12,maxX:-8,minZ:-2,maxZ:2,minY:0,maxY:2},
    {minX:8,maxX:12,minZ:-2,maxZ:2,minY:0,maxY:2},
    {minX:-18,maxX:-14,minZ:-10,maxZ:-9,minY:0,maxY:4},
    {minX:-11,maxX:-5,minZ:-10,maxZ:-9,minY:0,maxY:4}
  ],stations:[],playerStart:{x:-5,z:11,yaw:0},
    spawnPoints:[{x:-15,z:-15},{x:15,z:-15},{x:-15,z:15},{x:15,z:15},{x:-5,z:-15},{x:5,z:15},{x:15,z:6},{x:-15,z:6}]};
}
const loop=[{x:-4,z:11},{x:-4,z:-13},{x:4,z:-13},{x:4,z:11}];
const doorway=[{x:-12.5,z:-6},{x:-12.5,z:-13},{x:-12.5,z:-6}];
export function runScenario({scenario='camper',seed=77,round=11,seconds=30,directorEnabled=true,intelligenceEnabled=true,authoredEncounters=true,loadout='standard',world=labArena()}={}){
  if(!SCENARIOS.includes(scenario))throw Error('unknown scenario: '+scenario);
  if(!['standard','upgraded'].includes(loadout))throw Error('unknown loadout: '+loadout);
  if(!Number.isFinite(seconds)||seconds<=0||seconds>300)throw Error('invalid duration');
  const counts={spawn:0,kill:0,damage:0,attack:0,shoot:0,hit:0,meleetell:0,creaturetell:0,roundclear:0};
  const species={},variants={},phases={},approaches=new Set(),stalls=new Set();
  let anticipated=0,signals=0,delivered=0,interrupts=0,offCameraShots=0,resourceErrors=0,maxRoutes=0,maxCutoffs=0,maxObservations=0,maxSearchesPerTick=0;
  let warnings=0,reinforcementSignals=0,reinforcementJams=0,reinforcementReleases=0,maxSpecials=0;
  let damage=0,firstContact=null,deathTime=null,clearTime=null,previousPhase=null,sim;
  const spawnGaps=[];let lastSpawn=null;
  let attemptedMotion=0,blockedMotion=0,routeSearches=0,spawnAttempts=0;
  sim=new Simulation({world,random:seededRandom(seed),directorSeed:seed,directorEnabled,intelligenceEnabled,authoredEncounters,rupturesEnabled:false,
    onEvent:e=>{
      if(e.type in counts)counts[e.type]++;
      if(e.type==='spawn'){
        species[e.enemy.type]=(species[e.enemy.type]||0)+1;
        if(e.enemy.variant)variants[e.enemy.variant]=(variants[e.enemy.variant]||0)+1;
        if(lastSpawn!=null)spawnGaps.push(sim.elapsed-lastSpawn);lastSpawn=sim.elapsed;
        const a=Math.atan2(e.z-sim.player.z,e.x-sim.player.x);
        approaches.add(Math.floor((a+Math.PI)/(Math.PI/2))%4);
      }
      if(e.type==='damage')damage+=e.amount;
      if(e.type==='shoot'){
        const look=sim._lookDirection(),dir=e.direction;
        if(!dir||look.x*dir.x+look.y*dir.y+look.z*dir.z<.9999)offCameraShots++;
      }
      if(e.type==='meleetell'&&e.anticipated)anticipated++;
      if(e.type==='elitetell')signals++;
      if(e.type==='elitecall')delivered+=e.delivered||0;
      if(e.type==='eliteinterrupt')interrupts++;
      if(e.type==='hordewarning')warnings++;
      if(e.type==='wardensignal')reinforcementSignals++;
      if(e.type==='wardenjam')reinforcementJams++;
      if(e.type==='wardenrally')reinforcementReleases++;
      if(e.type==='gameover')deathTime=sim.elapsed;
      if(e.type==='roundclear')clearTime=sim.elapsed;
    }});
  sim.start();
  sim.round=round-1;
  // Same finite test loadout for every condition; no invulnerability, free
  // refills, forced kills, or damage changes during a run.
  sim.weapons[1].owned=true;sim.player.weaponIndex=1;
  const weapon=sim.weapon;
  // shoot() applies the upgrade multiplier itself, just as in the live game.
  if(loadout==='upgraded'){weapon.upgraded=true;weapon.magSize+=16;}
  weapon.ammo=weapon.magSize;weapon.reserve=weapon.maxReserve;
  if(scenario==='runner'||scenario==='ghost')Object.assign(sim.player,loop[0]);
  if(scenario==='cornered')Object.assign(sim.player,{x:-16,z:16});
  if(scenario==='doorway')Object.assign(sim.player,{x:-12.5,z:-6});
  sim._nextWave();
  const budget=sim.unspawned;
  const oldMove=sim._move.bind(sim),oldPlan=sim._planTacticalRoute.bind(sim),oldSpawn=sim._spawnEnemy.bind(sim);
  sim._move=(body,dx,dz,radius)=>{
    const isLiving=body!==sim.player&&body.id!=null&&body.type!=null&&!body.dead;
    const x=body.x,z=body.z;oldMove(body,dx,dz,radius);
    const requested=Math.hypot(dx,dz);
    if(isLiving&&requested>.005){
      attemptedMotion++;
      if(Math.hypot(body.x-x,body.z-z)<requested*.2)blockedMotion++;
    }
  };
  sim._planTacticalRoute=(...args)=>{routeSearches++;return oldPlan(...args);};
  sim._spawnEnemy=(...args)=>{spawnAttempts++;return oldSpawn(...args);};
  let routeIndex=0,maxAlive=0,nearSum=0,nearPeak=0,samples=0,minDistance=Infinity,phaseChanges=0;
  let invalidPositions=0,accountingErrors=0,steps=0,waypointVisits=0,travelled=0,playerMoveSteps=0,playerBlockedSteps=0;
  const start={x:sim.player.x,z:sim.player.z};
  const dt=.04;
  for(let t=0;t<seconds-1e-8&&sim.phase==='wave';t+=dt){
    const living=sim.enemies.filter(e=>!e.dead&&!(e.arrival>0));
    let closest=null,d=Infinity;
    for(const e of living){const n=distance(e,sim.player);if(n<d){d=n;closest=e;}}
    const visible=living.filter(e=>sim._lineOpen(sim.player,e,.02)).sort((a,b)=>distance(a,sim.player)-distance(b,sim.player))[0];
    let goal=null,sprint=false;
    if(scenario==='runner'||scenario==='ghost'||scenario==='doorway'){
      const route=scenario==='doorway'?doorway:loop;
      if(distance(sim.player,route[routeIndex])<.65){routeIndex=(routeIndex+1)%route.length;waypointVisits++;}
      goal=route[routeIndex];sprint=scenario==='runner';
    }else if(scenario==='cornered'&&d<3.2){goal={x:-5,z:11};sprint=true;}
    else if(scenario==='aggressor'&&closest&&d>2.5){goal=closest;}
    let yaw=sim.player.yaw,forward=0,strafe=0;
    if(goal&&distance(sim.player,goal)>.3){
      yaw=Math.atan2(sim.player.x-goal.x,sim.player.z-goal.z);forward=1;
    }else if(visible){yaw=Math.atan2(sim.player.x-visible.x,sim.player.z-visible.z);}
    // Restrict fire to the actual facing direction. A movement bot is not
    // allowed to shoot behind its camera while sprinting. Both A/B modes use
    // identical controls. Turn movement bots toward their current goal.
    sim.player.yaw=yaw;
    const targetYaw=visible?Math.atan2(sim.player.x-visible.x,sim.player.z-visible.z):yaw;
    const cameraAligned=visible&&Math.cos(targetYaw-yaw)>.985;
    if(scenario!=='ghost'&&cameraAligned&&distance(sim.player,visible)<(scenario==='aggressor'?8:13)){
      if(sim.weapon.ammo<=0){sim.reload();}
      else if(!sim.reloadTimer&&!sim.shotCooldown){
        const targetHeight=Math.max(.35,visible.height*.72+(visible.y||0));
        // Aim the camera itself, then fire through the normal look direction.
        // Keep the movement heading for the next input update.
        sim.player.yaw=targetYaw;
        sim.player.pitch=Math.atan2(targetHeight-sim.player.y,distance(sim.player,visible));
        sim.shoot({aiming:!forward});
      }
    }
    if(scenario==='aggressor'&&visible&&d<1.65){
      sim.player.yaw=Math.atan2(sim.player.x-visible.x,sim.player.z-visible.z);
      sim.melee();yaw=sim.player.yaw;
    }
    if(sim.weapon.ammo===0&&!sim.reloadTimer)sim.reload();
    const previous={x:sim.player.x,z:sim.player.z},beforeSearches=routeSearches;
    sim.update(Math.min(dt,seconds-t),{yaw,forward,strafe,sprint:sprint&&sim.player.stamina>15,aim:scenario==='ghost'});
    const moved=distance(sim.player,previous);travelled+=moved;
    if(forward||strafe){playerMoveSteps++;if(moved<.005)playerBlockedSteps++;}
    steps++;
    const active=sim.enemies.filter(e=>!e.dead),near=active.filter(e=>e.arrival<=0&&distance(e,sim.player)<6).length;
    const nearest=active.filter(e=>e.arrival<=0).reduce((n,e)=>Math.min(n,distance(e,sim.player)),Infinity);
    if(firstContact==null&&nearest<6)firstContact=sim.elapsed;
    minDistance=Math.min(minDistance,nearest);nearSum+=near;nearPeak=Math.max(nearPeak,near);samples++;
    maxAlive=Math.max(maxAlive,active.length);
    const phase=sim._director?.phase||'fixed';
    phases[phase]=(phases[phase]||0)+dt;
    if(previousPhase!==phase){phaseChanges++;previousPhase=phase;}
    if(sim.waveSlot+sim.unspawned!==budget||sim.remaining!==sim.unspawned+active.length)accountingErrors++;
    const ai=sim.aiSnapshot();
    const committed=active.filter(e=>!e.listening&&['coil','bound','heave','signal','reinforce'].includes(e.action)).length;
    maxSpecials=Math.max(maxSpecials,committed);
    if(sim._specials&&committed>1)resourceErrors++;
    maxRoutes=Math.max(maxRoutes,ai.routes.length);
    maxSearchesPerTick=Math.max(maxSearchesPerTick,routeSearches-beforeSearches);
    maxCutoffs=Math.max(maxCutoffs,ai.routes.filter(r=>r.role==='cutoff'||r.role==='conceal').length);
    maxObservations=Math.max(maxObservations,...ai.enemies.map(e=>e.observations));
    if(active.length>30||ai.routes.length>4||maxSearchesPerTick>4||maxCutoffs>2||maxObservations>24||sim._noises.length>40||
      ['stalker','warden'].some(v=>active.filter(e=>e.variant===v).length>1))resourceErrors++;
    if(!sim._walkable(sim.player.x,sim.player.z,.3)||!Number.isFinite(sim.player.x+sim.player.z+sim.player.yaw))invalidPositions++;
    for(const e of active){
      if(!Number.isFinite(e.x+e.z+e.yaw)||!sim._walkable(e.x,e.z,e.radius))invalidPositions++;
      if(e.aiStall>0)stalls.add(e.id);
    }
  }
  return {scenario,seed,round,loadout,intelligence:intelligenceEnabled,director:directorEnabled,authored:authoredEncounters,encounter:sim._director?.profile.id??'fixed',
    outcome:sim.phase==='gameover'?'death':sim.phase==='intermission'?'clear':'timeout',
    duration:round2(sim.elapsed),deathTime:deathTime==null?null:round2(deathTime),clearTime:clearTime==null?null:round2(clearTime),
    budget,spawned:counts.spawn,remaining:sim.remaining,unspawned:sim.unspawned,rejected:spawnAttempts-counts.spawn,
    kills:counts.kill,damage,health:round2(sim.player.health),shots:counts.shoot,hitEvents:counts.hit,
    attackAttempts:counts.attack,damageEvents:counts.damage,firstContact:firstContact==null?null:round2(firstContact),
    minDistance:Number.isFinite(minDistance)?round2(minDistance):null,meanNearby:round2(nearSum/Math.max(1,samples)),
    peakNearby:nearPeak,maxAlive,approachSectors:approaches.size,blockedMotionPercent:round2(100*blockedMotion/Math.max(1,attemptedMotion)),
    distinctStalled:stalls.size,routeSearches,phaseChanges,phases:Object.fromEntries(Object.entries(phases).map(([k,v])=>[k,round2(v)])),
    species,variants,anticipated,signals,delivered,interrupts,warnings,reinforcementSignals,reinforcementJams,reinforcementReleases,maxSpecials,offCameraShots,resourceErrors,maxRoutes,maxCutoffs,maxObservations,maxSearchesPerTick,invalidPositions,accountingErrors,steps,displacement:round2(distance(start,sim.player)),
    travelled:round2(travelled),waypointVisits,playerBlockedPercent:round2(100*playerBlockedSteps/Math.max(1,playerMoveSteps)),
    meanSpawnGap:spawnGaps.length?round2(spawnGaps.reduce((a,b)=>a+b,0)/spawnGaps.length):null,
    maxSpawnGap:spawnGaps.length?round2(Math.max(...spawnGaps)):null};
}
