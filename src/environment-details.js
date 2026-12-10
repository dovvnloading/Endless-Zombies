// Small, surface-mounted storytelling details for Kaltvar's four sectors.
// Use existing instanced materials only: no extra assets, lights, random draws,
// collision volumes or per-frame work. Positions follow the authored fixtures.

function fixture(w, x, y, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (dx, dy, dz, sx, sy, sz, material, tint = 1, rotation = 0) =>
    w._box(x + c * dx + s * dz, y + dy, z - s * dx + c * dz,
      sx, sy, sz, material, tint, yaw + rotation);
}

function ledger(w, x, y, z, yaw) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  // Board, uneven page edges, an open ruled sheet, binding and pencil.
  b(0, .009, 0, .32, .018, .42, a.timber, .82);
  b(-.005, .024, -.004, .29, .012, .39, a.dial, .72);
  b(.006, .034, .006, .28, .008, .37, a.dial, .88, -.025);
  b(-.132, .034, 0, .025, .028, .39, a.cloth, .92);
  for (let i = 0; i < 7; i++) {
    b(.012, .039, -.098 + i * .031, .19 - (i % 3) * .023, .002, .004, a.seal, .76);
  }
  b(.012, .039, -.143, .20, .002, .011, a.oxide, .82);
  b(.177, .013, -.05, .016, .026, .18, a.ochre, .78, .16);
  b(.177 + .095 * Math.sin(.16), .013, -.05 + .095 * Math.cos(.16),
    .016, .026, .012, a.seal, .82, .16);
}

function notice(w, x, y, z, yaw, tint = .91) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  // A clipped work order. The small marks are graphic rules, not legible text.
  b(0, 0, .010, .32, .42, .020, a.timber, .81);
  b(.007, -.010, .024, .275, .365, .008, a.dial, tint);
  b(0, .166, .037, .13, .045, .021, a.worn, .80);
  b(0, .111, .030, .185, .014, .003, a.oxide, .8);
  for (let i = 0; i < 6; i++)
    b(-.014 + (i % 2) * .012, .059 - i * .039, .030,
      .18 - (i % 3) * .025, .005, .003, a.seal, .83);
}

function handTools(w, x, y, z, yaw) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  // Open-jaw spanner, insulated screwdriver, two spare ceramic fuse links.
  b(-.10, .016, -.01, .031, .032, .22, a.worn, .83);
  b(-.10, .016, .109, .095, .032, .044, a.worn, .77);
  for (const dx of [-.036, .036])
    b(-.10 + dx, .016, .145, .026, .032, .058, a.worn, .86);
  b(.054, .022, -.08, .051, .044, .13, a.timber, .85);
  b(.054, .022, .04, .019, .019, .12, a.worn, 1);
  b(.054, .022, .106, .028, .009, .022, a.worn, .85);
  for (const dz of [-.14, -.055]) {
    b(.154, .023, dz, .082, .046, .047, w.mat.porcelain, .85);
    for (const dx of [-.048, .048])
      b(.154 + dx, .023, dz, .023, .040, .041, a.brass, .84);
  }
}

function inspectionGrate(w, x, z) {
  const a = w.receiving, b = fixture(w, x, .0455, z);
  // An intact iron access cover on a paved aisle, not a new floor opening.
  b(0, .003, 0, .48, .006, .64, a.oxide, .81);
  b(0, .007, 0, .40, .006, .54, a.seal, .88);
  for (let i = 0; i < 7; i++)
    b(0, .012, -.218 + i * .073, .385, .006, .046, a.iron, .69 + (i % 3) * .11);
  for (const dx of [-.211, .211]) for (const dz of [-.285, .285])
    b(dx, .012, dz, .032, .010, .032, a.worn, .83);
}

function pipeTag(w, z, tint) {
  const a = w.receiving, b = fixture(w, 7.557, 2.12, z, -Math.PI / 2);
  // Brass identification plate strapped to the exposed return main.
  b(0, 0, .007, .23, .16, .022, a.brass, tint);
  b(0, .015, .020, .14, .063, .005, a.seal, .83);
  for (let i = 0; i < 3; i++)
    b(-.038 + i * .038, .015, .024, .015, .041, .003, a.dial, .84);
  for (const dx of [-.096, .096])
    b(dx, 0, .023, .018, .018, .007, a.worn, .87);
}

// Low-profile hardware and paperwork. Tag markings are abstract print;
// all pieces share the existing sector material batches.
function inventoryTag(w, x, y, z, yaw, index) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  b(0, 0, .006, .29, .175, .012, a.oxide, .75);
  b(0, 0, .014, .253, .143, .005, a.brass, .74 + (index % 4) * .06);
  b(0, .041, .018, .18, .026, .004, a.seal, .83);
  for (let i = 0; i < 6; i++) {
    const h = .019 + ((index + i * 3) % 5) * .006;
    b(-.086 + i * .033, -.023, .018, .012, h, .004, a.seal, .78);
  }
  for (const dx of [-.119, .119])
    b(dx, 0, .021, .019, .019, .008, a.worn, .88);
}

function foldedPacket(w, x, y, z, yaw) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  // Overlapping dispatch sheets with a fold, ruled entries and a clip.
  b(-.022, .006, .013, .25, .012, .31, a.dial, .72, -.12);
  b(.012, .015, -.016, .25, .006, .32, a.dial, .92);
  b(.012, .019, -.122, .22, .002, .005, a.oxide, .78);
  b(.012, .019, .037, .22, .002, .006, a.timber, .78);
  for (let i = 0; i < 5; i++)
    b(.004, .019, -.088 + i * .027, .15 - (i % 3) * .024, .002, .004, a.seal, .79);
  b(.091, .024, -.150, .043, .018, .038, a.worn, .91);
  b(.091, .034, -.139, .020, .007, .016, a.brass, .83);
}

function rubberStamp(w, x, y, z, yaw) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  // A wooden dispatch stamp beside its closed ink tin.
  b(-.065, .012, 0, .093, .024, .074, a.seal, .80);
  b(-.065, .036, 0, .10, .024, .080, a.timber, .89);
  b(-.065, .077, 0, .043, .063, .043, a.timber, .90);
  b(-.065, .119, 0, .070, .029, .059, a.timber, .97);
  b(.083, .017, .011, .132, .034, .10, a.oxide, .81);
  b(.083, .038, .011, .135, .008, .104, a.iron, .84);
  b(.083, .044, .011, .082, .004, .050, a.dial, .74);
}

function fuseTray(w, x, y, z, yaw) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  // A shallow parts tray, two intact fuses and an empty slot.
  b(0, .008, 0, .29, .016, .25, a.oxide, .83);
  for (const dx of [-.137, .137]) b(dx, .027, 0, .015, .038, .25, a.iron, .78);
  for (const dz of [-.117, .117]) b(0, .027, dz, .26, .038, .015, a.iron, .78);
  for (const dx of [-.084, .084]) {
    b(dx, .043, 0, .042, .054, .13, w.mat.porcelain, .86);
    for (const dz of [-.068, .068])
      b(dx, .043, dz, .047, .057, .026, a.brass, .82);
  }
  b(0, .019, 0, .05, .004, .145, a.seal, .82);
}

function sleeveCase(w, x, y, z, yaw) {
  const a = w.receiving, b = fixture(w, x, y, z, yaw);
  // Wax-cylinder transit case with metal corners and a paper specimen slip.
  b(0, .013, 0, .23, .026, .28, a.oxide, .78);
  b(0, .087, 0, .22, .122, .27, a.timber, .78);
  b(0, .157, 0, .235, .018, .285, a.timber, .91);
  for (const dx of [-.108, .108]) for (const dz of [-.134, .134])
    b(dx, .093, dz, .023, .137, .024, a.worn, .83);
  b(0, .105, .141, .062, .066, .013, a.brass, .85);
  b(.003, .168, .009, .157, .004, .11, a.dial, .79);
  for (let i = 0; i < 3; i++)
    b(.003, .172, -.021 + i * .028, .105 - i * .017, .003, .004, a.seal, .83);
}

export function buildFreightDetails(w) {
  // On the existing upper crate lids, clear of the raised reinforcing battens.
  ledger(w, -13.60, 2.30, 11.00, .16);
  handTools(w, 13.50, 2.15, 11.50, -.27);
  // Dispatch work order fixed to the solid panel below the booth window.
  notice(w, 7.64, 1.02, 4.936, 0);
  // Stopped mid-shift: stamp and ink inside the glazed dispatch booth,
  // a second folded form on the counter and serial tags on loaded crates.
  rubberStamp(w, 6.52, 1.53, 4.02, -.13);
  foldedPacket(w, 8.25, 1.53, 3.96, .11);
  for (const [i, x, z] of [[1, -13.5, 13.425], [2, 14.4, -9.275],
    [3, -12.7, -3.175], [4, 11.9, 19.725]])
    inventoryTag(w, x, 1.16, z, 0, i);
  // Exterior booth fascia, away from its mullions and the work order.
  inventoryTag(w, 8.58, .92, 4.935, 0, 9);
}

export function buildTransmitterDetails(w) {
  // Tools left on the clear north end of the cable test bench.
  handTools(w, -7.02, 1.205, -31.60, .21);
  // Maintenance log in the gap between the west-wall termination cabinets.
  notice(w, -13.982, 1.89, -26.35, Math.PI / 2, .82);
  // The open end of the cable bench and the fronts of its termination bays.
  // Keep the two existing reels and the passage beside the bench untouched.
  fuseTray(w, -7.08, 1.205, -28.65, .12);
  for (const [i, z] of [[1, -24.6], [2, -28.1], [3, -31.6]])
    inventoryTag(w, -13.29, 1.96, z, Math.PI / 2, i);
  for (const [i, x] of [[4, -12.17], [5, -10.56], [6, -8.95]])
    inventoryTag(w, x, 2.25, -38.72, 0, i);
}

export function buildPumpDetails(w) {
  // Both hatches lie on solid side aisles, outside the wells and grated bridge.
  inspectionGrate(w, -11.20, -55.20);
  inspectionGrate(w, 5.55, -57.30);
  pipeTag(w, -51.37, .83);
  pipeTag(w, -56.35, .72);
  pipeTag(w, -53.12, .78);
  pipeTag(w, -58.84, .82);
  // Service labels on the lower pump panel and the stores counter fascia.
  // No new objects on the grated bridge or in either well.
  inventoryTag(w, -12.42, 1.14, -48.46, 0, 7);
  inventoryTag(w, -11.57, 1.14, -48.46, 0, 8);
  for (const [i, x] of [[1, 2.91], [2, 4.04], [3, 5.17]])
    inventoryTag(w, x, 1.34, -61.845, 0, i);
  // Cabinet front just below the countertop: a clipped maintenance form.
  notice(w, 4.52, .78, -61.96, 0, .73);
}

export function buildArchiveDetails(w) {
  const a = w.receiving;
  // The operator left a ledger at the rear of the master needle's worktop,
  // opposite the lever and clear of the front-mounted station indicator.
  ledger(w, -1.04, 1.48, -82.43, -.12);
  // The free front-left corner of each lathe worktop, away from the
  // winding mechanism and the station indicator.
  sleeveCase(w, -13.48, 1.335, -78.02, .11);
  sleeveCase(w, 10.52, 1.335, -91.02, -.14);
  // One serial plate per transcription bank keeps the archive within its
  // existing cell budget while carrying the detail to the end of the route.
  for (const [i, z] of [[1, -71.8], [2, -80.3], [3, -96.8]])
    inventoryTag(w, 16.085, .65, z, -Math.PI / 2, i);
  // Catalogue tabs on the lips of the existing west cylinder shelves. Empty
  // slots still retain their tabs: the indexing survived the evacuation.
  for (const [x, z] of [[-13, -72], [-12, -87], [-13, -96.4]]) {
    for (const face of [-1, 1]) {
      const b = fixture(w, x, 0, z + face * .685, face > 0 ? 0 : Math.PI);
      for (let row = 0; row < 4; row++) for (let col = 0; col < 8; col++) {
        const px = (col - 3.5) * .60, py = .23 + row * .57;
        b(px, py, .003, .16, .041, .009, a.dial, .70 + ((row + col) % 4) * .07);
        b(px - .014, py, .009, .058, .007, .003, a.seal, .83);
        b(px + .038, py, .009, .018, .007, .003, a.oxide, .84);
      }
    }
  }
}
