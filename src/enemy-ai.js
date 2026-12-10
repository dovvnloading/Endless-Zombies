// Experimental horde behaviors. All distances use simulation world units.
export const ADVANCED_AI_ROUND = 5;
export const MELEE_WINDUP = Object.freeze({
  shambler: .35, runner: .22, crawler: .30, brute: .65, k9: .22, mutant: .44,
});
export const MELEE_RECOVERY = .30;

// Use observed displacement (not input intent) and bound the prediction horizon.
export function updateObservedVelocity(previous, dx, dz, dt) {
  const blend = 1 - Math.exp(-dt * 8);
  return { x: previous.x + (dx / dt - previous.x) * blend,
    z: previous.z + (dz / dt - previous.z) * blend };
}

// Give a minority of runners a persistent assignment. No random draws: the
// wave, appearance and pickup streams must not change just because AI runs.
export function selectInterceptors(enemies, player, eligible = () => true) {
  const runners = enemies.filter(e => e.type === 'runner' && !e.dead &&
    !e.arrival && eligible(e) && Math.hypot(e.x-player.x,e.z-player.z) < 16)
    .sort((a,b) => a.id-b.id);
  return new Set(runners.slice(0, Math.min(2, Math.ceil(runners.length / 3))).map(e => e.id));
}

export function interceptTarget(enemy, player, velocity, pathOpen, requireDirect = true) {
  const speed = Math.hypot(velocity.x, velocity.z);
  const d = Math.hypot(enemy.x-player.x,enemy.z-player.z);
  if (speed < 1 || d < 2.8 || d > 12) return null;
  const lead = Math.min(2.5, speed * .65), ux = velocity.x/speed, uz = velocity.z/speed;
  // A modest lateral offset avoids funneling all interceptors onto one point.
  const side = enemy.id % 2 ? 1 : -1;
  for (const lateral of [.85, 0]) {
    const target = {x:player.x + ux*lead - uz*lateral*side,
      z:player.z + uz*lead + ux*lateral*side};
    if (Math.hypot(enemy.x-target.x,enemy.z-target.z) < .4) continue;
    // Both the forecast and the actual runner approach must be legal. Do not
    // feed arbitrary targets into the player-centered flow field.
    if (pathOpen(player,target,.3) && (!requireDirect || pathOpen(enemy,target,enemy.radius))) return target;
  }
  return null;
}

export function houndFlankSign(enemies, enemy) {
  const earlier = enemies.filter(e => e.type === 'k9' && !e.dead && !e.arrival && e.id < enemy.id).length;
  return earlier % 2 ? -1 : 1;
}

export function attackWithinArc(enemy, target, reach, minDot = .55) {
  const dx = target.x-enemy.x, dz = target.z-enemy.z, d = Math.hypot(dx,dz);
  return d < reach && (d < .05 || (dx*Math.sin(enemy.yaw)+dz*Math.cos(enemy.yaw))/d > minDot);
}
