// Authored cue sheet. Inputs: active run time and explicit round starts only.
export const SCORE_CUES = Object.freeze({
  opening: 12, repeatEvery: 240, milestoneEvery: 5, milestoneDelay: 3,
  minimumSilence: 60, entryWindow: 3, level: .28,
});

export class CueSheet {
  constructor(){this.reset();}
  reset(){this.nextTimed=SCORE_CUES.opening;this.milestone=null;this.lastRound=0;}
  wave(round,elapsed){
    if(!Number.isInteger(round)||round<=this.lastRound||!Number.isFinite(elapsed))return;
    this.lastRound=round;
    this.milestone=round%SCORE_CUES.milestoneEvery===0
      ? {id:'round-'+round,at:elapsed+SCORE_CUES.milestoneDelay}:null;
  }
  takeDue(elapsed){
    let timed=null,milestone=null;
    if(elapsed+1e-7>=this.nextTimed){
      const at=this.nextTimed+Math.max(0,Math.floor((elapsed-this.nextTimed+1e-7)/SCORE_CUES.repeatEvery))*SCORE_CUES.repeatEvery;
      this.nextTimed=at+SCORE_CUES.repeatEvery;
      if(elapsed-at<=SCORE_CUES.entryWindow)timed={id:at===SCORE_CUES.opening?'opening':'timed-'+at,at};
    }
    if(this.milestone&&elapsed+1e-7>=this.milestone.at){
      if(elapsed-this.milestone.at<=SCORE_CUES.entryWindow)milestone=this.milestone;
      this.milestone=null;
    }
    // Consume coincident or missed cues; never queue late entrances.
    return timed??milestone;
  }
}

function target(param,value,now,time){
  param.cancelScheduledValues(now);
  param.setTargetAtTime(value,now,time);
}

export class ScoreTransport {
  constructor(context,output,url,media=new Audio(url)){
    this.context=context;this.media=media;this.volume=1;
    this.running=false;this.paused=true;this.disposed=false;
    this.cue=null;this.pending=null;this.elapsed=0;this.lastEnd=-Infinity;
    this.playing=false;this.hasStarted=false;this.primed=false;
    media.preload='none';media.loop=false;
    this.source=context.createMediaElementSource(media);
    this.highpass=context.createBiquadFilter();this.highpass.type='highpass';
    this.highpass.frequency.value=75;this.highpass.Q.value=.707;
    this.presence=context.createBiquadFilter();this.presence.type='peaking';
    this.presence.frequency.value=2100;this.presence.Q.value=.85;this.presence.gain.value=-3;
    this.envelope=context.createGain();this.envelope.gain.value=0;
    this.userGain=context.createGain();this.userGain.gain.value=1;
    this.source.connect(this.highpass).connect(this.presence).connect(this.envelope).connect(this.userGain).connect(output);
  }
  zero(){
    const now=this.context.currentTime;
    this.envelope.gain.cancelScheduledValues(now);
    this.envelope.gain.setValueAtTime(0,now);
  }
  seekStart(){try{this.media.currentTime=0;}catch{/* Metadata may not be ready. */}}
  silence(){
    // Invalidate pending media promises before pausing.
    this.pending=null;this.playing=false;this.media.pause();this.zero();
  }
  start(){
    this.stop();
    if(this.disposed)return;
    this.running=true;
    if(this.volume>0)this.media.preload='auto';
  }
  resume(){
    if(!this.running||!this.paused||this.disposed)return;
    this.paused=false;
    if(this.cue&&this.volume>0){
      if(this.hasStarted)this.deadline=this.elapsed+SCORE_CUES.entryWindow;
      this.requestPlayback();
    }else if(!this.primed&&this.volume>0){
      // One brief, inaudible activation attempt, immediately paused and rewound.
      // Never advance the recording through the opening or between cues.
      this.requestPlayback(true);
    }
  }
  pause(){this.paused=true;this.silence();}
  stop(){
    this.running=false;this.cue=null;this.hasStarted=false;
    this.pause();this.seekStart();
    this.elapsed=0;this.lastEnd=-Infinity;this.primed=false;
  }
  setVolume(value){
    const next=Math.max(0,Math.min(1,Number.isFinite(Number(value))?Number(value):1));
    if(next===this.volume)return;
    this.volume=next;
    target(this.userGain.gain,next,this.context.currentTime,.045);
    if(next===0)this.finish();
    else if(this.running)this.media.preload='auto';
  }
  finish(){
    if(this.hasStarted)this.lastEnd=this.elapsed;
    this.cue=null;this.hasStarted=false;
    this.silence();this.seekStart();
  }
  wantsPlayback(){return this.running&&!this.paused&&!this.disposed&&this.volume>0&&!!this.cue;}
  requestPlayback(prime=false){
    if(this.pending||!this.running||this.paused||this.disposed||this.volume===0||
       (!prime&&!this.cue)||this.media.error)return;
    const token={};
    this.pending=token;this.retryAt=this.elapsed+.75;
    let request;
    try{request=this.media.play();}catch{this.pending=null;return;}
    Promise.resolve(request).then(()=>{
      if(this.pending!==token){
        if(!this.pending&&!this.wantsPlayback())this.silence();
        return;
      }
      this.pending=null;this.primed=true;
      if(prime){this.silence();this.seekStart();}
      else if(this.wantsPlayback()&&this.elapsed<=this.deadline){
        this.playing=true;this.hasStarted=true;
        target(this.envelope.gain,SCORE_CUES.level,this.context.currentTime,.12);
      }else this.finish();
    }).catch(()=>{if(this.pending===token)this.pending=null;});
  }
  begin(cue){
    if(!this.running||this.paused||this.disposed||this.volume===0||this.cue||
       this.elapsed-this.lastEnd<SCORE_CUES.minimumSilence||
       this.elapsed-cue.at>SCORE_CUES.entryWindow)return false;
    this.silence();this.seekStart();
    this.cue=cue;this.hasStarted=false;this.deadline=cue.at+SCORE_CUES.entryWindow;
    this.requestPlayback();return true;
  }
  update(elapsed){
    if(!this.running||this.paused||this.disposed||!Number.isFinite(elapsed))return;
    this.elapsed=Math.max(this.elapsed,elapsed);
    if(!this.cue)return;
    if(this.media.error||(this.hasStarted&&this.media.ended)){this.finish();return;}
    if(this.playing){
      if(this.media.paused)this.finish();
      return;
    }
    // Retry only inside the authored entry/resume window.
    if(this.elapsed>this.deadline){this.finish();return;}
    if(!this.pending&&this.elapsed>=this.retryAt)this.requestPlayback();
  }
  dispose(){
    this.stop();this.disposed=true;
    for(const node of [this.source,this.highpass,this.presence,this.envelope,this.userGain])node.disconnect();
    this.media.removeAttribute?.('src');this.media.load?.();
  }
}

export class ScriptedScore {
  constructor(context,output,url,media){
    this.sheet=new CueSheet();
    this.transport=new ScoreTransport(context,output,url,media);
  }
  start(){this.sheet.reset();this.transport.start();}
  resume(){this.transport.resume();}
  pause(){this.transport.pause();}
  stop(){this.sheet.reset();this.transport.stop();}
  dispose(){this.sheet.reset();this.transport.dispose();}
  setVolume(value){this.transport.setVolume(value);}
  wave(round,elapsed){if(this.transport.running)this.sheet.wave(round,elapsed);}
  update(elapsed){
    if(!this.transport.running||this.transport.paused||!Number.isFinite(elapsed))return;
    this.transport.update(elapsed);
    const cue=this.sheet.takeDue(this.transport.elapsed);
    if(cue)this.transport.begin(cue);
  }
}
