# Baked lighting in Kaltvar

## What the scene stores

* `return.png` holds the indirect light and direct-light visibility on a quarter-metre grid. The bake traces the room-scale return and samples triangle coverage in 27 subcells per probe for near-field ambient occlusion. The additional samples resolve sockets, curved objects and trim. Only the combined RGBA result ships. The diffuse response already includes its share of occlusion.
* `contact.png` holds floor contact at 32 texels per metre. Cross sections catch upright walls and rail feet. Height-dependent filtering keeps a sharp point of contact and a softer edge under raised objects.
* `lamps.png` holds the first stationary depth from each fixed spotlight, the receiving skylight, all six sides of the furnace and the four sockets in each regional rig. The two linear bytes in each texel also encode the candidate masks in an unused part of the sheet. The renderer uploads RG8 without mipmaps. Occluders come from the production geometry. Moving groups, morph targets, shutters, optional gore and breakable planks stay out of the bake.

The renderer fetches a regional mask and adds the original building's fixture mask inside its bounds. Each relevant lamp still uses the surface normal, physical falloff, roughness, specular response and current brightness. Four depth comparisons filter the stationary shadow on the receiver. Characters can move into and out of this light. Their own ground contacts and moonlit shadows remain dynamic. Flashlight, infrared, furnace flicker and the shared progression lights retain their live controls. There is no screen-space AO pass.

## Rebuilding on GitHub

Use **Render route stills** with the bake option after changing the level. A branch push with `[lighting-only]` builds just the lighting, skipping the browser and Playwright setup. Install all three PNGs from the same `district-light` artifact. Changes to fixture placement, orientation or geometry require a fresh bake. The lamp order and projection layout live in `src/lamp-layout.js`.

Use `[passage-review] [measure-lights]` for a hosted comparison. A final commit trailer such as `Passage-views: Switchboard, Gauge, Shroud` limits which frames are rendered. The comparison releases the native shadow targets before measuring the production path. The counts in `lighting.json` cover shadow preparation and the number of active spotlights. They do not estimate frame rates on another GPU. Normal gameplay never runs this comparison.

Adding `[lighting-qa]` checks runtime references, runs the full suite serially and stages the game before opening the hosted browser. For a change confined to the projection format, `[lighting-only] [lamps-only]` reuses the existing floor and probe fields.

Combine `[play-check]` with `[passage-review]` to run a smoke test after the stills. The same tab leaves the review scene before loading the game, then returns to the menu and closes.
