// Dead Signal: gameplay-driven score policy and a single streaming music transport.

// No render-frame clock controls the playhead; no new music voices per enemy.

const clamp = (x,min=0,max=1)=>Math.max(min,Math.min(max,x));

export const stageNames = Object.freeze(["silence","tension","combat","siege"]);

const profiles = Object.freeze([
  {
    "level": 0,
    "cutoff": 1050,
    "attack": 0.45
  },
  {
    "level": 0.115,
    "cutoff": 1550,
    "attack": 0.55
  },
  {
    "level": 0.235,
    "cutoff": 5800,
    "attack": 0.3
  },
  {
    "level": 0.34,
    "cutoff": 16000,
    "attack": 0.38
  }
]);

const enter = [0,0.235,0.58,0.86], exitThreshold = [0,0.15,0.43,0.73], riseDelay = [0,0.9,0.6,1.25], minHold = [0,2.5,4,5];

export function measureMusicPressure(player,enemies,activity={}) {
  let strongest=0, mass=0, contacts=0;
  for(const enemy of enemies){
    if(enemy.dead || enemy.listening || enemy.arrival>0) continue;
    const d=Math.hypot(enemy.x-player.x,enemy.z-player.z);
    if(!Number.isFinite(d) || d>=18) continue;
    const proximity=clamp((18-d)/16);
    const weight=enemy.type==='brute'||enemy.type==='mutant'?1.28:enemy.type==='k9'||enemy.type==='runner'?1.12:1;
    const pressure=proximity*weight;
    strongest=Math.max(strongest,pressure);
    mass+=pressure;
    contacts++;
  }
  // Low health and recent fighting amplify a present danger, never create one
  // out of thin air. Shooting walls, corpses and distant enemies cannot pin the score on.
  if(!contacts) return 0;
  const health=Number.isFinite(player.health)?player.health:100;
  const vulnerability=clamp((50-health)/50)*.16*clamp(strongest);
  return clamp(.65*strongest + Math.min(.42,.14*(mass-strongest)) + vulnerability +
    .26*clamp(activity.damage||0) + .11*clamp(activity.hit||0));
}

export class ScoreState {
  constructor(){this.reset();}
  reset(){
    this.stage=0;this.pressure=0;this.inWave=false;this.waveAge=0;
    this.stageAge=0;this.pendingStage=0;this.pendingAge=0;
    this.damage=0;this.hit=0;
  }
  event(event){
    if(event.type==='wave'||event.type==='roundclear'||event.type==='gameover') this.reset();
    else if(event.type==='damage') this.damage=1;
    else if(event.type==='hit') this.hit=1;
  }
  update(dt,player,enemies,wave){
    if(!wave){this.reset();return this.stage;}
    dt=clamp(Number(dt)||0,0,.25);
    this.inWave=true;
    this.waveAge+=dt;
    this.stageAge+=dt;
    this.pressure=measureMusicPressure(player,enemies,this);
    this.damage=Math.max(0,this.damage-dt/4.5);
    this.hit=Math.max(0,this.hit-dt/2.5);
    let next=0;
    // Separate entry/exit thresholds and dwell times avoid flapping when the
    // player kites a crowd across a distance boundary.
    for(let level=1;level<stageNames.length;level++){
      if(this.pressure >= (level<=this.stage?exitThreshold[level]:enter[level])) next=level;
    }
    // Let the klaxon establish the wave before the score joins. An actual
    // close emergency can bypass the lead-in.
    if(this.waveAge<1.25&&this.pressure<.70&&this.damage===0) next=0;
    if(next===this.stage){this.pendingStage=next;this.pendingAge=0;return this.stage;}
    if(next!==this.pendingStage){this.pendingStage=next;this.pendingAge=0;}
    this.pendingAge+=dt;
    const rising=next>this.stage;
    const required=rising?(this.damage>.65&&next>=2?.16:riseDelay[next]):(next===0?2.5:3.2);
    if(this.pendingAge+1e-8>=required&&(rising||this.stageAge>=minHold[this.stage])){
      this.stage=next;this.stageAge=0;this.pendingAge=0;
    }
    return this.stage;
  }
}

function target(param,value,now,time){
  param.cancelScheduledValues(now);
  param.setTargetAtTime(value,now,time);
}

export class ScoreTransport {
  constructor(context,output,url,media=new Audio(url)){
    this.context=context;this.media=media;this.volume=1;this.stage=0;
    this.running=false;this.paused=true;this.epoch=0;this.fadeUntil=null;this.retryAt=0;
    media.preload='none';media.loop=true;
    this.source=context.createMediaElementSource(media);
    // One shared playhead and one music-only signal path. Preserve the original
    // recording, but reserve the low end and warning/dialogue frequency range.
    this.highpass=context.createBiquadFilter();this.highpass.type='highpass';
    this.highpass.frequency.value=75;this.highpass.Q.value=.707;
    this.lowpass=context.createBiquadFilter();this.lowpass.type='lowpass';
    this.lowpass.frequency.value=profiles[1].cutoff;this.lowpass.Q.value=.707;
    this.presence=context.createBiquadFilter();this.presence.type='peaking';
    this.presence.frequency.value=2100;this.presence.Q.value=.85;this.presence.gain.value=-3;
    this.envelope=context.createGain();this.envelope.gain.value=0;
    this.userGain=context.createGain();this.userGain.gain.value=1;
    this.source.connect(this.highpass).connect(this.lowpass).connect(this.presence)
      .connect(this.envelope).connect(this.userGain).connect(output);
  }
  zero(){
    const now=this.context.currentTime;
    this.envelope.gain.cancelScheduledValues(now);
    this.envelope.gain.setValueAtTime(0,now);
  }
  seek(time){
    try{this.media.currentTime=time;}catch{/* Media may not have metadata yet. */}
  }
  start(){
    this.stop();
    this.running=true;
  }
  resume(){
    if(!this.running||this.disposed||!this.paused)return;
    this.paused=false;
    if(this.stage>0&&this.volume>0)this.applyStage(0);
    // Prime the element on the user's Start/Resume gesture. If there is no
    // cue to play, pause and restore the cursor as soon as play resolves.
    else if(this.volume>0)this.requestPlayback(true,true);
  }
  pause(){
    this.paused=true;this.fadeUntil=null;
    this.media.pause();this.zero();
  }
  stop(){
    this.running=false;this.stage=0;this.epoch++;
    this.pause();this.seek(0);this.retryAt=0;
  }
  setVolume(value){
    const next=clamp(Number.isFinite(Number(value))?Number(value):1);
    if(next===this.volume)return;
    const previous=this.volume;
    this.volume=next;
    target(this.userGain.gain,next,this.context.currentTime,.045);
    if(next===0){this.fadeUntil=null;this.media.pause();this.zero();}
    else if(previous===0&&this.running&&!this.paused&&this.stage>0)this.applyStage(0);
  }
  wantsPlayback(){
    return !this.disposed&&this.running&&!this.paused&&this.volume>0&&
      (this.stage>0||(this.fadeUntil!==null&&this.context.currentTime<this.fadeUntil));
  }
  requestPlayback(prime=false,force=false){
    const now=this.context.currentTime;
    if(this.disposed||!this.running||this.paused||this.volume===0||this.pending||
       !this.media.paused||this.media.error||(!force&&now<this.retryAt)||
       (!prime&&!this.wantsPlayback()))return;
    const cursor=this.media.currentTime, epoch=this.epoch;
    this.retryAt=now+2;
    let request;
    try{request=this.media.play();}catch{return;}
    // A late resolution after Pause/Retry/Menu must not resurrect an old cue.
    // If another run currently wants sound, do not let the stale request stop it.
    this.pending=Promise.resolve(request).then(()=>{
      if(!this.wantsPlayback()){
        this.media.pause();
        if(prime&&epoch===this.epoch&&!this.disposed)this.seek(cursor);
      }
    }).catch(()=>{/* Autoplay/stream errors are nonfatal; an active cue retries. */})
      .finally(()=>{this.pending=null;});
  }
  setStage(stage,roundClear=false){
    if(stage===this.stage)return;
    const previous=this.stage;
    this.stage=stage;
    if(this.running&&!this.paused&&this.volume>0)this.applyStage(previous,roundClear);
  }
  applyStage(previous,roundClear=false){
    const now=this.context.currentTime, profile=profiles[this.stage];
    if(this.stage===0){
      // Finish the musical tail before freezing the cursor. Never keep a
      // completely inaudible full-length track running through the break.
      if(this.media.paused){this.fadeUntil=null;this.zero();return;}
      const tail=roundClear?.24:.42;
      target(this.envelope.gain,0,now,tail);
      this.fadeUntil=now+tail*6;
      return;
    }
    this.fadeUntil=null;
    target(this.lowpass.frequency,profile.cutoff,now,this.stage>previous?.32:.65);
    target(this.envelope.gain,profile.level,now,this.stage>previous?profile.attack:.70);
    this.requestPlayback(false,true);
  }
  update(){
    if(!this.running||this.paused||this.disposed)return;
    if(this.fadeUntil!==null&&this.context.currentTime>=this.fadeUntil){
      this.fadeUntil=null;this.media.pause();this.zero();
    }
    if(this.stage>0&&this.volume>0)this.requestPlayback();
  }
  dispose(){
    this.stop();this.disposed=true;
    for(const node of [this.source,this.highpass,this.lowpass,this.presence,this.envelope,this.userGain])node.disconnect();
    this.media.removeAttribute?.('src');this.media.load?.();
  }
}

export class AdaptiveScore {
  constructor(context,output,url,media){
    this.state=new ScoreState();
    this.transport=new ScoreTransport(context,output,url,media);
  }
  start(){this.state.reset();this.transport.start();}
  resume(){this.transport.resume();}
  pause(){this.transport.pause();}
  stop(){this.state.reset();this.transport.stop();}
  dispose(){this.state.reset();this.transport.dispose();}
  setVolume(value){this.transport.setVolume(value);}
  event(event){
    this.state.event(event);
    if(event.type==='roundclear'||event.type==='wave')this.transport.setStage(0,event.type==='roundclear');
    else if(event.type==='gameover')this.stop();
  }
  update(dt,player,enemies,wave){
    const stage=this.state.update(dt,player,enemies,wave);
    this.transport.setStage(stage,!wave);
    this.transport.update();
  }
}

