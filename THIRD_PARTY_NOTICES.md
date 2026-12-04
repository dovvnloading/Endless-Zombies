# Third-party notices

## Three.js r160

`vendor/three.module.js` contains the Three.js ES module distribution, revision 160 (release 0.160.0).

- Project: <https://threejs.org/>
- Source release: <https://github.com/mrdoob/three.js/tree/r160>
- Distributed module: <https://github.com/mrdoob/three.js/blob/r160/build/three.module.js>
- License: MIT
- Copyright © 2010–2023 three.js authors
- Complete license text: [vendor/THREE-LICENSE.txt](vendor/THREE-LICENSE.txt)

The vendored library is served from this repository; the game does not import it from a CDN. Its MIT notice is retained independently of the original game code's AGPL-3.0 license.

Dead Signal extends the vendored renderer to defer an intermediate render-target resolve and to wait for the specific shader programs requested by asynchronous compilation.

## Original game assets and code

The freight hall in `src/receiving-hall.js` uses original modeled equipment. The surface swatches, cloud panorama, safety poster and archive prints under `assets/receiving/` were generated for Dead Signal with OpenAI image generation. The works plates and track diagram were lettered and drawn for the hall.

The bundled instrumental **Bunker Combat** was generated for Dead Signal in Suno Studio using v6. The horde mix uses one recording. Forty-four runtime effect recordings and four editorial ambience sources were generated for this game with ElevenLabs Sound Effects v3. Thirteen Foley masters and three stereo ambience tracks were authored and rendered for Dead Signal. The room tracks incorporate the editorial sources.

The five surface and print images and the wax impression of Patient 117 in `assets/vault/` were generated individually for The Listening Vault with OpenAI image generation. The archive drive and receiver playback recordings were generated with ElevenLabs Sound Effects v3 in Chrome. The archive geometry and particle motion were authored for this game.

The three radio recordings were produced for Dead Signal with ElevenLabs v4. Lt Vale and Keller share a two-speaker take in the opening exchange. The generator and first brute each have a separate cue. See [radio casting and direction](https://github.com/dovvnloading/Endless-Zombies/blob/main/docs/DESIGN.md#radio-casting-and-direction) for continuity.

The new infected and hound vocal recordings under `assets/audio/enemies/` were generated for Dead Signal in Chrome with Sound Effects v3 and edited into mono gameplay cues. The original crawler drag, kennel snarl and mutant strain were synthesized locally. [ElevenLabs Sound Effects](https://elevenlabs.io/sound-effects)

The infected material atlas was painted procedurally for the character rigs.

The environment geometry, voxel character and weapon geometry, procedural textures, particle effects, shaders, interface, gameplay logic, and synthesized audio were created for this project. No Call of Duty game assets, maps, recordings, logos, or proprietary source code are included. Historical weapon designations are used as identifiers for original procedural game models.

The repository's existing [GNU Affero General Public License, version 3](LICENSE) is retained for the original project code. Source is available at <https://github.com/dovvnloading/Endless-Zombies>. The game is provided without warranty under the applicable license terms.

## Open Sans Condensed Bold

Bundled as `assets/display-bold.woff`; digitized data copyright (c) 2010–2011 Google Corporation. Distributed under Apache-2.0. The font was repacked from TTF to WOFF without changing glyphs. The complete license is in `assets/FONT-LICENSE.txt`.
