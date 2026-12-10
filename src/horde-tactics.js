/* ENDLESS / DEAD SIGNAL — bounded encounter tactics, AGPL-3.0. */
export const WARDEN_SIGNAL_TIME=1.35;
export const WARDEN_RANGE=12;
export const SPECIAL_SPACING=1.65;
export const WARDEN_ARMOR=0xc49443;
export const MAX_INTERCEPTORS=2;
export const ROLE_REFRESH=.32;
export const MAX_ROLE_CANDIDATES=6;
// Up to six concurrent requesters (3 K9, 2 mutants, 1 Warden).
// Leave room for the utility range as well as all competing grants.
const MAX_WAIT_CREDIT=8;
const WAIT_WEIGHT=1.25;
const committed=new Set(['coil','bound','heave','signal']);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const rankId=e=>Number.isFinite(e.id)?e.id:0;
const runnerReady=e=>e.type==='runner'&&!e.dead&&!e.arrival&&!e.lameSide&&!e.lostParts&&!e.stagger&&!e.action;

// A bounded wave blackboard: observed movement, two complementary runner
// reservations, and one special-attack token. Simulation owns all eligibility,
// collision, action execution and damage. No future inputs or per-agent search.
export class HordeTactics {
  constructor(encounter) {
    this.encounter=encounter;
    this.vx=0;this.vz=0;this.specialGap=0;
    this.roleClock=0;this.roles=new Map();this.roleChecks=0;
    this.specialWait=new Map();this.lastSpecial=null;
  }
  observe(dx,dz,dt) {
    if (!(dt>0)) return;
    const length=Math.hypot(dx,dz);
    if (length<.00001) {
      // Do not chase a stale velocity after the player stops or hits a wall.
      this.vx=this.vz=0;
      return;
    }
    const speed=Math.min(6.3,length/dt),alpha=1-Math.exp(-dt*6);
    if(speed<1.5){
      // Slow wall slides or a nearly stationary player cannot support a lead.
      this.vx=this.vz=0;
      return;
    }
    const vx=dx/length*speed,vz=dz/length*speed;
    if(this.vx*vx+this.vz*vz<0){
      // Discard the old heading on reversal instead of extrapolating it
      // through a turn. The new direction must build confidence again.
      this.vx=this.vz=0;
    }
    this.vx+=(vx-this.vx)*alpha;
    this.vz+=(vz-this.vz)*alpha;
  }
  tick(dt) {
    this.specialGap=Math.max(0,this.specialGap-dt);
    this.roleClock=Math.max(0,this.roleClock-dt);
  }
  _laneTarget(player,side) {
    const speed=Math.hypot(this.vx,this.vz);
    if (speed<1.5) return null;
    const dx=this.vx/speed,dz=this.vz/speed;
    const lead=Math.min(2.1,speed*.60),lateral=Math.min(.85,lead*.5);
    return {x:player.x+dx*lead-dz*lateral*side,z:player.z+dz*lead+dx*lateral*side};
  }
  refreshRoles(enemies,player,pathOpen,isHeld=()=>false) {
    if (!['hunt','containment'].includes(this.encounter)||Math.hypot(this.vx,this.vz)<1.5) {
      this.roles.clear();this.roleChecks=0;
      return;
    }
    // Invalid incumbents never retain a reservation until the next refresh.
    for (const [enemy] of this.roles) {
      const d=distance(enemy,player);
      if (!runnerReady(enemy)||isHeld(enemy)||d<3.5||d>10) this.roles.delete(enemy);
    }
    if (this.roleClock>0) return;
    this.roleClock=ROLE_REFRESH;
    this.roleChecks=0;
    const prior=this.roles,next=new Map();
    this.roles=next;
    // Cheap broad phase. At most six runners proceed to geometric evaluation.
    const candidates=enemies.filter(e=>runnerReady(e)&&!isHeld(e)&&distance(e,player)>=3.5&&distance(e,player)<=10)
      .sort((a,b)=>(distance(a,player)-(prior.has(a)?.65:0))-(distance(b,player)-(prior.has(b)?.65:0))||rankId(a)-rankId(b))
      .slice(0,MAX_ROLE_CANDIDATES);
    if (!candidates.length) return;
    const clear=(a,b,r)=>{this.roleChecks++;return pathOpen(a,b,r);};
    const lanes=[-1,1].map(side=>({side,target:this._laneTarget(player,side)}))
      .filter(l=>l.target&&clear(player,l.target,.3));
    const options=[];
    for(const enemy of candidates) {
      // Interception is only an open-route tactic; ordinary flow pursuit
      // remains authoritative when the player is behind cover.
      if (!lanes.length||!clear(enemy,player,enemy.radius)) continue;
      for(const lane of lanes) {
        if (!clear(enemy,lane.target,enemy.radius)) continue;
        const score=10-distance(enemy,lane.target)+(prior.get(enemy)===lane.side?.65:0);
        options.push({enemy,side:lane.side,score});
      }
    }
    // Exact best one-/two-role allocation over <=12 legal pairs. A two-lane
    // assignment is preferred when available; avoid two agents on one target.
    options.sort((a,b)=>b.score-a.score||rankId(a.enemy)-rankId(b.enemy)||a.side-b.side);
    let bestPair=null,bestScore=-Infinity;
    for(let i=0;i<options.length;i++)for(let j=i+1;j<options.length;j++){
      const a=options[i],b=options[j];
      if(a.enemy===b.enemy||a.side===b.side)continue;
      if(a.score+b.score>bestScore){bestPair=[a,b];bestScore=a.score+b.score;}
    }
    for(const option of bestPair||(options.length?[options[0]]:[]))next.set(option.enemy,option.side);
  }
  intercept(enemy,player,pathOpen) {
    const side=this.roles.get(enemy),d=distance(enemy,player);
    if (!side||!runnerReady(enemy)||enemy.listening||d<3.5||d>10) return null;
    const target=this._laneTarget(player,side);
    // Validate the moving target at execution, not just at allocation time.
    if (!target||!pathOpen(player,target,.3)||!pathOpen(enemy,target,enemy.radius)) return null;
    return target;
  }
  canCommit(enemies) {
    return this.specialGap<=0&&!enemies.some(e=>!e.dead&&committed.has(e.action));
  }
  selectSpecial(enemies,opportunity) {
    // No eligibility/path work while a previous tell owns the token.
    if(!this.canCommit(enemies))return null;
    const contenders=[];
    for(const enemy of enemies) {
      if(enemy.dead)continue;
      const intent=opportunity(enemy);
      if(!intent||!Number.isFinite(intent.utility))continue;
      const waited=this.specialWait.get(enemy)||0;
      contenders.push({enemy,kind:intent.kind,score:intent.utility+WAIT_WEIGHT*waited});
    }
    if(!contenders.length){this.specialWait.clear();return null;}
    contenders.sort((a,b)=>b.score-a.score||rankId(a.enemy)-rankId(b.enemy));
    const winner=contenders[0];
    return {winner:winner.enemy,kind:winner.kind,contenders};
  }
  claimSpecial(enemy,kind,enemies,selection) {
    if(!selection||selection.winner!==enemy||selection.kind!==kind||!this.canCommit(enemies))return false;
    // Credit only genuine missed grants, not frames spent waiting. Replace
    // the map each grant so obsolete/dead candidates do not accumulate.
    const next=new Map();
    for(const contender of selection.contenders){
      const other=contender.enemy;
      if(other!==enemy&&!other.dead)next.set(other,Math.min(MAX_WAIT_CREDIT,(this.specialWait.get(other)||0)+1));
    }
    this.specialWait=next;
    this.specialGap=SPECIAL_SPACING;
    this.lastSpecial={kind,id:enemy.id};
    return true;
  }
  debug() {
    return {roles:this.roles.size,roleChecks:this.roleChecks,specialGap:this.specialGap,
      lastSpecial:this.lastSpecial?{...this.lastSpecial}:null};
  }
}
