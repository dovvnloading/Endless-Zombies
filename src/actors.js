import * as THREE from '../vendor/three.module.js';
import { getWeaponProfile, sampleReloadPose, sampleShotPose, ShotMotion } from './weapon-motion.js';

// Original procedural voxel art and bounded effects; no model or texture downloads.
const CUBE = new THREE.BoxGeometry(1, 1, 1);
const TEMP = new THREE.Object3D();
const MAT = new THREE.Matrix4();
const HIDDEN_DETAIL = new THREE.Matrix4().makeScale(0, 0, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const damp = (a, b, s, dt) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-s * dt));
function seeded(seed) {
  let n = [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 17) >>> 0;
  return () => { n += 0x6D2B79F5; let t = Math.imul(n ^ (n >>> 15), 1 | n); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function cell(cells, bone, x, y, z, sx, sy, sz, color, rotation = 0) {
  TEMP.position.set(x, y, z); TEMP.rotation.set(0, 0, rotation); TEMP.scale.set(sx, sy, sz); TEMP.updateMatrix();
  const voxel = { bone, matrix: TEMP.matrix.clone(), color: color instanceof THREE.Color ? color : new THREE.Color(color) };
  cells.push(voxel);
  return voxel;
}
function voxels(cells, bone, center, size, step, palette, rand, options = {}) {
  const n = size.map(s => Math.max(1, Math.round(s / step))), s = size.map((v, i) => v / n[i]);
  for (let ix = 0; ix < n[0]; ix++) for (let iy = 0; iy < n[1]; iy++) for (let iz = 0; iz < n[2]; iz++) {
    if (n.every(v => v > 2) && ix > 0 && ix < n[0] - 1 && iy > 0 && iy < n[1] - 1 && iz > 0 && iz < n[2] - 1) continue;
    const x = center[0] + (ix + .5) * s[0] - size[0] / 2;
    const y = center[1] + (iy + .5) * s[1] - size[1] / 2;
    const z = center[2] + (iz + .5) * s[2] - size[2] / 2;
    if (options.trim && !options.trim(x, y, z)) continue;
    const value = options.color?.(x, y, z) ?? palette[Math.floor(rand() * palette.length)];
    const shade = .81 + rand() * .31;
    const voxel = cell(cells, bone, x, y, z, s[0] * .985, s[1] * .985, s[2] * .985, new THREE.Color(value).multiplyScalar(shade));
    // Torn fabric and exposed skin revert to their underlying palette.
    if (options.color && (value >> 16) > 1.5 * ((value >> 8) & 255))
      voxel.clean = new THREE.Color(palette[(ix + iy + iz) % palette.length]).multiplyScalar(shade);
  }
}
function createZombie(id, type, materials) {
  const rand = seeded(id), rig = new THREE.Group(), cells = [], bones = {};
  function bone(name, parent, x, y, z) { const b = new THREE.Object3D(); b.position.set(x, y, z); parent.add(b); bones[name] = b; return b; }
  const brute = type === 'brute';
  const uniform = rand() > .48 ? [0x303e38, 0x3b453e, 0x454b42, 0x353a32] : [0x3c403b, 0x42443b, 0x3a3c35, 0x4b4b40];
  const skin = [0x777e66, 0x737460, 0x888573, 0x626955, 0x8e8c76];
  const flesh = [0x4b1313, 0x611b19, 0x7f3026, 0x38201b], boot = [0x191b18, 0x24241e, 0x2d2b24];
  const torso = bone('torso', rig, 0, 1.15, 0), head = bone('head', torso, 0, .39, .015), pelvis = bone('pelvis', rig, 0, .90, 0);
  voxels(cells, torso, [0, .10, 0], [.46, .52, .27], .087, uniform, rand, { color(x, y, z) {
    if (z > .08 && x > -.09 && x < .18 && y > 0 && y < .25) return flesh[Math.floor(rand() * flesh.length)];
    return y < -.09 && rand() > .83 ? 0x5c3930 : null;
  }});
  voxels(cells, pelvis, [0, -.015, 0], [.37, .23, .25], .09, uniform, rand);
  cell(cells, torso, -.14, .15, .152, .06, .37, .035, 0x232b26, -.08);
  cell(cells, torso, .19, .13, .147, .04, .39, .03, 0x222b25, .10);
  cell(cells, torso, 0, -.14, .145, .45, .05, .032, 0x26241e);
  cell(cells, torso, -.025, -.14, .17, .065, .045, .025, 0x7c7461);
  for (let i = 0; i < 4; i++)
    cell(cells, torso, .038, .04 + i * .053, .15, .19 - i * .014, .022, .026, i % 2 ? 0xa79b7b : 0xb0a388, -.12).wound = true;
  // Give each contact a different injury silhouette at flashlight range.
  const injured = type === 'runner' ? head : torso;
  for (let i = 0; i < 4; i++) {
    const x = type === 'runner' ? .09 - i * .021 : .10 - i * .034;
    const y = type === 'runner' ? -.018 : -.064;
    const length = .055 + rand() * (type === 'runner' ? .055 : .14);
    cell(cells, injured, x, y - length / 2, brute ? .215 : .156, .022, length, .031,
      i === 1 ? 0xa45b46 : 0x681e20, .15 - i * .09).wound = true;
  }
  cell(cells, torso, -.155, .23, .165, .07, .06, .023, 0x76765e);
  cell(cells, torso, -.155, .235, .18, .045, .01, .005, 0xbdb89b);
  voxels(cells, head, [0, .10, .015], [.295, .34, .265], .073, skin, rand, { color(x, y, z) {
    if (z > .085 && y < .05 && Math.abs(x) < .11) return rand() > .65 ? 0x9d9275 : 0x33251d;
    if (x > .08 && y < .16) return flesh[Math.floor(rand() * flesh.length)];
    return y > .2 && rand() > .62 ? 0xa5a18b : null;
  }});
  cell(cells, head, .005, .105, .168, .047, .071, .05, 0x8b8a70);
  cell(cells, head, 0, .005, .159, .13, .039, .03, 0x201a16);
  for (let i = 0; i < 4; i++) cell(cells, head, -.052 + i * .035, .018, .18, .023, .025, .012, 0xb3a686);
  for (const x of [-.074, .075]) cell(cells, head, x, .158, .158, .095, .045, .027, 0x282b20);
  if (rand() > .28 || brute) {
    voxels(cells, head, [0, .28, -.004], [.37, .18, .33], .075, [0x303930, 0x354034, 0x404636], rand, { trim(x, y, z) { return x*x/.04 + z*z/.0361 < (y > .32 ? .65 : 1.13); } });
    cell(cells, head, 0, .205, .03, .385, .035, .36, 0x2c342b);
    cell(cells, head, -.16, .05, .03, .018, .23, .04, 0x343225);
  }
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'left' : 'right';
    const arm = bone(`${name}Arm`, torso, side * .295, .255, -.015), forearm = bone(`${name}Forearm`, arm, 0, -.33, 0), hand = bone(`${name}Hand`, forearm, 0, -.34, .012);
    voxels(cells, arm, [0, -.155, 0], [.18, .33, .19], .085, uniform, rand);
    voxels(cells, forearm, [0, -.165, 0], [.145, .33, .15], .077, side < 0 ? skin : uniform, rand, { color(x, y) { return y < -.22 && rand() > .6 ? 0x5a2a21 : null; } });
    cell(cells, hand, 0, -.065, .005, .13, .14, .09, skin[1]);
    for (let f = 0; f < 4; f++) cell(cells, hand, -.046 + f * .03, -.16 - rand() * .018, .03, .025, .105, .035, skin[f]);
    cell(cells, hand, side * .075, -.04, .035, .036, .09, .035, 0x72735b, side * -.3);
    const thigh = bone(`${name}Thigh`, rig, side * .115, .92, 0), shin = bone(`${name}Shin`, thigh, 0, -.41, 0);
    voxels(cells, thigh, [0, -.205, 0], [.185, .41, .22], .087, uniform, rand);
    voxels(cells, shin, [0, -.185, .003], [.158, .37, .18], .085, uniform, rand, { color(x, y, z) { return side > 0 && y < -.16 && z > .04 ? 0x4e2c24 : null; } });
    voxels(cells, shin, [0, -.355, .048], [.20, .18, .32], .085, boot, rand);
    cell(cells, shin, 0, -.448, .055, .205, .025, .33, 0x121612);
  }
  if (brute) {
    cell(cells, torso, 0, .13, .18, .36, .40, .04, 0x39413b);
    for (let i = -1; i < 2; i++) cell(cells, torso, i * .10, .13, .212, .075, .28, .028, 0x4b5349);
    for (const s of [-1, 1]) cell(cells, bones[s < 0 ? 'leftArm' : 'rightArm'], 0, -.025, 0, .255, .17, .26, 0x424c40);
  }
  const group = new THREE.Group(), mesh = new THREE.InstancedMesh(CUBE, materials.body, cells.length), eyes = new THREE.InstancedMesh(CUBE, materials.eyes, 2);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; eyes.frustumCulled = false;
  for (let i = 0; i < cells.length; i++) mesh.setColorAt(i, cells[i].color);
  group.add(mesh, eyes); group.scale.setScalar(brute ? 1.22 : type === 'runner' ? .96 : .98 + rand() * .04);
  return { id, type, group, mesh, eyes, cells, rig, bones, phase: rand() * 6.28, deathAge: -1, hitTime: 0, flashed: false, lastX: null, lastZ: null, gait: 0, fallSign: rand() < .5 ? -1 : 1 };
}
function pointFor(event, camera, y = 1.2) {
  const p = event.position || event.point || event.impact || event.enemy || event;
  if (Number.isFinite(p?.x) && Number.isFinite(p?.z)) return new THREE.Vector3(p.x, Number.isFinite(p.y) ? p.y : y, p.z);
  return camera ? camera.getWorldPosition(new THREE.Vector3()).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 3) : new THREE.Vector3(0, y, 0);
}
function makeSmoke(capacity) {
  // A camera-facing quad avoids GPU point-size limits at high DPR and during ADS.
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0,
  ], 3));
  geometry.setIndex([0,1,2, 0,2,3]);
  for (const [name, size] of [['center',3], ['aSize',1], ['aAlpha',1]]) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity*size),size).setUsage(THREE.DynamicDrawUsage));
  }
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`
      attribute vec3 center;
      attribute float aSize, aAlpha;
      varying vec2 vCorner;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(center,1.);
        // Limit the closest puffs to half the screen height on every preset.
        float diameter = min(aSize,max(0.,-mv.z)/projectionMatrix[1][1]);
        mv.xy += position.xy * diameter;
        gl_Position = projectionMatrix * mv;
        vCorner = position.xy * 2.;
        vAlpha = aAlpha;
      }`,
    fragmentShader:`
      varying vec2 vCorner;
      varying float vAlpha;
      void main() {
        float r = dot(vCorner,vCorner);
        if (r > 1.) discard;
        gl_FragColor = vec4(.22,.24,.22,pow(1.-r,2.)*vAlpha);
      }`,
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.frustumCulled = false;
  return mesh;
}

export class ActorSystem {
  constructor(scene, { quality = 'high', gore = true, simulation = null } = {}) {
    this.simulation = simulation;
    this.scene = scene; this.gore = gore; this.quality = quality; this.reducedMotion = false; this.actors = new Map(); this.retired = new Set();
    this.materials = { body: new THREE.MeshStandardMaterial({ roughness: .84, metalness: .08 }), eyes: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.7, 1.04, .18), toneMapped: false }) };
    this.maxParticles = quality === 'low' ? 180 : 340; this.maxSparks = quality === 'low' ? 55 : 110; this.maxSmoke = quality === 'low' ? 24 : 60;
    this.particles = []; this.sparks = []; this.smoke = []; this.puddles = []; this.tracers = []; this.shockwaves = []; this.grenades = new Map(); this.pickups = new Map(); this.time = 0;
    this.debrisMaterial = new THREE.MeshStandardMaterial({ roughness: .54, metalness: .06 });
    this.sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.debrisMesh = new THREE.InstancedMesh(CUBE, this.debrisMaterial, this.maxParticles); this.sparkMesh = new THREE.InstancedMesh(CUBE, this.sparkMaterial, this.maxSparks);
    for (const mesh of [this.debrisMesh, this.sparkMesh]) { mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh); }
    this.smokeMesh = makeSmoke(this.maxSmoke); scene.add(this.smokeMesh);
    const stains = [], stainRand = seeded('contact-spatter');
    for (let i = 0; i < 8; i++) {
      const shape = new THREE.Shape(), x = i ? (stainRand() - .5) * 2.8 : 0;
      const y = i ? (stainRand() - .5) * 2.3 : 0, radius = i ? .05 + stainRand() * .12 : .84;
      for (let j = 0; j < 22; j++) {
        const a = j * 2 * Math.PI / 22, r = radius * (.55 + stainRand() * .59);
        const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
        if (j) shape.lineTo(px, py); else shape.moveTo(px, py);
      }
      shape.closePath(); stains.push(shape);
    }
    this.puddleGeometry = new THREE.ShapeGeometry(stains);
    this.puddleMaterial = new THREE.MeshStandardMaterial({ color: 0x3a0708, roughness: .26, metalness: .10, transparent: true, opacity: .91, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    this.puddleMesh = new THREE.InstancedMesh(this.puddleGeometry, this.puddleMaterial, 42); this.puddleMesh.frustumCulled = false; this.puddleMesh.count = 0; this.puddleMesh.visible = gore; scene.add(this.puddleMesh);
    this.tracerMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.7, .7), transparent: true, opacity: .65, toneMapped: false, depthWrite: false });
    this.tracerMesh = new THREE.InstancedMesh(CUBE, this.tracerMaterial, 16); this.tracerMesh.frustumCulled = false; this.tracerMesh.count = 0; scene.add(this.tracerMesh);
    this.shockGeometry = new THREE.RingGeometry(.76, 1, 36); this.explosionLight = new THREE.PointLight(0xff9c38, 0, 13, 2); this.flashLife = 0; scene.add(this.explosionLight);
    this.grenadeGeometry = new THREE.IcosahedronGeometry(.105, 0); this.grenadeMaterial = new THREE.MeshStandardMaterial({ color: 0x455142, roughness: .7, metalness: .5 });
    // Shape and color distinguish reward types, including without color perception.
    this.pickupGeometry = new THREE.BoxGeometry(.32, .21, .24);
    this.pickupCoinGeometry = new THREE.CylinderGeometry(.17, .17, .075, 12);
    this.pickupMaterials = {};
    this.pickupHaloMaterials = {};
    for (const [type, color] of Object.entries({ ammo: 0xc7bc78, health: 0x71d8b0, points: 0xe6a754 })) {
      this.pickupMaterials[type] = new THREE.MeshStandardMaterial({ color, roughness: .65, metalness: .25, emissive: color, emissiveIntensity: .25 });
      this.pickupHaloMaterials[type] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide });
    }
  }
  setReducedMotion(value) { this.reducedMotion = !!value; if (value) this.explosionLight.intensity = 0; }
  setGore(value) {
    this.gore = !!value; this.puddleMesh.visible = this.gore;
    if (!this.gore) { this.particles = this.particles.filter(p => !p.blood); this.puddles.length = 0; }
    for (const actor of this.actors.values()) actor.bones.head.scale.setScalar(this.gore && actor.headshot ? .48 : 1);
  }
  _particle(pos, velocity, color, size, life, { spark = false, blood = false, gravity = 7, stretch = 1 } = {}) {
    const list = spark ? this.sparks : this.particles, capacity = spark ? this.maxSparks : this.maxParticles;
    if (list.length >= capacity) list.shift();
    list.push({ x: pos.x, y: pos.y, z: pos.z, vx: velocity.x, vy: velocity.y, vz: velocity.z, color: new THREE.Color(color), size, life, rx: Math.random() * 6, ry: Math.random() * 6, spin: (Math.random() - .5) * 12, gravity, blood, stretch });
  }
  _smoke(pos, count, scale = 1) {
    for (let i = 0; i < count; i++) { if (this.smoke.length >= this.maxSmoke) this.smoke.shift(); const life = 1.2 + Math.random() * 1.5;
      this.smoke.push({ x: pos.x + (Math.random() - .5) * .4 * scale, y: pos.y, z: pos.z + (Math.random() - .5) * .4 * scale, vx: (Math.random() - .5) * .5 * scale, vy: .22 + Math.random() * .6 * scale, vz: (Math.random() - .5) * .5 * scale, size: (.2 + Math.random() * .5) * scale, life, maxLife: life }); }
  }
  _blood(pos, count = 18, direction, heavy = false) {
    if (!this.gore) return this._sparks(pos, 5, .65);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3((Math.random() - .5) * (heavy ? 4 : 2.3), Math.random() * 2.7 + .3, (Math.random() - .5) * (heavy ? 4 : 2.3));
      if (direction) v.addScaledVector(new THREE.Vector3(direction.x || 0, direction.y || 0, direction.z || 0), 1.5);
      this._particle(pos, v, [0x5e0f10, 0x8b2020, 0x381014, 0x70231c][i % 4], .025 + Math.random() * (heavy ? .07 : .035), .6 + Math.random() * 1.2, { blood: true, gravity: 9 });
    }
    if (heavy || direction) {
      if (this.puddles.length >= 42) this.puddles.shift();
      this.puddles.push({ x: pos.x, z: pos.z, size: heavy ? .32 + Math.random() * .31 : .08 + Math.random() * .09,
        angle: Math.random() * 6.28, age: heavy ? 0 : 2 });
    }
  }
  _sparks(pos, count = 10, speed = 3) {
    for (let i = 0; i < count; i++) this._particle(pos, new THREE.Vector3((Math.random() - .5) * speed, Math.random() * speed * .8, (Math.random() - .5) * speed), new THREE.Color(4 + Math.random() * 3, 1 + Math.random() * 1.8, .14), .014 + Math.random() * .015, .16 + Math.random() * .4, { spark: true, gravity: 5, stretch: 3 });
  }
  event(event, camera) {
    if (!event?.type) return;
    const actor = this.actors.get(event.enemyId ?? event.enemy?.id ?? event.id);
    if (event.type === 'hit' || event.type === 'kill') {
      const kill = event.type === 'kill', pos = pointFor(event, camera, event.headshot ? 1.65 : 1.2);
      this._blood(pos, kill ? event.headshot ? 38 : 26 : event.headshot ? 24 : 15, event.direction, kill);
      if (actor) { actor.hitTime = .13; if (kill && actor.deathAge < 0) { actor.deathAge = 0; actor.headshot = !!event.headshot; actor.bones.head.scale.setScalar(actor.headshot && this.gore ? .48 : 1); } }
    } else if (event.type === 'explosion') {
      const pos = pointFor(event, camera, .25); this._sparks(pos, 65, 11); this._smoke(pos, 16, 2.2);
      for (let i = 0; i < 30; i++) this._particle(pos, new THREE.Vector3((Math.random() - .5) * 10, 2 + Math.random() * 6, (Math.random() - .5) * 10), [0x6e6a57, 0x3d4138, 0x8c7b5a][i % 3], .03 + Math.random() * .08, 1.2 + Math.random(), { gravity: 11 });
      this.flashLife = .28; this.explosionLight.position.copy(pos).add(new THREE.Vector3(0, .8, 0));
      if (!this.reducedMotion) {
        const material = new THREE.MeshBasicMaterial({ color: 0xe9b16b, transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
        const ring = new THREE.Mesh(this.shockGeometry, material); ring.rotation.x = -Math.PI / 2; ring.position.set(pos.x, .075, pos.z); this.scene.add(ring); this.shockwaves.push({ mesh: ring, age: 0 });
        if (this.shockwaves.length > 6) { const old = this.shockwaves.shift(); this.scene.remove(old.mesh); old.mesh.material.dispose(); }
      }
    } else if (event.type === 'shoot' && camera) {
      const pos = camera.getWorldPosition(new THREE.Vector3()), direction = camera.getWorldDirection(new THREE.Vector3()), right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      pos.addScaledVector(direction, .5).addScaledVector(right, .2); pos.y -= .18;
      this._particle(pos, right.clone().multiplyScalar(1.5).add(new THREE.Vector3(0, 1, 0)), 0xb5a16d, .026, 1.1, { gravity: 8, stretch: 2 });
      for (const trace of (event.traces || [{ end: event.endPoint }]).slice(0, 5)) {
        const origin = trace.origin || event.origin;
        const start = origin ? new THREE.Vector3(origin.x, origin.y, origin.z) : camera.getWorldPosition(new THREE.Vector3());
        const end = trace.end ? new THREE.Vector3(trace.end.x, trace.end.y, trace.end.z) : start.clone().addScaledVector(direction, 14);
        const vector = end.clone().sub(start), distance = vector.length();
        if (distance > 1e-6) {
          // A cosmetic muzzle offset may lie beyond a very close wall. Keep
          // the visible tracer strictly on the authoritative hit segment.
          vector.multiplyScalar(1 / distance);
          const offset = Math.min(.5, distance * .5);
          if (this.tracers.length >= 16) this.tracers.shift();
          this.tracers.push({ position: start.addScaledVector(vector, offset), direction: vector,
            length: Math.min(distance - offset, 22), life: .048 });
        }
        if (trace.impact === 'world' && trace.end) { this._sparks(end, 4, 1.7); this._smoke(end, 1, .35); }
      }
      if (Math.random() > .45) this._smoke(pos.clone().addScaledVector(direction, .4), 1, .35);
    } else if (event.type === 'impact' || event.type === 'wallhit') {
      const pos = pointFor(event, camera); this._sparks(pos, 10, 2); this._smoke(pos, 2, .5);
    }
  }
  _animate(actor, enemy, dt, player, time) {
    const { bones, group, mesh, rig, cells } = actor;
    // A corpse can be reconstructed after a settings change or a kill before
    // its first render. Always place it at the simulation's coordinates.
    if (enemy) { group.position.x = enemy.x; group.position.z = enemy.z; }
    if (actor.deathAge >= 0) {
      if (actor.fallLimit === undefined) {
        actor.fallLimit = 1;
        group.rotation.order = 'YXZ';
        if (this.simulation) {
          const yaw = group.rotation.y, length = actor.type === 'brute' ? 2.45 : 2.05;
          const radius = actor.type === 'brute' ? .48 : .36;
          actor.fallLimit = 0;
          for (const offset of [0, .25, -.25, .5, -.5, .75, -.75, 1]) {
            const angle = yaw + offset*Math.PI;
            const end = { x:group.position.x-Math.sin(angle)*length, z:group.position.z-Math.cos(angle)*length };
            const shoulder = { x:group.position.x - .55*Math.sin(angle), z:group.position.z - .55*Math.cos(angle) };
            if (this.simulation._pathOpen(group.position,end,radius) &&
                this.simulation._pathOpen(shoulder,end,radius+.16)) {
              group.rotation.y = angle; actor.fallLimit = 1; break;
            }
          }
        }
      }
      actor.deathAge += dt; const fall = Math.min(1, actor.deathAge / .62);
      group.rotation.x = -actor.fallLimit * .5 * Math.PI * Math.sin(fall * Math.PI / 2); group.rotation.z = actor.fallSign * .035 * fall; group.position.y = .17 * fall;
      actor.eyes.visible = false; bones.leftArm.rotation.x = -.25; bones.rightArm.rotation.x = -.35; bones.leftForearm.rotation.x = -.4; bones.rightForearm.rotation.x = -.5;
      if (!actor.fallLimit) group.scale.multiplyScalar(Math.exp(-dt*4));
      if (actor.deathAge > 7) group.scale.multiplyScalar(Math.max(0, 1 - dt * 1.6));
    } else if (enemy) {
      group.position.set(enemy.x, 0, enemy.z);
      const dx = enemy.x - (actor.lastX ?? enemy.x), dz = enemy.z - (actor.lastZ ?? enemy.z), speed = Math.hypot(dx, dz) / Math.max(dt, .001);
      actor.lastX = enemy.x; actor.lastZ = enemy.z;
      const yaw = Number.isFinite(enemy.yaw) ? enemy.yaw : player ? Math.atan2(player.x - enemy.x, player.z - enemy.z) : Math.atan2(dx, dz);
      group.rotation.y += Math.atan2(Math.sin(yaw - group.rotation.y), Math.cos(yaw - group.rotation.y)) * Math.min(1, dt * 7);
      const running = actor.type === 'runner'; actor.gait += dt * (running ? 9 : 5.1) * Math.max(.22, Math.min(1.7, speed));
      const gait = actor.gait + actor.phase, motion = Math.min(1, speed * 2), limp = Math.sin(gait), breathe = Math.sin(time * 2.2 + actor.phase);
      // The simulation sets attackPose at damage time, not at wind-up.
      // Start at full extension on impact and recover monotonically.
      const recovery = clamp((enemy.attackPose || 0) / .38, 0, 1);
      const swing = recovery * (2 - recovery);
      const reach = (running ? -.62 : -.78) - .92 * swing;
      bones.torso.rotation.set(.10 + breathe * .018 + (running ? .15 : 0), Math.sin(gait) * .045 * motion, Math.sin(gait * .5) * .035);
      bones.head.rotation.set(-.07 + breathe * .018, Math.sin(time * .8 + actor.phase) * .12, actor.fallSign * .08);
      bones.leftArm.rotation.set(reach + Math.sin(gait + .7) * .18 * motion, -.08, .13); bones.rightArm.rotation.set(reach - .13 - Math.sin(gait) * .17 * motion, .12, -.15);
      bones.leftForearm.rotation.x = -.18 + Math.sin(gait) * .12; bones.rightForearm.rotation.x = -.35 - Math.sin(gait) * .09;
      bones.leftHand.rotation.x = .12; bones.rightHand.rotation.x = .16;
      bones.leftThigh.rotation.x = limp * (running ? .62 : .36) * motion; bones.rightThigh.rotation.x = -limp * (running ? .62 : .27) * motion;
      bones.leftShin.rotation.x = Math.max(0, -limp) * .45 * motion; bones.rightShin.rotation.x = Math.max(0, limp) * .55 * motion;
      group.position.y = Math.abs(Math.sin(gait)) * .026 * motion;
      if (enemy.arrival > 0) {
        if (!actor.arriving) {
          this._smoke(new THREE.Vector3(enemy.x, .2, enemy.z), 5, .8);
          actor.arriving = true;
        }
        group.position.y += enemy.y;
      }
    }
    if (enemy?.hitFlash > 0 && actor.hitTime <= 0) actor.hitTime = .08;
    actor.hitTime = Math.max(0, actor.hitTime - dt);
    if ((actor.hitTime > 0) !== actor.flashed || actor.gore !== this.gore) {
      actor.gore = this.gore;
      actor.flashed = actor.hitTime > 0;
      const flash = new THREE.Color(.7, .25, .12);
      for (let i = 0; i < cells.length; i++) {
        const color = (!this.gore && cells[i].clean) || cells[i].color;
        mesh.setColorAt(i, actor.flashed ? color.clone().lerp(flash, .42) : color);
      }
      mesh.instanceColor.needsUpdate = true;
    }
    rig.updateMatrixWorld(true);
    for (let i = 0; i < cells.length; i++)
      mesh.setMatrixAt(i, !this.gore && cells[i].wound ? HIDDEN_DETAIL : MAT.multiplyMatrices(cells[i].bone.matrixWorld, cells[i].matrix));
    mesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 2; i++) { TEMP.position.set(i ? .073 : -.073, .151, .179); TEMP.rotation.set(0, 0, 0); TEMP.scale.set(.032, .025, .015); TEMP.updateMatrix(); actor.eyes.setMatrixAt(i, MAT.multiplyMatrices(bones.head.matrixWorld, TEMP.matrix)); }
    actor.eyes.instanceMatrix.needsUpdate = true;
  }
  _updateParticles(list, mesh, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]; p.life -= dt; if (p.life <= 0) { list.splice(i, 1); continue; }
      p.vy -= p.gravity * dt;
      const delta = { x:p.vx*dt, y:p.vy*dt, z:p.vz*dt };
      const radius = p.size * .5 * Math.hypot(1,1,p.stretch);
      const hit = this.simulation?.sweepEnvironment(p, delta, radius, true);
      const t = hit?.t ?? 1;
      p.x += delta.x*t; p.y += delta.y*t; p.z += delta.z*t;
      p.rx += p.spin*dt; p.ry += p.spin*.7*dt;
      if (hit) {
        if (hit.overlapping || list === this.sparks) { list.splice(i,1); continue; }
        const n = hit.normal || { x:0, y:0, z:0 };
        if (hit.axis) n[hit.axis] = hit.sign;
        const dot = p.vx*n.x + p.vy*n.y + p.vz*n.z;
        p.vx = .72*(p.vx-1.2*dot*n.x); p.vy = .72*(p.vy-1.2*dot*n.y); p.vz = .72*(p.vz-1.2*dot*n.z);
        p.x += n.x*.0001; p.y += n.y*.0001; p.z += n.z*.0001;
        p.spin *= .75;
      }
      p.y = Math.max(.0395 + radius,p.y);
    }
    for (let i = 0; i < list.length; i++) { const p = list[i], size = p.size * Math.min(1, p.life / .18); TEMP.position.set(p.x, p.y, p.z); TEMP.rotation.set(p.rx, p.ry, 0); TEMP.scale.set(size, size, size * p.stretch); TEMP.updateMatrix(); mesh.setMatrixAt(i, TEMP.matrix); mesh.setColorAt(i, p.color); }
    mesh.count = list.length; if (list.length) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
  }
  _objects(projectiles, pickups, dt, time) {
    const grenadeIds = new Set();
    for (const p of projectiles) {
      const id = p.id ?? p; grenadeIds.add(id); let mesh = this.grenades.get(id);
      if (!mesh) { mesh = new THREE.Mesh(this.grenadeGeometry, this.grenadeMaterial); mesh.castShadow = true; this.scene.add(mesh); this.grenades.set(id, mesh); }
      mesh.position.set(p.x, p.y ?? .15, p.z); mesh.rotation.x += dt * 8; mesh.rotation.z += dt * 5;
    }
    for (const [id, mesh] of this.grenades) if (!grenadeIds.has(id)) { this.scene.remove(mesh); this.grenades.delete(id); }
    const pickupIds = new Set();
    for (const p of pickups) {
      const id = p.id ?? p; pickupIds.add(id); let group = this.pickups.get(id);
      if (!group) {
        const type = this.pickupMaterials[p.type] ? p.type : 'ammo';
        group = new THREE.Group(); group.name = 'Pickup / ' + type;
        const model = new THREE.Group(), material = this.pickupMaterials[type]; model.name = type;
        if (type === 'health') {
          const horizontal = new THREE.Mesh(CUBE, material), vertical = new THREE.Mesh(CUBE, material);
          horizontal.scale.set(.34, .11, .12); vertical.scale.set(.11, .34, .12); model.add(horizontal, vertical);
        } else if (type === 'points') {
          const coin = new THREE.Mesh(this.pickupCoinGeometry, material); coin.rotation.x = Math.PI / 2; model.add(coin);
        } else {
          const box = new THREE.Mesh(this.pickupGeometry, material); model.add(box);
          for (const x of [-.09, .09]) { const ridge = new THREE.Mesh(CUBE, material); ridge.scale.set(.035, .035, .26); ridge.position.set(x, .12, 0); model.add(ridge); }
        }
        group.add(model);
        const halo = new THREE.Mesh(this.shockGeometry, this.pickupHaloMaterials[type]); halo.rotation.x = -Math.PI / 2; halo.scale.setScalar(.40); group.add(halo);
        this.scene.add(group); this.pickups.set(id, group);
      }
      const bob = this.reducedMotion ? 0 : Math.sin(time * 3 + p.x) * .07;
      group.position.set(p.x, .35 + bob, p.z);
      group.children[0].rotation.y = this.reducedMotion ? 0 : time * .8;
      group.children[1].position.y = .065 - group.position.y;
    }
    for (const [id, mesh] of this.pickups) if (!pickupIds.has(id)) { this.scene.remove(mesh); this.pickups.delete(id); }
  }
  update(dt, { enemies = [], projectiles = [], pickups = [], player, time } = {}, camera) {
    dt = clamp(dt, 0, .05); this.time = Number.isFinite(time) ? time : this.time + dt;
    const simulationIds = new Set(enemies.map(enemy => enemy.id));
    for (const id of this.retired) if (!simulationIds.has(id)) this.retired.delete(id);
    const present = new Set();
    for (const enemy of enemies) {
      // A burst of kills must not recreate corpses evicted by the visual budget.
      if (this.retired.has(enemy.id) && (enemy.dead || enemy.health <= 0)) continue;
      present.add(enemy.id); let actor = this.actors.get(enemy.id);
      if (!actor) {
        actor = createZombie(enemy.id, enemy.type || 'shambler', this.materials);
        actor.group.position.set(enemy.x, 0, enemy.z);
        if (Number.isFinite(enemy.yaw)) actor.group.rotation.y = enemy.yaw;
        this.actors.set(enemy.id, actor); this.scene.add(actor.group);
      }
      if ((enemy.dead || enemy.health <= 0) && actor.deathAge < 0) {
        actor.deathAge = Math.max(0, enemy.deathAge || 0); actor.headshot = !!enemy.headshot;
        actor.bones.head.scale.setScalar(this.gore && actor.headshot ? .48 : 1);
      }
      this._animate(actor, enemy, dt, player, this.time);
    }
    const corpses = [];
    for (const [id, actor] of this.actors) { if (!present.has(id)) { if (actor.deathAge < 0) actor.deathAge = 0; this._animate(actor, null, dt, player, this.time); } if (actor.deathAge >= 0) corpses.push(actor); }
    corpses.sort((a, b) => b.deathAge - a.deathAge); const limit = this.quality === 'low' ? 5 : 12;
    for (let i = 0; i < corpses.length; i++) { const actor = corpses[i]; if (actor.deathAge > 8.2 || corpses.length - i > limit) { this.scene.remove(actor.group); actor.mesh.dispose(); actor.eyes.dispose(); this.actors.delete(actor.id); if (simulationIds.has(actor.id)) this.retired.add(actor.id); } }
    this._updateParticles(this.particles, this.debrisMesh, dt); this._updateParticles(this.sparks, this.sparkMesh, dt);
    const geometry = this.smokeMesh.geometry;
    for (let i = this.smoke.length - 1; i >= 0; i--) { const p = this.smoke[i]; p.life -= dt; if (p.life <= 0) { this.smoke.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += dt * .35; }
    for (let i = 0; i < this.smoke.length; i++) { const p = this.smoke[i]; geometry.attributes.center.setXYZ(i, p.x, p.y, p.z); geometry.attributes.aSize.setX(i, p.size); geometry.attributes.aAlpha.setX(i, Math.sin(Math.PI * p.life / p.maxLife) * .25); }
    geometry.instanceCount = this.smoke.length;
    for (const name of ['center','aSize','aAlpha']) geometry.attributes[name].needsUpdate = true;
    for (let i = 0; i < this.puddles.length; i++) { const p = this.puddles[i]; p.age += dt; const scale = p.size * Math.min(1, .25 + p.age * .4); TEMP.position.set(p.x, .056 + i * .00015, p.z); TEMP.rotation.set(-Math.PI / 2, 0, p.angle); TEMP.scale.set(scale * 1.5, scale, 1); TEMP.updateMatrix(); this.puddleMesh.setMatrixAt(i, TEMP.matrix); }
    this.puddleMesh.count = this.puddles.length; this.puddleMesh.instanceMatrix.needsUpdate = true;
    for (let i = this.tracers.length - 1; i >= 0; i--) { this.tracers[i].life -= dt; if (this.tracers[i].life <= 0) this.tracers.splice(i, 1); }
    for (let i = 0; i < this.tracers.length; i++) { const t = this.tracers[i]; TEMP.position.copy(t.position).addScaledVector(t.direction, t.length * .5); TEMP.quaternion.setFromUnitVectors(FORWARD, t.direction); TEMP.scale.set(.007, .007, t.length); TEMP.updateMatrix(); this.tracerMesh.setMatrixAt(i, TEMP.matrix); }
    this.tracerMesh.count = this.tracers.length; this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.flashLife = Math.max(0, this.flashLife - dt); this.explosionLight.intensity = this.reducedMotion ? 0 : this.flashLife * 85;
    for (let i = this.shockwaves.length - 1; i >= 0; i--) { const s = this.shockwaves[i]; s.age += dt; s.mesh.scale.setScalar(.4 + s.age * 11); s.mesh.material.opacity = Math.max(0, .46 - s.age * 1.2); if (s.age > .42) { this.scene.remove(s.mesh); s.mesh.material.dispose(); this.shockwaves.splice(i, 1); } }
    this._objects(projectiles, pickups, dt, this.time);
  }
  reset() {
    for (const a of this.actors.values()) { this.scene.remove(a.group); a.mesh.dispose(); a.eyes.dispose(); } this.actors.clear(); this.retired.clear();
    for (const m of this.grenades.values()) this.scene.remove(m); for (const m of this.pickups.values()) this.scene.remove(m); this.grenades.clear(); this.pickups.clear();
    for (const s of this.shockwaves) { this.scene.remove(s.mesh); s.mesh.material.dispose(); }
    for (const key of ['particles', 'sparks', 'smoke', 'puddles', 'tracers', 'shockwaves']) this[key].length = 0;
    for (const mesh of [this.debrisMesh, this.sparkMesh, this.puddleMesh, this.tracerMesh]) mesh.count = 0; this.smokeMesh.geometry.instanceCount = 0; this.flashLife = 0; this.explosionLight.intensity = 0;
  }
  dispose() {
    this.reset();
    for (const mesh of [this.debrisMesh, this.sparkMesh, this.smokeMesh, this.puddleMesh, this.tracerMesh, this.explosionLight]) this.scene.remove(mesh);
    for (const m of [...Object.values(this.materials), this.debrisMaterial, this.sparkMaterial, this.puddleMaterial, this.tracerMaterial, this.grenadeMaterial, ...Object.values(this.pickupMaterials), ...Object.values(this.pickupHaloMaterials), this.smokeMesh.material]) m.dispose();
    for (const g of [this.puddleGeometry, this.shockGeometry, this.grenadeGeometry, this.pickupGeometry, this.pickupCoinGeometry, this.smokeMesh.geometry]) g.dispose();
    for (const mesh of [this.debrisMesh, this.sparkMesh, this.puddleMesh, this.tracerMesh]) mesh.dispose();
  }
}

function buildWeapon(id, materials) {
  const rand = seeded(`weapon:${id}`), group = new THREE.Group(), anchor = new THREE.Object3D();
  const steel = [0x343d40, 0x414b4d, 0x2a3437, 0x525b5a], wood = [0x50372a, 0x604331, 0x473025, 0x75503a], glove = [0x3c4239, 0x4b4d3f, 0x565543];
  const parts = Object.fromEntries(['body', 'hands', 'support', 'slide', 'magazine', 'pump', 'bolt', 'shell'].map(name => [name, []]));
  let activePart = 'body';
  const part = (name, build) => { const previous = activePart; activePart = name; build(); activePart = previous; };
  const add = (x, y, z, sx, sy, sz, color, rotation = 0) => cell(parts[activePart], anchor, x, y, z, sx, sy, sz, color, rotation);
  const grid = (center, size, palette = steel, step = .036) => voxels(parts[activePart], anchor, center, size, step, palette, rand);
  const barrel = (x, y, back, front, radius, color = 0x414b4b) => {
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; add(x + Math.cos(a) * radius * .62, y + Math.sin(a) * radius * .62, (front + back) / 2, radius * .65, radius * .65, back - front, new THREE.Color(color).multiplyScalar(.75 + .3 * Math.sin(a))); }
    add(x, y, front - .002, radius * 1.05, radius * 1.05, .009, 0x070b0c);
  };
  let muzzleZ, muzzleY = .05;
  if (id === 'pistol') {
    // The frame and exposed chamber remain still while the complete sight line
    // travels with the slide. There is no second, stationary slide underneath.
    grid([0, .008, -.10], [.105, .06, .35]);
    grid([0, -.095, .035], [.087, .24, .13], [0x272f30, 0x35403e]);
    for (const side of [-1, 1]) {
      grid([side * .047, -.105, .043], [.012, .18, .095], wood, .024);
      for (const y of [-.167, -.04]) add(side * .056, y, .043, .007, .012, .012, 0x858371);
    }
    add(0, -.092, .104, .105, .225, .025, 0x352b24, -.12);
    add(0, -.045, -.09, .03, .09, .018, 0x686c60);
    for (const x of [-.047, .047]) add(x, -.06, -.11, .018, .125, .14, 0x303a3c);
    add(0, -.12, -.11, .10, .018, .14, 0x303a3c);
    barrel(0, .05, -.18, -.31, .039); muzzleZ = -.32;
    add(0, .066, -.075, .074, .035, .085, 0x777d78);
    add(-.061, .009, .005, .018, .015, .055, 0x696e65);
    add(0, .08, .073, .028, .037, .025, 0x3e4846);
    part('slide', () => {
      // Split rails leave a recessed ejection port rather than a painted patch.
      grid([0, .087, -.195], [.108, .057, .15], steel, .026);
      grid([0, .087, .02], [.108, .057, .08], steel, .026);
      add(-.048, .087, -.077, .014, .057, .095, 0x485453);
      add(.048, .065, -.077, .014, .013, .095, 0x354143);
      add(0, .112, -.077, .108, .008, .095, 0x5b6661);
      add(.057, .078, -.14, .008, .018, .052, 0x737c72);
      for (const side of [-1, 1]) for (let i = 0; i < 5; i++) add(side * .056, .083, -.015 + i * .016, .005, .04, .006, i % 2 ? 0x65716b : 0x737b73);
      add(0, .119, .032, .095, .012, .038, 0x424e49);
      for (const x of [-.036, .036]) {
        add(x, .135, .032, .019, .025, .033, 0x69736a);
        add(x, .135, .05, .008, .008, .003, 0xd0cbb1);
      }
      add(0, .132, -.238, .017, .026, .025, 0x949d8d);
      add(0, .139, -.224, .007, .01, .003, 0xd8d1ac);
    });
    part('magazine', () => {
      grid([0, -.113, .035], [.062, .235, .083], [0x444f4d, 0x53605a, 0x37423f], .027);
      add(0, -.235, .035, .085, .014, .107, 0x282f2d);
      for (const side of [-1, 1]) for (let i = 0; i < 5; i++) add(side * .033, -.045 - i * .034, .04, .003, .011, .012, 0x111a1a);
      add(0, .011, .035, .045, .012, .065, 0x9d8e63);
    });
  } else if (id === 'shotgun') {
    grid([0, 0, -.15], [.115, .14, .30]);
    grid([0, -.04, .13], [.12, .17, .30], wood);
    barrel(0, .06, -.27, -.96, .035, 0x505756);
    barrel(0, -.025, -.24, -.85, .027, 0x3c4544); muzzleZ = -.97; muzzleY = .06;
    part('pump', () => {
      grid([0, .005, -.48], [.105, .105, .24], wood);
      for (let i = 0; i < 8; i++) add(0, .008, -.39 - i * .026, .112, .112, .008, 0x352a21);
      for (const side of [-1, 1]) add(side * .048, -.025, -.30, .009, .018, .34, 0x68716a);
      add(0, .005, -.606, .109, .11, .009, 0x786045);
    });
    add(0, .11, -.87, .015, .026, .025, 0xb4ad91);
    add(0, .09, -.11, .12, .025, .13, 0x535c58);
    add(.061, .025, -.12, .008, .065, .119, 0x080c0d);
    add(0, -.073, -.12, .068, .008, .105, 0x111816);
    for (const side of [-1, 1]) add(side * .063, -.01, -.04, .008, .014, .014, 0x979781);
    part('bolt', () => {
      add(.067, .028, -.137, .012, .042, .076, 0x7d8278);
      add(.075, .024, -.11, .007, .026, .023, 0x555e58);
    });
    part('shell', () => {
      // Authored in the support hand's coordinates; the reload pose carries it
      // into the loading port. It never appears as a free-floating effect.
      add(-.025, -.025, -.47, .042, .042, .09, 0x8c3024);
      add(-.025, -.025, -.42, .044, .044, .019, 0xb09a5c);
      add(-.025, -.025, -.408, .048, .048, .005, 0xd1b575);
      add(-.025, -.025, -.517, .035, .035, .004, 0x3f211a);
    });
  } else {
    grid([0, .028, -.19], [.125, .15, .39]);
    grid([0, -.115, .065], [.10, .24, .14], [0x252b28, 0x343a31, 0x3e4034]);
    barrel(0, .045, -.32, -.72, .043);
    barrel(0, .045, -.69, -.80, .049, 0x4b5351); muzzleZ = -.81; muzzleY = .045;
    add(0, .12, -.03, .12, .026, .08, 0x545d55);
    for (const side of [-1, 1]) add(side * .032, .146, -.04, .018, .026, .025, 0x697365);
    for (const x of [-.043, .043]) add(x, .139, -.68, .018, .05, .025, 0x697365);
    add(0, .163, -.68, .075, .015, .025, 0x697365);
    add(0, .12, -.68, .014, .05, .02, 0xbbbaa2);
    for (let i = 0; i < 6; i++) add(0, .045, -.39 - i * .041, .10, .10, .012, 0x262f2e);
    for (const s of [-1, 1]) add(s * .065, -.015, .19, .018, .025, .32, 0x5b6257);
    add(0, -.015, .345, .15, .08, .02, 0x41483d);
    add(.065, .044, -.145, .006, .038, .18, 0x111b1b);
    for (let i = 0; i < 7; i++) add(.064, -.002, -.19 + i * .025, .007, .017, .009, 0x6f776b);
    for (const side of [-1, 1]) add(side * .047, -.057, -.17, .014, .026, .12, 0x60695f);
    part('bolt', () => {
      add(.069, .044, -.16, .008, .026, .075, 0x869184);
      add(.098, .04, -.10, .072, .024, .025, 0x59645d);
      add(.131, .04, -.10, .018, .033, .033, 0x737c70);
    });
    part('magazine', () => {
      grid([0, -.19, -.17], [.078, .30, .105], [0x303b3c, 0x3a4846, 0x46534b], .035);
      for (const side of [-1, 1]) {
        for (const z of [-.197, -.145]) add(side * .041, -.19, z, .005, .265, .008, 0x617064);
        for (let i = 0; i < 4; i++) add(side * .044, -.115 - i * .057, -.17, .003, .01, .014, 0x152220);
      }
      add(0, -.345, -.17, .087, .015, .116, 0x27322f);
      add(0, -.046, -.17, .083, .018, .111, 0x687163);
    });
  }
  // Fabric, fingers and both sleeves retain their own matte surface. Separating
  // the support arm allows reload and pump motion without moving the firing hand.
  part('hands', () => {
    grid([.016, -.185, .10], [.145, .12, .15], glove, .045);
    for (let i = 0; i < 4; i++) add(.07, -.15 - i * .025, .025, .047, .021, .075, glove[i % 3]);
    add(-.015, -.135, -.015, .05, .035, .10, 0x66624c, -.12);
    grid([.08, -.25, .245], [.17, .15, .28], [0x2d3632, 0x3d443a, 0x4a4c3d], .05);
    add(.055, -.22, .155, .164, .024, .04, 0x29332e);
  });
  part('support', () => {
    if (id === 'pistol') {
      grid([-.08, -.20, .075], [.10, .12, .16], glove, .04);
      grid([-.17, -.28, .24], [.15, .15, .28], [0x3e4438, 0x313b33], .05);
      for (let i = 0; i < 3; i++) add(-.109, -.164 - i * .028, .009, .032, .021, .084, glove[i]);
    } else {
      const z = id === 'shotgun' ? -.47 : -.30;
      grid([-.033, -.10, z], [.17, .11, .18], glove, .04);
      for (let i = 0; i < 4; i++) add(-.087, -.05, z - .06 + i * .032, .04, .085, .024, glove[i % 3]);
      grid([-.17, -.24, z + .16], [.16, .16, .32], [0x394239, 0x424a3c, 0x303a32], .05);
      add(-.14, -.15, z + .08, .14, .035, .048, 0x2a342d);
    }
  });
  const instanceMeshes = [];
  function instances(cells, material, name) {
    const mesh = new THREE.InstancedMesh(CUBE, material, cells.length); mesh.name = name;
    for (let i = 0; i < cells.length; i++) { mesh.setMatrixAt(i, cells[i].matrix); mesh.setColorAt(i, cells[i].color); }
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    instanceMeshes.push(mesh); return mesh;
  }
  const mesh = instances(parts.body, materials.voxel, `${id} receiver`);
  const hands = instances(parts.hands, materials.hands, 'Firing hand');
  function articulated(name, cells, material = materials.voxel) {
    const result = new THREE.Group(); result.name = name;
    if (cells.length) result.add(instances(cells, material, name + ' cells'));
    return result;
  }
  const slide = articulated('Slide and sights', parts.slide);
  const magazine = articulated('Detachable magazine', parts.magazine);
  const supportHand = articulated('Support hand', parts.support, materials.hands);
  const pump = articulated('Pump and action bars', parts.pump);
  const bolt = articulated('Bolt and charging handle', parts.bolt);
  const shell = articulated('Loading shell', parts.shell); shell.visible = false; supportHand.add(shell);
  group.add(mesh, hands, slide, magazine, supportHand, pump, bolt);
  group.userData = { muzzleZ, muzzleY, slide, magazine, mesh, hands, supportHand, pump, bolt, shell, instanceMeshes };
  return group;
}

export class WeaponView {
  constructor(camera) {
    this.camera = camera; this.root = new THREE.Group(); this.root.name = 'First-person weapon'; this.root.position.set(.27, -.27, -.38); camera.add(this.root);
    this.previousCameraLayerMask = camera.layers.mask; camera.layers.enable(1); camera.userData.viewModelRoot = this.root;
    this.materials = { voxel: new THREE.MeshStandardMaterial({ roughness: .47, metalness: .44 }), steel: new THREE.MeshStandardMaterial({ color: 0x424c50, roughness: .4, metalness: .75 }), hands: new THREE.MeshStandardMaterial({ roughness: .94, metalness: .015 }) };
    this.models = new Map(); for (const id of ['pistol', 'smg', 'shotgun']) { const model = buildWeapon(id, this.materials); model.visible = id === 'pistol'; this.models.set(id, model); this.root.add(model); }
    this.current = 'pistol'; this.recoil = 0; this.muzzleTime = 0; this.aim = 0; this.reloadTime = 0; this.reloadDuration = 1.8; this.movePhase = 0; this.meleeTime = 0; this.reducedMotion = false;
    this.shotMotion = new ShotMotion(); this.flashFresh = false; this.drawTime = 0; this.sprint = 0; this.moveWeight = 0;
    this.swayX = 0; this.swayY = 0; this.lastLook = null; this.currentAmmo = 8; this.lastState = {};
    this.light = new THREE.PointLight(0xffc472, 0, 7.5, 2); this.root.add(this.light);
    // The renderer draws this layer separately. Close world lights such as the
    // player's flashlight cannot wash out gunmetal and fabric at arm's length.
    this.lightingRig = new THREE.Group(); this.lightingRig.name = 'Weapon-only neutral lighting'; camera.add(this.lightingRig);
    this.fill = new THREE.HemisphereLight(0xd4d9d9, 0x333c39, .95); this.lightingRig.add(this.fill);
    this.key = new THREE.DirectionalLight(0xd8e0df, 2.15); this.key.position.set(-.8, .9, .45);
    this.key.target.position.set(0, -.16, -.65); this.lightingRig.add(this.key, this.key.target);
    this.flashMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { uAlpha: { value: 0 }, uSeed: { value: 0 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 vUv;uniform float uAlpha;uniform float uSeed;void main(){vec2 p=vUv*2.-1.;float a=atan(p.y,p.x);float r=length(p);float ray=.48+.18*sin(a*6.+uSeed)+.15*sin(a*11.-uSeed);float f=1.-smoothstep(ray*.25,ray,r);float core=1.-smoothstep(0.,.19,r);vec3 c=mix(vec3(5.,1.05,.08),vec3(7.,5.,2.7),core);gl_FragColor=vec4(c,f*uAlpha);}' });
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(.43, .43), this.flashMaterial); this.flash.visible = false; this.root.add(this.flash);
    this.root.traverse(object => object.layers.set(1)); this.lightingRig.traverse(object => object.layers.set(1));
    this.light.layers.set(0); // Muzzle light illuminates the bunker, not the viewmodel.
  }
  setVisible(value) { this.root.visible = !!value; this.lightingRig.visible = !!value; }
  _resetParts(model) {
    for (const name of ['slide', 'magazine', 'supportHand', 'pump', 'bolt', 'shell']) {
      const part = model.userData[name]; part.position.set(0, 0, 0); part.rotation.set(0, 0, 0);
    }
    model.userData.shell.visible = false;
    model.userData.supportHand.visible = true;
  }
  setReducedMotion(value) {
    this.reducedMotion = !!value;
    if (value) {
      this.recoil = this.muzzleTime = this.meleeTime = this.drawTime = this.sprint = this.moveWeight = this.swayX = this.swayY = 0;
      this.shotMotion.reset(); this.flashFresh = false; this.lastLook = null;
      this.light.intensity = 0; this.flash.visible = false; this.flashMaterial.uniforms.uAlpha.value = 0;
      for (const model of this.models.values()) this._resetParts(model);
      this.update(0, this.lastState);
    }
  }
  reset() {
    this.recoil = this.muzzleTime = this.aim = this.reloadTime = this.movePhase = this.meleeTime = 0;
    this.drawTime = this.sprint = this.moveWeight = this.swayX = this.swayY = 0;
    this.shotMotion.reset(); this.flashFresh = false; this.lastLook = null; this.currentAmmo = 8; this.reloadDuration = 1.8;
    for (const [id, model] of this.models) { model.visible = id === 'pistol'; this._resetParts(model); }
    this.current = 'pistol'; this.light.intensity = 0; this.flash.visible = false;
    this.flashMaterial.uniforms.uAlpha.value = 0; this.update(0, { weaponId: 'pistol', ammo: 8 });
  }
  _selectWeapon(id) {
    if (!this.models.has(id) || id === this.current) return;
    const previous = this.models.get(this.current);
    previous.visible = false; this._resetParts(previous);
    this.current = id; this.models.get(id).visible = true; this._resetParts(this.models.get(id));
    this.reloadTime = this.aim = this.muzzleTime = this.recoil = this.meleeTime = 0;
    this.shotMotion.reset(); this.flashFresh = false; this.currentAmmo = undefined;
    this.drawTime = this.reducedMotion ? 0 : getWeaponProfile(id).switchDuration;
    this.swayX = this.swayY = 0; this.lastLook = null;
    this.flash.visible = false; this.light.intensity = 0;
  }
  event(event) {
    if (event.type === 'switch' || event.type === 'purchase') this._selectWeapon(event.weapon);
    else if (event.type === 'shoot') {
      this._selectWeapon(event.weaponId || event.weapon);
      if (Number.isFinite(event.ammo)) this.currentAmmo = event.ammo;
      // Firing wins over a same-frame draw whenever the simulation allows it.
      this.drawTime = 0;
      this.recoil = this.reducedMotion ? 0 : this.current === 'shotgun' ? 1.5 : 1;
      if (!this.reducedMotion) this.shotMotion.fire(this.current);
      this.muzzleTime = this.reducedMotion ? 0 : .045; this.flashFresh = !this.reducedMotion;
      this.flashMaterial.uniforms.uSeed.value = Math.random() * 20; this.flash.rotation.z = Math.random() * 6.28;
    } else if (event.type === 'reload') {
      this._selectWeapon(event.weapon); this.shotMotion.reset(); this.recoil = this.drawTime = 0;
      this.reloadDuration = Number.isFinite(event.duration) && event.duration > 0 ? event.duration : 1.8;
      this.reloadTime = this.reloadDuration;
    } else if (event.type === 'reloaded') {
      this.reloadTime = 0;
      if (Number.isFinite(event.ammo)) this.currentAmmo = event.ammo;
    } else if (event.type === 'melee') this.meleeTime = this.reducedMotion ? 0 : .33;
  }
  update(dt, state = {}) {
    const { aiming = false, moving = false, sprinting = false, reloading = false, reloadProgress,
      reloadRounds = 6, time = 0, ammo, yaw, pitch } = state;
    const weaponId = this.models.has(state.weaponId) ? state.weaponId : 'pistol';
    this.lastState = state;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .1); this._selectWeapon(weaponId);
    if (Number.isFinite(ammo)) this.currentAmmo = ammo;
    const model = this.models.get(this.current), rig = model.userData, profile = getWeaponProfile(weaponId);
    const motion = this.reducedMotion ? 0 : 1;
    this.aim = damp(this.aim, aiming && !reloading && !sprinting ? 1 : 0, 15, dt);
    this.recoil = damp(this.recoil, 0, 13, dt);
    // Present every confirmed shot once, even if this frame exceeds the flash lifetime.
    const freshShot = this.flashFresh;
    if (this.flashFresh) this.flashFresh = false;
    else this.muzzleTime = Math.max(0, this.muzzleTime - dt);
    this.reloadTime = Math.max(0, this.reloadTime - dt);
    this.meleeTime = Math.max(0, this.meleeTime - dt); this.drawTime = Math.max(0, this.drawTime - dt);
    this.sprint = motion * damp(this.sprint, sprinting ? 1 : 0, 10, dt);
    this.moveWeight = motion * damp(this.moveWeight, moving ? 1 : 0, 10, dt);
    this.movePhase += dt * (8 + this.sprint * 4);

    // Lag follows unshaken player input and affects only the gun. The sight
    // picture settles at center without changing camera aim or hit rays.
    let lookX = 0, lookY = 0;
    if (Number.isFinite(yaw) && Number.isFinite(pitch)) {
      if (motion && this.lastLook && dt > 0) {
        const dy = Math.atan2(Math.sin(yaw - this.lastLook.yaw), Math.cos(yaw - this.lastLook.yaw));
        lookX = clamp(dy / dt * .006, -.018, .018);
        lookY = clamp((pitch - this.lastLook.pitch) / dt * -.005, -.014, .014);
      }
      this.lastLook = { yaw, pitch };
    }
    this.swayX = motion * damp(this.swayX, lookX, 14, dt);
    this.swayY = motion * damp(this.swayY, lookY, 14, dt);
    const hip = 1 - this.aim, sway = hip * hip;
    const bob = (.006 + this.sprint * .008) * this.moveWeight * hip;
    const breath = motion * Math.sin((Number.isFinite(time) ? time : 0) * 1.7) * .0015 * hip * (1 - this.moveWeight);
    const progress = Number.isFinite(reloadProgress) ? clamp(reloadProgress, 0, 1) : 1 - this.reloadTime / this.reloadDuration;
    if (!reloading) this.reloadTime = 0;
    const reload = sampleReloadPose(weaponId, reloading && motion ? progress : 0, { rounds: reloadRounds });
    const shot = { ...this.shotMotion.update(dt) }, recoilScale = motion * (1 - this.aim * .46);
    if (freshShot) {
      // Keep the firing snap on a slow frame while mechanical time advances.
      const impulse = sampleShotPose(weaponId, Math.min(dt, .018));
      for (const key of ['pitch', 'kick', 'roll', 'slide', 'bolt']) {
        if (Math.abs(impulse[key]) > Math.abs(shot[key])) shot[key] = impulse[key];
      }
    }
    const drawProgress = this.drawTime / profile.switchDuration;
    const draw = drawProgress * drawProgress * (3 - 2 * drawProgress);
    const melee = this.meleeTime > 0 ? Math.sin((1 - this.meleeTime / .33) * Math.PI) : 0;

    const goggleDip=motion*Math.sin(Math.PI*(state.gogglePosition||0));
    this.root.position.set(
      THREE.MathUtils.lerp(.245, 0, this.aim) + Math.sin(this.movePhase) * bob + this.swayX * sway + reload.x + melee * .13,
      THREE.MathUtils.lerp(-.255, profile.aimHeight, this.aim) + Math.sin(this.movePhase * 2) * bob * .55 + breath + this.swayY * sway + reload.y - this.sprint * .045 - draw * .19 - goggleDip * .07,
      -.37 + shot.kick * recoilScale + reload.z + draw * .09 - melee * .25);
    this.root.rotation.set(
      shot.pitch * recoilScale + reload.pitch - this.sprint * .17 - draw * .32 - this.swayY * sway - goggleDip * .14,
      hip * -.035 + reload.yaw + this.swayX * sway - melee * .5,
      hip * -.035 + shot.roll * recoilScale + reload.roll + this.sprint * .08 + draw * .16 - this.swayX * sway + melee * .45);

    const emptyPistol = weaponId === 'pistol' && this.currentAmmo === 0 && (!reloading || progress < .83);
    rig.slide.position.z = Math.max(emptyPistol ? .072 : 0, reload.slide, shot.slide * motion);
    rig.bolt.position.z = Math.max(reload.bolt, shot.bolt * motion);
    rig.pump.position.z = Math.max(reload.pump, shot.pump * motion);
    rig.magazine.position.set(0, reload.magazineY, reload.magazineZ); rig.magazine.rotation.z = reload.magazineRoll;
    rig.supportHand.visible = !(state.goggleGrip > .001);
    rig.supportHand.position.set(reload.handX, reload.handY, reload.handZ + (reloading ? 0 : shot.pump * motion));
    rig.supportHand.rotation.set(reload.handPitch, 0, reload.handRoll); rig.shell.visible = reload.shellVisible;

    this.light.position.set(0, rig.muzzleY, rig.muzzleZ - .02); this.flash.position.copy(this.light.position);
    this.flash.visible = !!motion && this.muzzleTime > 0;
    this.flashMaterial.uniforms.uAlpha.value = this.muzzleTime / .045;
    this.light.intensity = motion && this.muzzleTime > 0 ? 12 * this.muzzleTime / .045 : 0;
    this.flash.scale.setScalar((weaponId === 'shotgun' ? 1.2 : weaponId === 'smg' ? .68 : .82) * (1 - this.aim * .22));
  }
  dispose() {
    this.camera.remove(this.root, this.lightingRig);
    if (this.camera.userData.viewModelRoot === this.root) delete this.camera.userData.viewModelRoot;
    this.camera.layers.mask = this.previousCameraLayerMask;
    // Articulated parts share CUBE with enemies and effects; release instance
    // buffers without disposing that shared geometry.
    for (const model of this.models.values()) for (const mesh of model.userData.instanceMeshes) mesh.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
    this.flash.geometry.dispose(); this.flashMaterial.dispose();
  }
}
