/* ENDLESS / DEAD SIGNAL — bounded encounter tactics, AGPL-3.0. */
export const WARDEN_SIGNAL_TIME=1.35;
export const WARDEN_RANGE=12;
export const SPECIAL_SPACING=1.65;
export const WARDEN_ARMOR=0xc49443;
export const MAX_INTERCEPTORS=2;
const committed=new Set(['coil','bound','heave','signal']);

// One small coordinator per directed wave. No path searches, future input,
// hidden difficulty scaling or extra attack damage. Navigation remains in Simulation.
export class HordeTactics {
  constructor(encounter) {
    this.encounter=encounter;
    this.vx=0;this.vz=0;this.specialGap=0;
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
    this.vx+=(dx/length*speed-this.vx)*alpha;
    this.vz+=(dz/length*speed-this.vz)*alpha;
  }
  tick(dt) {
    this.specialGap=Math.max(0,this.specialGap-dt);
  }
  assign(enemy,slot,enemies) {
    if (enemy.type!=='runner' || !['hunt','containment'].includes(this.encounter) || slot%2!==0) return;
    if (enemies.filter(e=>!e.dead&&e.tactic==='intercept').length<MAX_INTERCEPTORS)
      enemy.tactic='intercept';
  }
  intercept(enemy,player,pathOpen) {
    if (enemy.tactic!=='intercept' || enemy.lameSide || enemy.lostParts || enemy.stagger || enemy.action) return null;
    const speed=Math.hypot(this.vx,this.vz),distance=Math.hypot(enemy.x-player.x,enemy.z-player.z);
    if (speed<1.5 || distance<3.5 || distance>10) return null;
    const lead=Math.min(2.4,speed*.60);
    const target={x:player.x+this.vx/speed*lead,z:player.z+this.vz/speed*lead};
    // Prediction must be walkable for both parties; ordinary pursuit is
    // always the fallback. Do not invent a second navigation field.
    if (!pathOpen(player,target,.3) || !pathOpen(enemy,target,enemy.radius)) return null;
    return target;
  }
  tryCommit(enemy,enemies) {
    if (this.specialGap>0 || enemies.some(e=>e!==enemy&&!e.dead&&committed.has(e.action))) return false;
    this.specialGap=SPECIAL_SPACING;
    return true;
  }
}
