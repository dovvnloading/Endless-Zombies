import test from 'node:test';
import assert from 'node:assert/strict';
import { CueSheet, SCORE_CUES, ScriptedScore } from '../src/music-director.js';

test('authored clock entrances are independent of frame rate',()=>{
  for(const step of [1/30,1/60,1/144]){
    const sheet=new CueSheet(),heard=[];
    for(let time=0;time<=500;time+=step){const cue=sheet.takeDue(time);if(cue)heard.push(cue.at);}
    assert.deepEqual(heard,[12,252,492]);
  }
});
test('milestone entrance occurs three seconds after the round alert, once',()=>{
  const sheet=new CueSheet();
  sheet.wave(4,40);assert.equal(sheet.takeDue(43),null);
  sheet.wave(5,50);assert.equal(sheet.takeDue(52.99),null);
  assert.deepEqual(sheet.takeDue(53),{id:'round-5',at:53});
  sheet.wave(5,54);assert.equal(sheet.takeDue(57),null);
  sheet.wave(10,80);sheet.wave(11,81);assert.equal(sheet.takeDue(83),null);
});
test('late and coincident cues are consumed without backfill',()=>{
  const sheet=new CueSheet();
  assert.equal(sheet.takeDue(20),null);assert.equal(sheet.takeDue(400),null);
  assert.equal(sheet.takeDue(492).at,492);
  sheet.reset();sheet.wave(5,249);
  assert.equal(sheet.takeDue(252).id,'timed-252');assert.equal(sheet.takeDue(252),null);
});
function harness({deferred=false}={}){
  const param=()=>({value:0,cancelScheduledValues(){},setValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}});
  const node=()=>({gain:param(),frequency:param(),Q:param(),connect(n){return n;},disconnect(){}});
  const context={currentTime:0,createGain:node,createBiquadFilter:node,createMediaElementSource:node},requests=[];
  const media={paused:true,currentTime:0,ended:false,plays:0,
    play(){this.paused=false;this.plays++;this.ended=false;
      return deferred?new Promise(resolve=>requests.push(resolve)):Promise.resolve();},pause(){this.paused=true;}};
  const score=new ScriptedScore(context,node(),'test.mp3',media);
  return {media,score,t:score.transport,requests};
}
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
async function open(h){h.score.start();h.score.resume();await flush();h.score.update(12);await flush();}
test('one-shot music starts at the beginning and plays across rounds without interruption',async()=>{
  const {score,media,t}=harness();score.start();score.resume();
  media.currentTime=.4;await flush();assert.equal(media.paused,true);assert.equal(media.currentTime,0);
  score.update(11.99);assert.equal(media.paused,true);score.update(12);await flush();
  assert.equal(media.paused,false);assert.equal(media.loop,false);assert.equal(t.envelope.gain.value,SCORE_CUES.level);
  media.currentTime=21;
  for(let round=2;round<=6;round++){score.wave(round,round*10+20);score.update(round*10+23);}
  assert.equal(media.currentTime,21);assert.equal(media.plays,2);assert.equal(t.envelope.gain.value,SCORE_CUES.level);
});
test('natural ending, silence budget and skipped slots never interrupt a composition',async()=>{
  const h=harness(),{score,media,t}=h;await open(h);
  score.wave(5,30);score.update(33);assert.equal(t.cue.id,'opening');
  media.ended=true;media.paused=true;score.update(91);assert.equal(t.cue,null);
  score.wave(10,100);score.update(103);assert.equal(media.paused,true);
  score.wave(15,149);score.update(152);await flush();assert.equal(t.cue.id,'round-15');assert.equal(media.currentTime,0);
  score.update(252);assert.equal(t.cue.id,'round-15');
  media.ended=true;media.paused=true;score.update(253);
  score.update(314);assert.equal(media.paused,true);
  score.update(492);await flush();assert.equal(t.cue.id,'timed-492');
});
test('pause preserves active clock and cursor; retry resets the authored timeline',async()=>{
  const h=harness(),{score,media,t}=h;await open(h);
  score.update(32);media.currentTime=20;score.pause();
  score.update(400);assert.equal(t.elapsed,32);assert.equal(media.paused,true);
  score.resume();await flush();assert.equal(media.currentTime,20);
  score.stop();assert.equal(media.paused,true);assert.equal(media.currentTime,0);
  score.start();score.resume();await flush();score.update(11);assert.equal(media.paused,true);
  score.update(12);await flush();assert.equal(t.cue.id,'opening');
});
test('zero volume consumes a cue without delayed playback on unmute',async()=>{
  const {score,media,t}=harness();score.setVolume(0);score.start();score.resume();score.update(12);
  assert.equal(media.plays,0);score.setVolume(1);score.update(13);assert.equal(media.plays,0);
  score.update(252);await flush();assert.equal(t.cue.id,'timed-252');
  score.setVolume(0);assert.equal(media.paused,true);assert.equal(t.cue,null);
  score.setVolume(.8);score.update(254);assert.equal(media.paused,true);
});
test('blocked media retries only within the authored start window',async()=>{
  const {score,media,t}=harness();media.play=function(){this.plays++;return Promise.reject(new Error('blocked'));};
  score.start();score.resume();await flush();score.update(12);await flush();const attempts=media.plays;
  for(let i=0;i<10;i++)score.update(12+i*.01);
  assert.equal(media.plays,attempts);score.update(13);await flush();assert.equal(media.plays,attempts+1);
  score.update(16);assert.equal(t.cue,null);score.update(60);assert.equal(media.plays,attempts+1);
});
test('late media promises cannot revive a stopped cue or alter a newer cue',async()=>{
  const {score,media,t,requests}=harness({deferred:true});
  score.start();score.resume();score.update(12);assert.equal(requests.length,2);
  score.stop();requests[0]();requests[1]();await flush();
  assert.equal(t.cue,null);assert.equal(t.envelope.gain.value,0);assert.equal(media.paused,true);
  score.start();score.resume();score.update(12);requests[2]();requests[3]();await flush();
  assert.equal(t.playing,true);assert.equal(t.envelope.gain.value,SCORE_CUES.level);
});
