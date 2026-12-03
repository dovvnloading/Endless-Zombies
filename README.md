# ENDLESS ZOMBIES: DEAD SIGNAL

**A single-player voxel survival horror game that runs entirely on GitHub Pages.**

A transmission is still coming from a ruined 1940s research bunker. The staff are dead. They are also getting back up. Keep moving, make every magazine count, and restore the power before the next wave reaches you.

[Play on GitHub Pages](https://dovvnloading.github.io/Endless-Zombies/) · [Source](https://github.com/dovvnloading/Endless-Zombies) · [Design and architecture](docs/DESIGN.md)

The Pages link becomes available after the repository's first successful Pages deployment. This is an original project inspired by classic round-based survival shooters. It contains no proprietary Call of Duty assets or source code.

## The experience

The game combines fine voxel character and weapon detail with physically lit materials, a ruined bunker, fog, shadows, glowing practical lights, bloom, cinematic color treatment, and reactive combat effects. Footsteps follow the floor surface, each enemy has a distinct gait and voice, and spatial ambience carries the bunker, furnace, generator and wax archive. [The sound inventory](docs/SOUND-INVENTORY.md) lists the recordings, synthesis and gameplay triggers. A single instrumental death metal track fades in as the horde closes.

The current release is a playable single-map vertical slice. Its art direction targets a detailed cinematic look, while its construction remains visibly voxel based. It is not a claim of photorealistic AAA production, and it does not implement hardware ray tracing.

### First-person weapon handling

Each weapon has authored recoil, recovery, and mechanical handling. The M1911 has a cycling slide, an empty-magazine slide lock, and a magazine change followed by a slide action. The MP40 has a moving bolt and charging handle, layered recoil during automatic fire, and a staged magazine reload. The M97's fore-end moves with the support hand during the pump stroke; its reload shows shells being brought to the loading port before the action closes.

Subtle look inertia, eased sprint transitions, and a short weapon raise give the models weight. Aiming settles the sights at screen center. Reload clicks and shell sounds follow the same progress as the hands, including partial loads and the upgraded shotgun. These are presentation changes: ammunition, damage, fire intervals, reload duration, and hit detection still come from the existing simulation.

Reduced motion suppresses the new recoil, sway, pump motion, and reload choreography while retaining the HUD's reload progress and the empty pistol's readable slide state.

### Survival systems

- Escalating rounds with preparation time between waves.
- Two doors beyond the pump wells lead to the Listening Vault. Wind both lathes and release the master needle to hold the infected in the chamber for five seconds. [Area 4 plan and playtest](docs/LISTENING-VAULT.md)
- Six enemy types. Crawlers drag themselves under standing aim in round one. K9 demons crouch before a committed pounce from round two. Mutants build up to an overhead strike from round three. Shamblers, runners and armored brutes round out the horde.
- Six walker uniforms, four stages of decay and paired old injuries. Bullets leave wounds on the part they hit. Repeated hits can open a wound, break equipment, cripple a leg or tear away a hand.
- Service pistol, submachine gun, and trench shotgun, with distinct damage, spread, magazines, reloads, and handling.
- Headshots, cover-aware hitscan, close-range melee, and bouncing timed grenades.
- Points for damage, kills, headshots, clearing rounds, and repairing barricades.
- Weapon purchases, ammunition resupply, medical support, and a power-gated weapon upgrade station.
- Sprint stamina, delayed health recovery, pickups, and run statistics.
- Local settings and personal records; every new run starts fresh.

This is an adult horror game with fictional gore, frightening imagery and audio, and combat lighting effects. The options menu provides graphics and comfort controls. The first release is single player; there is no multiplayer or online leaderboard.

## Playing

Use a current browser with WebGL 2 and hardware acceleration enabled. A desktop or laptop with a keyboard and mouse is the primary target. Touch controls are included for compatible mobile browsers; rendering performance varies substantially by device.

Press the start button to enter the bunker. Clicking the game activates mouse capture and audio when the browser permits them. Press **Esc** to release the pointer and pause. Resume through the pause screen. If the pointer is not captured, follow the on-screen prompt to return control to the game.

| Action | Desktop input |
| --- | --- |
| Move | W / A / S / D |
| Look | Mouse |
| Fire | Left mouse button |
| Aim | Right mouse button |
| Sprint | Left Shift |
| Reload | R |
| Interact / purchase / repair | E |
| Throw grenade | G |
| Melee | V |
| Change weapon | Q or number keys 1–3 |
| Flashlight | F |
| Pause / release pointer | Esc |

On a touchscreen, use the movement control, drag the look area, and use the labeled action buttons. Desktop and touch inputs drive the same gameplay simulation.

### First-run tactics

Keep an escape route around cover. Headshots make the starting pistol much more economical. Repair the barricade for extra points when there is room to breathe, then buy a stronger weapon or refill ammunition. Medical support can recover a dangerous situation, but it costs the same points needed for progression. Restore the generator to enable weapon upgrades. Melee remains available if both magazine and reserve ammunition are empty.

Grenades have a fuse, bounce, and can hurt the player at close range. Enemies navigate around solid cover and cannot be shot through a full-height wall. The intermission is short enough that purchases and repairs need a plan.

### Graphics and comfort

Start with **High** on a desktop GPU. Choose **Performance** if frame rate is inconsistent; the renderer reduces resolution and shadow cost. Adjust brightness for your display rather than relying on a completely dark image. The settings include master volume, mouse sensitivity, inverted vertical look, a blood and gore toggle, and reduced motion and flashes. Reduced motion lowers camera shake, head bob, and muzzle flashes; it does not remove every changing light or combat effect. Personal records and preferences are stored in the browser on this device; clearing site data removes them.

## Run locally

There are **no npm dependencies to install** and no compilation step for local development. All runtime modules, including Three.js, are checked into the repository. Deployment uses a small Node script to stage the same files with versioned asset URLs.

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>. Run the server from the repository root. ES modules should be served over HTTP; opening `index.html` directly with a `file:` URL is not the supported launch path.

For validation, install Node.js 20 or newer and run:

```bash
npm run check
npm test
```

`npm run check` parses every game source module, verifies the required release files and referenced local assets, checks local module resolution, and rejects external runtime imports. `npm test` runs the browser-independent simulation suite using Node's built-in test runner. `npm start` is an alias for the Python server.

`npm run build` creates `_site` for deployment using Node's built-in modules only. The build appends one shared `?v=` revision to HTML asset links, local ES module imports, and CSS asset URLs. In GitHub Actions the revision is the first twelve characters of `GITHUB_SHA`; a local build uses `local`. Every import of the vendored Three.js module receives the same revision so the browser loads a single module instance. External links, inline data URLs, and directory navigation links remain unchanged. Source files are never rewritten. The generated HTML includes a `build-revision` meta tag for deployment verification.

## GitHub Pages deployment

The repository includes [`.github/workflows/pages.yml`](.github/workflows/pages.yml). It validates pull requests and deploys successful pushes to `main`.

1. In the repository, open **Settings → Pages**.
2. Under **Build and deployment**, select **GitHub Actions** as the source.
3. Push to `main`, or run **Test and deploy GitHub Pages** manually from the Actions tab on `main`.
4. Wait for validation, artifact preparation, and the `github-pages` deployment to finish.
5. Open the URL shown by the deployment, normally <https://dovvnloading.github.io/Endless-Zombies/>.

Only the static game runtime and licensing notices are staged into `_site`. Each deployment versions its local runtime URLs with the commit revision, so a newly loaded page requests the matching JavaScript, styles, and fonts instead of reusing assets from a previous release. Relative URLs allow the files to work at the project Pages path and on a local server. No API key, database, server process, CDN dependency, runtime npm dependency, or runtime account is required. GitHub Actions is used only to validate and publish the files; it does not run the game simulation.

The workflow uses `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4`. Pull requests receive read-only repository permissions and do not publish. The main-branch deployment jobs receive the Pages and OpenID Connect permissions needed for publication. See GitHub's [custom Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), the [Pages artifact action](https://github.com/actions/upload-pages-artifact), and the [deployment action](https://github.com/actions/deploy-pages).

## Project structure

| File | Responsibility |
| --- | --- |
| `index.html`, `styles.css` | Title screen, settings, HUD, pause and results screens, touch interface |
| `src/main.js` | Application lifecycle, controls, persistence, UI, and system integration |
| `src/simulation.js` | Browser-independent movement, combat, enemies, rounds, purchases, and scoring |
| `src/world.js` | Procedural bunker, lights, materials, collision bounds, and station placement |
| `src/actors.js` | Voxel enemies, articulated first-person weapons, animation, and combat effects |
| `src/weapon-motion.js` | Pure weapon pose curves and bounded recoil impulses, driven by simulation timing |
| `src/renderer.js` | Three.js renderer, render targets, bloom, tone mapping, and image treatment |
| `src/audio.js` | Procedural Web Audio sound generation and mixing |
| `vendor/` | Locally served Three.js r160 and its MIT license |
| `tests/` | Simulation regression tests |
| `scripts/check.mjs` | Syntax, asset, and import integrity checks |
| `scripts/build.mjs` | Static release staging and consistent asset revision URLs |
| `docs/DESIGN.md` | Design decisions, architecture, boundaries, and expansion plan |

## Known boundaries

This version has one arena, three weapons, six enemy types, and an endless round loop. The round population and simultaneous enemy count are bounded for browser performance. There is no campaign, cooperative networking, cloud save, authoritative anticheat, gamepad mapping, or editor. Mobile controls do not imply that every mobile GPU can run the highest graphics settings.

The graphics are rasterized and procedurally authored. There is no path tracing, photogrammetry asset library, or production motion-capture pipeline. A complete commercial-scale AAA release would require substantial additional content production, optimization across real hardware, accessibility work, sound design, and repeated playtesting.

## License and attribution

The original game is distributed under the repository's existing [GNU Affero General Public License, version 3](LICENSE), without warranty under that license. The vendored Three.js library retains its MIT license. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for its source, copyright, and license notices.

All game art, procedural textures, synthesized sounds, and gameplay code in this implementation are original. The source is publicly available in this repository.
