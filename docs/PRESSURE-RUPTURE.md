# Pressure Rupture — gameplay and validation plan

## Intent

Create a mid-fight repositioning decision, not another enemy or a health multiplier. The bunker has already lost containment; failing pressure lines turn familiar defensive positions into temporary hazards. A capable player can use the event to thin a pursuing pack.

## Rules and tuning

- Rounds 1–5: unchanged. Rounds 6–11: at most one warning per wave. Round 12 onward: at most two.
- First opportunity at 14 simulation seconds into a wave; 28 seconds between resolved/canceled warnings. Retry a failed eligibility check after 2 seconds.
- Require three living, surfaced infected and at least one within 10 m on a clear movement line. A 24-direction collision-checked search must find a straight escape beyond the 3.2 m radius, including player clearance. The scheduler does not inspect ammunition, health or difficulty.
- Lock the rupture origin at the player's current coordinates. Warn for 3.4 seconds (enough to walk out even while aiming), with a distinct last-second audio cue. No tracking, no new enemies, no random draw for scheduling.
- Apply a single radial burst to exposed occupants, using the existing shot collision test for solid cover. Damage falls from 42 to about 21 for the player and from 110 to about 55 for infected. Existing player hit immunity, normal infected death/reward accounting and night-vision unlock apply. No grenade expenditure, extra board destruction or corpse damage.
- A separate HUD panel stays visible through other announcements, shows a countdown and indicates current exposure. Environmental hits do not impersonate weapon hitmarkers; a single post-burst salvage/kill popup reports the total earned. The pooled amber floor ring is unlit, depth-tested and non-flashing; audible warnings are supplementary.
- Intermission, game over, reset and world replacement clear the pending hazard. Pause freezes simulation time. Archive playback cancels a pending warning (without refunding the budget) and suspends scheduling.
- Keep AI lab comparisons isolated by disabling this mechanic in the lab only. Normal runs enable it.

## Implementation plan

1. Add a small deterministic scheduler and pure escape/exposure/damage helpers.
2. Advance it at the end of active wave simulation steps, after ordinary wave accounting; resolve damage via the existing authoritative methods.
3. Reuse existing blast presentation and add a pooled warning marker, persistent HUD, and short procedural audio cues.
4. Add automated scheduler and simulation regression tests. Verify round gates, caps, pause/reset, retry, stationary danger versus escape, walls, kill/reward accounting, and interaction with wave completion and archive playback.
5. Run the existing validation/build/AI lab workflow and manually check the browser on desktop and touch, both torch and night vision, reduced motion, pause and death. Tune only after playtesting; the current timing/damage values are initial balance targets.

## Manual playtest acceptance

- Start a run, reach round 6, keep three contacts alive near the player until an eligible warning. Confirm the ring stays at its original location when moving, the HUD remains legible and the last-second cue is audible.
- Walk out without sprint; verify no damage. Repeat by remaining in the ring, and by taking solid cover.
- Lead pursuing infected into the zone; ensure affected enemies take damage only once, kills count normally and the finite wave budget remains correct.
- Pause with a warning active, wait, resume: countdown is unchanged. Clear the wave, die, use archive playback, and start a fresh run: no stale warning or marker.
- Test compact touch layout, all graphics presets, reduced motion and muted sound. No new assets or network requests are required.
