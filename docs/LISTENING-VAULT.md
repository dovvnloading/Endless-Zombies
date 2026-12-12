# The Listening Vault

The vault is now the fourth sector on the [relief line](RELIEF-LINE.md). The pump purge opens both entrances. The first playback opens the ward, and its effect ends at the archive walls. The original review below describes the earlier, ungated floor plan.

## Playable brief

A municipal sound archive kept accepting patients after the bunker stopped accepting people. Wax records on the west side preserve the last sound made by each patient. On the east, an operator transcribed the silence after each death. Both machines are still cutting. The impossible discovery is on the recording. During playback, suspended grains briefly resolve into faces above the empty listening chairs. The north wall carries the laboratory’s study of standing waves.

| Beat | Construction and player decision | Acceptance check |
| --- | --- | --- |
| Crossing from Wasserwerk III | Open the north wall at x −10 and 0. Preserve the central sector plaque, pump stores and clerestory. Frame both exits and give each a return lamp. | Player and heavy infected fit both doorways. A shot passes through each opening and strikes its lintel above head height. |
| First sight | Beyond the two acoustic locks, expand into a 35.2 × 41 m chamber at z −63 to −104. Splayed roof brackets lead to a giant fluted receiver opening toward the player. | Read the mouth, throat, supports and direction of travel from the entry at normal eye height. |
| West record library | A bank of numbered wax pigeonholes shelters the first hand-wound cutter. Shelves and hanging baffles interrupt sight lines. | Clear an outer lane and a cross aisle for a brute. The winder has a physical spindle, stylus, paper label and a live sign. |
| East transcription gallery | Long oscillograph strips and a second working lathe overlook the receiver. Each lathe can be armed first, without a salvage purchase or generator power. | The first interaction directs the player to the opposite lathe. Repeat use cannot double-count. |
| Playback | At the central pedestal, engage the needle after winding both lathes. The horn throws a wave of wax dust. Living infected in the chamber stop for five seconds. The mechanism can be rewound for the next round. | Freeze pursuit and committed attacks, keep off-site infected active, prevent replay in the same round, clear state at restart. |
| Rear listening room | A back route behind the receiver leads to the wall-sized chart. There are entrances on either side of the partition and two ways to return to the pump floor. | Walk a figure eight through the stacks, around the horn and into both galleries under round pressure. |
| Atmosphere and sound | Amber wax, ink traces, indigo acoustic felt, hammered bronze. Seeded dust forms standing waves, cutter swarf curls off the desks, and playback sends expanding wavefronts through the central aisle. Record one original ElevenLabs playback transient and use existing mechanical foley at the winders. | Effects have fixed budgets, quality scaling, pause and reduced-motion behavior. Hear playback from the console through the existing game mixer. |

Review the collision blockout first, then review the dressing at player height in the visible Codex browser. Check default lighting, enemy silhouettes around cover, traversal, interaction, reset, and the staged static build. Record repairs and outstanding limitations here.


## Production notes and validation

The player-height reveal showed that the west machine was obscured by the first stack. Two projecting route plates now identify the galleries at the split. The near listening chairs sit clear of the cross aisle. On the receiver, twelve formed ribs and a rolled lip give the bronze a silhouette at distance. The cylinder ends share one mesh shape across three instanced draws. The vault uses the existing five movable lights and its particle families share a single GPU draw. The room group is culled from the receiving hall. Performance, High and Ultra draw 450, 1,350 and 2,100 grains respectively.

A scripted round-one playthrough in the visible Codex browser followed 37 waypoints from the original spawn on High with the default torch. It entered the east vault door, wound the west and east lathes, released the master needle, passed behind the receiver and returned through the west door. Six infected were active. The player returned to the pump floor with 100 health. The game decoded the playback recording and dispatched the in-game trigger. The final browser run recorded no console errors or warnings. Listening balance on physical headphones and mobile frame rate remain unmeasured.

The headless production-map checks cover the same full route at heavy-enemy clearance, the portal lintels, solid desks and the vault's station states. The simulation test checks duplicate winding, early playback, local and off-site enemies, pause, next-round rearming and a fresh run. The review driver lives outside the shipped game.

## Late-wave release review

At the first playback review, the tall sign was directly between the operator and the mouth of the receiver. The instruction plate now sits on the front of the console, below the hands. The handle drops when the needle is released and returns when playback ends. The effects mixer reserves the twentieth encounter voice for the release. While it plays, the music gain falls to 32% of its previous level and then recovers. Radio speech and weapon reports retain their own mix paths.

The visible Codex browser ran at 1290 × 893 CSS pixels on a Windows machine with an RTX 3060 Ti. A hands-on round-four encounter exercised the interaction key, lateral movement, retreat, automatic fire and reload with 15 live infected. The operator fired five rounds and took damage after playback expired. A repeatable round-six fixture started with an issued MP40, both lathes wound and nine naturally placed contacts. Each 21-second run used ordinary movement, damage, collisions, firing, reloading and timed spawns. All six species appeared, with up to 17 alive concurrently. The first two seconds of each run were excluded from frame timing.

| Preset and pass | Sampled frames | Median | 95th percentile | 99th percentile | Frames over 33.5 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| High, final | 1,130 | 16.7 ms | 16.8 ms | 19.7 ms | 6 |
| Performance, after switching from High | 1,134 | 16.7 ms | 16.8 ms | 19.7 ms | 5 |
| Performance, repeat | 1,136 | 16.7 ms | 16.8 ms | 17.7 ms | 4 |
| Ultra, before the preset-switch repair | 1,131 | 16.7 ms | 20.9 ms | 28.3 ms | 6 |

The first switch into Performance produced a 134.1 ms 99th percentile. Switching used to discard live actors, their textures and the effects buffers. Changing preset now trims the transient lists in place and keeps the live models and GPU buffers. Driver and shader caches can also affect repeated measurements. Each sample is specific to this machine and scene.

The first round-six run captured 6.48 seconds of stereo, 48 kHz post-compressor output including the receiver and automatic fire. Its decoded peak was −9.57 dBFS and its RMS level was −26.41 dBFS. These are digital mix measurements. Physical headphone translation and frame pacing on a mobile GPU remain unmeasured.

## Asset record

### Patient 117 presentation pass

The west lathe carries a photograph of a wax impression and the time of the patient's last breath. The east lathe holds the second strip, cut eight minutes later in a sealed room. Copper pipes connect the desks to the receiver. A semaphore above each cutter rises to horizontal when its cylinder is ready. At playback the same face from the intake card registers in strips inside the bell. The two listening chairs retain their dust figures.

The bell uses dark oxide in the throat, burnished outer gores, two hoops and sixty instanced rivets. The photograph and the curved apparition share one individually generated 768 × 768 image, [patient-117.jpg](../assets/vault/patient-117.jpg). The additional apparition draw runs only during playback. Reduced motion keeps a steady impression and suppresses the expanding pressure fronts.

In a visible browser fixture, winding both machines moved their signals independently and enabled playback. The round-six High capture showed the face with 13 live contacts. At 844 × 390, the Performance preset with reduced motion showed the face with 21 contacts. Both returned to an empty bell and lowered flags when playback expired. The sampled High playback frames after the first 350 ms measured 16.7 ms median and 16.9 ms at the 99th percentile. The longest interval during the initial 350 ms was 50 ms, including the fixture's repositioning and audio resume. These are short samples on the desktop RTX 3060 Ti.

The landscape review revealed that the compact HUD hid route directions. These cues now occupy the sector line while a cut is ready or playback is active. The console reads “Playing · Patient 117” during the hold. Fresh pursuit calls stop for affected infected, their stride holds mid-step, and pausing then resuming continues the recording at its previous sample offset. Headphone reproduction and a physical phone remain outside this measurement.

Each final image has its own built-in ImageGen generation and standalone texture in [the vault asset directory](../assets/vault). The acoustic chart is the rear-wall research exhibit. The faces above the seats are formed by the particle shader.

**wax.jpg**
One material only. Close orthographic macro scan of an antique oxblood-brown phonograph wax recording cylinder unwrapped as a flat tileable surface. Dense straight horizontal parallel incised grooves, periodic broken glints along the cut edges, rubbed maroon ridges, minuscule flecks of ivory dust, sparse wear and fine hairline scratches. Low even light, moderate contrast with highlights along grooves. Entire square is only the wax surface. No edges, no object view, no layout, no lettering.

**traces.jpg**
Single wide historic oscillograph strip as a flat texture. Orthographic conservation photograph of one continuous sheet of 1940s yellowed ivory instrument paper, side to side ink trace, six parallel black stylus traces in six narrow rows, each a different irregular vibration with a brief ominous flatline and lighter tremors returning afterwards. Tiny red time ticks, handwritten 03:11 and 03:19, faint grease smudge, very restrained age wear. Uniform soft lighting. Actual tactile paper fills the entire image. No borders or props.

**bronze.jpg**
Orthographic, flat color material scan of one square sheet of antique hammered bell bronze. Subdued tawny pewter-gold with old brown lacquer, irregular shallow planishing marks, blue-green oxidation in a few pits, very fine hairline scratches and darker oxidized speckles. Flat, even, diffuse capture for physically lit game geometry. Medium dark value and restrained sheen; no baked lighting gradients. Entire frame covered by uninterrupted metal. No object, border, pattern layout, markings, text, or drawn seams.

**felt.jpg**
Museum textile scan of a single faded indigo acoustic insulation felt surface from an old broadcast studio. A continuous field of closely spaced vertical stitched channels, frayed tan thread and matted blue-grey wool, a few threadbare spots disclosing tawny fibre beneath. Cool dusty denim blue visible at low light. Soft flat illumination, square edge-to-edge material, physically plausible hand-worn felt. No charts, lettering, borders, collages or props.

**sound-figures.jpg**
Landscape museum scan of a beautiful 1930s acoustics laboratory teaching chart of CHLADNI FIGURES. Wide ivory linen sheet with an imposing circular plate dominating the center, fine black sand on warm paper forming highly detailed symmetrical rosette-like standing wave nodes; fine crimson registration lines, calibration ticks, smaller inset studies of vibrating square brass plates arranged on the sides, faded handwritten numerals. Title in condensed old engineering lettering 'SCHALLFIGUREN' with small plate number 'TAFEL IV'. Lithographic ink and pencil, sober and historically plausible. Flat edge-to-edge orthographic paper texture for a large in-game wall panel. No frame, no perspective, no humans. Beautiful, strange, scientific.

ElevenLabs Sound Effects v3 in Chrome produced two 5.4-second masters at 72% prompt influence. Both use take 1, exported to WAV and encoded as mono Vorbis for the game's existing spatial mixer. The archive loop fades with distance from the receiver. The release cue plays once through the encounter bus. The winder reuses the mechanical latch from the existing Foley bank.

- [Archive drive](../assets/audio/archive-drive.ogg) — “Old cylinder archive room tone. A hand-wound wax phonograph revolving in a cold stone chamber, continuous fine stylus hiss, soft eccentric rotational rubbing, a breathlike overtone through a brass pipe. Quiet, intimate, steady mechanical rhythm, no music, no words, no jump scare. Seamless sustained loop.”
- [Receiver playback](../assets/audio/vault-playback.ogg) — “An enormous antique acoustic horn playing a dead wax recording. One needle clack, a warped breath sucked backwards through a bronze tube, two beating low metal tones swelling together, decaying into dry gramophone crackle and silence. Physical and close, unsettling, no intelligible words, no music. Five seconds.”
