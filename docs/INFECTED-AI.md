> **Integration note (PR #78 + #82):** This document describes the original authored encounter design. The integrated implementation retains the main branch's sensory and tactical navigation modules (enemy-perception, tactical-navigation and advanced-infected), rather than the separate global-velocity lane planner or InfectedPerception class described historically below. The production scheduler uses AuthoredWaveDirector, with WaveDirector retained as an explicit comparison mode. Milestone brute Wardens use the `reinforce` action; ordinary mutant Wardens use the local sighting-report `signal` action on other rounds. Refer to ENEMY-AI-V2.md and the integrated regression suite for current behavior and limitations.

# DEAD SIGNAL — Infected AI architecture and tactical coordination

## Intent and scope
The Horde Director is the encounter-level scheduler; infected decisions remain local to the simulation. This is a hybrid priority selector/state machine with utility decisions at contested tactical choices, not a third-party behavior-tree interpreter, learned policy or claim of empirically state-of-the-art gameplay. Prefer legible authored counterplay over omniscient optimization. Rounds 1–4, all combat statistics, economy, intermission, soundtrack, damage and geometry contracts are unchanged.

## Decision architecture
```mermaid
flowchart TD
    D[Wave director: finite groups and warnings] --> B[Wave tactical blackboard]
    P[Observed displacement and current geometry] --> B
    B --> R[Bounded two-lane runner allocation]
    B --> S[Special token: utility + missed-grant credit]
    S --> T[Per-infected priority selector]
    R --> T
    T --> X{Dead / held / arriving?}
    X -->|Yes| H[Corpse, vault hold or surfacing]
    X -->|No| C{Committed action?}
    C -->|Yes| A[Advance authored tell, attack or recovery]
    C -->|No| G{Stagger or barricade?}
    G -->|Yes| I[Existing interruption or barrier behavior]
    G -->|No| U{Winning still-legal special?}
    U -->|Yes| J[Signal / coil / heave]
    U -->|No| M{Reachable melee?}
    M -->|Yes| K[Existing attack / wait]
    M -->|No| V{Current sensory observation?}
    V -->|Sight| N[Direct route or legal attack approach]
    V -->|Sound or memory| L[Investigate remembered point / local search]
    V -->|No or expired| W[Existing shared flow: pressure fallback]
    N --> O[Optional legal runner lane or K9 arc]
    L --> Q
    W --> Q
    O --> Q[Bounded separation and swept movement]
```

All authoritative attack effects remain in Simulation. A committed action is not replanned each frame; its existing damage, sight, vault and geometry interruption rules apply. If the preselected special is no longer legal after advancing physics, defer the decision to the next substep instead of granting a stale attack. Corpse/arrival/hold/stagger/barricade priority is retained.

## Special-attack arbitration
Before iterating directed infected, and only when the token is free, score eligible requests from the same start-of-substep state. The utility function is small and explicit: K9 values the interior of its existing pounce range; a mutant values a reachable melee opportunity; the Warden values a diminishing legal signal window. The Warden's base utility is 2–3 and creature opportunity fitness is 1–1.6. No health, ammo, reload, difficulty or future input is used for utility. Each eligible creature that misses a successful grant receives 1.25 score per missed grant, capped at eight (enough headroom for the six possible concurrent special requesters and the utility spread); the winner's credit is cleared and noncontenders are dropped on each grant. A stable entity-ID tie-break avoids array-order dependence. Credit is not a frame timer and does not grow while a commitment is active. Revalidation uses current eligibility and the same predicates.

Only one directed K9 coil/bound, mutant heave or Warden signal may be committed. A successful grant starts the existing 1.65-second cooldown. A vault-held committed attack retains its token until it is interrupted, dies or completes; other specials cannot stack while it is held. A damage-disabled Warden cannot request a signal. Failed revalidation consumes neither the cooldown nor waiting credit.

## Complementary interception lanes
Every 0.32 simulation seconds, The Hunt and Containment Failure consider healthy, ready runners between 3.5 and 10 units from the player. Stopping, very slow wall motion or a sharp reversal resets the observation; damage, death and hold remove reservations. Clearing reservations does not reset the allocation clock, so stop/start motion cannot bypass the geometric-work cadence. A cheap distance broad phase selects up to six candidates with an incumbent preference. Two targets lie ahead and on opposite sides of the observed movement vector (forward offset at most 2.1, lateral at most 0.85, combined below 2.4 units). Both target lanes must be walkable from the player; the runner must have a clear route to the player and its target. Allocate the best legal distinct pair by total fitness, or a single legal lane when a pair is unavailable. A 0.65-unit incumbent score bonus reduces unnecessary role switching. Entity ID and lane order break score ties.

Execution recomputes the lane from current observed motion and checks both relevant swept paths. A failed check, stationary player, invalid range or injured runner falls back to existing direct/flow pursuit. The maneuver never changes speed, grants wall vision for interception, teleports an enemy or creates an attack. Current sight is required to execute interception or K9 circling; a legal direct path in the relevant range is sufficient. Distant and expired-memory pressure fallback uses the existing player-rooted flow fields.

## Perception, memory and local search (round 5 onward)
Each living directed infected has independent sensory state. Broad horizontal awareness is collision-checked and species-limited: crawlers 10, shamblers 12, runners/brutes/mutants 14 and K9s 16 world units. This uses the movement geometry's conservative horizontal visibility, not full photometric lighting or a field-of-view cone. Actual close melee and special eligibility continue to require current geometry and range; no attack is authorized by a remembered target. A seen player refreshes a copied last-known position for 4.2 seconds. The enemy does not track current player yaw/position while investigating that memory.

Gameplay noise is independent of audio volume/mute. Accumulate actual player displacement, emit a step after 0.72 units and at least 0.16 seconds since the previous step; blocked movement/standing emits none. Aimed/walking/sprinting steps have radii 3/5.5/9.5. Successful pistol/SMG/shotgun fire has radii 15/18/22; blasts originate at the actual explosion (24). No dry-fire cue. K9 hearing is 1.2× and crawler hearing 0.8×. Keep eight recent cues for 0.8 seconds; hear each new batch once, use strongest eligible audible cue, with 42% through-wall range and at most one conditional visibility query per contact/substep. Current sight takes precedence and consumes older cues. Sound is a point to investigate, not a magic player tracker. Held, arriving, staggered or committed bodies do not acquire new sensory observations; simulation pause freezes all clocks, and wave transitions/reset/death discard the blackboard.

If sight is lost, investigate the remembered position for its remaining memory duration (sound memory 3.6 seconds). Use direct swept movement when legal or a shared bounded field rooted near the exact sensed point. The two radius bands reuse the existing static graph. Cache at most four fields and build at most one per 0.32 seconds, with at most nine local root candidates; no per-agent full search. The field is isolated from the player-rooted flow; clear the cache on map replacement. Throttled or unreachable memory routes wait with ordinary separation until memory expires. Near the remembered point, search at most 1.25 seconds using up to two deterministic reachable probes 1.8 units around the memory, with at most twelve probe-validation checks shared per substep. Search never reads the hidden player's position. New sight reacquires immediately; a new audible event can redirect investigation. Expired memory, exhausted probes, and never-observed distant contacts resume ordinary pressure pursuit. That explicit fallback preserves the survival mode's clearability; this is bounded investigation, not a complete stealth simulator. Do not infer darkness behavior or player enjoyment from these initial tuning constants.

## Computational limits
| Work | Upper bound / policy |
| --- | --- |
| Living infected | 30, unchanged |
| Special arbitration | Scan living candidates only when token free; no path queries from arbitration while committed |
| Interception candidate pool | 6; cheap broad phase over living population |
| Lane allocation | At most 2 player path checks + 6 direct paths + 12 candidate-lane paths per refresh; at most 12 legal pair entries |
| Lane execution | At most two roles, two additional swept path checks per executing role per substep |
| Stored tactical state | At most two role reservations, a bounded current contender credit map, last grant and velocity |
| Sensory work | One additional nearby blocked-route sight ray and at most one new-cue hearing ray per active contact/substep; eight noise records |
| Local search | 12 probe-validation checks per substep; up to two reachable probes per memory |
| Memory navigation | Four cached fields, at most one build / 0.32 seconds, at most nine candidate roots per build; existing static graph and scratch queue |
| Navigation | Existing normal/heavy shared fields and local separation; no per-agent A* or network service |

Debug mode (?debug=1) exposes allocated lanes, most recent allocation path-query count, last special, remaining commitment cooldown, sensory mode populations and memory-field count/builds alongside the existing FPS, p95/p99 frame time and combat CPU diagnostics. Query counts measure algorithmic work, not hardware performance.

## Validation
- Unit: deterministic allocation under reordered arrays, two distinct lane targets, candidate budget, hysteresis, death/injury/hold/cover/stop fallbacks; utility tie breaking, missed-grant credit, blocked token and dead contender pruning.
- Simulation: Warden and K9 compete with the same outcome under reversed enemy order; cooldown, surfacing, stagger, vault and blocked path reject requests; real runner pursuit uses its allocated lead lane; real K9/mutant commitment regression remains authoritative.
- A deterministic 30-contact synthetic stress scenario runs the real movement, collision and attack update with scripted player turns. It asserts population, role-query and commitment bounds, tests safe lane use, and compares the complete compact trace across equal seeds. Node CPU percentiles are informational, not browser/GPU or balance measurements. Run with `node --test tests/horde-ai-stress.test.js`.
- Existing authored map, damage, projectile/mesh, soundtrack, release build, finite wave budget and legacy introductory tests remain mandatory.
- Human/device release gates: compare main versus this branch at equal encounter populations on desktop/touch. Record clear time, player resources, actual cue readability, maneuver usefulness, frequency of attacks/interruptions, stuck or clustering contacts, and frame-time percentiles. Confirm that coordinated pressure is engaging rather than inescapable. Do not infer SOTA quality from passing unit tests.

## Follow-on research (not implemented)
1. Evaluate the new bounded perception/search tuning on production maps; consider authored acoustic regions, lighting-aware visibility or more sophisticated group observation sharing only after counterplay and performance evidence.
2. Broader crowd approach-slot allocation and bottleneck reservations with progress watchdogs. Profile current separation and shared flow first; do not introduce expensive per-agent replanning.
3. Extend the seeded stress trace into production-map scenario dashboards (special grant/interrupt ratios, pursuit completion, lane turnover and query-budget histograms) and optional input replay. Use fixed, reproducible seeds and a human-approved benchmark before changing difficulty.
4. Only after playtesting, investigate bounded encounter-intensity smoothing instead of hidden stat scaling. Preserve finite enemy budget and explicit cooldowns.

## Design references
- [Michael Booth, The AI Systems of Left 4 Dead (AIIDE 2009)](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf) — separate pacing from local behavior and difficulty.
- [Game AI Pro, Building Utility Decisions into Your Existing Behavior Tree](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter10_Building_Utility_Decisions_into_Your_Existing_Behavior_Tree.pdf) — suitability scoring within an authored decision hierarchy.
- [Jeff Orkin, Three States and a Plan: The AI of F.E.A.R. (GDC 2006)](https://www.gamedevs.org/uploads/three-states-plan-ai-of-fear.pdf) — discrete squad role allocation and interruption of coordinated behavior.
