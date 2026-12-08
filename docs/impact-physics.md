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

## Layered spray and surface deposits

Impact contacts now expose their bone-local face normal transformed to world space, so visual spray follows the struck surface rather than blindly following the shot. Three stylized droplet classes have distinct size, drag, lifetime and stretch; analytic linear-drag integration keeps motion independent of frame rate. Streaks follow travel direction, and selected drops generate deposits with tangent-aligned elongation based on incidence. Fine tinted mist shares the bounded smoke geometry, decelerates, expands, and retires on solid surfaces. Ordinary smoke is not evicted to make room for mist. Large floor pools survive smaller deposits under pressure; individual marks darken over time using instance colors. High/low quality limits are 128/52 stains and 16/5 mist puffs within the preexisting smoke budget. Gore-off removes all blood, mist and deposits; reduced motion removes mist. These are deliberately stylized visual effects rather than a real fluid or anatomical simulation.

Short-lived cosmetic wound droplets follow the actual posed joint coordinates for up to 1.8 seconds following a hit. Their rate tapers and the renderer caps emission to six (two on low) per update; there is no damage-over-time change. When a corpse finishes its fall, the pool is placed below its posed torso and supported by a downward environment sweep. Grounded secondary movement can leave short deposits behind; open floor recesses are excluded from the fallback plane. Quality changes preferentially retain large pools.

## Modular voxel destruction

Human models now expose individual digit joints alongside major limb joints. Hierarchical visibility bits drive both ray intersections and indexed geometry. Removed descendants cannot be hit again, and conditional neutral caps keep the remaining silhouette closed in clean mode. Progressive fictional part-damage thresholds and species resistance allow partial damage; clear close fatal blasts may disassemble the body into independent clusters. Loss of a lower limb affects movement, loss of hands affects ordinary attacks, and a mutant without its striking hand cannot begin a new heave. Detached clusters snapshot original posed voxel shapes and colors, use one instanced mesh, and respond to gravity, tumbling, swept environment collisions, bounce, later blast forces and expiry. Low/high budgets are 14/38 clusters and 210/960 visible cells. The gore toggle clears detached clusters; a destroyed body is not reconstructed. The collision approximation is a bounded sphere per cluster, not an exact rigid-body mesh solver. Gameplay damage, wave completion, rewards and loot still use the existing health/death path.

Full-body breakup subdivides central voxel geometry into multiple independently simulated clusters, not just whole major limbs. When a follow-up explosion breaks an already-fallen visible actor, the fragment renderer rebases each saved cell against its current bone and group transforms so pieces emerge from the posed body rather than its original upright stance. Detached parts no longer generate wound-trail particles.

## Follow-through: fragment contact and damaged movement

Fragment masses and collision proxies are derived from the actual voxel cluster bounds. Up to three rotated proxies represent elongated pieces; the solver processes remaining substep time after contact, separates bounce from surface friction, adds off-center spin, checks rotated floor clearance, and wakes resting clusters if support disappears. Nearby loose clusters can exchange bounded mass-weighted momentum. Existing shot trace segments can wake loose fragments without modifying the authoritative trace, damage or accuracy. Severe bilateral lower-limb damage now transitions surviving bipeds to a low, arm-driven gait, one-sided loss to a lowered kneeling gait, and missing supports reduce pursuit speed or disable incompatible special attacks. The renderer and bullet intersection share these poses. All coefficients remain game-feel approximations.

Loose clusters can split once into smaller original voxel groups when re-exposed to a strong nearby blast or repeatedly intersected by existing shot traces. Fragment contact remains cosmetic. Player movement can nudge nearby settled fragments without altering player movement or collision. Fallen low-gait survivors keep a low death fall, blast center checks use the lowered stance, and detachment snapshots preserve the preceding pose before a gait transition begins.

### Collision and rendering audit

Long-fragment proxies now cover their longitudinal slabs without gaps. The fragment-only environment query returns bounded overlap recovery normals/depths for boxes, rotated surfaces and cylinders, ignores separating contacts, and leaves broad base floors to exact oriented voxel support. Rotation checks reject penetration into cover. Sparse voxel support is projected directly, reducing artificial floating and false boundary clamping. Fragment matrices upload only when their layout, pose or expiry changes; colors upload only when the layout changes. Zero-time visual refreshes no longer generate player scuff impulses.

Damaged gait transitions now begin at the previous interpolated base pose (including transitions interrupted by another hit). Coarse stance height follows the same eased transition for blast/contact positions and death proxies. Detachment snapshots retain the preceding impact and action state. Reconstructed corpses use authoritative simulation death age rather than advancing the same tick twice; low human falls retain their low torso posture.

The fragment budget is now distributed across all retained clusters rather than consumed by the newest few. Silhouette extrema receive priority under reduced cell counts. Narrow pair contacts use cached rotated proxies with cover occlusion and real contact offsets; repeated traces cannot skip an already-reacted nearest cluster. Decorative droplets and deposits respect floor recesses even where a broad base ray surface exists, and stains attached to destructible barricades are removed when their support is destroyed.

## Material-aware environment feedback

World traces now carry the exact winning surface normal, tangent, incidence and edge clearance, including rotated props and cylindrical surfaces. Steel produces brighter streaks, wood elongated chips, canvas softer debris, and masonry dust. Small procedural pockmarks use one instanced buffer, stay within the struck flat face, merge dense bursts, obey graphics budgets, and disappear with destroyed barricades. Curved sidewalls intentionally omit planar marks. Surface effects are independent of gore and do not create extra projectile paths or gameplay damage.

Loose fragments now respond to material-specific restitution/friction rather than one generic rebound. Impacts emit a bounded, per-fragment rate-limited contact queue ranked by speed and mass. The actor system routes it to existing positional sound samples and small dust cues. Mixed surface hits can layer at most two distinct recorded material sounds. Water contacts generate short-lived ripples and droplets, suppress permanent marks, and fade sinking fragments. These are cosmetic and do not change movement, damage or scoring.

## Directional body settling

Fatal upright impacts now compose the original facing with a world-space tip toward the checked fall corridor, avoiding instantaneous yaw snaps and producing different front/back/side landing orientations. Confined deaths fold into a compact pose without rapidly shrinking away. Ground support projects the actual currently visible skinned voxel solids onto world Y, excluding missing limbs and hidden geometry. The body root is supported at its measured minimum clearance, with cached support for static settled poses. This improves procedural body presentation; it is still not a general per-limb collision solver.

## Contact-constrained articulated deaths

A presentation-only angular constraint pass now checks visible distal bone proxies against the same active environment collision surfaces used by fragments. Previous corrected endpoints provide motion sweeps; overlaps are projected into parent-space joint rotations with per-pass and total angular limits. The skeleton hierarchy preserves limb lengths. Missing parts are excluded. The authored pose is rebuilt before a new contact pass, and stable bodies do not repeat the solve. A global 48/136-query frame budget bounds simultaneous corpse contacts at low/high quality. The final ground support is recalculated from the adjusted visible voxel geometry. This is a bounded procedural articulation solver, not a general-purpose rigid-body ragdoll or exact corpse hitbox.

Garment and equipment wear now share the existing bounded wound coordinates, with a material-specific shader branch for woven fabric (frayed rim, dark lining, directional weave detail) and worn hard surfaces. Neutral wear persists in clean mode; additional fabric particles use the garment's original palette. The surface atlas classification is shared with ray contact metadata. This is surface shading and small fragments, not a cloth simulation or new mesh holes. Joint projection also clamps repeated corrections without aliasing quaternion interpolation and defers contact work when the global query budget is exhausted.

## Layered blast presentation

Explosion presentation separates a brief hot core, slower rising soot, and a ground-level radial dust layer in the existing instanced billboard budget. Individual layers use different lifetimes, drag, expansion and tint; their centers query cover and lose inward velocity. A bounded four-source flash queue selects the strongest nearby transient for the existing single PointLight, with a warm fading tail and reduced intensity when the viewer is occluded. Reduced-motion settings immediately remove hot cores, flash light and rings while retaining ordinary dust. This is a layered billboard approximation, not raymarched volumetric scattering or shadowed multi-light rendering.

## Repairable environment and performance checks

Existing repairable wooden barricades now emit physically simulated, authored-size board fragments when a plank is removed. Clear nearby grenade blasts can remove one exposed plank from each nearby barricade, after resolving ordinary blast damage; cover blocks this structural effect, and the existing repair interaction restores the board. No extra rewards are issued. Environmental fragments remain visible with the gore setting disabled, and share the same capped collision/render budget. This does not make every level object destructible. The existing debug overlay (?debug=1) reports combat CPU p95, active body and fragment counts, particles, smoke and contact queries. The mixed-horde stress regression reports headless simulation/presentation CPU percentiles and peak budgets on both quality presets; these are not GPU frame-rate measurements.

The final targeted QA includes actual indexed environment overlap queries for articulated contact, plus a check that board break dust originates at the removed surface rather than the attacking enemy. In the initial 24-enemy CI stress run (90 update samples per preset), combined simulation/actor CPU p95 was 6.28 ms on low and 10.78 ms on high. These runner-specific headless figures exclude WebGL and are not an FPS claim.
