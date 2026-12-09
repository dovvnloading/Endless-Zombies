# DEAD SIGNAL — Horde Director
## Feature brief
Turn the endless survival loop into authored encounters with cadence, readable threats and brief recovery opportunities, without adding asset dependencies, changing enemy health/damage or replacing the existing renderer and AI. Numerical tuning is an initial design choice, not measured player balance.

## Player experience
Rounds 1–4 retain their original compositions, introductions and timing. Rounds 5–7 introduce the three encounters in order. From round 8, each three-round regular deck contains one of each identity, with no adjacent repeat across deck boundaries. Every tenth round is Containment Failure, a milestone outside that regular deck. The per-run 32-bit seed also varies support squad order and within-squad entry order; the first squad retains each encounter's signature. The planner is deterministic for a given seed and round, requires no stored history, and stays bounded even far beyond round 21.

| Introduction | Encounter | Composition | Between-group delay | Intra-group cadence |
| --- | --- | --- | --- | --- |
| 5 | THE HUNT | Runners and K9s with slower support | 2.10–2.55 s | 0.72 × legacy interval, floor 0.34 s |
| 6 | THE BREACH | Mixed groups with brutes and mutants | 2.80–3.25 s | 0.68 × legacy interval, floor 0.42 s |
| 7 | DEAD FREQUENCY | Lower-pressure opening, rapid mixed surges | 4.00–4.45 s | 0.60 × legacy interval, floor 0.28 s |
| 10, 20, 30… | CONTAINMENT FAILURE | Warden and mixed escorts | 4.00–4.45 s before signal | 0.74 × legacy interval, floor 0.38 s |

The first group waits 1.4 seconds. Subsequent groups display an INBOUND countdown and emit a short carrier cue around 1.25 seconds before the earliest arrival. A full living cap suppresses stale warnings: once capacity returns, a delayed slot gets a fresh 1.25-second warning, including mid-squad. This is not an additional spawn. Obstructed routes retry the same slot every 0.5 seconds without warning spam. The final group may be shorter to fit the exact budget.

The instrument displays total remaining and active contacts (living enemies, including arrivals), current group and LULL/INBOUND countdown, SURGE, HOLD (cap), RETRY (placement), or SWEEP (all slots delivered). HOLD/RETRY never promise a time. The next encounter is previewed during intermission. A dedicated polite live region announces warning events, not every countdown tick. Capacity-recovery announcements include the remaining unspawned wave count so successive warnings within the same group still change the live-region text. No new flash or camera motion. The field manual explains that lulls are not clears.

## State and architecture
- `wave-director.js`: pure plan generation, counter-based deck and squad variation, caps, scheduling decisions, once-per-group warnings, cap recovery, bounded relief and directional preference. No combat clock or spawn transactions owned here.
- `Simulation`: on first directed round, draw one seed from its injected RNG (or use explicit `directorSeed` for reproducible QA); later plans/previews consume no random draws. Rounds 1–4 are unaffected. Reset discards the run seed; debug mode reports it and accepted slot count. Commit accepted spawn, budget, remaining and next delay before synchronous spawn event. Pause/death/reset do not advance director time.
- A group boundary may add 1.2 seconds once when at least four exposed living contacts within 7 units can threaten the player. Arriving, vault-held and horizontally occluded contacts do not count. No health, ammunition or skill-based stat scaling.
- Existing spawn collision, radius, separation, connectivity, and concealment are authoritative. If regional candidates are all close (at most 5 units), first try legal distant anchors in other regions. When no distant anchor is legal, prefer points within 0.25 units of the furthest legal close candidate and retain the 0.65-second surfacing tell. A close K9 receives 0.75 seconds of additional special-attack grace after surfacing. A quiet directional scrape reinforces the tell; it is rate-limited and obeys mute/pause. Prefer directions at least 60 degrees from the previous accepted arrival within valid candidates.
- K9 (3), brute (2) and mutant (2) caps count living arrivals. Capped or twice-rejected types fall back to a shambler in the same slot. Persistent impossible maps retain their budget and show RETRY. No per-enemy pathfinding added; direct exposure checks run only at group boundaries, and extra candidate search only for close regional fallbacks.
- `horde-hud.js` formats status and accessible event copy independently of the DOM. Existing audio engine emits bounded cues and continues to prioritize existing creature and combat systems.

## Containment Failure and coordinated tactics
A milestone wave has exactly one planned Warden, the first brute slot, with the ordinary brute's health, speed, damage, armor cells and rewards. Its non-gore ochre armor distinguishes it from other infected; the shared hit/render pose raises its surviving arms during a 1.35-second signal. If it has a clear view of the player within 12 units, is outside ordinary melee range, has at least one forearm for a readable tell, and a later group has enough lull time, the Warden can begin one signal. A Warden that loses both forearms before signaling cannot accelerate a group; it retains ordinary pursuit and damage behavior. Any positive damage or breaking sight/range cancels it immediately and permanently for that wave; a capacity/placement hold or stale group also interrupts the signal. Playing the master needle in the Listening Vault disrupts a signaling Warden inside the held region without changing the normal five-second hold or granting a new reward. A successful signal shortens the pending group's delay only to 1.29 seconds, preserving the normal inbound warning. It never adds enemies, changes attack damage, removes the intermission or grants bonus salvage. If no brute can legally spawn, the original fallback consumes its slot and the HUD indicates no Warden contact.

The Hunt and Containment Failure assign at most two living runners a predictive interception role. They use smoothed actual player displacement, no future inputs, and lead by at most 2.4 units on directly walkable routes; blocked, close, distant, stopped or wounded cases fall back to ordinary pursuit. Directed waves share a single major-special commitment gate with a 1.65-second minimum spacing, including K9 coils/lunges, mutant heaves and Warden signals. Existing committed attacks, including vault-held ones, retain their animation and counterplay. Introductory rounds remain unchanged. No new navigation fields or enemy stats are introduced.

The authored soundtrack from PR #79 remains independent of combat pressure, group phase, and Warden state. Its existing time/round cue sheet and independent music volume are preserved. Directional Warden tones and the incoming-group carrier cue stay on the effects bus; warning and Warden status copy remains visible without sound. No flashing cues, new recordings or extra camera shake are added.

## Budget and economy invariants
Total = min(60, 6 + 3 × (round − 1)); concurrent living cap = 30.
Accepted slots + unspawned = total; remaining = living + unspawned.
No changes to enemy health, movement speed, attack damage, salvage, pickups, grenade grant, station prices, permanent power, vault, twelve-second intermission or record storage. Old records remain available, but round-5+ pacing differs across versions; cross-version records are not strictly comparable.

## Example flow
Round 5 has 18 contacts in groups of 4 / 5 / 5 / 4. After contact 4, the next group waits 2.10 seconds, plus optional 1.2-second proximity recovery. The group warning precedes the next spawn; if the living cap blocks it, a new countdown begins when capacity returns. At slot 18 the HUD shows SWEEP until every living enemy dies. Round 7 begins with four mixed contacts, then leaves a longer lull before a faster six-contact surge.

## Verification and release gates
- `tests/horde-director.test.js`: legacy introductions, deterministic deck coverage and no-repeat properties, seed/preview stability, finite plans across hundreds of rounds, late cadence floors, cap/retry and warning lifecycle, close-arrival selection, atomic event snapshots, readable HUD, pressure eligibility, full-budget delivery, real pursuit and repeated kills, pause/death/reset and rewards.
- `tests/pursuit-physics.test.js`: existing production-map scheduling regression from Receiving and the Listening Vault.
- `tests/weapon-audio.test.js`: cue rate limits, stereo direction, mute, pause and locked audio.
- `tests/horde-tactics.test.js`: milestone budget, Warden armor/pose, interruptible signal, immediate sight loss and actual archive playback counterplay, cap and visibility safeguards, real interceptor pursuit, coordinated attack gate, pause/reset and HUD. `tests/infected.test.js` checks a real projectile against the raised, gore-off Warden mesh; `tests/pursuit-physics.test.js` delivers a complete milestone budget from each of the four authored bunker sectors. `tests/encounter.test.js` verifies horde/warden effects never call the authored soundtrack director, and the complete staging test checks both modules.
- Run `npm run check`, `npm test`, `npm run build`. The pull-request workflow executes static and full gameplay tests. Actual human playtesting remains a release gate: desktop and touch HUD at minimum supported viewports, audio intelligibility with and without music/gore/reduced motion, station access, first contacts, late-wave duration, ammo/salvage and frame-time comparison against main. The automated tests are not a measure of player enjoyment or device frame rates.

## Out of scope
Additional boss archetypes, blackout lighting, map geometry, new model rigs, difficulty modes, additional music stems and mid-run persistence. Validate pacing before broadening the feature.
