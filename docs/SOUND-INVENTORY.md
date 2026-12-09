# Dead Signal sound inventory

## Release scope

Kaltvar is an endless survival run in a ruined military research bunker. The first wave needs to communicate an attack around a corner, the loss of the last plank and the position of a nearby enemy while leaving the radio intelligible. Late rounds add faster enemies and heavier machinery. The score uses sparse authored time and round cues, never combat pressure.

The original Kaltvar pass brought the audio library to 64 files. The new infected and hound voices add 25 edited mono cues under `assets/audio/enemies/`. Web Audio supplies real-time sound layers. The recorded effects are Ogg Vorbis and the score is MP3.

### Production sources

- ElevenLabs Sound Effects v3 supplied 36 new edited mono recordings. Thirty-two play as individual effects. Four further recordings serve as ingredients in the stereo beds.
- Thirteen hand-built Foley masters use tuned resonances, filtered noise, separate contact envelopes and timed material layers. The reproducible renderer also creates the three room tracks. Its Python dependencies are NumPy, SciPy and SoundFile. The browser runs from the committed audio files.
- The previous 12 effects, the v4 radio performances and the Suno v6 instrumental remain part of the mix. The 54-second controlled mix and the normal playtest use the same game audio graph.

## Room, signal and music

| File | Trigger and treatment |
| --- | --- |
| `bunker-air` | 48-second stereo loop. Roof wind and low duct modes carry scattered drip-tray strikes and their concrete reflections. Starts on entry and recedes when power returns. |
| `furnace-draft` | 36-second stereo loop. Convection rises and falls under separate clusters of shifting coal. Gain and pan follow the player around the visible furnace. |
| `generator-drive` | 40-second stereo loop. Shaft harmonics, fan pulses and a rattling bearing sit beneath steel cabinet vibration. Starts after restoring power. Loudest beside the generator. |
| `carrier-bed` and duct reply | The low carrier runs under play. A distant, lowered version of the new infected moan gives the opening a direction before first contact. |
| `hordewarning`, `wardensignal`, `wardenjam`, `wardenrally`, `wardendown` | Procedural group carrier, spatial rising Warden signal and disruption/end confirmations; bounded effect levels, no soundtrack modulation. |
| `wave`, `clear` | Motor klaxon at the start of a wave. The railway bell and rising synthesized notes mark the intermission. |
| `contactor`, `signal-loss` | Power restoration throws the contactor. Death stops the room, the score and the radio exchange before the terminal radio cutoff plays. |
| `bunker-combat.mp3` | Instrumental death metal, played as a complete one-shot at an authored entrance, without combat-dependent changes or wave-clear cuts. |
| `radio-opening` | Lt Vale asks how many came through. Keller answers that he locked the door from inside. One two-speaker take, with a timed caption change. |
| `radio-power`, `radio-brute` | Vale reacts to the transmitter starting. Keller warns of the first brute. Each is queued once per run. Pausing preserves a line's position. |

The room renderer places the four source stems `pipe-drop`, `door-wind`, `kiln-ash` and `cabinet` at authored positions and times. These editorial sources live in `production/audio-sources/`. Sound design and room composition can be rebuilt with `python scripts/render-sound-design.py`.

The existing synth adds ventilation, wind, low detuned drones, occasional pipe resonances and distant breath textures. The menu's sound control enables its room tone. Station lamps, pipes, coal, airborne dust and debris share the acoustic space of their parent source. Stereo placement follows camera yaw.

## Player, weapons and impacts

| File or sound layer | Player-facing event |
| --- | --- |
| `step-stone`, `step-stone-return` | Alternating heel contacts on the concrete floor, with slight rate variation. |
| `step-rail`, `step-rail-return` | Metallic left and right contacts on the two raised service rails. |
| `step-water`, `step-water-return` | Splash and return step at the locations and sizes used to draw the puddles. |
| `gear`, `equip` | Webbing moves with sprint cadence and aim changes. Drawing an owned weapon or taking one from a station moves the sling. |
| `player-breath`, `lamp` | Exertion when moving below 25 stamina. A mechanical detent on either flashlight transition. |
| `report-pistol`, `report-smg`, `report-shotgun` | Individual single-shot recordings layered over three synthesized reports. Automatic fire uses the firing clock. The shotgun has a broader tail and pump return. |
| `mag-out`, `mag-seat`, `bolt-travel` | Remove, seat and close at the authored pistol and SMG reload phases. The SMG mechanism plays lower. |
| `shell-feed`, `pump-slide` | Individual insertions follow the actual number of shells to load, then the pump closes. Canceling the reload clears its sound cursor. |
| Synthesized gun handling | Empty trigger, empty-magazine mechanical accent, spent casing, close bolt and a distinct resonance for an upgraded shot. Reload completion closes the mechanism. |
| `wall-chip`, `impact-steel`, `impact-wood`, `impact-canvas` | The first scenery contact per shot supplies the impact point and material. Masonry scatters grit, metal rings, planks splinter, and sandbags absorb the strike. A shot into open space has no fictitious impact. |
| `grenade-cast`, `grenade-bounce` | Ring and glove on throw. The first substantial contact and later hard bounces voice from the simulated projectile position. Resting contact stays quiet. |
| Synthesized grenade and melee layers | Fuse texture on release, blast, fragments and room tail on detonation. Melee always swings. A connected strike adds `blade-hit`. |
| Synthesized vitals | Incoming damage gives a low hit and a short upper-frequency layer. The two-part heartbeat tracks health pressure and eases during recovery. |

## Enemies and the barricade

| File | Event |
| --- | --- |
| `spawn` | Grate and rubble announce a new contact from its arrival position. A cooldown limits simultaneous arrivals. |
| `shambler`, `runner`, `brute` | Dragged boot, rapid paired skitter and heavy footfall. Distance traveled by the nearest audible enemy advances the gait. A stationary attacker stops making walking sounds. |
| Infected and hound idle and taunt clips | Nearby creatures trade quiet grunts, breathing and moans. A more deliberate challenge growl plays once per creature. Archive playback suspends idle calls and taunts from the creatures it holds. |
| Infected and hound attack clips | Lunges, melee strikes and attacks on barricades play a short vocal at the creature position. A shared cooldown limits simultaneous attacks. |
| Hound and mutant warnings | Wind-up growls leave the soundtrack unchanged. The hound snarls on launch, including on a missed pounce. |
| Infected and hound damage clips | A short pain reaction follows the hit, including a lethal hit. The body impact plays on death and gore can add a wet accent. |
| `board-knock`, `board-strain`, `breach` | Intact planks knock, the final plank strains, and the barricade breaks at zero integrity. |
| `repair` | Hammer and wood on a successful repair. Full or cooling-down barricades cannot produce a successful repair sound. |

## Equipment, supplies and interface

| File or sound layer | Event |
| --- | --- |
| `ammo`, `medic`, `salvage` | Brass ammunition, a field dressing tin and scrap hitting a canvas bag distinguish collected rewards. Ammo and medical stations use the same material vocabulary. |
| `upgrade` | A clamped induction coil and rising electrical resonance confirm the overclock purchase. |
| `alert-denied` | A refused latch signals insufficient points, locked or unavailable equipment and a depleted grenade supply. Repeated requests are rate-limited. |
| `manual-paper`, `selector` | Opening or closing the field manual turns paper. Other enabled menu controls and changed settings use a mechanical selector. Menu feedback follows the player's audio opt-in. |
| Synthesized reward cues | A dropped supply has a short arrival tone. A supply about to expire warns a player within five metres. Successful purchases and pickups retain their short confirmation. |
| Start, focus, pause and retry | A player gesture unlocks audio. Entering starts the room and opening exchange. Pause or focus loss gates the game mix. Resume restores the room phase and dialogue position. Retry clears combat cooldowns, footsteps, power and queued lines. |

## Authored music cue sheet

| Cue | Authored timing | Treatment |
| --- | --- | --- |
| Entry | 0:00–0:12 active run time | Opening radio, room tone and first-round alert. |
| Opening song | 0:12 | Start the recording from its beginning and let it finish naturally. |
| Long-run slots | 4:12, 8:12, 12:12 and every four minutes thereafter | Play only if idle and at least 60 seconds have passed since the last song ended. |
| Milestone | Rounds 5, 10, 15 and every fifth round thereafter, three seconds after round start | Same eligibility rules; never interrupt or restart a song. |
| Round start / clear | Existing events | Existing alert and clear stingers; no soundtrack interruption. |
| Death / exit | Run ends | Stop the soundtrack and clear scheduled cues; preserve the terminal signal-loss cue. |

The only inputs to the music director are active elapsed simulation time and explicit round starts. No enemy population, proximity, species, damage, hits, health or movement. A pause freezes the clock and playhead. Overlapping or missed entrances are consumed, never queued; a failed media start can retry only within the three-second entrance window. Music volume at zero skips cues. The existing MP3 plays once at fixed EQ and level; scripted radio and archive playback retain dialogue-priority ducking, but enemy warnings do not modify music. No new stems or recordings are implied.

### Listening acceptance checklist (new cue sheet; not yet captured)

- Verify the opening entrance at 0:12 is identical when standing still or fighting.
- Let the song play across multiple waves and clear alerts without a cut, seek or danger-dependent level change.
- Verify the 60-second rest and skipped overlapping entrances; no late catch-up music.
- Pause/resume, retry, die, return to the menu and toggle music volume. Verify the clock, cursor and cue reset.
- Capture a fresh desktop/mobile mix to verify song level, streaming startup and dialogue clarity.

## Mix and verification

The master control covers speech, music, recordings, synthesized effects and the room beds. Music volume independently trims the nondiegetic score; the wave alert, clear bell, room sound, speech and weapon feedback remain on their existing buses. During recorded dialogue, music falls to 31% of its fixed score level and the recorded effects and rooms to 65%. The two channels recover gradually. The three room loops have dedicated voices. Short recorded effects have a 20-voice ceiling, synthesized transients have a 72-voice ceiling, and the radio has a separate channel.

- **Normal play.** At the default 65% volume, a first-wave capture registered 23 distinct sampled effects during movement, flashlight use, a pistol shot and reload, grenade throw and bounces, a barricade breach, pursuit, attacks and death. The run included pause and resume. The 36.54-second capture peaked at −6.35 dBFS.
- **Controlled coverage.** A separate 54-second recording used the production mixer to exercise all new runtime cues, all three beds and all four spoken turns. It included the three weapon reports, surface-specific impacts, support equipment, power, runners, brutes, round clear and signal loss. The capture peaked at −6.53 dBFS. Both original attack vocal variants also played naturally in the first-wave capture.
- **Silence and restart.** Output at the master measured below 0.0002 full scale during pause, mute and zero volume. Resume restored audible output. Retry cleared powered-room audio and restarted the opening exchange.
- **Regression checks.** Automated checks cover file signatures, common and rare event routing, hand and foot timing, surface selection, pursuit while stationary, room gain with distance, the power transition and phase on resume.
