import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BunkerAmbience, playProductionEvent, productionEffects, roomBeds } from '../src/sound-design.js';
import { EncounterAudio } from '../src/encounter-audio.js';
import { BunkerWorld } from '../src/world.js';
import { AudioEngine } from '../src/audio.js';

test('every production sample ships as an Ogg and has a distinct key', () => {
  const keys = [...productionEffects, ...roomBeds.map(b => b.key)];
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) {
    const file = fs.readFileSync(new URL('../assets/audio/'+key+'.ogg',import.meta.url));
    assert.equal(file.toString('ascii',0,4),'OggS',key);
    assert.ok(file.length > 1000,key);
  }
});

test('archive playback takes its reserved voice and lowers only the music envelope', () => {
  const envelope=[], source={playbackRate:{},connect(){},start(){}};
  const audio=Object.assign(Object.create(EncounterAudio.prototype), {
    buffers:new Map(['vault-playback','repair'].map(key=>[key,{duration:5.4}])),
    active:new Set(Array.from({length:19},(_,i)=>i)), nextCue:new Map(),
    context:{currentTime:10,createBufferSource:()=>source,createGain:()=>({gain:{},connect(){}})},
    playbackDuck:{gain:{cancelScheduledValues(){},setTargetAtTime(...args){envelope.push(args);}}},
  });
  assert.equal(audio.voice('repair',.4),undefined);
  assert.equal(audio.voice('vault-playback',.72),source);
  assert.equal(audio.active.size,20);
  assert.deepEqual(envelope,[[.32,10,.065],[1,15,.42]]);
  assert.equal(audio.voice('vault-playback',.72),undefined);
});

test('pausing a wax recording resumes at the same groove and a new run clears it', () => {
  const starts=[], envelope={cancelScheduledValues(){},setTargetAtTime(){},setValueAtTime(){}};
  const context={currentTime:10,createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({playbackRate:{},connect(){},disconnect(){},stop(){},start(when,offset){starts.push(offset);}})};
  const audio=Object.assign(Object.create(EncounterAudio.prototype),{
    context,running:true,buffers:new Map([['vault-playback',{duration:5.4}]]),
    pending:new Map(),requestedBeds:new Map(),
    active:new Set(),nextCue:new Map(),creatureVoices:new Map(),lastTake:new Map(),
    playbackDuck:{gain:envelope},creatureDuck:{gain:envelope},musicGain:{gain:envelope},
    music:{pause(){},play:()=>Promise.resolve()},radio:{pause(){},reset(){}},ambience:{stop(){}},
  });
  const first=audio.play('vault-playback',.72,{x:0,z:-82},.2);
  context.currentTime=11.5;audio.pause();context.currentTime=40;audio.resume();
  first.onended();
  context.currentTime=40.25;audio.pause();audio.resume();
  assert.deepEqual(starts,[0,1.5,1.75]);
  audio.stop();audio.running=true;audio.resume();
  assert.equal(starts.length,3);
});

test('distinct materials, supplies and physical falls reach their recorded cues', () => {
  const heard = [], audio = { play(key) { heard.push(key); } };
  function check(event, keys) {
    heard.length = 0;
    playProductionEvent(audio,event);
    assert.deepEqual(heard,keys);
  }
  for (const material of ['wood','steel','canvas','masonry']) {
    check({type:'shoot',weapon:'smg',traces:[{impact:'world',material,end:{x:4,z:2}}]},['report-smg',material==='masonry'?'wall-chip':'impact-'+material]);
  }
  check({type:'shoot',weapon:'shotgun',traces:[{impact:'range'}]},['report-shotgun']);
  check({type:'kill',enemy:{type:'runner'}},['fall']);
  for (const [pickupType, key] of [['health','medic'],['points','salvage'],['ammo','ammo']]) check({type:'pickup',pickupType},[key]);
  check({type:'purchase',stationType:'repair'},[]);
  check({type:'repair'},['repair']);
  check({type:'hit',enemy:{health:0}},[]);
  check({type:'melee',hit:false},[]);
});

test('surface, foot side and sprint gear follow the existing gait clock', () => {
  const world = Object.assign(Object.create(BunkerWorld.prototype), {puddles:[{x:0,z:2,width:1,length:.5}]});
  const audio = new AudioEngine(), sounds = [];
  audio.encounter = { play(key) { sounds.push(key); return {}; } };
  assert.equal(world.footSurface(2.42,1),'rail');
  assert.equal(world.footSurface(0,2),'water');
  assert.equal(world.footSurface(0,5),'stone');
  audio._footstep(false,()=>world.footSurface(2.42,1));
  audio._footstep(true,()=>world.footSurface(0,2));
  assert.deepEqual(sounds,['step-rail','gear','step-water-return']);
});

test('slow ambience controls do not follow display refresh or throttle footstep timing', () => {
  const audio = new AudioEngine();
  let writes = 0, steps = 0;
  const param = { setTargetAtTime() { writes++; } };
  audio.context = { currentTime: 0, state: 'running' };
  audio.buffers = {};
  audio.air = { gain: { gain: param } };
  audio.wind = { filter: { frequency: param } };
  audio.drones = [{ gain: { gain: param }, volume: .02 }];
  audio._footstep = () => { steps++; };
  for (let frame = 0; frame < 144; frame++) {
    audio.context.currentTime = frame / 144;
    audio.update(1 / 144, { threat: frame / 144, moving: true });
  }
  assert.ok(writes > 0 && writes <= 30 * 3);
  assert.equal(steps, 2);
});

test('resuming during in-flight suspension restarts the audio context', async () => {
  const audio = new AudioEngine();
  let startSuspend, finishSuspend, resumed;
  const started = new Promise(resolve => { startSuspend = resolve; });
  const playbackResumed = new Promise(resolve => { resumed = resolve; });
  const param = { cancelScheduledValues() {}, setTargetAtTime() {} };
  const context = {
    state: 'running', currentTime: 1,
    suspend() {
      startSuspend();
      return new Promise(resolve => {
        finishSuspend = () => { this.state = 'suspended'; resolve(); };
      });
    },
    async resume() { this.state = 'running'; resumed(); },
  };
  audio.context = context;
  audio.gameGate = { gain: param };
  audio.setPaused(true);
  await started;
  audio.setPaused(false);
  assert.equal(context.state, 'running');
  finishSuspend();
  await playbackResumed;
  assert.equal(context.state, 'running');
});

test('pursuit gives steps to moving threats and never accumulates travel on a stationary attacker', () => {
  const sounds=[], audio=Object.assign(Object.create(EncounterAudio.prototype),{play(key){sounds.push(key);}});
  const enemy={id:4,type:'runner',x:0,z:0};
  for(const x of [0,0,.7,1.4]) {enemy.x=x;audio.updatePursuit(enemy,6);}
  enemy.attackPose=.3;audio.updatePursuit(enemy,1);
  enemy.attackPose=0;audio.updatePursuit(enemy,1);
  assert.deepEqual(sounds,['runner']);
});

test('room loops follow the listener, switch with power, resume at phase and stop on pause', () => {
  const starts=[],levels=[],stops=[];
  function node(){return {connect(to){return to;},disconnect(){}};}
  const ctx={currentTime:1,createGain(){return {...node(),gain:{setTargetAtTime(v){levels.push(v);}}};},
    createStereoPanner(){return {...node(),pan:{setTargetAtTime(){}}};},
    createBufferSource(){return {...node(),start(_,offset){starts.push(offset);},stop(){stops.push(true);}};}};
  const beds=new BunkerAmbience(ctx,{},new Map(roomBeds.map(b=>[b.key,{duration:10}])));
  beds.update({x:7,z:-14,yaw:0},false,12);
  assert.deepEqual([...beds.voices.keys()],['bunker-air','furnace-draft']);
  beds.update({x:-14,z:-16,yaw:1},true,13);
  assert.deepEqual(starts,[2,2,3]);assert.ok(levels.includes(0));assert.ok(levels.includes(.34));
  beds.stop();assert.equal(beds.voices.size,0);assert.equal(stops.length,3);
  beds.update({x:-14,z:-16,yaw:1},true,13);assert.deepEqual(starts.slice(-2),[3,3]);
});

test('surface and debris audio select distinct material cues with bounded burst layering',()=>{
  const heard=[],audio={play(...args){heard.push(args);}};
  playProductionEvent(audio,{type:'shoot',weapon:'shotgun',traces:[
    {impact:'world',material:'steel',end:{x:1,z:0}},
    {impact:'world',material:'steel',end:{x:2,z:0}},
    {impact:'world',material:'wood',end:{x:3,z:0}},
    {impact:'world',material:'water',end:{x:4,z:0}}
  ]});
  assert.deepEqual(heard.map(x=>x[0]),['report-shotgun','impact-steel','impact-wood']);
  heard.length=0;
  playProductionEvent(audio,{type:'fragmentcontact',material:'water',speed:3,mass:.4,x:0,z:0});
  assert.equal(heard[0][0],'step-water');assert.ok(heard[0][1]<.3);
});
