import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { Wayfinder } from '../src/wayfinding.js';
import { sectorAt } from '../src/signal-route.js';
import { disturbances, passageTime, advancePassage } from '../src/passage-cues.js';
import { sheetPoint } from '../src/ward-beds.js';
import { AudioEngine } from '../src/audio.js';
import { productionMap } from '../scripts/bunker-fixture.mjs';
import { blockedByWall } from '../src/bunker-visibility.js';

const map=productionMap();
function trial(){
  const events=[];
  const sim=new Simulation({world:map,random:()=>.63,onEvent:event=>{
    if(event.type==='passage')events.push(event);
  }});
  sim.start();
  sim.intermission=600;
  return {sim,events};
}

test('walk the guided relief line at ordinary speed and trigger each room exactly once',()=>{
  const {sim,events}=trial(),guide=new Wayfinder();
  sim.player.points=1000;
  for(const id of ['power','tune','bleed','feed','westCut','eastCut','playback','call','tag','admit','points','depart','mast']){
    const route=guide.path(sim,id,true);
    assert.ok(route,'no open way to '+id);
    for(const p of route.points.slice(1)){
      const dx=p.x-sim.player.x,dz=p.z-sim.player.z;
      const input={forward:1,yaw:Math.atan2(-dx,-dz)};
      for(let seconds=Math.hypot(dx,dz)/3.9;seconds>1e-6;seconds-=.04)sim.update(Math.min(.04,seconds),input);
      assert.ok(Math.hypot(sim.player.x-p.x,sim.player.z-p.z)<.065,'lost the route near '+id+' '+JSON.stringify([p,sim.player.x,sim.player.z]));
    }
    assert.equal(sim.nearestStation()?.id,id);
    assert.equal(sim.interact().ok,true,id);
    if(id==='tune'||id==='depart')for(let i=0;i<175;i++)sim.update(.04);
  }
  const seen=events.map(e=>e.id);
  console.log('Passage arrivals',seen.join(', '));
  assert.deepEqual(seen,['trolley','carrier','sump','breath','cot','porter','thunder']);
  sim.start();
  assert.equal(sim.route.passage.seen,0);
  assert.equal(sim.route.passage.id,null);
});

test('directional wet prints start from either exit, observe pauses and never follow the player out of the tunnel',()=>{
  for(const fromEast of [false,true]){
    const {sim,events}=trial();
    sim.route.stage=5;sim._syncDoors();
    Object.assign(sim.player,{x:fromEast?18.1:9,z:-30});
    sim.update(.04);
    assert.equal(events[0].id,'footfall');
    assert.equal(events[0].fromEast,fromEast);
    sim.update(.2);sim.pause(true);
    const t=passageTime(sim.route,'footfall',false);
    sim.update(.16);
    assert.equal(t,passageTime(sim.route,'footfall',false));
    assert.equal(passageTime(sim.route,'footfall',true),-1);
    sim.pause(false);
    for(let i=0;i<140;i++)sim.update(.04);
    assert.equal(events.length,1);
    assert.equal(sim.route.passage.id,null);
    assert.equal(sim.enemies.length,0);
  }
});

test('every disturbance stays inside an unlocked room and has a bounded sound cue',()=>{
  const audio=new AudioEngine(),sounds=[];
  audio._ready=()=>true;
  audio._noise=options=>sounds.push(options);
  audio._tone=(hz,options)=>sounds.push({...options,frequency:hz});
  const {sim,events}=trial();
  for(const d of disturbances){
    const [x,z]=d.at[0];
    const floor=sim._closestOpen(d.id==='breath'?x+Math.sign(x)*.65:x,z,.32);
    assert.ok(floor);
    assert.equal(sectorAt(floor.x,floor.z),d.sector,d.id);
    Object.assign(sim.player,floor);
    sim.route.stage=d.sector-1;
    advancePassage(sim,.04,d.sector);
    assert.equal(events.length,0);
    sim.route.stage++;
    advancePassage(sim,.04,d.sector);
    const event=events.pop();
    assert.equal(event?.id,d.id);
    audio.event(event);
    assert.ok(sounds.length,d.id);
    for(const sound of sounds){
      assert.ok(Number.isFinite(sound.pan)&&Math.abs(sound.pan)<=1);
      assert.ok(sound.duration>0&&sound.delay>=0&&sound.duration+sound.delay<=d.seconds);
      assert.ok(sound.frequency>0&&sound.volume>0);
    }
    sounds.length=0;
    advancePassage(sim,d.seconds+.1,d.sector);
    assert.equal(events.length,0);
  }
});

test('the linen clears the cushion in every bay at full inhale and at rest',()=>{
  for(let i=0;i<7;i++)for(const pose of [0,1]){
    for(let j=0;j<=48;j++)for(let k=0;k<=36;k++){
      const u=j===0||j===48?j/48:.005+(j-1)*.99/46;
      const [x,h,z]=sheetPoint(u,k/36,i,pose);
      assert.ok([x,h,z].every(Number.isFinite));
      assert.ok(h>.14&&Math.abs(z)<.67&&Math.abs(x)<1.08);
      if(Math.abs(x)<1.036&&Math.abs(z)<=.436)assert.ok(h>.886);
      if(k===0||k===36)assert.ok(Math.abs(z)>.485);
    }
  }
});

test('cross-wing occlusion preserves both approaches, open sight at each real jamb and above-wall silhouettes',()=>{
  for(const d of map.shutters.filter(s=>s.side)){
    const wall={side:true,z:d.x,left:-104,right:21.4,height:7,
      doors:[{x:d.z,width:d.width,height:d.height,unlock:d.unlock}]};
    for(const dir of [-1,1]){
      const eye={x:d.x-5*dir,y:1.7,z:d.z};
      function box(z,y){
        const x=d.x+5*dir;
        return {min:{x:x-.05,y:y-.1,z:z-.05},max:{x:x+.05,y:y+.1,z:z+.05}};
      }
      assert.ok(blockedByWall(eye,box(d.z,1.7),wall,d.unlock-1));
      assert.ok(!blockedByWall(eye,box(d.z,1.7),wall,d.unlock));
      assert.ok(!blockedByWall(eye,box(d.z+d.width,1.7),wall,d.unlock));
      assert.ok(blockedByWall(eye,box(d.z+d.width+1,1.7),wall,d.unlock));
      assert.ok(!blockedByWall(eye,box(d.z,16),wall,d.unlock-1));
    }
  }
});
