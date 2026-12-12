import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { ALIVE_CAP, waveBudget } from '../src/horde-plan.js';
import { sectorAt, objective, broadcastSeconds } from '../src/signal-route.js';
import { productionMap } from '../scripts/bunker-fixture.mjs';
import { Wayfinder } from '../src/wayfinding.js';
import { seededRandom } from '../scripts/ai-lab-core.mjs';

const map=productionMap();
function run(){
  const events=[];
  const sim=new Simulation({world:map,random:seededRandom(77),onEvent:e=>events.push(e)});
  sim.start();
  return {sim,events};
}
const station=(sim,id)=>sim.world.stations.find(s=>s.id===id);
function tick(sim,t){for(let i=0;i<Math.round(t*25);i++)sim.update(.04);}

test('closed sectors are disconnected for both pursuit grids, open shutters admit heavy bodies and sight',()=>{
  const {sim}=run();
  const samples=[[1,12],[4,-28],[4,-51],[0,-71],[36,-90],[36,-52],[36,9]];
  for(let stage=0;stage<=7;stage++){
    sim.route.stage=stage;sim._syncDoors();
    sim._ensureFlow(true);
    for(const nav of sim._navigation){
      for(const [i,[x,z]] of samples.entries()){
        const k=sim._cell(x,z);
        assert.equal(nav.flow[k]>=0,i<=stage,'sector '+i+' at stage '+stage+' for '+nav.radius);
      }
    }
    for(const d of map.shutters){
      const dx=d.side?1:0,dz=d.side?0:1;
      const a={x:d.x-dx,z:d.z-dz},b={x:d.x+dx,z:d.z+dz};
      const note=JSON.stringify([d.x,d.z,stage]);
      assert.equal(sim._pathOpen(a,b,.47),d.unlock<=stage,'body '+note);
      assert.equal(sim._lineOpen(a,b,.05),d.unlock<=stage,'sight '+note);
      const sweep=sim.sweepEnvironment({...a,y:1.6},{x:2*dx,y:0,z:2*dz},.04);
      assert.equal(!!sweep,d.unlock>stage,'surface '+note);
    }
  }
});

test('follow the HUD route from spawn through every station and back, with pause, restart and no duplicate rewards',()=>{
  const {sim,events}=run();
  const guide=new Wayfinder();
  sim.intermission=600;
  let metres=0;
  function visit(id){
    const path=guide.path(sim,id,true);
    assert.ok(path,'no path to '+id);
    for(const p of path.points.slice(1)){
      const {player}=sim;
      const dx=p.x-player.x,dz=p.z-player.z;
      assert.ok(sim._pathOpen(player,p,.3),'waypoint '+JSON.stringify(p)+' for '+id);
      const len=Math.hypot(dx,dz);
      metres+=len;
      for(let left=len;left>1e-5;left-=.04){
        const t=Math.min(left,.04)/len;
        sim._move(player,dx*t,dz*t,.3);
      }
      assert.ok(Math.hypot(player.x-p.x,player.z-p.z)<.045,'blocked on way to '+id+' '+JSON.stringify(p));
    }
    assert.equal(sim.nearestStation()?.id,id);
  }
  visit('power');
  assert.equal(sim.interact().ok,false);
  sim.player.points=1000;
  for(const id of ['power','tune','bleed','feed','westCut','eastCut','playback','call','tag','admit','points','depart','mast']){
    visit(id);
    assert.equal(objective(sim).id,id);
    assert.equal(sim.interact().ok,true,id);
    assert.equal(sim.interact().ok,false,'duplicate '+id);
    if(id==='depart'){
      tick(sim,3);assert.equal(sim.route.stage,5);
      assert.equal(guide.path(sim,'mast'),null);
      tick(sim,2.6);assert.equal(sim.route.stage,6);
    }
    if(id==='tune'){
      tick(sim,2);sim.pause(true);
      const saved=sim.route.hold;
      tick(sim,2);sim.pause(false);
      assert.equal(sim.route.hold,saved);
      visit('power');tick(sim,1);assert.equal(sim.route.hold,saved);
      visit('tune');tick(sim,5);
    }
    if(id==='call')assert.equal(sim.stationState(station(sim,'admit')).enabled,false);
  }
  assert.equal(sim.route.stage,6);
  tick(sim,2);assert.equal(sim.route.hold,0,'intermissions cannot charge a broadcast');
  sim._nextWave();
  // A stationary no-combat harness isolates the clock from damage.
  sim._updateEnemies=()=>{};
  tick(sim,broadcastSeconds);
  assert.equal(sim.route.stage,7);
  assert.equal(sim.player.maxHealth,150);
  assert.equal(objective(sim).id,null);
  assert.deepEqual(events.filter(e=>e.type==='sectoropen').map(e=>e.stage),[1,2,3,4,5,6,7]);
  assert.equal(sim.phase,'wave');
  assert.ok(sim.enemies.length>0&&sim.enemies.every(e=>sectorAt(e.x,e.z)===6));
  visit('health');
  console.log('Full route walked',Math.round(metres),'m');
  sim.start();
  assert.equal(sim.player.maxHealth,100);
  assert.equal(sim.route.stage,0);assert.equal(sim.closedDoors.length,map.shutters.length);
  assert.equal(guide.path(sim,'mast'),null);
});

test('an active wave only uses open sectors and the archive pulse cannot cross into the ward',()=>{
  const {sim}=run();
  sim._nextWave();
  for(let i=0;i<12;i++){
    const e=sim._spawnEnemy();
    assert.equal(sectorAt(e.x,e.z),0);
  }
  sim.route.stage=4;sim._syncDoors();
  sim.vault.pulse=4;
  const e=sim.enemies[0];Object.assign(e,{x:36,z:-90,arrival:0});
  sim._updateEnemies(.04);
  assert.equal(e.listening,false);
});

function useStation(sim,id){
  const {x,z}=station(sim,id);
  Object.assign(sim.player,{x,z});
  assert.equal(sim.nearestStation()?.id,id);
  assert.equal(sim.interact().ok,true,id);
}

test('the pump purge slows pursuit on the bridge, pauses with the game and expires',()=>{
  const {sim}=run();
  sim.route.stage=2;
  sim._syncDoors();
  sim.intermission=60;
  useStation(sim,'feed');
  assert.equal(sim.route.purge,0);
  useStation(sim,'bleed');
  assert.equal(sim.route.purge,9);
  sim.pause(true);
  tick(sim,1);
  sim.pause(false);
  assert.equal(sim.route.purge,9);
  Object.assign(sim.player,{x:1,z:-52});
  const e=sim._spawnEnemy();
  function step(){
    Object.assign(e,{x:-5,z:-52,arrival:0,action:null,stagger:0});
    sim._updateEnemies(.04);
    return Math.hypot(e.x+5,e.z+52);
  }
  const steam=step();
  sim.enemies.length=0;
  tick(sim,9.04);
  assert.equal(sim.route.purge,0);
  sim.enemies.push(e);
  assert.ok(steam>0&&step()>2*steam,'bridge steam should slow movement');
});

test('directed waves reach the ward, points and mast during their events without extra spawns',()=>{
  for(const [stage,id] of [[4,'call'],[5,'points'],[6,'mast']]){
    const {sim,events}=run();
    sim.route.stage=stage;
    sim._syncDoors();
    sim.round=4;
    sim._nextWave();
    useStation(sim,id);
    const budget=waveBudget(sim.round);
    let contact=0;
    while(contact<broadcastSeconds&&sim.player.health===sim.player.maxHealth){
      sim.update(.04);
      contact+=.04;
      assert.equal(sim.unspawned+sim.waveSlot,budget);
      assert.ok(sim.enemies.length<=ALIVE_CAP);
      if(contact<8)assert.ok(sim.enemies.every(e=>sectorAt(e.x,e.z)===stage),id);
    }
    assert.ok(events.some(e=>e.type==='routedisturbance'),id+' alarm');
    assert.ok(sim.enemies.length>0,id+' arrivals');
    assert.ok(sim.player.health<sim.player.maxHealth,id+' has no contact before a broadcast would finish');
    console.log('First contact at',id,contact.toFixed(2),'s with',sim.enemies.length,'arrivals');
  }
});
