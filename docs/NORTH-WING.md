# Kaltvar north wing

## Survey and placement plan

The first-person view from (1, 12) puts the two service rails under the crosshair, the generator to the left and the orange furnace to the right. The tracks currently end at a closed 6.8 m blast door. The main chamber has 35.2 × 42.9 m of movement bounds. Its side walls carry the repair window, armory, upgrade equipment and weapon mounts. The north wall has a free bay west of the gate between the generator at (−14, −16) and the rail approach.

Use that wall twice. The freight opening follows the rails into the high transmitter hall. A separate personnel opening feeds a low cable gallery on the generator side. Join both spaces beyond the transmitter. A player pushed off the tracks can pass either side of the carriage, cross behind it and return to the bunker by the gallery. Keep the original spawn, furnace frontage, purchases and repair window accessible.

```text
                         NORTH     −Z
           x −14       −6           0          +8.5
   z −40   ┌────────────┬───────────────────────┐
           │ patch bay  ·     rear crossover    │
           │            ·                       │
     −35   │            ┌───  ┌─────────┐       │
           │ low cable  │     │ tuned   │       │
           │ gallery    │     │ carriage│       │
           │            │     └─────────┘       │
           │            │      ║       ║        │
     −22   └──┐    ┌────┴────┐ ║       ║ ┌──────┘
              service         freight
                 ↓               ↓
                generator       original rails   furnace
```

| Placement | Dimensions and purpose |
| --- | --- |
| Wing envelope | Inner faces x −14 to +8.5, z −40 to the existing north wall. Approximately 405 m² gross. Fill both exterior strips in the enlarged navigation rectangle. |
| Freight opening | Centre x 0. Rough width 6.8 m. Keep rails at x ±2.4 and about 4.2 m vertical clearance under the raised gate. Sleeve cut masonry and bridge the floor joint. |
| Service opening | Centre x −10.5. Rough width 3.6 m with at least 3.2 m between jambs. Frame at human scale and light the return threshold from either direction. |
| Divider | x −6 from the existing wall to z −35. Ends in a 5 m deep crossover. A solid partition interrupts lateral sightlines. Lower the roof over the cable run. |
| Transmitter carriage | Rail-mounted, centred around (0, −32.5). Reserve a roughly 5.5 × 5.5 m footprint. Give its left and right edges running clearance. Use paired ceramic feedthroughs and backlit valves for a distinct silhouette. |
| Cable termination | Hand-set patch frame, bundled cable trays and termination hardware along the west gallery. Mount dressing against the walls. Use an amber inspection light and darker green enamel to distinguish this route from the cold hall. |
| Wave entry | Two rear service pockets, one per side. Validate both enemy footprints against the actual map and through each threshold. |

## Production gates

1. Cut both openings through masonry, backing, projectile surfaces and movement bounds together. Block in the shell, different roof heights, rails and carriage footprint. Inspect both directions at 1.7 m eye height and the normal 76° field of view.
2. Build the carriage, its power train and controls, the gallery termination bay, and the gate ironwork to those measured footprints. Keep large solid parts aligned with shots and movement. Use the existing local material and batching pipeline.
3. Check the approach from the original room, silhouette and flanking clearance, gallery sightline and return. Review at High quality and default brightness with the game HUD. Verify both routes with the production simulation, including brute clearance, projectile contacts, spawns, inaccessible exterior and station access.

## As built and reviewed

The freight threshold has 6.4 m clear width and 4.2 m overhead clearance. The west threshold is 3.2 m wide. The 5.46 m carriage deck leaves about 3 m on its narrow flank. A player can reach the rear crossover from either side of it. The two new spawn anchors sit at (6.2, −38.1) and (−11.8, −38.2).

The first eye-height blockout review exposed a diagonal shadow cutoff across the gallery. The shadow camera now covers the extended footprint. The first art pass also lit the entire back wall and ceiling. The installed lamps now direct their light onto the valve carriage, the patch rack and the turn. Their bulbs, the valves and the east louvres remain visible in the dark.

Twelve original blood patterns share an atlas and a matching roughness map. A fallen porter lies in a pool across the spawn sleepers. Scraped heels and cloth rubs lead toward the furnace. Inside the hall, torn packing canvas hangs over the carriage lip. The trail rounds the bogie to a masked technician beneath the cable loom. Blood follows the gallery trench to the personnel door and the boot marks continue inside the west piers. Each transfer follows the height and edge of its receiving tile, rail, brick, or grate bar. The environmental gore setting switches the transfers, casualties and cloth together.

| Check | Observed result |
| --- | --- |
| Visible in-app browser at High, brightness 1.1, normal 76° field of view | Reviewed the freight and personnel thresholds, both interiors, crossover, triage wall and drag endpoint. Rechecked the transmitter with the torch off and the final dressing with the torch and generator on. |
| Round-one circuit | A scripted walk used the game's normal movement, collision, spawning and damage from the original start. It passed the carriage, crossed behind the divider and returned by the generator with six active enemies and 84 health. |
| Independent pursuit routes | Production-map tests closed one opening at a time. Both a shambler and a brute crossed the remaining opening and reached attack range. |
| Surfaces and settings | Tests cover both flanks, exterior voids, the two headers, carriage cover, grenade clearance and station access. Switching Blood & Gore off and on in Settings removed and restored the environmental dressing at the same viewpoint. |

Local comparison captures are in `test-results/north-wing/`, including `blockout-hall.jpg`, `final-transmitter.jpg`, `final-blood-trail.jpg`, `final-gallery.jpg`, `final-triage.jpg` and `live-circuit.jpg`.

The expanded dressing was reviewed at eleven matched player-height positions under generator and torch light. A second pass at the porter's sleeves, technician's uniform and hanging canvas exposed overly clean fabric in the torch hotspot. A dedicated garment atlas adds woven seams, worn hems and absorbed blood. The return past the west piers received a separate spill after the final wide-view check.

The continuous round-one walk used the production simulation, with a review driver supplying movement and restoring the generator at spawn. It returned through the gallery to the original start with 84 health and six active enemies. The local recording is `test-results/route-dressing/powered-circuit.mp4`. Matching before-and-after views and the gore-toggle comparison are in the same directory.
