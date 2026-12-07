# Wave design audit and improvement plan

**Status:** Evidence-based design proposal; not implemented or playtested.  
**Reviewed revision:** [`161bea1fb717f71e60cd982ad6ea85e26b2b3fb6`](https://github.com/dovvnloading/Endless-Zombies/commit/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6) (main).  
**Scope:** Single-player endless mode in Endless Zombies: Dead Signal. Documentation only.

## 1. Purpose and evidence standard

Make waves more varied, suspenseful and demanding without compromising readable combat, the existing 1945 bunker atmosphere, player agency or browser performance.

This document separates three kinds of statements:

- **Verified:** Directly supported by source at the reviewed revision or by an existing test's assertions. Source links are pinned to that revision.
- **Derived:** Arithmetic or an explicit consequence of verified code; not a measured playthrough.
- **Proposed:** A design hypothesis, implementation recommendation or experimental parameter. None of these is evidence that players will find the game harder, scarier or more enjoyable.

The audit inspected simulation, authored map layout, infected profiles, HUD, audio, design notes and relevant regression tests. GitHub reported a successful completed push workflow named “Test and deploy GitHub Pages” for the reviewed revision. That is a reported CI outcome, not an independent rerun of the tests or a verification of individual workflow steps. A local checkout was unavailable (GitHub DNS resolution failed in the execution environment). No new gameplay, device profiling, player survey or balance telemetry was collected. Do not infer prevalence of camping, kiting, ammo surplus, early deaths or any other player behavior from this review.

The current code already deliberately bounds enemy counts and preserves spawn connectivity. This plan retains those safeguards. Difficulty should not be treated as a synonym for frustration or enemy durability.

## 2. Verified baseline

### 2.1 Wave schedule, limits and scaling

For round `r >= 1`:

| Mechanic | Verified implementation | Source |
| --- | --- | --- |
| Total enemies | `min(60, 6 + 3*(r-1))` | [src/simulation.js L436-L442](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L436-L442) |
| Concurrent living enemies | Normal wave scheduler attempts a spawn only when fewer than 30 are alive; arriving enemies count as living. This is a scheduler guard, not a global invariant of direct calls to the internal spawn method. | [src/simulation.js L414-L425](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L414-L425); [src/simulation.js L500-L518](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L500-L518) |
| First contact | Initial preparation is 3 s; first spawn attempt in each wave is scheduled 0.6 s after start. | [src/simulation.js L348-L357](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L348-L357); [src/simulation.js L436-L442](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L436-L442) |
| Interval after successful spawn | `max(0.28, 1.15 - 0.055*r)` seconds. At most one attempt per simulation substep. Actual arrivals can be delayed by the alive cap, failed placement and update timing. | [src/simulation.js L414-L425](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L414-L425) |
| Failed placement | No decrement to unspawned count or increment to wave slot; retry after 0.5 s. | [src/simulation.js L414-L425](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L414-L425); [src/simulation.js L486-L518](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L486-L518) |
| Health | `round(baseHealth * (1 + 0.12*min(20,r-1)))`, where round here denotes integer rounding. | [src/simulation.js L499-L506](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L499-L506) |
| Movement speed | `baseSpeed * (1 + 0.035*min(15,r-1))` before wounds, crawler gait, collision, and separation. | [src/simulation.js L500-L506](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L500-L506); [src/simulation.js L608-L620](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L608-L620) |
| Enemy attack damage | Ordinary attacks use species profile damage; K9 pounce deals 20, mutant heave uses profile damage or 21 with the weakened striking arm. No round multiplier on these paths. | [src/simulation.js L570-L585](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L570-L585); [src/simulation.js L630-L657](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L630-L657) |
| Completion | Remaining equals unspawned plus living enemies; clear only when it is zero. | [src/simulation.js L429-L449](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L429-L449) |
| Round break | 12 s after every completed round. | [src/simulation.js L444-L449](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L444-L449) |
| Clear reward | `100 + 50*r` salvage; grants up to 2 grenades (inventory capped at 4). No upper cap on the clear reward in this formula. | [src/simulation.js L444-L449](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L444-L449) |
| Time and pause | Gameplay steps are at most 0.04 s, with at most 0.25 s accepted per update; active simulation is limited to unpaused wave/intermission phases. | [src/simulation.js L348-L370](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L348-L370) |

**Derived checkpoints** (configured targets, not measured spawn rates):

| Round | Total enemies | Post-success interval (s) | Health factor before rounding | Speed factor |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 1.095 | 1.00 | 1.000 |
| 5 | 18 | 0.875 | 1.48 | 1.140 |
| 10 | 33 | 0.600 | 2.08 | 1.315 |
| 15 | 48 | 0.325 | 2.68 | 1.490 |
| 16 | 51 | 0.280 | 2.80 | 1.525 |
| 19 | 60 | 0.280 | 3.16 | 1.525 |
| 21 | 60 | 0.280 | 3.40 | 1.525 |
| 30+ | 60 | 0.280 | 3.40 | 1.525 |

Enemy count reaches its cap at round 19, spawn interval and movement speed at round 16, and health at round 21. Therefore these four configured difficulty levers stop escalating by round 21. That does **not** establish that all subsequent waves are equally difficult: composition, placement, accumulated resources, player skill and combat outcomes still vary. Rewards continue increasing with round number.

### 2.2 Composition and pursuit

The selector uses zero-based successful spawn slots. Round one contains five shamblers and one crawler (slot 2). Round two forces a K9 at slot 2, with runners possible in random slots. Round three forces a mutant at slot 1. Brutes become eligible at round four, but no brute is guaranteed that round. Random selection otherwise depends on the roll and living counts, with K9/mutant/brute limits of 3/2/2 in ordinary selection. The two scripted introductions occur early enough not to exceed those respective limits in the normal scheduler. Failed placements do not advance the slot. Source: [src/simulation.js L76-L87](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L76-L87); [src/simulation.js L451-L518](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L451-L518).

For ordinary (non-forced) slots from round four, assuming uniform random rolls and no species limits reached, the selector's nominal weights are 12% brute, 11% mutant, 12% K9, 14% crawler, 17% runner and 34% shambler. When a capped species is rolled, its branch fails and the applicable fallback is shambler. These are selector weights, **not** observed proportions of successful spawns: caps, forced slots, placement failures and repeated rolls affect composition.

| Species | Base HP | Base speed (world units/s) | Base damage | Max scheduled HP (round 21+) |
| --- | ---: | ---: | ---: | ---: |
| Shambler | 74 | 1.25 | 16 | 252 |
| Crawler | 60 | 1.10 | 13 | 204 |
| Runner | 62 | 2.85 | 16 | 211 |
| K9 | 64 | 2.48 | 15 | 218 |
| Mutant | 190 | 1.22 | 29 | 646 |
| Brute | 240 | 1.16 | 28 | 816 |

Base values: [src/infected-anatomy.js L3-L10](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/infected-anatomy.js#L3-L10). Max HP is derived from the spawn formula; special attacks and injuries can alter damage or movement independently.

Pursuit is not purely direct: enemies use swept clearance checks, attack approach positions, shared normal/heavy flow fields and bounded local separation. K9s already arc to alternating sides in open space, telegraph a pounce and commit to their heading; mutants already have an interruptible overhead attack. The current loop has no role-based intercept, shared pack assignment or coordinated wave-level target planner. Preserve the existing targeted interruption rules and collision behavior when adding coordination. Sources: [src/simulation.js L521-L653](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L521-L653); [src/simulation.js L704-L715](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L704-L715); [src/simulation.js L1060-L1135](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L1060-L1135).

Player speed is 3.9 walking, 6.3 sprinting and 2.4 aiming; sprint requires forward input, stamina above 1, and no aiming or active reload. Stamina drains at 24/s while sprinting and recovers at 18/s otherwise. At the scheduled speed cap, a runner's nominal speed is 4.34625 and a K9's is 3.782 (excluding the K9's special bound). This supports investigating interception and loop pressure, but does not prove that any particular route is safe or exploitable. Source: [src/simulation.js L385-L397](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L385-L397).

### 2.3 Placement, environment and presentation

- The authored bunker layout has 14 spawn anchors, including 3 marked as vault anchors. Spawn selection prefers regions relative to the vault boundary, not a full four-sector encounter director. It checks occupancy and reachable attack approaches using enemy clearance, prefers candidates farther than 5 world units, tries nearby offsets where appropriate, and falls back to other anchors when needed. The 5-unit distance is a preference, **not a hard minimum**: when better candidates fail, placement can use closer valid positions. The hard player separation check is enemy radius + 0.3 + 0.13. The horizontal concealment cone or blocked sight is preferred; if no concealed candidate exists, visible arrivals have a 0.65 s rise period before acting. A concealed candidate is not guaranteed to be behind a wall. [src/world.js L103-L110](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/world.js#L103-L110); [src/simulation.js L451-L518](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L451-L518); [src/simulation.js L521-L538](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L521-L538).
- The west repair station begins with 3 of 6 planks. Planks affect projectile surfaces and nearby enemy distractions; the perimeter remains sealed after the final plank breaks. An actual breach would be a geometry, navigation and spawn-design change, not a tweak to the existing repair reward. [src/world.js L54-L100](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/world.js#L54-L100); [src/simulation.js L552-L560](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L552-L560); [docs/DESIGN.md L44-L50](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/docs/DESIGN.md#L44-L50).
- Night vision unlocks at 6 kills; its cell lasts 60 s, recharges in 90 s when stowed or 15 s beside the powered generator, and recovers from depletion at 10%. The generator also enables overclock. World power affects existing practical lights and pump movement; this is not a separate temporary blackout state. [src/simulation.js L13-L15](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L13-L15); [src/simulation.js L314-L347](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L314-L347); [src/simulation.js L913-L919](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L913-L919); [src/world.js L1014-L1041](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/world.js#L1014-L1041).
- The Listening Vault already offers a five-second hold for infected on the vault side of its boundary after both distinct lathes are wound; the mechanism cannot replay in the same round. It freezes local enemies, not the whole bunker. Preserve its value and behavior. [src/simulation.js L521-L538](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L521-L538); [src/simulation.js L902-L908](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L902-L908); [src/simulation.js L939-L952](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L939-L952); [tests/pursuit-physics.test.js L136-L169](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/pursuit-physics.test.js#L136-L169).
- The HUD already announces round number and contact count; it has no dedicated modifier or intensity phase field. [src/main.js L225-L230](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/main.js#L225-L230); [src/main.js L277-L285](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/main.js#L277-L285); [src/simulation.js L983-L995](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L983-L995).
- Encounter music streams one looping combat track. The combat state turns on in a wave with at least two non-dead, non-listening contacts within 12 units, or one closer than 7 (10 if already audible). Its base gain transitions between 0 and 0.34. Existing radio, vault and creature ducking plus ambience and positional calls already provide reactive dynamics; the separate audio system also uses danger, health and round for ambience/heartbeat. This is not an entirely static soundtrack. [src/encounter-audio.js L48-L71](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/encounter-audio.js#L48-L71); [src/encounter-audio.js L280-L316](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/encounter-audio.js#L280-L316); [src/audio.js L525-L562](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/audio.js#L525-L562).

### 2.4 Economy and recovery

| Mechanic | Verified baseline |
| --- | --- |
| Starting resources | 500 salvage, 100 health, 100 stamina, pistol with 8 loaded and 64 reserve rounds; 2 grenades. |
| Automatic recovery | 9 HP/s after 5 s without accepted damage, during active gameplay including intermission. Accepted damage starts a 0.65 s global hurt cooldown. |
| Purchases in the authored bunker | MP40 1,200; M97 1,800; both ammo stations 300; field medic 200; generator 1,000; one overclock per weapon 2,500. |
| Ammo | Buying/refilling a wall weapon fills its magazine and reserve; ammo stations fill both for every owned weapon, canceling the current reload. |
| Upgrade | 1.85× weapon damage, magazine +16 for SMG or +4 otherwise, immediate ammo refill. |
| Scoring | +10 per nonfatal damage application; fatal hit pays 110 for headshot, otherwise 130 for brute/mutant or 70 for others. Repair +25 per board, free, with 0.65 s cooldown. |
| Drops | Per kill, 16% roll to drop; conditional weights 55% ammo, 25% health, 20% salvage. Lifetime 22 s. Ammo adds two magazines to each owned weapon's reserve within cap; health adds 45 capped at max; salvage +300. |

Sources: [src/simulation.js L6-L10](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L6-L10); [src/simulation.js L292-L309](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L292-L309); [src/simulation.js L375-L397](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L375-L397); [src/simulation.js L654-L662](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L654-L662); [src/simulation.js L688-L731](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L688-L731); [src/simulation.js L867-L881](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L867-L881); [src/simulation.js L953-L974](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L953-L974); [src/world.js L92-L102](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/world.js#L92-L102). Use authored station prices rather than fallback prices in WEAPONS or stationState. These values do not prove the economy is too generous. For example, increasing enemy health or count also increases opportunities to earn points and roll pickups; reducing ammo income without considering headshots and grenade usage could make recovery impossible for some players.

## 3. Evidence-based opportunities and priorities

Priority is a proposed implementation sequence based on dependencies and scope, not a measured ranking of player impact or effort.

### P0 — Establish a reproducible baseline

Before changing balance, record current outcomes under repeatable inputs and manual play. Use an injectable seed, record revision, map, device, graphics settings, input mode, scenario and seed. Capture metrics per wave rather than collecting personal data. Store local or development-only diagnostics; no network telemetry is required.

- Counts: attempted/accepted/rejected spawns, rejection reasons, alive/remaining, per-species counts, visible/close arrivals, time from spawn to contact, idle time and wave duration.
- Combat: player damage received, kills, ammo spent/refilled by weapon, headshots, grenades, salvage earned/spent, regen time, route/sector changes, time stationary and near-death events.
- Pacing: accessible escape routes, pressure spikes, lull length and player-reported suspense, readability, perceived fairness, difficulty and boredom.
- Runtime: frame-time median/p95/p99, long frames, spawn validation/flow work, active/dead actor count and audio voices on representative desktop and physical mobile hardware.

Report raw sample sizes, seeds and distributions; distinguish scripted tests from human play. Do not claim a player-wide effect from one run.

### P1 — Bounded wave director (highest implementation priority)

**Hypothesis:** Structured bursts and recovery periods can introduce more meaningful reload and movement decisions than the present fixed post-spawn interval.

Implement a small deterministic wave planner, not machine learning, in a proposed `src/wave-director.js`. Keep Simulation authoritative for time, spawn validation, combat, rewards and clear state. Model each wave as a finite budget and phases: build-up → surge → relief → further pressure → cleanup. Phase transitions may use accepted spawn count and elapsed simulation time, with maximum hold durations. No scripted phase should require the player to be damaged before it advances.

Start with the existing round budget, species health/speed, 30-alive guard and 12-second intermission. Preserve the first four rounds' current scheduler and introductions during the first experiment. Later waves may schedule groups (initial trial: 4–6 contacts delivered over successive valid substeps, **not** all in one frame) and short bounded lulls. These numbers are tunable test inputs, not validated balance.

Possible pressure signals: nearby active threats weighted by distance and species, recent damage, time since last kill, available ammo across owned weapons and player movement. Smooth them, use hysteresis and cooldowns, and initially use them for pacing, not hidden stat scaling. Avoid punishing skill or triggering extra enemies because ammo is low; allow bounded relief but never remove earned progress, spawn budget or guarantee survival. Do not use inactivity alone as evidence of camping: aiming, reloads, station use and accessibility needs are legitimate reasons to remain still.

**Invariants and failure handling:**
- Only accepted spawns consume a slot. Pending groups are reservations inside the existing unspawned count, not extra enemies. During a normal wave, successful spawn slots + unspawned = planned total; remaining = unspawned + living. Do not double-count reserved slots.
- Re-check alive and species caps and placement per actual spawn. Preserve existing arrival, collision, regional fallback and separation logic. Account for living arrivals in all budgets.
- Keep retries bounded per tick, allow legal regional fallback, and define a deterministic substitute/defer rule when a desired species has no valid spawn or is at cap. Never discard a slot or retry in a tight loop. An impossible custom map should retain the budget and expose the reason instead of falsely clearing. Production-map liveness must be tested separately.
- For late-wave anti-ambush fairness, trial a stricter safe spawn distance/advance warning policy. Do not silently assume the current 5-unit preference is a guarantee. Prefer separated arrivals from reachable directions, with audible/visible tells; avoid unavoidable immediate melee.
- Pause freezes phase clocks and spawn scheduling; reset clears all director state; game over ends gameplay events. Use injected randomness or a separate seeded director stream so unrelated presentation or drop draws do not unintentionally change authored schedules.

### P2 — Wave identities using existing content

**Hypothesis:** Distinct compositions and readable rules create recognizable encounters and replay variety without needing more models.

| Proposed encounter | Initial scope | Counterplay / constraints |
| --- | --- | --- |
| The Hunt | Runner/K9-weighted composition from eligible rounds. | Keep existing K9 cap and pounce tells. Use spacing; never synchronize all attacks into an unavoidable hit. |
| The Breach | Staged mixed groups from different valid approaches. | A warning and a clear escape route; preserve total budget. Initially means a surge, **not** an actual wall opening. |
| Dead Frequency | A telegraphed lull followed by a scheduled surge, using existing radio/ambience where applicable. | Vault retains its hold; critical enemy cues remain audible/visible. No requirement to use the vault. New recordings require separate production work. |
| Blackout | Temporary bounded practical-light dimming after power restoration. | Keep torch, night vision and station readability; leave purchased power/overclock/charging entitlement intact. If power is not restored, substitute an eligible non-light modifier. |
| Containment Failure | One authored elite encounter using a current mutant/brute model and regular support. | Distinct tells, defined counterplay, bounded support budget and a fair encounter even without an upgraded gun. Do not simply multiply health. |

An experimental schedule could keep rounds 1–4 unchanged, introduce The Hunt at 5 and a mixed surge at a later milestone, then introduce an elite around round 10 once the preceding systems have been validated. Later events can rotate through eligible types with a seeded shuffle, a recent-history exclusion and at most one primary modifier at first. This is a candidate schedule, not an existing feature, mandatory progression, or evidence of the ideal difficulty curve. Avoid back-to-back high-pressure modifiers until separately tested. A special wave replaces ordinary slots; it does not add an unbounded second budget.

### P3 — Complementary infected behavior

**Hypothesis:** A small number of distinct pursuit roles can challenge repeated routes and defensive positions without universally increasing speed or attack damage.

| Species | Proposed experiment | Preserve |
| --- | --- | --- |
| Shambler | Keep primary pursuit; spread group arrival directions. | Current separation and reach. |
| Runner | Assign a minority to a bounded forward intercept based on recent player velocity. Fall back to direct pursuit when target or route is invalid. | Swept clearance; no perfect future knowledge or permanent route blocking. |
| K9 | Coordinate opposite-side arcs and stagger pounce starts. | Current committed heading, cooldown and limb interrupt. |
| Crawler | Prefer valid peripheral approach anchors. | Low silhouette and gait; no claim that current AI models lighting. |
| Mutant | Use existing heave as an area-denial role; space its supporting arrivals. | Telegraph, reach, cover checks and head/arm interrupts. |
| Brute | Stage weaker infected behind or alongside it where route clearance permits. | Existing body radius and collision; verify no chokepoint deadlock. |

Prototype the runner first. Role assignments should be stable for short windows, bounded in number, and computed at a coarse interval. The present flow fields target the player; a separate arbitrary waypoint is not automatically navigable by those fields. Validate alternate targets with the same swept collision/clearance, use shared or bounded-cost navigation as needed, and fall back to ordinary pursuit. Avoid per-enemy full path searches each substep. Do not make enemies track through solid geometry in a way that invalidates existing attack and projectile checks.

### P4 — Late-game progression and survival economy

**Hypothesis:** The capped numeric schedule leaves room for encounter variety after round 21, but neither more enemies nor less recovery is established as the correct adjustment.

Keep baseline health, attack damage and active cap for the director trial. Only after comparing pacing at the same budget, independently test alternate total budgets (e.g., 60 baseline vs 75 or 90 late-game), or a threat-budget system that assigns distinct costs to species and scales composition while keeping count bounded. These candidate counts are not performance measurements or recommended production defaults. Larger budgets can extend waves, generate more salvage and pickup opportunities, and increase work across the entire round even at the same active cap. Evaluate duration and fatigue as well as survival.

Test the following independently, not as a combined difficulty patch:

| Parameter | Baseline | Example experimental treatment |
| --- | --- | --- |
| Regen | 9 HP/s, delay 5 s | 5 HP/s, delay 8 s during later waves only; unchanged intermission recovery. |
| Grenade clear grant | Up to 2; cap 4 | Up to 1; cap unchanged; compare grenade usage and depletion. |
| Intermission | 12 s | Gradual reduction to a floor of 8 s after early rounds; verify station travel and touch input still work. |
| Ammo station | 300 for all owned weapons | Compare modest late-round price increase against unchanged price; do not select a price before economy measurements. |
| Hit salvage, clear reward, drops | Existing formulas in §2 | Keep unchanged initially; inspect resource trends before any revision. |

Change one lever at a time and keep an escape from a resource spiral (e.g., retain the current reliable refill, melee and pickup systems). Do not remove invulnerability, inflate enemy damage, simultaneously reduce all recovery channels or silently alter paid equipment. Consider an explicit harder mode only if playtest evidence suggests distinct audiences; keep rankings comparable or separate by ruleset if difficulty changes materially.

### P5 — Dynamic audio, HUD and readability

**Hypothesis:** Contrast between tension, contact, surge and recovery can make waves feel more dramatic. Current music already responds to contact, so extend it rather than replacing it.

Expose director phase, next modifier and meaningful warnings via Simulation events/snapshot to HUD and audio. Retain remaining count, station prompts, radio captions, goggle state and compact touch HUD. Use a small number of smoothed intensity bands with attack/release hysteresis. Begin by modulating the existing track and ambience; additional stems or music require new assets and mix testing. Prioritize K9/mutant tells, damage cues, footsteps and vault playback over music. Preserve the voice cap, ducking, mute, pause/resume offsets and reduced-motion behavior. Never suppress warning sounds to create a surprise; visual alternatives are needed when sound is muted. Do not add rapid strobe effects as a substitute for suspense.

### P6 — Elites, bosses and environmental changes

Defer geometry-changing work until pacing and enemy coordination are validated. Reuse existing rigs, wounds and attacks where feasible. Proposed elites: a Stalker runner with a readable acceleration tell; an Alpha K9 with staggered pack starts; a Screamer that signals a pending group (from the existing wave budget, not infinite summons); a Warden brute with specifically defined breakable armor zones; and Patient Zero as a staged mutant encounter. These are concepts, not current abilities or verified mesh/animation support. Existing injury and wound systems are not equivalent to a finished boss armor or weak-point mechanic.

Define each elite's state machine, visual identifier even with gore disabled, health/damage profile, attack tells, interruption/counterplay, spawn eligibility, budget cost, reward and cleanup. No invulnerability-only phase or mandatory upgrade. Cap adds and simultaneous special attacks. Test with every weapon, including a low-resource recovery scenario, before adding periodic boss milestones.

Environmental concepts, with explicit dependencies:

- **Blackout:** separate temporary lighting state from permanent generator purchase; update affected lighting/HUD/ambient cues consistently. Power never disappears from the player's ownership state.
- **Steam rupture:** bounded visibility obstruction in an authored pump-area lane; keep escape landmarks and attack tells readable; profile translucent rendering on mobile.
- **Emergency lockdown / real barricade breach:** author a new traversable opening and approach rather than pretend the current sealed wall opens. Update rendering, movement, projectiles, blast occlusion, both navigation grids and links, and valid spawn candidates as one coherent transition. Check reachability of player, both enemy clearance classes, required stations and escape routes before applying a closure. Do not close on occupants; defer unsafe transitions; restore baseline on reset.
- **Distress transmissions / false calm:** use scheduled, bounded lulls and truthful encounter warnings. Never hide required contact information or fabricate a clear state while enemies remain.

Existing navigation edges are cached for static obstacles ([src/simulation.js L1060-L1092](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/src/simulation.js#L1060-L1092)). A moving door or traversable barricade cannot be implemented safely by changing only visible meshes. This is why such features are not part of the initial director patch.

## 4. Architecture and delivery sequence

| File | Proposed change |
| --- | --- |
| `src/wave-director.js` (new) | Pure configuration, seeded plan generation, eligibility, pacing/pressure state and bounded scheduling. No Three.js, DOM or audio dependencies. |
| `src/simulation.js` | Authoritative integration, successful-spawn acknowledgement, counters, pause/reset, director events/snapshot; later role-based pursuit. |
| `src/main.js` | Round identity and warning UI, director state passed to presentation without changing gameplay authority. |
| `src/encounter-audio.js`, `src/audio.js` | Smoothed intensity and cue priority; preserve existing spatial audio, ducking and voice budgets. |
| `src/world.js` and sector modules | Later authored zone metadata, lighting effects and validated geometry transitions. |
| `tests/wave-director.test.js` (new) | Pure deterministic planner and scheduling properties, budget and modifier eligibility, liveness and reset. |
| Existing simulation, pursuit, infected, encounter and presentation tests | Preserve regression coverage; extend for new integration, touch warnings and environment transitions. |

Deliver in small, independently reviewable changes: baseline diagnostics → fixed-budget director behind a development toggle → composition modifiers → measured behavior improvements → independent economy experiments → presentation/elite/environment expansion. Keep default baseline intact until the respective release criteria are met. Update design notes, player-facing README and build checks when behavior actually changes.

## 5. Verification and release gates

Existing tests inspected (not rerun here):
- [tests/simulation.test.js L91-L117](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/simulation.test.js#L91-L117) tests early progression and pause; [tests/simulation.test.js L252-L292](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/simulation.test.js#L252-L292) tests damage cooldown/recovery, round-clear rewards, progression and bounded ammo pickups.
- [tests/infected.test.js L25-L38](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/infected.test.js#L25-L38) asserts the first crawler, forced K9 and forced mutant, plus first-wave visual diversity. It does not assert a guaranteed round-four brute. [tests/infected.test.js L208-L239](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/infected.test.js#L208-L239) exercises K9 and mutant telegraphs, cover and interruption.
- [tests/zombie-ai.test.js L25-L78](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/zombie-ai.test.js#L25-L78) covers regional fallback, disconnected budgets and pitch-independent arrival; [tests/zombie-ai.test.js L80-L113](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/zombie-ai.test.js#L80-L113) covers pursuit near cover and stagger.
- [tests/pursuit-physics.test.js L46-L81](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/pursuit-physics.test.js#L46-L81) checks authored spawn clearance and station reachability; [tests/pursuit-physics.test.js L265-L287](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/pursuit-physics.test.js#L265-L287) covers deterministic spread and retry; [tests/pursuit-physics.test.js L401-L412](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/pursuit-physics.test.js#L401-L412) covers concealment and arrival reservation.
- [tests/encounter.test.js L19-L37](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/encounter.test.js#L19-L37) covers music activation and wave clear; [tests/encounter.test.js L38-L90](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/encounter.test.js#L38-L90) covers radio resume and cue lifecycle; [tests/encounter.test.js L167-L179](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/encounter.test.js#L167-L179) covers K9 warning ducking.
- [tests/darkness.test.js](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/tests/darkness.test.js) protects the authored dark lighting balance. [docs/LISTENING-VAULT.md L22-L55](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/docs/LISTENING-VAULT.md#L22-L55) contains prior fixture/browser measurements with stated limitations, not proof of performance for a new director.

**Required automated checks before implementation release**

1. Run the existing `npm test`, `npm run check` and `npm run build` scripts (see [package.json L5-L9](https://github.com/dovvnloading/Endless-Zombies/blob/161bea1fb717f71e60cd982ad6ea85e26b2b3fb6/package.json#L5-L9)); maintain existing assertions unless a deliberate, documented ruleset change requires an update.
2. Test boundary rounds 1–5, 15–16, 18–19, 20–21, and long-run rounds 30/50/100. Assert budget and cap invariants on every step, no duplicate spawns/rewards, no negative timers, no clear with pending slots. Exercise multiple seeds, not only a constant RNG.
3. Verify deterministic results with identical seed, inputs, initial state and update sequence. Test supported frame delta variations separately; do not assume bit-identical outcomes for arbitrary time partitions.
4. Force invalid and occupied anchors, all-heavy/capped-species attempts, close visible placements and transitions between every sector. Preserve retry budget; prove legal fallback on authored map and no impossible navigation/attack shortcuts. Verify eventual clearance under a scripted kill strategy on reachable maps; deliberately impossible fixtures must report blockage without falsely clearing.
5. Test phase timing at pause/unpause, reset, death, last enemy and vault playback. No additional combat event after fatal damage in the same tick. Ensure special modifiers cannot soft-lock power, ammo or station access.
6. Check enemy cues with sound off, gore off and reduced motion, both keyboard/mouse and touch. For environment changes, verify opening/closing movement and projectile geometry, both clearance grids and blast occlusion against visible state.
7. Check the staged GitHub Pages build as well as direct source serving; new module imports and any new assets must resolve.

**Required comparative playtesting**

Use baseline and candidate builds at matched scenarios with recorded seeds and starting gear. Include ordinary early progression, midgame and capped late-game waves, low-resource fixtures, and all four sectors. Counterbalance order where possible to reduce learning effects. Include both keyboard/mouse and touch, a range of skill levels, and representative physical desktop/mobile hardware. Capture deaths, duration, damage, ammo/salvage, perceived challenge, suspense, fairness and fatigue; record frame-time distributions and audio/HUD issues.

A proposed release gate is: zero known budget/collision/reachability regressions, no unavoidable damage introduced by spawn or scripted modifier rules, no loss of critical warnings, no material frame-time regression against a pre-agreed device-specific budget, and evidence of improved challenge or variety without unacceptable increases in perceived unfairness or fatigue. Establish quantitative targets and acceptable regression margins from the baseline before comparing candidates; do not choose them retrospectively to make a favored design pass. Report uncertainty and tradeoffs if samples are small or results disagree. More deaths, longer rounds and higher enemy counts alone are not success criteria.

## 6. Decision

Start with instrumentation and a small finite-budget wave director that varies pacing and composition while retaining the existing combat, navigation, performance guardrails and economy. Make early waves a stable baseline. Add explicit encounter identities and role-based behavior only after demonstrating correctness. Tune late-game count, economy, audio, elites and geometry independently using the evidence collected.

The verified problem is limited to the plateau of configured numerical scaling and the absence of dedicated wave-level pacing/role planning in the reviewed code. Whether those characteristics harm enjoyment is not established. The proposed changes are hypotheses with verification gates, not claims of proven improvements. This document intentionally replaces unsupported impact scores, assumed player habits, untested balance prescriptions and claims of guaranteed difficulty with source-backed facts and testable proposals.
