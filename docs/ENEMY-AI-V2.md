# Enemy AI v2 — first experiment

This is a deliberately scoped experiment starting at round five. Rounds 1–4, spawn budgets, health, speed, damage immunity, existing special attacks, and the player-centered flow fields remain unchanged.

- A stable role assignment refreshes every 0.4 simulation seconds. At most two runners aim at a bounded forecast of the player's actual recent displacement; both the forecast and approach must pass the existing clearance checks. Unreachable intercepts fall back to pursuit. This is open-space prediction, not cross-room alternate pathfinding.
- K9s alternate flank direction by living pack order and only one can wind up or commit a pounce at a time. A frozen committed hound conservatively holds the slot until the existing vault freeze ends.
- Ordinary melee gains a species-specific windup, committed facing, range/arc/cover recheck at impact and short recovery. Melee, shotgun hits and headshots interrupt a windup. Existing limb scaling is recomputed when striking. The pose is sampled by both the renderer and ray intersections; an existing positional taunt provides an audio cue.
- Barricade strikes and early-round melee are unchanged. Ordinary attacks keep the existing global hurt cooldown and receive no extra damage.

## Validation

Run npm run check and npm test. New focused tests cover role selection, blocked forecasts, windup/counterplay, interruptions and pack pounce exclusivity. Verify with physical playtests before considering changes to HP, speed, attack frequency or wave budgets. In particular, inspect doorway congestion, crawler and injured-enemy tells, mobile performance, and whether the round-five rules transition feels natural.

## Next experiments

Shared alternate waypoint navigation and attack position reservations; perception and bounded last-known-position searches; fair spawn and wave director pacing. Do not make route-blocking omniscient or add unbounded enemy counts.

## Phase 2 — tactical routes (round 7+)

- A maximum of four tactical route searches every 0.4 simulation seconds, each capped at 384 grid expansions and a distance bound. A* uses the existing swept-link graph and connects exact endpoints through reachable centers; short lookahead only follows swept-clear segments. Runner forecasts can now be approached around intervening cover. At most two additional flankers reserve distinct peripheral destinations; most infected retain the existing pursuit. Injured, frozen and committed enemies are excluded. Failure or an obsolete route falls back to ordinary pursuit.
- A local stall monitor watches attempted progress, not idle or attack animations. After 0.6 seconds of blocked movement, it discards the tactical route, tries a collision-checked lateral recovery point, and temporarily suppresses reassignment. No teleporting or collision bypass.
- Nearby new attack commitments have a 0.18-second start gap and a two-commitment limit. This includes swipes, heaves and pounces; an attack already underway is not cancelled. Existing pounce exclusivity and damage immunity remain. Vault-frozen or distant attackers do not occupy the general start budget, so thawing can briefly exceed the new-start limit.
- A concealed close fallback spawn (under five units) receives the existing 0.65-second arrival delay. Spawn slots and fallback connectivity remain unchanged; this does not promise a hard minimum spawn distance.

New tests cover alternate routes, unreachable goals, actual runner detours, distinct flank reservations, legal shortcuts and sidesteps, staggered attack starts, close arrivals and reset. Physical gameplay and device performance still need verification. The chosen caps are experiment parameters, not established balance targets.

Additional regressions simulate temporary blocked motion and a 30-infected mixed horde for eight seconds. These check legal recovery movement, finite coordinates, clearance and route-search caps, not device frame rate. The first two commits passed GitHub Actions static validation and the full Node simulation suite; see the pull request for the latest commit's CI status.

## Phase 3 — senses and personalities (round 9+)

- Species-specific view cones, visual distances, near-contact detection and height-aware sight rays. Power modifies visibility as a coarse proxy, not actual light sampling. Occluded pursuit uses a snapshot of the last known point, rather than the live player coordinates. The ordinary wave flow is explicitly re-enabled after a bounded period without visual contact (2.5 s during cleanup, 6–9 s after detection, or 1.25 s initially with no stimulus), so wave completion is not dependent on searching for a lost infected. The detection sample is approximately 0.20–0.25 s.
- A 40-event sound buffer with a 1.4 s lifetime receives real shots, explosions, melee, repairs, actual walking/sprinting distance, and mutant calls. Walls attenuate hearing; sound investigations point to the actual sound source, never a hidden player. Hearing is an approximation rather than an acoustic path simulation. Mutant callers emit only on visual acquisition, with local and global cooldowns; hearing a call cannot trigger a call chain.
- Local memory and up to two search points. Up to two shared-budget investigation routes are planned per planning interval, preserving the total four-route/384-expansion limits. Inaccessible investigations eventually fall back to the wave pursuit. Tactical intercepts and flanking require recent visual tracking and current unobstructed horizontal contact; the rally state does not use forecasts.
- Eight deterministic species-biased personalities, affecting hearing, pursuit persistence, pace, acceleration and turning. Ambusher crawlers can wait briefly near cover, then surge briefly on reacquisition. Heavy types turn more slowly; attacks still commit to their original heading and injuries still modify movement. A short crawler burst is capped at 1.12x the usual movement rate; no HP or damage changes. The pose sampler supplies a low ambush pose and existing positional creature vocals are reused.
- Listening Vault freezes perception timers and movement with the existing local pause; sounds expire in world time and are not replayed on thaw. Reset and world changes clear sensory noise and route state. Rounds 1–8 retain their previous behavior. Tuning is provisional and must be playtested, especially on mobile and in the final rooms.

### Perception refinements

A fresh sound can begin a new bounded investigation after fallback pursuit (2.5 s of rallying, or immediately for a never-detected enemy). Cleanup disables this renewal to keep waves moving. Current visual tracking rechecks horizontal clearance and the sight ray before using live coordinates. Stalker/ambusher personalities are prioritized for flank assignments; mutant calls have a shared anatomical vocal pose. Frozen vault K9s do not reserve the pounce slot for active hounds elsewhere after round nine (thawing may briefly overlap existing commitments). Added deterministic regressions for all sensory transitions, pose-independent movement limits, cooldowns, wave liveness and a 30-enemy stress scenario. These are headless behavior tests, not a substitute for live gameplay.

The perception regressions also cover an injured survivor's anatomical gait, plus actual round-nine wave spawning, sensory movement, collision and wave accounting in all four authored bunker sectors using the existing headless production-map builders. This is not a graphics or subjective gameplay test.

## Adversarial review — correctness before new features

- Visual awareness and movement clearance are separate: tall infected may see over low cover and choose navigation rather than stalling at an outdated position. Current range, cone and sight are checked before using live coordinates. Round-nine intercepts now estimate velocity from consecutive visible samples, not global player motion; hidden/reacquired targets reset the estimate. Visually tracking infected skip unnecessary sound-occlusion traces.
- Memory locations only count as reached with a clear horizontal approach, preventing investigation from completing on the wrong side of a wall. Identical repeating noise does not restart a completed local search. Investigation routes are retained before admitting new requests; waiting candidates age into the available search slots.
- Stable tactical routes are reused while goals and current position remain compatible, reducing replanning and moving flank targets. Invalid paths still fall back to ordinary pursuit. The four-route and expansion bounds remain. Slow-turning infected turn before forward locomotion; separation remains independent. Attack arbitration starts after the last granted attacker so an early array index cannot always win.
- Advanced K9 pounces start within their actual travel/contact reach and require a tighter facing alignment when perception is enabled. Swept forward contact replaces omnidirectional endpoint bites. Ordinary melee audio gets combat-tell priority rather than a low-priority ambient taunt. No damage or health increases.

All changes are scoped to the draft AI branch. These are code-level fixes; playtesting remains necessary for tuning, especially angular thresholds, audio intelligibility and pacing.

Regression cases cover low-cover sight versus movement, stale and hidden velocity, thin-wall investigation proximity, repeated stimuli, current cone/range, heavy turning, reusable flank routes, round-robin attack arbitration and K9 reach/contact. Hounds only turn to prepare a pounce when its clearance and cooldown allow, avoiding a face-the-player deadlock around obstacles.

## Phase 5 — bounded encounter director (round 11+)

The director rotates four existing-species encounter identities (The Hunt, The Siege, The Swarm, Dead Frequency), with per-run order derived from the first accepted spawn's existing appearance seed or an explicit directorSeed. Group recipes use the accepted slot index, not the global random stream. Groups of three to five are delivered across ordinary simulation updates, separated by 1.15–2.1 s base relief. Smoothed local pressure (species and distance weighted, excluding vault-frozen enemies) adds at most 2.4 s at each group boundary; low health/ammo do not trigger extra enemies. The 30-live guard and original budget, HP, movement, damage, economy and 12 s intermission remain authoritative. The first ten rounds preserve their scheduler. The HUD announcement names the encounter; no new audio or assets are required.

The director chooses only among already validated spawn candidates, preferring diversified recent bearings and plausible travel distances. Species caps apply to all living enemies including arrivals. Rejected spawns do not advance the recipe or consume budget. After two failed attempts, the slot temporarily requests a smaller shambler and retains the normal 0.5 s retry. Impossible maps still retain remaining enemies rather than falsely clear. The director state is per-wave and only advances in active simulation; a constructor option directorEnabled:false supports baseline comparisons. No adaptive stat multipliers or unbounded enemies. Parameters are hypotheses pending human playtesting.

### Repeatable AI laboratory

Run `npm run ai:lab -- --seconds 30 --seeds 77,91,123` to compare the same six scripted behaviors (camper, runner, ghost, aggressor, cornered, doorway) with fixed-wave and directed-wave scheduling. `--scenario runner` restricts a run. `--round 11` selects the starting round. The report is JSON and contains outcome, accepted/rejected spawns, remaining budget, actual shots/kills/damage, first contact, nearby pressure, blocked movement, route searches, sector spread, phase durations and invariant failures. The test harness uses a finite identical upgraded SMG loadout, real movement and shots, no replenishment or forced kills. The separate wave liveness test intentionally releases enemies to exercise budget completion. Fixture results are comparative diagnostics, not human playtest results or a hardware benchmark. All lab logic stays outside runtime modules.
