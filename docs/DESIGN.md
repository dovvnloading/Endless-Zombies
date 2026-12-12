# DEAD SIGNAL — design and architecture

## Intent

The [relief line](RELIEF-LINE.md) connects the original four halls to the isolation ward, rail platforms and outdoor antenna court. The player controls when the next sector opens. A second clock controls the horde. Giving the player two ways back through most thresholds makes it possible to retreat around a crowd, while the broadcast requires a return to the storm court under pressure.

**ENDLESS ZOMBIES: DEAD SIGNAL** is an original, single-player, round-based survival horror game for static browser hosting. The central tension is familiar and readable: a small amount of ammunition, hostile routes into the arena, a short window to recover, and an economy that forces a choice between immediate survival and future power.

The setting is a ruined 1940s military research bunker after a failed transmission experiment. Cold exterior light cuts through damage in the structure. Warm practical lights define equipment and interactable stations. Smoke, suspended particles, wet surfaces, and deep shadows create atmosphere, while enemy silhouettes and station lights keep the game playable.

For visual QA, use the **Render route stills** workflow on GitHub. It runs on an Ubuntu runner with software WebGL and saves the High preset frames and draw counters together in the `route-stills` artifact. The workflow accepts manual dispatch. On `codex/kaltvar-dread` a commit containing `[route-review]` also requests a capture. Regular pushes do not start the renderer. Inspect the stills for clipping, contact, scale and readability. GPU timing on the runner cannot predict player frame rate.

The static reference page waits for an explicit start before it imports the game. The opening reference advances seed 77 for 7.8 simulated seconds with ordinary enemy pursuit. The close-up is posed separately to make head modelling and materials comparable. Floor visibility comes from the assembled scene in `scripts/bake-contact.mjs`, stored in a single linear channel alongside the indirect lighting from `scripts/bake-bunker.mjs`.

Brick courses and mortar relief use metre-scale UVs on continuous panels cut at the openings. The original offline tile generator is in `scripts/bake-freight.py`. Pinched canvas sacks, profiled drums, broken pier corners, quilted partitions and curling chart paper use the sector mesh batches. The barred windows and burst pump coupling share the air clock, which pauses under reduced motion. The wet patches use the same positions for reflections and footsteps. Review the connecting aisles at player height in `scripts/sector-review.html?routes`.

Static non-gory weathering is generated from eight procedural transfer masks shared by four sector meshes. Oil, damp, rust, mineral deposits, abrasion, dust and boot tracks are clipped to the original pavement or wall finish, including the open pump wells. These marks use no collision volumes, layout random draws, per-frame updates or downloaded art and remain visible with gore disabled.

The upper architecture carries sector-specific machinery: hollow extraction trunks and a freight-lift motor house, a transmitter return duct and busbars, suspended pump supply manifolds, and acoustic baffles above the Listening Vault partitions. Primary shells have projectile surfaces; smaller trim shares existing material batches. These structures sit above the combat routes without adding movement obstacles or runtime animation.

A further site-scale landmark pass dresses the exposed roof with broken concrete and reinforcement, extends two original exterior silhouettes into braced exhaust stacks, and adds shuttered observation panels, below-floor pump intakes and explicitly sealed isolation doors on solid walls. These fixtures register primary projectile surfaces while preserving all movement routes and original portals; their warning signs are not interactable stations.

A dense secondary dressing layer distributes period electrical disconnects, inspection hatches, louvers, meter banks, supply cabinets, terminal strips and acoustic jacks across the existing wall and partition faces. Workshop trays, oil tins and kits sit on authored furniture, shallow service covers sit on paved aisles, and rail fasteners, column plates, reservoir railing fittings and archive shelf reinforcement give the larger structures smaller-scale construction detail. The layer uses the original materials and instancing without new motion, lighting, assets or layout RNG.

The environment quality audit separates genuinely tiny decorative cells from structural geometry. Performance mode draws only the essential prefix of each existing material/sector instance batch; High and Ultra restore the original full instance count without reallocating geometry. Original map cells and projectile-bearing shells always remain visible. Weathering floor receivers come from the pavement material itself rather than a thickness heuristic alone, and the blood projector skips optional trim. Mounted fixture tests cover the actual generated reliefs and critical sign, gate, chart and support-column clearances. Equipment faces vary deterministically with damaged slats and broken gauges.

The visual brief is detailed voxel construction with cinematic materials and lighting. Voxel geometry gives the world, enemies, weapons, and fragments a consistent identity. This release does not promise photorealism or the production scale of a commercial AAA game. It provides a complete playable survival loop and an extensible foundation for further authored content.

No proprietary game maps, characters, sound recordings, branding, or engine code are included.

## Player loop

1. Enter with a pistol, two grenades, and starting points.
2. Survive an increasingly dangerous wave through movement, cover, aim, reload timing, and resource use.
3. Earn points for hits, kills, headshots, repairs, and completed rounds.
4. Spend the brief intermission on ammunition, weapons, medical support, repairs, or the generator.
5. Restore power, improve a weapon, and keep the run alive against stronger compositions.
6. On death, review the run and begin again. Personal records persist locally; the run itself does not resume from a checkpoint.

There is no victory condition for the endless mode. Rising difficulty tests how far the player can carry a finite set of systems, with explicit caps on active entities so the game does not accumulate unbounded work.

## Combat and economy

### Weapons

| Weapon | Role | Tradeoff |
| --- | --- | --- |
| M1911 service pistol | Accurate starting weapon; headshots conserve ammunition | Small magazine and modest sustained fire |
| MP40 submachine gun | Continuous pressure against groups and runners | Faster ammunition consumption and wider spread |
| M97 trench shotgun | Strong close-range damage and crowd response | Short magazine, slower cycle, and distance falloff |

Each weapon has its own magazine, reserve capacity, fire interval, reload duration, pellet count, and aiming spread in `WEAPONS`. The simulation enforces cooldowns and ownership. Reload completion transfers existing reserve rounds into the magazine. Switching cancels an unfinished reload without creating ammunition.

Bullets intersect bone-local voxel solids in the current animation pose, including a crouching or airborne K9 and a crawler pulling along the floor. Head, torso, arms and legs resolve independently. A head hit multiplies damage by 2.65. Limb hits deal less immediate damage and accumulate local trauma. Solid world boxes are checked before an enemy hit is accepted, and obstacle height allows a ray to pass over low cover. Headshots award more points and apply a damage multiplier. A shotgun resolves individual pellets with spread and range falloff.

Melee is always available and has a short cooldown, a limited reach, and a facing requirement. It respects cover. Grenades use simulated velocity, gravity, swept 3D collision against cover and arena boundaries, bounces, and a fuse; blasts measure three-dimensional distance to target torso centers, are attenuated by intervening cover, and can injure the player. A grenade clearance envelope is conservatively box-shaped.

### Progression

Six eliminations earn a fully charged pair of infrared goggles for the current run. Press N or tap NV to lower or raise the mount without moving a hand off the weapon. Its wide illuminator helps pick out bodies beyond the white beam, including in the freight hall. The cell lasts one minute. Stowing the goggles recharges them in 90 seconds, or 15 seconds within reach of the restored generator. A flat cell raises the goggles, switches to the torch, and needs 10% charge to restart. Manual stowing restores the previous flashlight setting. F switches directly to the white beam.

The first wave sends two packs of six into the receiving hall. Runners break from each pack, with a crawler in the third slot. The six-kill night vision unlock is available during this first encounter. Each round adds four enemies up to sixty total, with at most thirty alive. Round two guarantees a K9, round three introduces the mutant and brutes can join from round four. The [Horde Director](HORDE-DIRECTOR.md) takes over in round five with announced groups and bounded relief. All rounds rank legal, concealed arrivals by approach distance and recent angles of attack. Run `node scripts/pressure-review.mjs` to measure time to first clear contact and the lab camper's wave outcomes on the bunker layout.

A cleared wave grants a points bonus, replenishes some grenades, and starts a twelve-second intermission. The initial preparation period is shorter. Stations define their prices and positions in the world module, so map layout and economy can be adjusted without moving rendering logic into the simulation.

Power restoration unlocks the upgrade station. Upgrading improves the active weapon once, increasing magazine size and damage. Ammunition can be replenished through stations and pickups. Health recovers after the player avoids damage for a period, with medical purchases and pickups providing additional recovery paths.

The west repair station renders one plank per integrity point, including destruction and restoration on restart. The same authored plank transforms define integrity-gated ray surfaces; destroyed planks no longer intercept shots. Repairs award a small amount of points, have a cooldown, and stop awarding points when the barricade is full. Nearby enemies with unobstructed access face the barricade and spend time attacking intact planks before pursuing a more distant player. The window is still a sealed wall: these planks are a repairable distraction mechanic, not a traversable doorway.

## Runtime architecture

The application ships as native JavaScript ES modules. There is no bundler, npm package installation, runtime CDN, or backend. Three.js r160 is vendored and imported through a relative path. The same directory can be served by Python locally or published unchanged to a GitHub Pages project path.

| Layer | Owner | Contract |
| --- | --- | --- |
| Application | `main.js` | Starts and pauses the run, translates controls, updates UI, persists preferences and records |
| Game state | `simulation.js` | Owns player, enemies, projectiles, pickups, waves, points, and interactions |
| Environment | `world.js` | Builds the visible arena and supplies matching bounds, obstacles, spawn points, and stations |
| Actors and effects | `actors.js` | Reflects simulation state through models, animation, weapon response, gore, and transient effects |
| Weapon choreography | `weapon-motion.js` | Samples recoil and reload poses without changing gameplay state |
| Rendering | `renderer.js` | Draws the scene and applies image treatment |
| Sound | `audio.js` | Mixes weapon synthesis, creature recordings and combat music |

The simulation has no dependency on the DOM, Three.js, or Web Audio. It accepts movement and view input, advances state, and emits events. The browser layer uses those events to update presentation. A render effect does not decide whether a shot hit or a purchase succeeded.

`Simulation` accepts an injected random source and event callback. Its public commands include `start`, `pause`, `update`, `shoot`, `reload`, `switchWeapon`, `melee`, `grenade`, `interact`, and `snapshot`. World configuration is passed through `setWorld`. The HUD reads a snapshot containing health, stamina, ammunition, points, round state, reload progress, and the nearest station's prompt.

Events such as `shoot`, `hit`, `kill`, `damage`, `explosion`, `reload`, `wave`, and `purchase` carry presentation data without requiring a specific renderer. Shoot events include trace endpoints and an explicit enemy/world/range impact classification; the renderer emits surface sparks only for actual world impacts. The browser fires from the displayed camera's origin and center direction. Enemy swipe animation reaches full extension at simulation damage time and recovers afterward, and distinct pickup silhouettes communicate reward type. Impact events include positions, target identity, damage context, and headshot status. This boundary makes it possible to change visual quality or sound design without changing combat results.

### Time and lifecycle

The game has four simulation phases: menu, intermission, wave, and game over. Pause is a separate flag that freezes gameplay. A single update is capped at 250 milliseconds and is subdivided into at most 40-millisecond steps. This bounds physics movement when a frame stalls and prevents an enormous catch-up update after a browser delay.

The application controls pointer capture, browser focus, input cleanup, and pause/resume. Audio activation is requested from a user gesture. A failure to start audio must not prevent gameplay. Resetting a run reconstructs gameplay state while preserving the map configuration.

### Collision and navigation

The north freight gate opens into the transmitter hall. The cable gallery returns to the generator side of the original chamber. The placement plan records the portal dimensions, carriage footprint, route checks and lighting reviews. [North wing plan and QA](NORTH-WING.md)

Beyond the transmitter, Wasserwerk III has two entrances, a grated bridge between its pump wells, and a reserve ammunition counter. [Waterworks plan and QA](WATERWORKS.md)

Two doors in the north wall of Wasserwerk III lead into the Listening Vault. Wind the west and east wax cylinders, then release the master needle to hold infected in the archive for five seconds. The mechanism can be wound again next round. [Vault plan and playtest](LISTENING-VAULT.md)

Movement uses a circular footprint against horizontal box bounds. Axis-separated motion allows sliding along a wall. Additional small movement steps reduce the chance of crossing a thin obstacle during a slower frame.

Enemy navigation uses two clearance grids constructed from the same obstacle data: one for walkers, runners, crawlers and K9s, and a wider one for brutes and mutants. Legal edges are precomputed using a swept circular footprint, including diagonal edges. Reverse breadth-first fields refresh at a small interval when the player moves, and spawn validation refreshes a stale field before evaluating connectivity. Stationary targets reuse the field. Fields prefer positions within unobstructed attack reach of the player. Enemies take a direct route when their full footprint fits, otherwise they follow the appropriate field. Local separation is bounded so it does not dominate pursuit. Spawns prefer valid unoccupied regional anchors, then nearby accessible offsets, falling back to other authored anchors only when the preferred region has no viable candidate; failed attempts retain the wave budget. The horizontal arrival concealment cone is independent of camera pitch. When a player fits beside cover but an infected body cannot reach the player center, pursuit checks a swept final approach to its species-specific melee range before consulting the flow field. Hit stagger suppresses new ordinary strikes and barricade attacks; committed special attacks retain their explicit interruption rules.

The approach is intentionally small and predictable for a single arena. It is not a general navmesh system, a fully destructible physics world, or a streamed open-world pathfinder. Any future destructible doorway must update collision and rebuild navigation together.

## Visual and sound direction

### Scene treatment

The renderer draws the scene into a floating-point target, extracts bright regions, applies a separable blur at reduced resolution, and composites bloom with the scene. The final pass applies a filmic tone curve, mild color treatment, vignette, grain, and a damage response. Graphics presets adjust the pixel ratio and shadow cost. Brightness controls exposure.

The intended palette reserves warm light for heat, danger, and powered equipment, with colder light defining ruined architecture. The flashlight and weapon effects create moving emphasis. Effects need to support combat readability: silhouettes, hit confirmation, muzzle direction, and enemy approach remain more important than filling the frame with particles.

Lighting is balanced for the torch and the infrared goggles. Ambient fill and fog keep unlit space close to black. Each lamp throws a short pool onto its own equipment or station and leaves the floor between pools dark. Bulbs, the furnace and the window strips stay visible as landmarks. The cloud dome, standing water and archive materials keep their color without lighting themselves. The [darkness tests](../tests/darkness.test.js) limit ambient fill, each lamp's pool and reach in every zone of the shared light rig, and surface self-illumination.

The torch projects a soft central spot and wider spill. Dust and shafts stay in world space as the player turns. Damp concrete catches broken reflections under the skylight. The floor darkens beneath a nearby infected's weight and planted feet or hands. Performance mode keeps only the body shadow. The red edge after an attack follows the original direction of impact as the player turns and fades without tracking the attacker.

Stationary batches drop out of the camera pass outside the frustum or beyond the end of the fog at 46 metres. The separate shadow layer keeps offscreen architecture available for the static bake. The north skylight refreshes its shadow while moving casters occupy the pool and once more as they leave.

Each infected has one skinned mesh for its body and a separate eye draw. Curved sections wrap the voxel courses of the head, tissue, clothing and fingers. The renderer and impact tests share the outer triangles and pose, while detached fragments retain the individual cells. Six bunker occupations have their own garments and equipment. The four decay stages change the skin, facial volume and surface finish. Two old injuries, chosen at spawn, alter the pose or silhouette. A local material atlas supplies weave, vessels, hide, exposed tissue and corrosion.

Crawlers plant alternate hands and drag a shortened leg. A K9 arcs across open ground, crouches for 0.54 seconds and commits to its original heading. A mutant raises its enlarged right arm for 0.87 seconds before checking reach, facing and cover. A limb hit during the K9 crouch or a hit to the mutant’s head or striking arm during the wind-up interrupts the attack.

The simulation records bullet contacts in bone space. Each survivor can retain twelve separate wound sites. Close hits on the same surface enlarge a site. Hits can dislodge equipment, make a leg limp, drop a shoulder and tear a hand away from an upright infected. Lost pieces also leave the bullet collision model. The body carries its injuries through death and graphics changes. With gore disabled, impacts leave dry dark marks and torn gear. Combat effects use bounded pools of blood and debris cubes, sparks, and soft smoke billboards. Blood puddles and retained corpses are also capped, and lower presets reduce the budgets. Hits produce spray and fragments; lethal hits create heavier effects and a falling corpse, with a distinct headshot death response. The blood and gore setting controls the relevant presentation without changing combat outcomes.

The starting rails run through the Kaltvar freight receiving hall. A braked cable winch and a glazed dispatch booth divide the near flanks. The crane frames the north gate, and the tiled treatment bay marks the return to the medic. The winch teeth and windings, clock hands, instruments, freight cart and hoist are modeled in three dimensions. Locally bundled surface textures, printed notices and night-sky artwork dress that geometry. Static batches share materials across the hall. All runtime assets load from the game's own directory.

### Bunker lighting and environment review

The freight crane carries cable runs, a chain fall and a torn screen. In the transmitter gallery, the meters share a printed atlas with the dispatch clock and wax archive. The hands remain physical pieces. The waterworks has rounded guardrails, a pump jacket and ripples centered on the pipe outlets. The vault's roof carries the receiver cradle and the gathered sound blankets. The center aisle and the routes around the listening chairs stay open.

The [offline bake](../scripts/bake-bunker.mjs) traces the stationary lamps and high windows against a coarse copy of the level. It stores reflected light, aperture spill and contact shading in [an atlas](../assets/bunker-materials/return.png). After moving structural walls or stationary sources, run `node scripts/bake-bunker.mjs` in the project root on a build runner with Node 20 or later. Keep the atlas with its matching [probe grid](../src/irradiance-grid.js). The browser samples two neighboring height slices per surface. The torch, moving actors and power changes remain live and do not modify the bake.

Serve the source checkout and open [the sector review](../scripts/sector-review.html) to compare fixed player-height views on High. Switch the torch and power independently. Check the north sign through the crane, the meter needles under the lamp, the gaps in the railings and the vault aisles with the torch down. The page draws on demand and is excluded from the published game. Check motion, enemy readability and frame times separately in live play.

The camera tests static bounds against the openings in the three dividing walls. A sign that is partly visible through a doorway stays in the draw list. Large merged fixtures also keep spatially ordered index ranges. The camera can skip hidden ends of a range without splitting the draw. Shadow passes retain the full geometry, including offscreen casters.

### Weapon handling

The first-person rig separates the firing hand, support hand, magazine, slide, bolt, pump, and reload shell. These parts share the existing cube geometry and materials, adding a bounded handful of instanced draws. Disposal releases instance buffers while preserving geometry shared with actors and effects.

`weapon-motion.js` owns pure, eased pose curves. Pistol and SMG reloads have presentation, removal, seating, action, and recovery phases. The shotgun cycles its fore-end after firing and brings shells to the loading port during reload. Shell count is bounded by the upgraded shotgun's ten-round magazine. The application latches the presentation count at reload start so an ammunition pickup cannot change the hand loop halfway through or desynchronize it from the foley. Actual reserve transfer remains the simulation's responsibility at completion.

Recoil impulses overlap under automatic fire with a bounded six-shot history. The first rendered shot retains its impulse and flash even on a slow frame, while the mechanical clock consumes the same capped 100 ms frame delta as the application. The pump finishes before the existing 820 ms firing interval. Viewmodel movement never changes camera orientation or the authoritative hit ray. Look lag and gait fade out at full aim; sprint and weapon-raise poses ease into place.

Reload foley is emitted when authoritative progress crosses a phase, with no delayed reload queue. Pauses, switches, purchases that refill the weapon, upgrades, death, and restart clear or resynchronize the sound cursor. Canceled reloads immediately restore loading parts. Reduced motion removes animated handling and impulses; a static open pistol slide still communicates an empty magazine.

For a manual visual pass, inspect each gun while idle, aiming, firing, empty, reloading, and sprinting. Check a partial shotgun load, an upgraded ten-round load, a switch during reload, pause/resume during pumping, and enabling reduced motion mid-action. Verify the support hand reaches its mechanism, the working parts stay within view, and the sights return to center. Automated pose and timing tests cannot establish image quality or device frame rate.

### Audio

Web Audio generates and mixes the soundscape. Layered noise, oscillators, filters, envelopes, and generated reverberation create gunshots, impacts, mechanical details, footsteps, creature sounds, and ambience. A master gain, filtering, and compression control the mix. Transient voices are bounded and cleaned up, and the system can pause or mute independently from the simulation.

The infected and hound vocals use dry mono recordings placed at the creature position. Nearby enemies can taunt once and give quieter idle calls, with species-specific pitch and alternate takes. Lunges and strikes get an immediate vocal. Hit reactions sit just behind the weapon transient. K9 and mutant wind-up warnings leave the score unchanged, and the K9 attack snarl starts at launch so a missed pounce remains audible.

The scripted score (`music-director.js`) uses an authored cue sheet: an entrance at 12 seconds of active run time, timed slots every four minutes thereafter, and milestone entrances three seconds after every fifth round starts. A song plays once from its beginning to its natural end across ordinary wave changes. Overlapping slots or slots within the 60-second silence budget are skipped. No enemy or combat state reaches the score. Pause preserves the clock and playhead; death or retry resets both. Music volume is independent of alerts and speech. The recorded effects, spatial room beds and radio performances share the master volume with weapon Foley. [The sound inventory](SOUND-INVENTORY.md) documents the cues and mix checks. The gore switch also suppresses the wet kill impact.

## Performance and compatibility

The first target is a hardware-accelerated desktop browser. Touch controls broaden access, but mobile hardware remains a separate performance constraint. Resolution scaling, bounded enemy counts, bounded effect lifetimes, and locally served modules limit both GPU cost and loading complexity.

The game uses rasterization. It does not contain ray tracing, path tracing, global voxel destruction, dynamic fluid simulation, or a photogrammetry asset library. Frame rate depends on the browser, GPU, display resolution, and selected quality. A stable frame-rate target should be validated on named hardware before being advertised.

The first release uses browser storage for records and preferences. There is no player account, cloud synchronization, server authority, remote telemetry service, or multiplayer session. Records can be edited by the local user and should not be presented as a trusted competitive leaderboard.

## Validation and publication

The Node test suite verifies player collision, pause behavior, wave progression, headshot scoring, wall occlusion, reload conservation, station purchase rules, power gating, upgrades, grenade timing, melee fallback, enemy navigation, repairs, health recovery, death, and pickup events. The static check validates source syntax, required runtime files, relative import resolution, and local asset references.

These automated checks do not prove image quality, input feel, WebGL driver compatibility, touch usability, or sustained frame rate. Browser smoke testing and playtesting remain necessary, particularly after changes to event integration, scene complexity, or navigation geometry.

GitHub Actions runs validation for pull requests. A successful main-branch build stages the runtime into `_site`, uploads a Pages artifact, and deploys through the `github-pages` environment. The Pages source must be set to GitHub Actions. GitHub's [custom workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) describes the hosting configuration; the workflow is included in the repository for reproducibility.

## Radio casting and direction

| Character | ElevenLabs v4 voice | Direction |
| --- | --- | --- |
| Lt Vale, station operator | Maven – True Crime & Mystery Narrator (`OtHu0lbpdNTqJVqaxDtR`) | A controlled, quiet count at first contact. After power returns, let the pause between receiver and transmitter carry her realization. |
| Keller, sentry | Raspy – Convincing and Weary Narrator (`HL6h30e2Rd3SQjMZu1Wz`) | Exhaustion on the locked-door reply, then a short, urgent warning at the first brute. The rough voice distinguishes him over the same radio filter. |

Keep the opening as a single two-speaker take. Keller waits for Vale to finish. The generator and brute lines enter a queue so each can finish if both events occur together. Each plays once per run. Captions follow the speaker change and pausing preserves the position in the take.

## Expansion plan

### 1. Tune the existing arena

Playtest first-wave clarity, hit feedback, spawn pressure, weapon prices, and the generator route. Record frame time on representative integrated graphics, discrete desktop GPUs, and mobile devices. Adjust effect budgets and graphics defaults from measurements. Expand accessibility settings and control customization based on actual user needs.

### 2. Add authored progression

Introduce connected bunker sectors, unlockable routes, objective-driven power restoration, environmental storytelling, and a stronger audio progression across rounds. Doors must use shared collision/navigation state, and each new sector needs a deliberate circulation route so the player is not trapped by unclear geometry.

### 3. Deepen combat

Extend the authored handling to future weapons, add richer enemy reactions and more distinct elite attacks, and clarify upgrade identities. Improve body-part damage only when the simulation and visual state agree. Continue to bound particles, decals, corpses, and audio voices during long runs.

### 4. Produce a larger release

Add more maps, authored encounters, performance profiling, localization, save compatibility, broad device testing, and licensed production audio if appropriate. Cooperative multiplayer would require a separate synchronization and authority design; GitHub Pages can host the client, but a dependable online game cannot be added merely by publishing additional static files.

The order matters: finish and tune the survival experience before multiplying maps and systems. The current module boundaries keep those improvements possible without replacing the entire game.
