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

## Secondary contacts

Strong impacts now sweep body discs against living neighbors, transfer a bounded mass-weighted shove after the tick, and produce secondary wall/shoulder recoil. A transfer never deals damage or changes scoring. Walls and cover block or attenuate transfers; committed attacks are not overridden by incidental shoves. A second blast can lift and move a recent corpse (within 2.8 seconds of death) without awarding extra points or pickups. Airborne bodies retain more horizontal momentum; their checked fall corridor still constrains movement. Landing, wall and crowd contacts have separate spatial sound and dust cues. Selected droplets stamp either a wall, prop top or floor, with surface-aligned geometry using the same bounded stain pool. Secondary blast limb motion respects reduced motion.

Follow-up rounds can also disturb recent bodies with cosmetic impulses and small particle bursts. A bounded, approximate corpse silhouette is only consulted when no living target was hit; cover wins and corpse reactions never count toward accuracy or points. It is not a solid projectile blocker or exact dead-mesh hitbox. Secondary contacts still resolve movement during their effect cooldown, and nearby-body broad-phase checks limit collision cost.
