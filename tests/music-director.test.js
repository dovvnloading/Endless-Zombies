import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveScore, ScoreState, ScoreTransport, measureMusicPressure } from '../src/music-director.js';

const player={x:0,z:0,health:100};
const enemy=(x,type='shambler',extra={})=>({x,z:0,type,...extra});
const advance=(state,seconds,enemies=[],wave=true,p=player,step=.05)=>{
  for(let i=0;i<Math.round(seconds/step);i++)state.update(step,p,enemies,wave);
  return state.stage;
};

test('opening, empty waves, isolated distant enemies and intermission leave musical space',()=>{
  const s=new ScoreState();
  assert.equal(advance(s,5,[]),0);
  assert.equal(advance(s,10,[enemy(16)]),0);
  assert.equal(advance(s,2,[enemy(10)]),1);
  assert.equal(advance(s,3,[enemy(2)]),2);
  assert.equal(advance(s,.05,[enemy(2)],false),0);
  assert.equal(s.damage,0);
});
test('weighted local pressure escalates for crowds and special enemies, not round number',()=>{
  const s=new ScoreState();
  assert.ok(measureMusicPressure(player,[enemy(5,'mutant')])>measureMusicPressure(player,[enemy(5)]));
  assert.equal(advance(s,3,[enemy(2)]),2);
  assert.equal(advance(s,2,Array.from({length:6},()=>enemy(3))),3);
  assert.equal(advance(s,1,[]),3);
  assert.equal(advance(s,7,[]),0);
});
test('dead, listening, arriving and distant enemies do not drive the score',()=>{
  const s=new ScoreState();
  s.event({type:'damage'});s.event({type:'hit'});
  const enemies=[enemy(1,'mutant',{dead:true}),enemy(1,'k9',{listening:true}),
    enemy(1,'brute',{arrival:.5}),enemy(35)];
  assert.equal(measureMusicPressure({...player,health:5},enemies,s),0);
  assert.equal(advance(s,10,enemies),0);
});
test('actual player damage accelerates entry; shots and low health alone cannot start music',()=>{
  const s=new ScoreState();
  s.event({type:'shoot'});assert.equal(advance(s,4,[],true,{...player,health:5}),0);
  s.event({type:'damage'});assert.ok(advance(s,.4,[enemy(3)],true,{...player,health:20})>=2);
  s.event({type:'roundclear'});assert.equal(s.stage,0);assert.equal(s.damage,0);
});
test('hysteresis and dwell suppress boundary chatter at different refresh rates',()=>{
  for(const step of [1/30,1/144]){
    const s=new ScoreState();
    assert.equal(advance(s,3,[enemy(2)],true,player,step),2);
    for(let i=0;i<20;i++){
      assert.equal(advance(s,.4,[enemy(6)],true,player,step),2);
      assert.equal(advance(s,.4,[enemy(7)],true,player,step),2);
    }
    assert.equal(advance(s,8,[],true,player,step),0);
  }
});

function harness({deferred=false}={}){
  const param=()=>({value:0,writes:[],cancelScheduledValues(){},
    setValueAtTime(value){this.value=value;this.writes.push(value);},
    setTargetAtTime(value){this.value=value;this.writes.push(value);}});
  const node=()=>({gain:param(),frequency:param(),Q:param(),connect(n){return n;},disconnect(){this.disconnected=true;}});
  const context={currentTime:0,createGain:node,createBiquadFilter:node,createMediaElementSource:node};
  const media={paused:true,currentTime:0,plays:0,pauses:0,play(){
    this.paused=false;this.plays++;
    return deferred?new Promise(resolve=>{this.finish=resolve;}):Promise.resolve();
  },pause(){this.paused=true;this.pauses++;}};
  const transport=new ScoreTransport(context,node(),'test.mp3',media);
  return {context,media,transport,node};
}
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
test('the opening primes without silently advancing the score; one shared cursor survives intensity changes',async()=>{
  const {context,media,transport:t}=harness();
  t.start();t.resume();
  media.currentTime=.4;await flush();
  assert.equal(media.paused,true);assert.equal(media.currentTime,0);
  t.setStage(1);await flush();assert.equal(media.paused,false);
  media.currentTime=21;t.setStage(2);t.setStage(3);await flush();
  assert.equal(media.plays,2);assert.equal(media.currentTime,21);
  t.setStage(0,true);assert.equal(media.paused,false);
  context.currentTime=2;t.update();assert.equal(media.paused,true);
  assert.equal(t.envelope.gain.value,0);
  t.setStage(2);await flush();assert.equal(media.currentTime,21);
  assert.equal(media.paused,false);
});
test('pause and zero music volume freeze the cursor; retry and death reset it',async()=>{
  const {media,transport:t}=harness();
  t.start();t.resume();await flush();t.setStage(2);await flush();
  media.currentTime=42;t.pause();assert.equal(media.paused,true);
  t.resume();await flush();assert.equal(media.currentTime,42);
  t.setVolume(0);assert.equal(media.paused,true);assert.equal(t.envelope.gain.value,0);
  t.update();assert.equal(media.paused,true);
  t.setVolume(.8);await flush();assert.equal(media.paused,false);
  assert.equal(media.currentTime,42);
  t.stop();assert.equal(media.currentTime,0);assert.equal(media.paused,true);
  t.start();t.resume();await flush();assert.equal(media.currentTime,0);
});
test('late play resolution cannot revive a stopped run or rewind a newer run',async()=>{
  const {media,transport:t}=harness({deferred:true});
  t.start();t.resume();t.setStage(2);t.stop();
  media.finish();await flush();assert.equal(media.paused,true);
  assert.equal(media.currentTime,0);
  t.start();t.resume();t.setStage(2);
  media.currentTime=3;media.finish();await flush();
  assert.equal(media.paused,false);assert.equal(media.currentTime,3);
});
test('a rejected media start is nonfatal and retries are bounded while a cue is active',async()=>{
  const {context,media,transport:t}=harness();
  media.play=function(){this.plays++;return Promise.reject(new Error('blocked'));};
  t.start();t.resume();await flush();t.setStage(2);await flush();
  const attempts=media.plays;
  for(let i=0;i<100;i++)t.update();
  assert.equal(media.plays,attempts);
  context.currentTime=3;t.update();await flush();assert.equal(media.plays,attempts+1);
  t.stop();context.currentTime=10;t.update();assert.equal(media.plays,attempts+1);
});
test('wave clear and game over override pressure and preserve the existing stinger space',async()=>{
  const {context,media,node}=harness();
  const score=new AdaptiveScore(context,node(),'test.mp3',media);
  score.start();score.resume();await flush();
  for(let i=0;i<70;i++)score.update(.05,player,[enemy(2)],true);
  await flush();assert.equal(score.state.stage,2);
  score.event({type:'roundclear'});assert.equal(score.transport.stage,0);
  context.currentTime=2;score.update(.05,player,[],false);assert.equal(media.paused,true);
  score.event({type:'gameover'});assert.equal(score.transport.running,false);assert.equal(media.currentTime,0);
});
