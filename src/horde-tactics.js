/* ENDLESS / DEAD SIGNAL — bounded special arbitration, AGPL-3.0. */
export const WARDEN_SIGNAL_TIME=1.35;
export const WARDEN_RANGE=12;
export const SPECIAL_SPACING=1.65;
export const WARDEN_ARMOR=0xc49443;
const MAX_WAIT_CREDIT=8, WAIT_WEIGHT=1.25;
const committed=new Set(['coil','bound','heave','signal','reinforce']);
const rankId=e=>Number.isFinite(e.id)?e.id:0;
export class HordeTactics {
  constructor(){this.specialGap=0;this.specialWait=new Map();this.lastSpecial=null;}
  tick(dt){this.specialGap=Math.max(0,this.specialGap-dt);}
  canCommit(enemies) {
    return this.specialGap<=0&&!enemies.some(e=>!e.dead&&!e.listening&&committed.has(e.action));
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
  debug(){return {specialGap:this.specialGap,lastSpecial:this.lastSpecial?{...this.lastSpecial}:null};}
}
