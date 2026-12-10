import * as THREE from '../vendor/three.module.js';

// Period equipment plates, room directories and operational labels use different
// print systems, not a single UI card stretched over every surface.
const PROFILES = Object.freeze({
  wayfinding: { top: '#30493e', bottom: '#1c302b', ink: '#eee4c6', secondary: '#d6d3b9', rule: '#a9b198', edge: 0x55594c, metal: 0x353e36 },
  warning:    { top: '#d4ad65', bottom: '#a98343', ink: '#261e16', secondary: '#34261b', rule: '#4c3823', edge: 0x69452d, metal: 0x40362d },
  equipment:  { top: '#3f4745', bottom: '#252d2c', ink: '#eee3c7', secondary: '#c8c6af', rule: '#8c8d7a', edge: 0x62635a, metal: 0x343c3c },
  waterworks: { top: '#365653', bottom: '#203b3b', ink: '#e8e0c0', secondary: '#c9d2ba', rule: '#a7a486', edge: 0x5b6557, metal: 0x344c4a },
  archive:    { top: '#d3c5a2', bottom: '#ad9b78', ink: '#292c2b', secondary: '#43392f', rule: '#7a6c52', edge: 0x77705d, metal: 0x484942 },
  station:    { top: '#353f3a', bottom: '#202c29', ink: '#f2e7c9', secondary: '#e3ead5', rule: '#a7b09b', edge: 0x6a6f60, metal: 0x3b4540 },
  graffiti:   { ink: '#8b3e32', secondary: '#8b3e32' },
});

const DESIGN_HEIGHT = 384;
const MAX_TEXTURE_WIDTH = 2048;
const BAND_TOP = 226;
const BAND_BOTTOM = 310;
const FONT = '"Arial Narrow", "Liberation Sans", Arial, sans-serif';

export function signTextureSize(width, height) {
  const aspect = width / height;
  // Retain a square world-space texel grid even on a 14:1 archive strip.
  // Wide signs trade height for width rather than wasting a 1024x384 canvas.
  const h = Math.max(1, Math.min(DESIGN_HEIGHT, Math.floor(MAX_TEXTURE_WIDTH / aspect)));
  return { width: Math.max(1, Math.round(aspect * h)), height: h };
}

function fittedLine(ctx, value, x, y, available, preferred, weight, color, font = FONT) {
  let size = preferred;
  ctx.font = weight + ' ' + size + 'px ' + font;
  const measured = ctx.measureText(value).width;
  if (measured > available) {
    size = Math.max(1, Math.floor(size * available / measured));
    ctx.font = weight + ' ' + size + 'px ' + font;
    // Canvas never horizontally squashes glyphs. Fit again if font metrics
    // round differently at the selected size.
    while (size > 1 && ctx.measureText(value).width > available) {
      ctx.font = weight + ' ' + (--size) + 'px ' + font;
    }
  }
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function sampleWear(random, width, style) {
  return Array.from({ length: 160 }, (_, i) => {
    // Preserve exactly five draws per mark (including static lazy textures).
    // The rest of the bunker layout must keep its authored seed stream.
    const a = random(), u = random(), v = random(), s = random(), t = random();
    const edge = style !== 'graffiti' && i < 48;
    const drip = style !== 'graffiti' && i >= 48 && i < (style === 'waterworks' ? 90 : 70);
    let x = u * width, y = v * DESIGN_HEIGHT;
    let w = 1 + s * 14, h = 1 + t * 3;
    if (edge) {
      w = 3 + s * 25; h = 2 + t * 9;
      if (i % 4 === 0) x = u * 35;
      if (i % 4 === 1) x = width - w - u * 35;
      if (i % 4 === 2) y = v * 24;
      if (i % 4 === 3) y = DESIGN_HEIGHT - h - v * 24;
    } else if (drip) {
      y = v * DESIGN_HEIGHT * .65;
      w = 1 + s * 4;
      h = 8 + t * (style === 'waterworks' ? 95 : 48);
    } else if (style === 'graffiti') {
      w = 2 + s * 34; h = 1 + t * 7;
    }
    x = Math.max(0, Math.min(width - w, x));
    y = Math.max(0, Math.min(DESIGN_HEIGHT - h, y));
    return { x, y, w, h, edge, drip, alpha: style === 'graffiti' ? .18 + a * .56 : drip ? .035 + a * .09 : edge ? .12 + a * .45 : .06 + a * .18 };
  });
}

function makePainter(size, style, dynamic, marks) {
  const p = PROFILES[style], scale = size.height / DESIGN_HEIGHT;
  const width = size.width / scale, mid = width / 2;
  const graffiti = style === 'graffiti';
  const wide = !dynamic && !graffiti && width / DESIGN_HEIGHT >= 6.2;
  const pad = 59, content = width - pad * 2;
  const bandMarks = marks.filter(m => m.y + m.h > BAND_TOP && m.y < BAND_BOTTOM);
  return (ctx, title, subtitle, bandOnly = false, pixelOffset = 0) => {
    ctx.setTransform(scale, 0, 0, scale, 0, -pixelOffset);
    ctx.globalCompositeOperation = 'source-over';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (graffiti) {
      ctx.clearRect(0, 0, width, DESIGN_HEIGHT);
      // Bare paint on masonry, never a translucent black rectangular board.
      fittedLine(ctx, title, mid, 142, content, 160, 900, p.ink, 'Impact, "Arial Black", sans-serif');
      fittedLine(ctx, subtitle, mid, 281, content, 88, 900, p.secondary, 'Impact, "Arial Black", sans-serif');
      ctx.globalCompositeOperation = 'destination-out';
    } else {
      const gradient = ctx.createLinearGradient(0, 0, 0, DESIGN_HEIGHT);
      gradient.addColorStop(0, p.top); gradient.addColorStop(1, p.bottom);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, DESIGN_HEIGHT);

      // Fine pressed rim, worn inner keyline and an uninterrupted text safe area.
      ctx.strokeStyle = 'rgba(12,16,14,.48)'; ctx.lineWidth = 9;
      ctx.strokeRect(6, 6, width - 12, DESIGN_HEIGHT - 12);
      ctx.strokeStyle = p.rule; ctx.lineWidth = style === 'archive' ? 2 : 3;
      ctx.strokeRect(22, 22, width - 44, DESIGN_HEIGHT - 44);
      ctx.fillStyle = 'rgba(255,248,221,.13)';
      ctx.fillRect(28, 30, width - 56, 2);
      ctx.fillStyle = 'rgba(15,18,15,.19)';
      ctx.fillRect(28, 352, width - 56, 4);

      if (style === 'warning') {
        // Printed diagonal safety stripe; contained within the upper border.
        ctx.fillStyle = p.ink;
        for (let x = pad; x + 42 <= width - pad; x += 68) {
          ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x + 21, 34);
          ctx.lineTo(x + 42, 51); ctx.lineTo(x + 21, 51); ctx.closePath(); ctx.fill();
        }
      }
      if (dynamic) {
        // This entire recessed action strip is safe for independent GPU updates.
        ctx.fillStyle = '#15221e';
        ctx.fillRect(36, BAND_TOP, width - 72, BAND_BOTTOM - BAND_TOP);
        ctx.fillStyle = '#697e6c';
        ctx.fillRect(36, BAND_TOP, width - 72, 2);
        ctx.fillStyle = 'rgba(202,210,182,.18)';
        ctx.fillRect(36, BAND_BOTTOM - 2, width - 72, 2);
        ctx.fillStyle = p.rule;
        ctx.fillRect(pad, 201, content, 3);
        if (!bandOnly) fittedLine(ctx, title, mid, 133, content, 126, 800, p.ink);
        fittedLine(ctx, subtitle, mid, 268, content - 22, 54, 700, p.secondary);
      } else if (wide) {
        // Long lintels, rack strips and evidence labels read left to right.
        // Use their actual aspect ratio rather than shrinking a two-line card.
        const split = title.length > subtitle.length ? .53 : title.length * 1.7 < subtitle.length ? .36 : .46;
        const divider = pad + content * split;
        ctx.fillStyle = p.rule;
        ctx.fillRect(divider - 2, 82, 4, 220);
        fittedLine(ctx, title, (pad + divider) / 2, 192, divider - pad - 34, 166, 800, p.ink);
        fittedLine(ctx, subtitle, (divider + width - pad) / 2, 192, width - pad - divider - 34, 100, 700, p.secondary);
      } else {
        const y = style === 'warning' ? 146 : 138;
        fittedLine(ctx, title, mid, y, content, 144, 800, p.ink);
        ctx.fillStyle = p.rule;
        ctx.fillRect(pad, 215, content, 3);
        fittedLine(ctx, subtitle, mid, 276, content, 67, 700, p.secondary);
      }
    }

    // Edge chips reveal the underlying metal; damp marks run downward rather
    // than uniformly peppering text. Keep damage subtle in the reading area.
    for (const m of bandOnly ? bandMarks : marks) {
      const tint = graffiti ? '0,0,0' : m.edge ? '117,80,52' : m.drip ? '24,27,20' : '20,27,24';
      ctx.fillStyle = 'rgba(' + tint + ',' + m.alpha + ')';
      ctx.fillRect(m.x, m.y, m.w, m.h);
    }
    ctx.globalCompositeOperation = 'source-over';
  };
}

// One opaque mesh for all of a sign's folded metal edges, fasteners and mount.
// Hardware is local to the face (including reverse-facing and side-wall signs),
// and never enters player collision or the authored random stream.
function mountBody(world, face, width, height, profile, mount = {}) {
  const pos = [], normals = [], colors = [];
  function append(geometry, tint) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = flat.attributes.position, n = flat.attributes.normal, c = new THREE.Color(tint);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      colors.push(c.r, c.g, c.b);
    }
    if (flat !== geometry) flat.dispose();
    geometry.dispose();
  }
  function box(x, y, z, sx, sy, sz, tint) {
    append(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), tint);
  }
  const depth = Math.min(.052, height * .09);
  const lip = Math.min(.024, height * .035);
  const rail = Math.min(.08, height * .19);
  const metal = profile.metal, edge = profile.edge;
  // A solid backplate and a narrow lip; no coplanar layer over the painted face.
  box(0, 0, -depth / 2 - .003, width + lip, height + lip, depth, metal);
  for (const side of [-1, 1]) {
    box(side * width / 2, 0, .001, lip, height + lip, .014, edge);
    box(0, side * height / 2, .001, width - lip, lip, .014, edge);
  }
  const radius = Math.min(.022, height * .037);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * (width / 2 - height * .115), y = sy * height * .37;
    append(new THREE.CylinderGeometry(radius * .83, radius, .012, 8).rotateX(Math.PI / 2).translate(x, y, .008), edge);
    box(x, y, .015, radius * 1.18, radius * .23, .003, 0x252a26);
  }
  const spread = mount.spread ?? width * .28;
  if (mount.standoff > depth) {
    // Two short returns with wall plates; longer brackets for recessed windows.
    for (const side of [-1, 1]) {
      box(side * spread, 0, -(mount.standoff + depth) / 2, rail, rail * 1.4, mount.standoff - depth + .02, metal);
      box(side * spread, 0, -mount.standoff, rail * 2, rail * 2.6, .035, edge);
    }
  }
  if (mount.legs > 0) {
    const inset = mount.legInset ?? .08;
    for (const side of [-1, 1]) {
      box(side * spread, -height / 2 - mount.legs / 2, -inset, rail, mount.legs + .035, rail, metal);
      box(side * spread, -height / 2 + rail * .35, -inset / 2, rail, rail * 1.4, inset + .025, edge);
      box(side * spread, -height / 2 - mount.legs, -inset, rail * 2, .035, rail * 2, edge);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  const material = world.signHardwareMaterial ||= new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .72, metalness: .44,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Sign / folded plate and mounting hardware';
  mesh.castShadow = false; mesh.receiveShadow = true;
  face.add(mesh);
}

export function buildProceduralSign(world, title, subtitle, x, y, z, width, height, angle = 0, { style = 'equipment', dynamic = false, mount, wearSeed } = {}) {
  const profile = PROFILES[style];
  if (!profile) throw new Error('Unknown procedural sign style: ' + style);
  const graffiti = style === 'graffiti';
  const size = signTextureSize(width, height);
  // Existing authored signs keep their original draw order. New decorative
  // signs may opt into a private deterministic stream instead.
  let state = wearSeed >>> 0;
  const wearRandom = wearSeed === undefined ? world.random :
    () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const marks = sampleWear(wearRandom, size.width * DESIGN_HEIGHT / size.height, style);
  const paint = makePainter(size, style, dynamic, marks);
  function makeCanvas(h = size.height) {
    const canvas = document.createElement('canvas');
    canvas.width = size.width; canvas.height = h;
    return canvas;
  }
  const map = new THREE.Texture();
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  // Map the very restrained emissive contribution through the pigment itself;
  // dark backing and unpainted graffiti pixels do not emit a uniform rectangle.
  const material = new THREE.MeshStandardMaterial({
    map, roughness: graffiti ? 1 : .83, metalness: graffiti ? 0 : .04,
    transparent: graffiti, depthWrite: !graffiti, side: THREE.FrontSide,
    polygonOffset: graffiti, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    emissiveMap: graffiti ? null : map, emissive: graffiti ? 0x000000 : 0x777f6c,
    emissiveIntensity: dynamic ? .21 : .12,
  });
  const mesh = world._mesh(new THREE.PlaneGeometry(width, height), material, x, y, z);
  mesh.name = 'Sign / ' + title;
  mesh.rotation.y = angle;
  mesh.castShadow = false;
  mesh.userData.signStyle = style;
  if (!graffiti) mountBody(world, mesh, width, height, profile, mount);
  if (!dynamic) {
    // The unique face owns its deferred texture. Far-away signage allocates no
    // canvas until the camera actually sees it.
    mesh.onBeforeRender = () => {
      const canvas = makeCanvas();
      paint(canvas.getContext('2d'), title, subtitle);
      map.image = canvas; map.needsUpdate = true;
      mesh.onBeforeRender = THREE.Object3D.prototype.onBeforeRender;
    };
    return mesh;
  }
  const canvas = makeCanvas(), ctx = canvas.getContext('2d');
  const scale = size.height / DESIGN_HEIGHT;
  const bandTop = Math.floor(BAND_TOP * scale), bandBottom = Math.ceil(BAND_BOTTOM * scale);
  let previousTitle, previousSubtitle, resident = false, pendingPatch = false, patchTexture;
  map.image = canvas;
  map.onUpdate = () => { resident = true; pendingPatch = false; };
  const redraw = (nextTitle, nextSubtitle) => {
    if (nextTitle === previousTitle && nextSubtitle === previousSubtitle) return;
    if (resident && !graffiti && nextTitle === previousTitle) {
      if (!patchTexture) {
        patchTexture = new THREE.Texture(makeCanvas(bandBottom - bandTop));
        patchTexture.colorSpace = map.colorSpace;
      }
      paint(patchTexture.image.getContext('2d'), nextTitle, nextSubtitle, true, bandTop);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(patchTexture.image, 0, bandTop);
      pendingPatch = true;
    } else {
      paint(ctx, nextTitle, nextSubtitle);
      map.needsUpdate = true; pendingPatch = false;
    }
    previousTitle = nextTitle; previousSubtitle = nextSubtitle;
  };
  // Initialize even an empty action strip so the sign is valid before first sync.
  redraw(title, subtitle);
  mesh.userData.dynamic = true;
  mesh.userData.redrawSign = redraw;
  const patchOffset = new THREE.Vector2(0, canvas.height - bandBottom);
  mesh.onBeforeRender = renderer => {
    if (!pendingPatch) return;
    renderer.copyTextureToTexture(patchOffset, patchTexture, map);
    pendingPatch = false;
  };
  return mesh;
}
