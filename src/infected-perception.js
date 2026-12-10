/* ENDLESS / DEAD SIGNAL — bounded infected perception and search, AGPL-3.0. */
// Gameplay observations are independent of the audio mixer. The director
// still drives wave completion; this is bounded local awareness, not stealth.
export const SIGHT_RANGE=Object.freeze({shambler:12,runner:14,brute:14,crawler:10,k9:16,mutant:14});
export const VISUAL_MEMORY=4.2;
export const SOUND_MEMORY=3.6;
export const SOUND_LIFETIME=.8;
export const MAX_NOISES=8;
export const SEARCH_TIME=1.25;
export const MAX_SEARCH_CHECKS=12;
export const MEMORY_ROUTE_INTERVAL=.32;
export const MAX_MEMORY_FIELDS=4;
export const NOISE_RANGE=Object.freeze({aim:3,walk:5.5,sprint:9.5,pistol:15,smg:18,shotgun:22,blast:24});
const ARRIVE=1.25,PROBE_REACH=.45,PROBE_RADIUS=1.8,MAX_PROBES=2,MAX_PROBE_TRIES=8;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const finitePoint=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const hearingScale=e=>e.type==='k9'?1.2:e.type==='crawler'?.8:1;

export class InfectedPerception {
  constructor(){
    this.time=0;this.serial=0;this.noises=[];this.contacts=new Map();
    this.stepDistance=0;this.stepGap=0;
    this.routes=new Map();this.routeClock=0;
    this.searchChecks=0;this.hearingChecks=0;this.sightChecks=0;
    this.fieldBuilds=0;this.fieldHits=0;this.totalBuilds=0;
  }
  visionRange(enemy){return SIGHT_RANGE[enemy.type]??12;}
  tick(dt,enemies){
    if(!(dt>0))return;
    this.time+=dt;this.routeClock=Math.max(0,this.routeClock-dt);
    this.noises=this.noises.filter(n=>n.until>this.time);
    const living=new Set(enemies.filter(e=>!e.dead));
    for(const e of this.contacts.keys())if(!living.has(e))this.contacts.delete(e);
    this.searchChecks=this.hearingChecks=this.sightChecks=this.fieldBuilds=this.fieldHits=0;
  }
  sound(point,range,kind){
    if(!finitePoint(point)||!Number.isFinite(range)||range<=0)return;
    this.noises.push({id:++this.serial,x:point.x,z:point.z,range,kind,until:this.time+SOUND_LIFETIME});
    if(this.noises.length>MAX_NOISES)this.noises.shift();
  }
  movement(point,dx,dz,dt,style){
    this.stepGap=Math.max(0,this.stepGap-dt);
    const travelled=Math.hypot(dx,dz);
    if(!Number.isFinite(travelled)||travelled<.0001){this.stepDistance=0;return;}
    this.stepDistance+=travelled;
    if(this.stepDistance<.72||this.stepGap>0)return;
    this.stepDistance=0;this.stepGap=.16;
    this.sound(point,NOISE_RANGE[style]??NOISE_RANGE.walk,'step');
  }
  _contact(enemy){
    let state=this.contacts.get(enemy);
    if(!state){
      state={mode:'approach',point:null,source:null,until:0,lastNoise:0,
        searchUntil:0,probe:null,probes:0,tries:0,hadMemory:false};
      this.contacts.set(enemy,state);
    }
    return state;
  }
  _remember(state,point,source,lifetime){
    if(state.point){state.point.x=point.x;state.point.z=point.z;}
    else state.point={x:point.x,z:point.z};
    state.source=source;state.until=this.time+lifetime;state.hadMemory=true;
    state.searchUntil=0;state.probe=null;state.probes=state.tries=0;
  }
  sight(enemy,player){
    const state=this._contact(enemy);
    this._remember(state,player,'sight',VISUAL_MEMORY);
    state.lastNoise=this.serial;state.mode='track';
    return state;
  }
  skip(enemy,mode){
    // Frozen/arriving/committed bodies acquire no hidden new observations.
    // Memory ages with the wave clock; sounds during the hold are consumed.
    const state=this._contact(enemy);
    state.lastNoise=this.serial;state.mode=mode;
  }
  _hear(enemy,state,lineOpen){
    let close=null,far=null,closeScore=-Infinity,farScore=-Infinity;
    for(const n of this.noises){
      if(n.id<=state.lastNoise||n.until<=this.time)continue;
      const r=n.range*hearingScale(enemy),d=distance(enemy,n);
      if(d>r)continue;
      const score=r-d;
      // A conservative through-wall attenuation; one conditional line
      // check at most. Preserve the best guaranteed cue if that fails.
      if(d<=r*.42){
        if(score>=closeScore){close=n;closeScore=score;}
      }else if(score>=farScore){far=n;farScore=score;}
    }
    state.lastNoise=this.serial;
    if(far&&farScore>closeScore){
      this.hearingChecks++;
      if(lineOpen(enemy,far))return far;
    }
    return close;
  }
  _forget(state){
    state.point=null;state.source=null;state.until=0;state.searchUntil=0;state.probe=null;
    state.mode=state.hadMemory?'sweep':'approach';
    return {mode:state.mode,point:null};
  }
  invalidateProbe(enemy){
    const state=this.contacts.get(enemy);
    if(state?.mode==='search')state.probe=null;
  }
  plan(enemy,player,visible,lineOpen,pathOpen){
    if(visible){this.sight(enemy,player);return {mode:'track',point:player};}
    const state=this._contact(enemy),noise=this._hear(enemy,state,lineOpen);
    if(noise)this._remember(state,noise,noise.kind,SOUND_MEMORY);
    if(!state.point||state.until<=this.time)return this._forget(state);
    if(!state.searchUntil&&distance(enemy,state.point)>ARRIVE){
      state.mode='investigate';return {mode:state.mode,point:state.point};
    }
    if(!state.searchUntil)state.searchUntil=Math.min(state.until,this.time+SEARCH_TIME);
    if(this.time>=state.searchUntil)return this._forget(state);
    state.mode='search';
    if(state.probe&&distance(enemy,state.probe)<=PROBE_REACH)state.probe=null;
    if(state.probe)return {mode:state.mode,point:state.probe};
    if(state.probes>=MAX_PROBES||state.tries>=MAX_PROBE_TRIES)return this._forget(state);
    // Deterministic local probes about the remembered point, not the
    // current player. No RNG draws, no per-agent graph search.
    while(state.tries<MAX_PROBE_TRIES&&this.searchChecks<MAX_SEARCH_CHECKS){
      const k=((enemy.id>>>0)+state.tries*3)%8;state.tries++;
      const angle=k*Math.PI/4;
      const p={x:state.point.x+Math.cos(angle)*PROBE_RADIUS,z:state.point.z+Math.sin(angle)*PROBE_RADIUS};
      if(distance(enemy,p)<=PROBE_REACH)continue;
      this.searchChecks++;
      if(!pathOpen(enemy,p,enemy.radius))continue;
      state.probe=p;state.probes++;return {mode:state.mode,point:p};
    }
    if(state.tries>=MAX_PROBE_TRIES)return this._forget(state);
    // Defer work when the shared local-search budget is exhausted.
    return {mode:state.mode,point:null};
  }
  flowFor(key,build){
    if(this.routes.has(key)){
      const field=this.routes.get(key);
      this.routes.delete(key);this.routes.set(key,field);
      this.fieldHits++;return field;
    }
    if(this.routeClock>0)return null;
    this.routeClock=MEMORY_ROUTE_INTERVAL;this.fieldBuilds++;this.totalBuilds++;
    const field=build();
    this.routes.set(key,field);
    if(this.routes.size>MAX_MEMORY_FIELDS)this.routes.delete(this.routes.keys().next().value);
    return field;
  }
  clearRoutes(){this.routes.clear();}
  debug(){
    const modes={track:0,investigate:0,search:0,approach:0,sweep:0,held:0,arrival:0,committed:0,stagger:0,barrier:0};
    for(const state of this.contacts.values())modes[state.mode]=(modes[state.mode]||0)+1;
    return {modes,contacts:this.contacts.size,noises:this.noises.length,sightChecks:this.sightChecks,
      hearingChecks:this.hearingChecks,searchChecks:this.searchChecks,fields:this.routes.size,
      fieldBuilds:this.fieldBuilds,fieldHits:this.fieldHits,totalBuilds:this.totalBuilds};
  }
}
