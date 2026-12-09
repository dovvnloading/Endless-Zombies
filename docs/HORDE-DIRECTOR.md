# DEAD SIGNAL — Horde Director
## Feature brief
Turn the existing endless survival loop into authored encounters with cadence, readable threats and brief recovery opportunities, without adding an asset dependency, modifying enemy health/damage, or replacing the existing renderer and AI. This implements the bounded director and a subset of encounter identities proposed in [the wave audit](WAVE-DESIGN-AUDIT.md). All numerical tuning is an initial design choice, not measured balance.

## Player experience
Rounds 1–4 retain their original compositions, introductions and timing. In round 5 the player receives a named field transmission and the round instrument shows the current incoming group. Three encounter identities cycle deterministically, including beyond round 21:

| Round | Encounter | Composition | Between-group delay | Intra-group cadence |
| --- | --- | --- | --- | --- |
| 5, 8, 11… | THE HUNT | Runners and K9s with slower support | 2.10–2.55 s | 0.72 × legacy interval |
| 6, 9, 12… | THE BREACH | Mixed groups with brutes and mutants | 2.80–3.25 s | 0.68 × legacy interval |
| 7, 10, 13… | DEAD FREQUENCY | Lower-pressure opening and mixed surges | 4.00–4.45 s | 0.60 × legacy interval |

All intra-group intervals are at least 0.28 seconds. The first group waits 1.4 seconds. Each later group is announced by a short radio-carrier cue and an INBOUND HUD state at 1.25 seconds before its earliest scheduled arrival. Actual arrival can be delayed by the living cap or placement. The final group may be shorter to fit the budget exactly. Existing threats remain dangerous during a lull.

The instrument shows group index/count and LULL, INBOUND, SURGE, PENDING (alive cap), ROUTE BLOCKED (placement retry), or SWEEP (all slots delivered; enemies remain). The next encounter is previewed during the 12-second intermission. No timing-critical information is audio-only, and no new flash or camera motion is introduced. The existing remaining-contact count always stays visible.

## State and architecture
- `src/wave-director.js` — dependency-free pure plan generation, deterministic squads, per-slot species caps, once-per-group warning, bounded recovery and candidate spread. It owns no simulation time.
- `Simulation._nextWave` creates the plan once, stores the director and retains the legacy budget. `waveSlot` is the number of accepted spawns; only a successful existing spawn transaction decrements `unspawned`. The director does not add an independent population.
- The scheduler decrements its existing simulation timer, attempts at most one spawn per substep, and applies the returned delay. Four or more living contacts within 7 units at a group boundary add exactly 1.2 seconds once. There is no health, ammo, damage, kill-rate or skill-based hidden scaling.
- Existing spawn legality and concealment filtering run before the director prefers a direction at least 60 degrees from the previous accepted arrival. No legal alternatives means the original candidates remain. Close fallback arrivals within 5 units receive the normal 0.65-second surfacing tell.
- K9 (3), brute (2) and mutant (2) caps count living arrivals. A capped or twice-rejected desired type is replaced by a shambler in that same slot. Retry interval remains 0.5 seconds; persistent impossible maps retain their budget and expose ROUTE BLOCKED. No new path searches are introduced.
- The director is removed on clear/reset. Pause and death stop simulation time and therefore spawning and warnings. HUD snapshots and the audio event are one-way presentation.

## Budget and economy invariants
Total = min(60, 6 + 3 × (round − 1)); concurrent living cap = 30.
Accepted slots + unspawned = total; remaining = living + unspawned.
No changes to health, speed, damage, salvage, drops, grenade grant, station prices, vault, intermission or record storage. Old personal records remain available, but the changed round-5+ pacing means records across versions are not strictly comparable. The fixed rotation is an intentionally readable first implementation rather than a randomized or player-personalized ruleset.

## Example intended flow
Round 5 (18 contacts) has four groups: 4 / 5 / 5 / 4. Each successful arrival advances the current group by one slot. After the fourth contact, the next group waits 2.10 seconds, plus optional 1.2-second proximity recovery. The next warning is emitted once during that gap. If the living cap is reached, the scheduler waits without discarding contacts. After slot 18 the HUD shows SWEEP until every enemy is dead.

Round 7 (24 contacts) opens with four mixed contacts, pauses, then sends six faster mixed contacts. Unlike a round-clear intermission, the lull never pays rewards, replenishes grenades or freezes infected.

## Verification
Automated tests in `tests/horde-director.test.js` cover the unchanged opening, finite plans across hundreds of rounds, composition identity, special caps, arrivals, retry fallback, bounded proximity relief, warnings, phase transitions, directional spread, wave completion, reward preservation, pause/death/reset and impossible maps. A production-map regression in `tests/pursuit-physics.test.js` exercises real collision and spawn routes from Receiving and the Listening Vault.

Run `npm run check`, `npm test` and `npm run build`. The normal pull-request workflow runs static checks and the full test suite. For visual/audio acceptance, serve with `npm start` and play rounds 1–10 with keyboard/mouse and touch. Verify the wave title, compact HUD, muted warning visibility, quiet carrier under creature tells, first contact timing, readable close arrivals and station access. Then simulate/play a late wave (24+) and compare wave duration, survival, resource economy and frame times against main. Automated scheduler tests do not establish player enjoyment, device performance or subjective AAA quality.

## Explicitly out of scope
New bosses, blackout lighting, map geometry changes, new models, difficulty modes, dynamic music remixing and mid-run persistence. These should not be bundled into the pacing experiment; add only if playtests justify them.
