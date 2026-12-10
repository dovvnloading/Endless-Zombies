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
