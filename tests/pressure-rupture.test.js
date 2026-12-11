import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { PressureRuptures, RUPTURE_RADIUS, RUPTURE_WARNING, RUPTURE_FIRST_DELAY, RUPTURE_COOLDOWN, RUPTURE_RETRY, hasRuptureEscape, ruptureDamage, ruptureLimit } from '../src/pressure-rupture.js';
import { ruptureHud } from '../src/rupture-view.js';

const player={x:0,z:0};
const ready=()=>true;
test('pressure rupture is gated, bounded, deterministic, fixed and warns once before burst',()=>{
  const d=new PressureRuptures();
  assert.deepEqual([1,5,6,11,12,100].map(ruptureLimit),[0,0,1,1,2,2]);
  d.beginWave(5);assert.equal(d.advance(100,player,ready),null);
  d.beginWave(12);assert.equal(d.advance(RUPTURE_FIRST_DELAY-.1,player,ready),null);
  const warning=d.advance(.1,player,ready);
  assert.equal(warning.type,'warning');assert.equal(warning.zone.seconds,RUPTURE_WARNING);
  const moved={x:10,z:10};assert.equal(d.advance(2,moved,ready),null);
  assert.equal(d.advance(.5,moved,ready).type,'urgent');
  assert.equal(d.advance(.1,moved,ready),null);
  const burst=d.advance(1,moved,ready);
  assert.equal(burst.type,'burst');assert.equal(burst.zone.x,0);assert.equal(burst.zone.z,0);
  assert.equal(d.advance(RUPTURE_COOLDOWN-.1,moved,ready),null);
  assert.equal(d.advance(.1,moved,ready).type,'warning');
  d.advance(RUPTURE_WARNING,moved,ready);
  assert.equal(d.advance(100,moved,ready),null);
});
test('failed eligibility defers without consuming budget; cancellation and disabled mode',()=>{
  const d=new PressureRuptures();d.beginWave(6);
  assert.equal(d.advance(RUPTURE_FIRST_DELAY,player,()=>false),null);assert.equal(d.left,1);
  assert.equal(d.advance(RUPTURE_RETRY,player,ready).type,'warning');
  d.cancelWarning();assert.equal(d.warning,null);assert.equal(d.left,0);
  assert.equal(d.advance(100,player,ready),null);
  const disabled=new PressureRuptures(false);disabled.beginWave(100);
  assert.equal(disabled.advance(100,player,ready),null);
});
test('escape requires collision clearance; damage has a strict boundary and respects cover',()=>{
  assert.equal(hasRuptureEscape(player,()=>false),false);
  assert.equal(hasRuptureEscape(player,(a,b,r)=>r===.3&&b.x>RUPTURE_RADIUS),true);
  const zone={...player,radius:RUPTURE_RADIUS,seconds:2};
  assert.equal(ruptureDamage(zone,player,42,ready),42);
  assert.equal(ruptureDamage(zone,{x:RUPTURE_RADIUS,z:0},42,ready),0);
  assert.equal(ruptureDamage(zone,{x:2,z:0},42,()=>false),0);
  assert.equal(ruptureHud({...zone,danger:true}).detail,'MOVE OUT OF THE MARKED ZONE');
  assert.equal(ruptureHud({...zone,danger:false}).detail,'CLEAR · KEEP MOVING');
  assert.equal(ruptureHud(null).title,'');
});

function arena({obstacles=[],enabled=true}={}){
  const events=[];
  const sim=new Simulation({random:()=>.5,directorEnabled:false,rupturesEnabled:enabled,onEvent:e=>events.push(e),
    world:{bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12},playerStart:{x:0,z:0},obstacles,
      spawnPoints:[{x:-9,z:-9},{x:9,z:-9},{x:9,z:9}]}});
  sim.start();sim.round=5;sim._nextWave();sim.spawnTimer=1000;
  for(const [x,z] of [[0,1.5],[0,2.5],[0,5]]){
    const e=sim._spawnEnemy();assert.ok(e);Object.assign(e,{x,z,y:0,arrival:0,health:20});
  }
  sim._updateEnemies=()=>{}; // Keep fixture contacts at exact blast distances.
  sim._ruptures.timer=0;sim._syncRemaining();
  return {sim,events};
}
function advance(sim,seconds){for(let t=0;t<seconds-1e-8;t+=.04)sim.update(Math.min(.04,seconds-t));}
test('actual simulation locks the warning, rewards exposed kills, and preserves pending slots',()=>{
  const {sim,events}=arena();
  const pending=sim.unspawned,points=sim.player.points;
  sim.update(.04);const zone=sim.snapshot().rupture;assert.ok(zone?.danger);
  sim.pause();advance(sim,5);assert.deepEqual(sim.snapshot().rupture,zone);sim.pause(false);
  sim.player.x=4;assert.equal(sim.snapshot().rupture.danger,false);
  advance(sim,RUPTURE_WARNING+.1);
  assert.equal(sim.player.health,100);assert.equal(sim.kills,2);
  assert.equal(sim.player.points,points+140);assert.equal(sim.unspawned,pending);
  assert.equal(sim.remaining,pending+1);assert.equal(sim.snapshot().rupture,null);
  assert.equal(events.filter(e=>e.type==='explosion'&&e.source==='rupture').length,1);
  assert.equal(events.filter(e=>e.type==='ruptureurgent').length,1);
  const burst=events.filter(e=>e.type==='ruptureburst');assert.equal(burst.length,1);
  assert.equal(burst[0].kills,2);assert.equal(burst[0].reward,140);
});
test('standing still takes one hit; protected contacts and player behind solid cover take none',()=>{
  const {sim}=arena();
  sim.update(.04);advance(sim,RUPTURE_WARNING+.05);assert.equal(sim.player.health,58);
  const covered=arena({obstacles:[{minX:1,maxX:1.25,minZ:-4,maxZ:4,minY:0,maxY:4}]});
  covered.sim.update(.04);assert.ok(covered.sim.snapshot().rupture);
  const enemy=covered.sim.enemies[0];Object.assign(enemy,{x:2,z:0});
  covered.sim.player.x=2;assert.equal(covered.sim.snapshot().rupture.danger,false);
  advance(covered.sim,RUPTURE_WARNING+.05);
  assert.equal(covered.sim.player.health,100);assert.equal(enemy.health,20);
});
test('wave completion, archive playback, death and reset discard pending hazards',()=>{
  const {sim,events}=arena();
  sim.update(.04);sim.vault.pulse=5;advance(sim,.04);
  assert.equal(sim.snapshot().rupture,null);assert.equal(sim._ruptures.left,0);
  sim.vault.pulse=0;sim._ruptures.beginWave(6);sim._ruptures.timer=0;sim.update(.04);
  assert.ok(sim.snapshot().rupture);sim.unspawned=0;for(const e of sim.enemies)e.dead=true;
  sim.update(.04);assert.equal(sim.phase,'intermission');assert.equal(sim._ruptures.warning,null);
  assert.equal(events.filter(e=>e.type==='explosion').length,0);
  const fatal=arena().sim;fatal.update(.04);fatal.player.health=10;advance(fatal,RUPTURE_WARNING+.1);
  assert.equal(fatal.phase,'gameover');assert.equal(fatal._ruptures.warning,null);
  fatal.start();assert.equal(fatal.snapshot().rupture,null);
});
test('insufficient contacts, blocked escape and opt-out never arm a rupture',()=>{
  const {sim}=arena();sim.enemies[0].arrival=.5;sim.update(.04);assert.equal(sim.snapshot().rupture,null);
  const blocked=arena().sim;blocked._pathOpen=()=>false;blocked.update(.04);assert.equal(blocked.snapshot().rupture,null);
  const disabled=arena({enabled:false}).sim;advance(disabled,20);assert.equal(disabled.snapshot().rupture,null);
});

test('natural scheduler timing and real aimed movement provide sufficient escape time',()=>{
  const {sim,events}=arena();
  sim._ruptures.timer=RUPTURE_FIRST_DELAY;
  advance(sim,RUPTURE_FIRST_DELAY-.05);
  assert.equal(sim.snapshot().rupture,null);
  advance(sim,.08);const zone=sim.snapshot().rupture;assert.ok(zone?.danger);
  const copy=sim.ruptureZone;copy.x=999;assert.equal(sim.ruptureZone.x,zone.x);
  // Aiming slows the player to 2.4 m/s; no sprint or stamina is required.
  for(let t=0;t<1.6;t+=.04)sim.update(.04,{strafe:1,aim:true,yaw:0});
  assert.ok(sim.player.x>RUPTURE_RADIUS);
  assert.equal(sim.snapshot().rupture.danger,false);
  advance(sim,RUPTURE_WARNING);
  assert.equal(sim.player.health,100);
  advance(sim,40);
  assert.equal(events.filter(e=>e.type==='rupturewarning').length,1);
});
test('rupture eliminating final contacts clears the wave in the same tick without double rewards',()=>{
  const {sim,events}=arena();
  sim.enemies[2].z=-2;sim.unspawned=0;sim._syncRemaining();
  sim.update(.04);assert.ok(sim.ruptureZone);
  sim.player.x=4;const before=sim.player.points;
  advance(sim,RUPTURE_WARNING+.05);
  assert.equal(sim.kills,3);assert.equal(sim.remaining,0);assert.equal(sim.phase,'intermission');
  assert.equal(sim.ruptureZone,null);
  const [burst]=events.filter(e=>e.type==='ruptureburst');
  assert.equal(burst.kills,3);
  assert.equal(sim.player.points,before+burst.reward+100+sim.round*50);
  assert.equal(events.filter(e=>e.type==='roundclear').length,1);
});
