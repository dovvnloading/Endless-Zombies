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

export function buildFreightDetails(w) {
  // On the existing upper crate lids, clear of the raised reinforcing battens.
  ledger(w, -13.60, 2.30, 11.00, .16);
  handTools(w, 13.50, 2.15, 11.50, -.27);
  // Dispatch work order fixed to the solid panel below the booth window.
  notice(w, 7.64, 1.02, 4.936, 0);
}

export function buildTransmitterDetails(w) {
  // Tools left on the clear north end of the cable test bench.
  handTools(w, -7.02, 1.205, -31.60, .21);
  // Maintenance log in the gap between the west-wall termination cabinets.
  notice(w, -13.982, 1.89, -26.35, Math.PI / 2, .82);
}

export function buildPumpDetails(w) {
  // Both hatches lie on solid side aisles, outside the wells and grated bridge.
  inspectionGrate(w, -11.20, -55.20);
  inspectionGrate(w, 5.55, -57.30);
  pipeTag(w, -51.37, .83);
  pipeTag(w, -56.35, .72);
}

export function buildArchiveDetails(w) {
  const a = w.receiving;
  // The operator left a ledger at the rear of the master needle's worktop,
  // opposite the lever and clear of the front-mounted station indicator.
  ledger(w, -1.04, 1.48, -82.43, -.12);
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
