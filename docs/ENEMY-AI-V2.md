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
