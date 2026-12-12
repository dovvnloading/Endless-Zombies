# Kaltvar relief line

## Playable brief

The archive has a recording of patient 117. An empty bed in the next building is still calling the desk. Trace the last transfer from the ward to the night train and get the recording on the air.

The rounds and the route advance independently. An early run can stay in the receiving hall to earn salvage. A fast run can work through several shutters in a single wave. The current task stays on the HUD and the pause survey shows a route through open doors. North is to the left on the survey. Amber marks the objective, red shutters are locked and green crossings are open. A marks supplies, + marks medical care, P marks power and U marks the upgrade bench.

## Route and decisions

| Sector | What to do | What changes |
| --- | --- | --- |
| I · Receiving hall | Spend 1,000 salvage at the generator. | Both exits to the transmitter unlock. The generator becomes a charging station. |
| II · Transmitter | Tune the carrier and stay within six metres of the controls for seven seconds. Retreating pauses the tuner. | Arrivals concentrate in the hall during tuning. Both pump doors open on lock. |
| III · Waterworks | Release the intake and return in either order. | Steam slows pursuers on the grated bridge for nine seconds. Both archive exits open. |
| IV · Listening vault | Wind both lathes and play the master cylinder. | Only infected in the vault stop to listen. Both ward doors open and the night office starts ringing. The playback can still be reused in later rounds. |
| V · Isolation ward | Answer the telephone. Find the wrist tag on the gurney under the red lamp and punch it out at the transfer desk. | The ward lights dim. Handing in the tag opens the platforms and the service tunnel back to the transmitter. |
| VI · Night platform | Throw the west points, cross to the signal box and dispatch the train. | Survive the 5.6 seconds it takes the train to clear the route. Two gates unlock onto the antenna court. |
| VII · Antenna court | Start the distress call. Accumulate 20 seconds inside the 14-metre ring during live waves. | Intermissions and retreats pause the signal. A completed broadcast opens the freight return, restores health and cell charge, and grants 150 maximum health for this run. Endless rounds continue. |

Alarms draw the next scheduled arrivals toward the player’s sector. They share the ordinary encounter budget and live population limit. Leaving a sector can be useful when a corridor is crowded. The infirmary, parcels counter and civil defence store let the player resupply on the east side. Starting over relocks the line and clears the bonus.

## Between stations

The environment remembers the first approach in each run. The order comes from the player's route. Each event owns a short stretch of time, so crossing the same path again leaves the player listening for real contacts. The disturbances use the simulation clock and the existing audio mix. They spend no horde slots and never move the player or change cover.

| Passage | Source and visual cue |
| --- | --- |
| Freight crossing | Trolley wheels skate along the conveyor. The empty coats swing in succession. |
| Transmitter aisles | The nearest horn tracks the player. A lower reply comes from across the carriage. |
| Reservoir rail | Fingers close around the lower rail. A wet sleeve disappears beneath it. |
| Listening bays | A face and hands strain against an acoustic membrane below the drying records. |
| Isolation bays | One shroud lifts at the chest. The bed rattles and the fold collapses. |
| Platform | Knocks rise from the nearest luggage cart. A heavy case jumps against its catches. |
| Service tunnel | Wet footprints advance from the far exit as the lamp guards fall into shadow. |
| Court wall | Thunder rolls across the trees. Light behind the parapet reveals a row of figures. |

Reduced motion holds moving props still and suppresses changing lights. The pause menu freezes progression. Restarting a run clears the remembered approaches.

## Production checks

* `tests/signal-route.test.js` checks the production layout at every lock state, passage for both pursuit sizes, blocked sight, station order, pause, rewards, replay and the return route. The traversal provides salvage, extends the intermission and isolates the final timer from combat. Separate tests run live pursuit in the new sectors and check the bridge slowdown.
* Use **Render route stills** on GitHub with the district option for High-preset views of the junctions and events. The bake option also rebuilds floor contact and indirect light from the assembled geometry. Compare the stills before installing the two PNGs from the `district-light` artifact. The review harness poses the events for visibility.
* On the development branch, `[play-check]` requests a separate smoke check of the production game, HUD, pause survey, small landscape layout, resume and return to menu. The browser closes after capture. Hosted software rendering does not measure a player's GPU performance.
* The **passages** option on **Render route stills** uses marked events at player height. Check the gurney from each end, both sides of the service tunnel and the storm edge with and without sky illumination. `[passage-bake]` regenerates lighting first. `[trace-atlas]` builds the single-channel coverage masks for the seasonal growth, wear and traces without opening the game.
* `tests/passage-cues.test.js` drives normal walking inputs along the indicated route during an extended intermission. It also checks the optional shortcut from both directions, per-run event state, sound scheduling, sheet clearance at rest and under tension, and sight through each side door.
