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

## Production checks

* `tests/signal-route.test.js` checks the production layout at every lock state, passage for both pursuit sizes, blocked sight, station order, pause, rewards, replay and the return route. The traversal provides salvage, extends the intermission and isolates the final timer from combat. Separate tests run live pursuit in the new sectors and check the bridge slowdown.
* Use **Render route stills** on GitHub with the district option for High-preset views of the junctions and events. The bake option also rebuilds floor contact and indirect light from the assembled geometry. Compare the stills before installing the two PNGs from the `district-light` artifact. The review harness poses the events for visibility.
* On the development branch, `[play-check]` requests a separate smoke check of the production game, HUD, pause survey, small landscape layout, resume and return to menu. The browser closes after capture. Hosted software rendering does not measure a player's GPU performance.
