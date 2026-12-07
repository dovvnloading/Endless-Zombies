# Infected impact physics

The impact system extends the existing deterministic, bone-local hit detection and procedural infected rig. It is an arcade physics approximation, not a full rigid-body ragdoll.

- Bullet impulses vary with weapon, hit amount, body mass, and direction. Shotgun pellets accumulate with bounded horizontal speed and up to eight active joint reactions.
- The render rig and hit intersection sample the same damped, spring-like joint recoil; wounds and weak-limb state continue using the existing system.
- Live infected slide using the collision-safe movement solver. Ordinary rounds do not override committed creature attacks; a strong unobstructed blast can force recovery.
- Blast force falls with distance and is reduced by cover; damage, radius, points, pickups, and player damage retain their existing rules.
- Fatal impacts choose a direction and a checked fall corridor. Strong explosions add a brief ballistic lift and bounce. Corpses settle into independently damped limb poses and cannot slide their projected fall corridor into cover.
- Particle bursts vary by impact source, and selected droplets mark their actual floor landing. Smoke, neutral fragments, corpse pools, and ground shockwaves remain within the existing particle and corpse budgets. Gore-off removes blood and stains; reduced motion suppresses extra corpse wobble and existing screen/light effects.

## Verification

Run `npm run check` and `npm test`. The impact tests cover direction, mass, weapon differences, accumulation bounds, step stability, real bullet hits, occlusion, thin walls, corpse settlement, committed attacks, gore settings and particle landing.

For visual QA, shoot a single walker from front/side/back, try an automatic burst and a point-blank shotgun hit, then throw a grenade near light/heavy infected with and without a wall. Repeat in tight corridors, during a hound lunge, and at low quality with gore/reduced motion toggled. Watch for mesh clipping and effects budget regressions. The game uses procedural articulated falls rather than a general-purpose collision solver for every limb.
