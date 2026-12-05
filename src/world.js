import * as THREE from '../vendor/three.module.js';
import { buildNorthWing, lightNorthWing, northBrickPieces, northWallSpans, WING } from './north-wing.js';
import { WATERWORKS, WELLS, waterworksMaterials, buildWaterworks, lightWaterworks, updateWaterworksLights, onWaterworksBridge } from './waterworks.js';
import { VAULT, vaultStations } from './vault-layout.js';
import { assembleVault } from './listening-vault.js';
import { buildServiceBays } from './service-bays.js';
import { buildAftermath } from './bunker-aftermath.js';
import { buildReceivingHall, lightReceivingHall, receivingMaterials } from './receiving-hall.js';

// Original procedural environment. No asset downloads or runtime dependencies.
const BOX = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const dummy = new THREE.Object3D();
const color = new THREE.Color();
const clamp = THREE.MathUtils.clamp;
// BoxGeometry face order for the faces fully buried in the backing walls.
const WALL_BACK_FACE = { east: 0, west: 1, south: 4, north: 5 };
const STATION_COLORS = Object.freeze({ offline: 0x96513b, online: 0x87e8c0, unavailable: 0xdfa65b });

function seeded(seed = 1945) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// The offline bake consumes the first 197,920 draws of the seed-1945 stream.
// Enter the world layout at the same point so all authored geometry stays put.
export const BUNKER_LAYOUT_SEED = 2030785977;

function surfaceTexture(loader, url) {
  const texture = loader.load(url.href);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A detailed instanced voxel bunker and its authoritative collision layout. */
// One authored definition for the repairable plank meshes and their ray bounds.
const REPAIR_WINDOW = Object.freeze({ id: 'repair', x: -17.35, z: 7, maxIntegrity: 6 });
function repairPlank(index) {
  return { x: REPAIR_WINDOW.x, y: 1.64 + index * 0.36, z: REPAIR_WINDOW.z,
    sx: 0.16, sy: 0.22, sz: 3.65, tilt: (index % 2 ? -1 : 1) * 0.035 };
}
function repairPlankBounds(index) {
  const p = repairPlank(index), c = Math.abs(Math.cos(p.tilt)), s = Math.abs(Math.sin(p.tilt));
  const hy = (p.sy * c + p.sz * s) / 2, hz = (p.sz * c + p.sy * s) / 2;
  return { barrierId: REPAIR_WINDOW.id, plankIndex: index, soundMaterial: 'wood',
    minX: p.x - p.sx / 2, maxX: p.x + p.sx / 2, minY: p.y - hy, maxY: p.y + hy,
    minZ: p.z - hz, maxZ: p.z + hz };
}

// Pure authored layout metadata shared by runtime and headless map QA.
export function createBunkerLayout() {
  const northWall = northWallSpans().map(span => ({
    minX: span.left, maxX: span.right, minY: span.bottom, maxY: 9, minZ: -22.45, maxZ: -21.65,
  }));
  return {
  bounds: { minX: -17.6, maxX: 17.6, minZ: VAULT.north, maxZ: 21.4 },
  obstacles: [
    ...northWall.filter(s => s.minY === 0),
    ...[[-18.7, WING.west], [WING.east, 18.7]].map(([minX, maxX]) => ({
      minX, maxX, minZ: WATERWORKS.north - 1, maxZ: WING.join, minY: 0, maxY: 0, movementOnly: true,
    })),
  ],
  floorRecesses: WELLS,
  // Bullet surfaces correspond to the sealed perimeter and tiled floor.
  // They stay separate from movement/navigation bounds and leave roof openings clear.
  shotObstacles: [
    { minX: -18.7, maxX: -17.69, minY: 0, maxY: 9, minZ: -22.5, maxZ: 22.5 },
    { minX: 17.69, maxX: 18.7, minY: 0, maxY: 9, minZ: -22.5, maxZ: 22.5 },
    ...northWall.filter(s => s.minY > 0),
    { minX: -18.7, maxX: 18.7, minY: 0, maxY: 9, minZ: 21.65, maxZ: 22.5 },
    { minX: -19, maxX: 19, minY: -0.52, maxY: 0.035, minZ: -23, maxZ: 23 },
    ...Array.from({ length: REPAIR_WINDOW.maxIntegrity }, (_, i) => repairPlankBounds(i)),
  ],
  stations: [
    { id: 'power', type: 'power', x: -14, z: -16, cost: 1000, label: 'RESTORE POWER' },
    { id: 'smg', type: 'smg', x: -16, z: 15, cost: 1200, label: 'MP-40 / SUBMACHINE GUN' },
    { id: 'shotgun', type: 'shotgun', x: 15, z: -5, cost: 1800, label: 'M1897 / TRENCH GUN' },
    { id: 'ammo', type: 'ammo', x: 14, z: 17, cost: 300, label: 'AMMUNITION' },
    { id: 'upgrade', type: 'upgrade', x: -14.81, z: 2.8, cost: 2500, label: 'OVERCLOCK WEAPON' },
    { id: 'health', type: 'health', x: 0, z: 19.3, cost: 200, label: 'FIELD MEDIC' },
    { id: REPAIR_WINDOW.id, type: 'repair', x: -16, z: REPAIR_WINDOW.z, cost: 0,
      integrity: 3, maxIntegrity: REPAIR_WINDOW.maxIntegrity, label: 'REPAIR BARRICADE' },
    ...vaultStations,
    { id: 'pumpStores', type: 'ammo', x: 4.04, z: -60.64, cost: 300, label: 'PUMP STORES' },
  ],
  spawnPoints: [
    { x: -16.7, z: -20.1 }, { x: 16.7, z: -19.4 }, { x: -16.3, z: -7.4 },
    { x: 16.4, z: 5 }, { x: -16.5, z: 7.4 }, { x: 14.1, z: 20.2 }, { x: -10, z: 20.4 },
    { x: -15.3, z: -100.6, vault: true }, { x: 14.8, z: -73.7, vault: true }, { x: 5.9, z: -95.3, vault: true },
    { x: -11.20, z: -60.4 }, { x: 6.4, z: -54.7 },
    { x: 6.2, z: -38.1 }, { x: -11.8, z: -38.2 },
  ],
  playerStart: { x: 1, z: 12, yaw: 0 },
};
}

export class BunkerWorld {
  constructor(scene, { quality = 'high', gore = true } = {}) {
    this.scene = scene;
    this.quality = quality;
    this.gore = gore;
    this.puddles = [];
    this.random = seeded(BUNKER_LAYOUT_SEED);
    this.root = new THREE.Group();
    this.root.name = 'Dead Signal / Research Bunker 04';
    this.root.matrixAutoUpdate = false;
    scene.add(this.root);
    this.batches = new Map();
    this.lights = [];
    this.animated = [];
    this.collision = createBunkerLayout();
    this._materials();
    this.receiving = receivingMaterials();
    this.waterworks = waterworksMaterials();
    this._architecture();
    this._furnace();
    this._industrial();
    this._props();
    this._stations();
    buildReceivingHall(this);
    buildServiceBays(this);
    this._debris();
    const decalReceivers = [];
    this._flushBatches(decalReceivers);
    buildNorthWing(this);
    buildWaterworks(this);
    this._flushBatches(decalReceivers);
    this._lighting();
    this._atmosphere();
    this.decalReceivers = decalReceivers;
    this.setGore(gore);
    this._mergeStaticMeshes();
    assembleVault(this);
    this.distantSurfaces = [...new Set(Object.values(this.vault).map(value => value.isTexture ? value : value.map))];
    this.nextDistantSurface = 0;
    this._separateMaterialVariants();
    const goreMaterials = new Set([this.mat.blood, this.mat.goreBone,
      this.instancedMaterials.get(this.mat.blood), this.instancedMaterials.get(this.mat.goreBone)].filter(Boolean));
    this.goreMeshes = [];
    this.root.traverse(object => {
      if (object.isMesh && goreMaterials.has(object.material)) {
        this.goreMeshes.push(object); object.visible = this.gore;
      }
    });
    // Layer 2 contains the stationary geometry used to bake local-light shadows.
    this.root.traverse(object => { if (!object.userData.dynamic && !object.userData.dynamicShadow) object.layers.enable(2); });
    this.setQuality(quality);
  }

  prepareNextDistantSurface(renderer, playerZ) {
    // The north wing is one sector before the Vault first comes into view.
    if (playerZ >= WING.join || this.nextDistantSurface >= this.distantSurfaces.length) return;
    const texture = this.distantSurfaces[this.nextDistantSurface++];
    if (texture.image) renderer.initTexture(texture);
  }

  resetDistantSurfacePreparation() {
    this.nextDistantSurface = 0;
  }

  _separateMaterialVariants() {
    const regular = new Set();
    this.root.traverse(object => {
      if (object.isMesh && !object.isInstancedMesh) regular.add(object.material);
    });
    this.instancedMaterials = new Map();
    this.root.traverse(object => {
      if (!object.isInstancedMesh || !regular.has(object.material)) return;
      const original = object.material;
      if (!this.instancedMaterials.has(original)) {
        const variant = original.clone();
        variant.onBeforeCompile = original.onBeforeCompile;
        variant.customProgramCacheKey = original.customProgramCacheKey;
        this.instancedMaterials.set(original, variant);
      }
      object.material = this.instancedMaterials.get(original);
    });
  }

  _mergeStaticMeshes() {
    // Transform and concatenate opaque static geometry once. Keep material
    // identity (including gore visibility), UVs, normals, and shadow behavior.
    const groups = new Map();
    let eligible = 0;
    for (const mesh of [...this.root.children]) {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || Array.isArray(mesh.material)) continue;
      if (mesh.material.transparent || mesh.material.isShaderMaterial || mesh.userData.dynamic) continue;
      if (mesh.geometry.morphAttributes.position || mesh.geometry.attributes.skinIndex) continue;
      const key = `${mesh.material.uuid}/${mesh.castShadow}/${mesh.receiveShadow}/${mesh.renderOrder}/${this.locationLabel(mesh.position.z)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(mesh);
      eligible++;
    }
    let removed = 0, added = 0;
    for (const meshes of groups.values()) {
      if (meshes.length < 2) continue;
      const geometries = meshes.map((mesh) => {
        mesh.updateMatrix();
        const geometry = mesh.geometry.clone();
        geometry.applyMatrix4(mesh.matrix);
        if (!geometry.attributes.normal) geometry.computeVertexNormals();
        return geometry;
      });
      const vertexCount = geometries.reduce((count, geometry) => count + geometry.attributes.position.count, 0);
      const indexCount = geometries.reduce((count, geometry) => count + (geometry.index?.count ?? geometry.attributes.position.count), 0);
      const indices = new (vertexCount > 65535 ? Uint32Array : Uint16Array)(indexCount);
      const positions = new Float32Array(vertexCount * 3);
      const normals = new Float32Array(vertexCount * 3);
      const uvs = new Float32Array(vertexCount * 2);
      let offset = 0, indexOffset = 0;
      for (const geometry of geometries) {
        const position = geometry.attributes.position;
        const normal = geometry.attributes.normal;
        const uv = geometry.attributes.uv;
        for (let i = 0; i < position.count; i++) {
          const target = offset + i;
          positions[target * 3] = position.getX(i);
          positions[target * 3 + 1] = position.getY(i);
          positions[target * 3 + 2] = position.getZ(i);
          normals[target * 3] = normal.getX(i);
          normals[target * 3 + 1] = normal.getY(i);
          normals[target * 3 + 2] = normal.getZ(i);
          if (uv) { uvs[target * 2] = uv.getX(i); uvs[target * 2 + 1] = uv.getY(i); }
        }
        if (geometry.index) {
          for (const index of geometry.index.array) indices[indexOffset++] = offset + index;
        } else {
          for (let i = 0; i < position.count; i++) indices[indexOffset++] = offset + i;
        }
        offset += position.count;
        geometry.dispose();
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const first = meshes[0];
      const combined = new THREE.Mesh(geometry, first.material);
      combined.matrixAutoUpdate = false;
      combined.name = `Static geometry / ${meshes.length} merged meshes`;
      combined.castShadow = first.castShadow;
      combined.receiveShadow = first.receiveShadow;
      combined.renderOrder = first.renderOrder;
      for (const mesh of meshes) {
        this.root.remove(mesh);
        mesh.geometry.dispose();
      }
      this.root.add(combined);
      removed += meshes.length; added++;
    }
    this.staticMergeStats = { eligible, removed, added, drawCallsSaved: removed - added };
  }

  _materials() {
    const loader = new THREE.TextureLoader();
    const concrete = surfaceTexture(loader, new URL('../assets/bunker-materials/concrete.webp', import.meta.url));
    const brick = surfaceTexture(loader, new URL('../assets/bunker-materials/brick.webp', import.meta.url));
    const steel = surfaceTexture(loader, new URL('../assets/bunker-materials/metal.webp', import.meta.url));
    const standard = (options) => new THREE.MeshStandardMaterial(options);
    this.mat = {
      masonry: standard({ color: 0x9b9c91, map: brick, bumpMap: brick, bumpScale: 0.045, roughness: 0.93 }),
      concrete: standard({ color: 0x9caaa7, map: concrete, bumpMap: concrete, bumpScale: 0.055, roughness: 0.88 }),
      floor: standard({ color: 0x8a9593, map: concrete, bumpMap: concrete, bumpScale: 0.018, roughness: 0.74, metalness: 0.1 }),
      steel: standard({ color: 0x69716c, map: steel, bumpMap: steel, bumpScale: 0.009, roughness: 0.52, metalness: 0.8 }),
      darkSteel: standard({ color: 0x303d3b, roughness: 0.51, metalness: 0.8 }),
      rust: standard({ color: 0x7c4931, map: steel, roughness: 0.81, metalness: 0.48 }),
      wood: standard({ color: 0x5f4c34, map: brick, bumpMap: brick, bumpScale: 0.018, roughness: 0.91 }),
      sandbag: standard({ color: 0x5b5c45, map: concrete, roughness: 1, bumpMap: concrete, bumpScale: 0.016 }),
      grime: standard({ color: 0x111d1a, roughness: 0.92 }),
      red: standard({ color: 0x782f20, roughness: 0.78, metalness: 0.35 }),
      bone: standard({ color: 0xb5aa8d, roughness: 0.88 }),
      goreBone: standard({ color: 0xb5aa8d, roughness: 0.88 }),
      blood: standard({ color: 0x3d0808, roughness: 0.3, metalness: 0.02 }),
      orange: new THREE.MeshBasicMaterial({ color: 0xff721d, toneMapped: false }),
      fire: new THREE.MeshBasicMaterial({ color: 0xffb048, toneMapped: false }),
      green: new THREE.MeshBasicMaterial({ color: 0x87e8c0, toneMapped: false }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xffc490, toneMapped: false }),
      enamel: standard({ color: 0x526d60, map: steel, bumpMap: steel, bumpScale: .012, roughness: .64, metalness: .23 }),
      ochre: standard({ color: 0xb39361, map: brick, roughness: .8, metalness: .12 }),
      copper: standard({ color: 0x986246, roughness: .56, metalness: .58 }),
      porcelain: standard({ color: 0xd2ceb6, roughness: .28, metalness: .04 }),
      coldGlass: new THREE.MeshBasicMaterial({ color: 0xa5d0d9, toneMapped: false }),
      valveGlass: standard({ color: 0xa7ad98, roughness: .18, metalness: .25,
        transparent: true, opacity: .19, depthWrite: false }),
    };
  }

  _box(x, y, z, sx, sy, sz, material = this.mat.concrete, tint = 1, rotation = 0, buriedFace = null) {
    if (!this.batches.has(material)) this.batches.set(material, []);
    this.batches.get(material).push({ x, y, z, sx, sy, sz, tint, rotation, buriedFace });
  }

  _coverBox(x, y, z, sx, sy, sz, material, tint = 1, rotation = 0) {
    this._box(x, y, z, sx, sy, sz, material, tint, rotation);
    const m = this.mat;
    const a = this.receiving || {};
    const soundMaterial = material === m.wood || material === a.timber ? 'wood' : material === m.sandbag || material === a.cloth ? 'canvas'
      : [m.steel, m.darkSteel, m.rust, a.enamel, a.oxide, a.cast, a.iron, a.brass, a.tread, a.worn].includes(material) ? 'steel' : 'masonry';
    this._boxSurface(x, y, z, sx, sy, sz, rotation, soundMaterial);
  }

  _boxSurface(x, y, z, sx, sy, sz, rotation = 0, soundMaterial = 'masonry') {
    (this.collision.shotObstacles ||= []).push({ minX: x - sx / 2, maxX: x + sx / 2,
      minY: y - sy / 2, maxY: y + sy / 2, minZ: z - sz / 2, maxZ: z + sz / 2, rotation, soundMaterial });
  }

  _cylinderSurface(x, z, radius, bottom, top) {
    (this.collision.shotObstacles ||= []).push({ minX: x - radius, maxX: x + radius,
      minZ: z - radius, maxZ: z + radius, minY: bottom, maxY: top, radius, soundMaterial: 'steel' });
  }

  _solid(x, z, sx, sz, height = 2, baseY = 0, movementOnly = false) {
    this.collision.obstacles.push({ movementOnly, minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2, minY: baseY, maxY: baseY + height });
  }

  _mesh(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  _pipe(a, b, radius = 0.12, material = this.mat.steel) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const delta = end.clone().sub(start);
    const pipe = this._mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 8), material, ...start.clone().add(end).multiplyScalar(0.5).toArray());
    pipe.quaternion.setFromUnitVectors(UP, delta.normalize());
    return pipe;
  }

  _flushBatches(decalReceivers) {
    this.instances ||= [];
    this.buriedFaceBatches ||= [];
    for (const [material, cells] of this.batches) {
      if (material.isMeshStandardMaterial && material !== this.mat.blood && material !== this.mat.goreBone)
        for (const cell of cells) if (!cell.rotation && cell.y-cell.sy/2 < 5) decalReceivers.push(cell);
      const sectors = new Map();
      for (const cell of cells) {
        const sector = this.locationLabel(cell.z) + '/' + (cell.buriedFace ?? '');
        if (!sectors.has(sector)) sectors.set(sector, []);
        sectors.get(sector).push(cell);
      }
      for (const batch of sectors.values()) {
        const geometry = BOX.clone();
        const buriedFace = batch[0].buriedFace;
        if (buriedFace != null) {
          const { start, count } = geometry.groups[buriedFace];
          const original = BOX.index.array;
          const indices = geometry.index.array;
          // Keep the buried triangles at the tail so preset changes update
          // only the draw range. The vertex and index buffers stay resident.
          indices.set(original.subarray(start + count), start);
          indices.set(original.subarray(start, start + count), indices.length - count);
          geometry.clearGroups();
          this.buriedFaceBatches.push({ geometry, hiddenIndexCount: count });
        }
        const mesh = new THREE.InstancedMesh(geometry, material, batch.length);
        mesh.name = `Voxel batch / ${batch.length} cells`;
        mesh.matrixAutoUpdate = false;
        batch.forEach((c, i) => {
          dummy.position.set(c.x, c.y, c.z);
          dummy.scale.set(c.sx, c.sy, c.sz);
          dummy.rotation.set(0, c.rotation, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          color.setRGB(c.tint, c.tint, c.tint);
          mesh.setColorAt(i, color);
        });
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        this.root.add(mesh); this.instances.push(mesh);
      }
    }
    this.batches.clear();
  }

  _architecture() {
    const r = this.random, m = this.mat;
    this._box(0, -0.27, 0, 38, 0.5, 46, m.grime);
    // Stagger the expansion joints in the poured floor. Transfers follow
    // these same slab tops, including the slight differences in elevation.
    for (let row = 0; row < 16; row++) {
      const z = -22 + (row + .5) * 2.75;
      for (let col = -1; col < 12; col++) {
        const left = Math.max(-18, -18 + col * 3 + (row % 2) * 1.5);
        const right = Math.min(18, -15 + col * 3 + (row % 2) * 1.5);
        if (right <= left) continue;
        this._box((left + right)/2, -.013 + r()*.006, z, right-left-.015, .10, 2.736,
          this.receiving?.pavement || m.floor, .79 + r()*.14);
      }
    }
    // Small staggered masonry, deeply inset mortar, and individually chipped faces.
    for (let side of [-1, 1]) {
      this._box(side * 18.3, 4.5, 0, 0.8, 9.0, 44.8, m.grime);
      for (let row = 0; row < 26; row++) {
        for (let col = 0; col < 62; col++) {
          const z = -21.8 + col * 0.71 + (row % 2) * 0.355;
          const y = 0.18 + row * 0.344;
          const window = ((z > 5.2 && z < 8.8) || (z > -10 && z < -6.5)) && y > 1.4 && y < 3.7;
          if (window) continue;
          this._box(side * (17.95 + r() * 0.08), y, z, 0.52, 0.322, 0.685, m.masonry, 0.67 + r() * 0.53, 0,
            side > 0 ? WALL_BACK_FACE.east : WALL_BACK_FACE.west);
          if (r() < 0.075) this._box(side * 17.65, y + r() * 0.13, z, 0.06, 0.06 + r() * 0.1, 0.12 + r() * 0.25, m.concrete, 0.55 + r() * 0.6);
        }
      }
      for (const z of [-8.25, 7.0]) {
        this._coverBox(side * 17.96, 2.55, z, 0.12, 2.4, 3.6, m.grime);
        this._coverBox(side * 17.62, 1.38, z, 0.8, 0.23, 3.9, m.concrete);
        this._coverBox(side * 17.62, 3.79, z, 0.8, 0.25, 3.9, m.concrete);
        for (let j = -1; j <= 1; j++) this._coverBox(side * 17.5, 2.6, z + j * 0.9, 0.17, 2.45, 0.10, m.steel);
        for (let j = 0; j < 4; j++) {
          // Keep the original seeded random sequence for the rest of the map,
          // even though the west repair window now has its own plank meshes.
          const tint = 0.6 + r() * 0.6, tilt = (r() - 0.5) * 0.05;
          if (side !== -1 || z !== REPAIR_WINDOW.z)
            this._coverBox(side * 17.35, 1.85 + j * 0.42, z, 0.16, 0.21, 3.65, m.wood, tint, tilt);
        }
        if (side === -1 && z === REPAIR_WINDOW.z) this._buildBarricadePlanks();
      }
    }
    for (let side of [-1, 1]) {
      if (side > 0) this._box(0, 4.5, 22.15, 37, 9, 0.6, m.grime);
      else for (const { left, right, bottom } of northWallSpans()) {
        this._box((left + right) / 2, (9 + bottom) / 2, -22.15, right - left, 9 - bottom, .6, m.grime);
      }
      for (let row = 0; row < 26; row++) {
        for (let col = 0; col < 51; col++) {
          const x = -17.75 + col * 0.71 + (row % 2) * 0.355;
          const y = 0.18 + row * 0.344;
          const pieces = side < 0 ? northBrickPieces(x, y, .686, .323) : [[x, y, .686, .323]];
          for (const [cx, cy, width, height] of pieces)
            this._box(cx, cy, side * 21.96, width, height, .52, m.masonry, .65 + r() * .5, 0,
              side > 0 ? WALL_BACK_FACE.south : WALL_BACK_FACE.north);
        }
      }
    }
    // Massive load-bearing columns, with flanges and narrow broken voxel edges.
    for (const x of [-10.5, 10.5]) for (const z of [-12, 7]) {
      this._coverBox(x, 4.25, z, 1.05, 8.5, 1.05, m.concrete, 0.92);
      this._coverBox(x, 0.25, z, 1.65, 0.5, 1.65, m.concrete, 0.7);
      this._coverBox(x, 8.45, z, 1.7, 0.45, 1.7, m.concrete, 0.8);
      this._solid(x, z, 1.65, 1.65, 9, 0, true);
      for (let j = 0; j < 24; j++) {
        this._box(x + (r() - 0.5) * 1.05, r() * 8.2, z - 0.56, 0.07 + r() * 0.17, 0.08 + r() * 0.2, 0.07, m.masonry, 0.55 + r() * 0.65);
      }
    }
    for (const z of [-18, -4, 10, 20]) {
      this._coverBox(0, 8.4, z, 36, 0.65, 0.55, m.steel, 0.6);
      this._coverBox(0, 8.0, z, 36, 0.10, 0.95, m.rust, 0.75);
    }
    // Irregular, stepped roof fracture; a real opening exposes the night sky.
    for (let x = -17; x <= 17; x += 2) for (let z = -21; z <= 21; z += 2) {
      if (x > -8 && x < 8 && z > -12 && z < 8 && (Math.abs(x) < 6 || r() < 0.72)) continue;
      this._coverBox(x, 9.0 + r() * 0.12, z, 1.98, 0.5 + r() * 0.25, 1.98, m.concrete, 0.55 + r() * 0.4);
      if (Math.abs(x) < 10 && z > -14 && z < 10) {
        for (let i = 0; i < 4; i++) this._coverBox(x + (r() - 0.5) * 1.8, 8.65 - r() * 0.3, z + (r() - 0.5) * 1.8, 0.15 + r() * 0.3, 0.2 + r() * 0.45, 0.2 + r() * 0.3, m.concrete, 0.65);
      }
    }
    this._sign('SENDEHALLE', 'SEKTOR 04  /  GLEIS 1', 0, 5.38, -21.55, 5.4, .95);
  }

  _buildBarricadePlanks() {
    const station = this.collision.stations.find(s => s.id === 'repair');
    // Headless map fixtures may supply placeholder stations.
    if (!station) return;
    this.barricadePlanks ||= new Map();
    const mesh = new THREE.InstancedMesh(BOX, this.receiving?.timber || this.mat.wood, station.maxIntegrity);
    mesh.userData.dynamicShadow = true;
    mesh.name = 'Repairable west window planks'; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    for (let j = 0; j < station.maxIntegrity; j++) {
      const plank = repairPlank(j);
      dummy.position.set(plank.x, plank.y, plank.z);
      dummy.rotation.set(plank.tilt, 0, 0);
      dummy.scale.set(plank.sx, plank.sy, plank.sz); dummy.updateMatrix();
      mesh.setMatrixAt(j, dummy.matrix);
      mesh.setColorAt(j, new THREE.Color().setScalar(0.72 + (j % 3) * 0.12));
    }
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.count = station.integrity; this.root.add(mesh);
    this.barricadePlanks.set(station.id, { mesh, initial: station.integrity, max: station.maxIntegrity });
  }

  syncBarricades(barricades = []) {
    for (const [id, view] of this.barricadePlanks || []) {
      const state = barricades.find(b => b.id === id);
      view.mesh.count = clamp(Math.trunc(state?.integrity ?? view.initial), 0, view.max);
    }
  }

  _furnace() {
    const m = this.mat, r = this.random;
    this._box(7, 2.9, -17, 5.4, 5.8, 3.1, m.darkSteel, 0.8);
    this._solid(7, -17, 5.5, 3.2, 5.8);
    this._box(7, 0.24, -16.4, 6.2, 0.48, 4.5, m.concrete, 0.7);
    this._solid(7, -16.4, 6.2, 4.5, 0.48);
    this._box(7, 1.42, -15.39, 4.3, 1.34, 0.12, m.grime);
    const coal = seeded(410);
    for (let i = 0; i < 52; i++) {
      const width = .06 + coal() * .32, height = .035 + coal() * .14;
      const x = 5.1 + coal() * 3.8, y = .83 + coal() * .45;
      this._box(x, y, -15.25, width, height, .08, i % 6 === 0 ? m.fire : m.orange, .38 + coal() * .48);
    }
    for (let y = 3; y < 5.4; y += 0.36) this._box(7, y, -15.39, 4.7, 0.12, 0.18, m.steel, 0.75);
    for (let i = 0; i < 46; i++) {
      this._box(4.45 + r() * 5.1, r() * 5.5 + 0.25, -15.34, 0.1 + r() * 0.33, 0.1 + r() * 0.35, 0.07, m.rust, 0.4 + r() * 0.7);
    }
    this._pipe([7, 5.6, -17], [7, 10.9, -17], 0.72, m.rust);
    for (const y of [5.8, 7.6, 9.1, 10.5]) this._mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.17, 12), m.darkSteel, 7, y, -17);
    this._sign('VERBRENNUNG', 'KAMMER III  /  NICHT ÖFFNEN', 7, 4.2, -15.2, 3.4, 0.85);
    // Broad low coals, tapered tips and a bent silhouette behind the fire grate.
    const flame = new THREE.ConeGeometry(.5,1,5,3);
    const vertices = flame.attributes.position, hues = [];
    const ember = new THREE.Color(0xcb320a), core = new THREE.Color(0xffc46d), tip = new THREE.Color(0xcd450d);
    for (let i=0;i<vertices.count;i++) {
      const t=vertices.getY(i)+.5;
      vertices.setX(i,vertices.getX(i)+t*t*.32);
      color.copy(ember).lerp(core,Math.min(1,t*4)).lerp(tip,Math.max(0,(t-.27)/.73));
      hues.push(color.r,color.g,color.b);
    }
    flame.setAttribute('color',new THREE.Float32BufferAttribute(hues,3));
    this.flames = new THREE.InstancedMesh(flame,new THREE.MeshBasicMaterial({vertexColors:true}),36);
    this.flameSeed = [];
    for (let i=0;i<36;i++) this.flameSeed.push({x:5.18+r()*3.64,z:-15.29+r()*.11,size:.14+r()*.31,phase:r()*8});
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flames.frustumCulled = false;
    this.root.add(this.flames);
    this._box(3.2, 0.55, -15.1, 1.1, 1.1, 1.3, m.rust);
    this._solid(3.2, -15.1, 1.1, 1.3, 1.1);
  }

  _industrial() {
    const m = this.mat;
    for (const x of [-16.9, -16.1, 16.9]) {
      this._pipe([x, 6.8, -21], [x, 6.8, 21], x > 0 ? 0.16 : 0.22, m.rust);
      for (const z of [-18, -10, -2, 6, 14, 20]) {
        this._pipe([x - 0.3, 6.8, z], [x + 0.3, 6.8, z], 0.055, m.steel);
        this._box(x, 7.05, z, 0.12, 0.5, 0.1, m.darkSteel);
      }
    }
    this._pipe([-16.1, 6.8, -19], [-16.1, 0.6, -19], 0.22, m.rust);
    this._solid(-16.1, -19, 0.44, 0.44, 6.2, 0.6, true);
    this._cylinderSurface(-16.1, -19, 0.22, 0.6, 6.8);
    this._pipe([16.9, 6.8, -19.6], [8, 6.8, -19.6], 0.16, m.rust);
    // The freight rails continue at the same gauge beyond the raised north gate.
    for (const x of [-2.4, 2.4]) {
      this._coverBox(x, 0.09, -2, 0.13, 0.15, 39, m.steel, 1.15);
      this._coverBox(x, 0.055, -2, 0.29, 0.05, 39, m.darkSteel);
    }
    for (let z = -21; z < 18; z += 1.25) {
      this._coverBox(0, 0.02, z, 5.8, 0.085, 0.22, this.receiving?.timber || m.wood, .88);
      for (const x of [-2.4, 2.4]) this._coverBox(x + 0.21, 0.08, z, 0.1, 0.05, 0.13, m.rust);
    }
    // Cable looms sag from the broken roof, with small block-shaped insulators.
    for (const x of [-7.3, 6.6]) {
      for (let i = 0; i < 12; i++) {
        const z1 = -18 + i * 3, z2 = z1 + 3;
        const y1 = 7.8 - Math.sin(i / 11 * Math.PI) * 0.7;
        const y2 = 7.8 - Math.sin((i + 1) / 11 * Math.PI) * 0.7;
        this._pipe([x, y1, z1], [x, y2, z2], 0.026, m.grime);
      }
    }
    // Exterior silhouettes catch the moon through the missing roof.
    for (const [x, z, h] of [[-23, -17, 16], [-22, 8, 13], [21, -24, 18], [24, 11, 14]]) {
      this._box(x, h / 2, z, 2.5, h, 3.0, m.grime, 0.5);
      this._box(x, h - 0.5, z, 3.1, 0.6, 3.7, m.concrete, 0.4);
    }
  }

  _crate(x, z, sx = 1.5, sy = 1.35, sz = 1.4, y = 0) {
    const m = this.mat;
    const timber=this.receiving?.timber || m.wood;
    this._box(x, y + sy / 2, z, sx, sy, sz, timber, 0.85);
    for (const dx of [-sx / 2 + 0.1, sx / 2 - 0.1]) {
      this._box(x + dx, y + sy / 2, z + sz / 2 + 0.025, 0.14, sy + 0.05, 0.09, m.wood, 1.25);
      this._box(x + dx, y + sy / 2, z - sz / 2 - 0.025, 0.14, sy + 0.05, 0.09, m.wood, 1.25);
      this._box(x + dx, y + sy + 0.035, z, 0.14, 0.08, sz, m.wood, 1.1);
    }
    for (let dy = 0.25; dy < sy; dy += 0.28) this._box(x, y + dy, z + sz / 2 + 0.03, sx, 0.018, 0.02, m.grime, 0.6);
    this._box(x, y + sy * 0.5, z + sz / 2 + 0.04, sx * 0.24, sy * 0.28, 0.014, m.sandbag, 1.4);
    // Include raised stacks and their top rails in bullet collision, not just the base crate.
    this._solid(x, z, sx + 0.1, sz + 0.14, sy + 0.075, y);
  }

  _barrel(x, z, red = false) {
    const m = this.mat;
    this._mesh(new THREE.CylinderGeometry(0.38, 0.4, 1.22, 12), red ? m.red : m.darkSteel, x, 0.61, z);
    for (const y of [0.08, 0.35, 0.92, 1.17]) this._mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.05, 12), m.rust, x, y, z);
    this._mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8), m.steel, x + 0.2, 1.25, z);
    this._solid(x, z, 0.82, 0.82, 1.22, 0, true);
    // The tapered twelve-sided drum varies by 2 cm. Keep its rim and cap heights distinct.
    this._cylinderSurface(x, z, 0.39, 0, 1.22);
    for (const y of [0.08, 0.35, 0.92, 1.17]) this._cylinderSurface(x, z, 0.41, y-0.025, y+0.025);
    this._cylinderSurface(x + 0.2, z, 0.06, 1.23, 1.27);
  }

  _props() {
    const m = this.mat, r = this.random;
    for (const [x, z] of [[-13.6, 11], [-13.5, 12.7], [13.5, 11.5], [14.4, -10], [-12.7, -3.9], [11.9, 19]]) this._crate(x, z);
    this._crate(-13.6, 11, 1.25, 0.95, 1.2, 1.35);
    this._crate(13.5, 11.5, 1.15, 0.8, 1.0, 1.35);
    for (const [x, z, red] of [[15.8, -9.45, true], [16.1, -10.6, true], [15.8, 12.3, false], [-16, -12.7, false], [-15.1, -12.7, true], [15.7, 19.7, true]]) this._barrel(x, z, red);
    for (const side of [-1, 1]) {
      for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row % 2; i++) {
        this._box(side * (11.9 + i * 0.78 + row % 2 * 0.36), 0.17 + row * 0.31, 2.0 + (r() - 0.5) * 0.08, 0.76, 0.28, 0.61, m.sandbag, 0.8 + r() * 0.3, (r() - 0.5) * 0.08);
        this._box(side * (11.9 + i * 0.78 + row % 2 * 0.36), 0.17 + row * 0.31, 2.32, 0.6, 0.03, 0.025, m.wood, 0.6);
      }
      this._solid(side * 13.45, 2.0, 3.9, 0.7, 1);
    }
    // Rusted gurney beside the medic station.
    this._coverBox(3.3, 0.85, 19.5, 0.85, 0.15, 2.3, m.sandbag, 0.6);
    for (const x of [2.9, 3.7]) for (const z of [18.65, 20.35]) {
      this._coverBox(x, 0.43, z, 0.065, 0.75, 0.065, m.steel);
      this._boxSurface(x, 0.1, z, 0.055, 0.22, 0.22);
      this._mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 8), m.grime, x, 0.1, z).rotation.z = Math.PI / 2;
    }
    this._solid(3.3, 19.5, 1, 2.4, 1.1, 0, true);
    this._coverBox(3.3, 0.95, 19.3, 0.54, 0.04, 1.3, m.blood);
    // A broken signal cabinet with physically modelled buttons and meters.
    this._box(-16.4, 1.4, -1.6, 0.8, 2.8, 1.7, m.darkSteel);
    this._solid(-16.4, -1.6, 0.8, 1.7, 2.8);
    for (let i = 0; i < 8; i++) this._box(-15.96, 0.85 + i * 0.2, -1.6, 0.08, 0.08, 1.2, m.steel, 0.7);
    this._sign('KEIN SIGNAL', 'EMPFÄNGER  1945 / 6', -15.93, 2.25, -1.6, 1.1, 0.55, Math.PI / 2);
    this.graffitiSign=this._sign('THE DEAD', 'DO NOT SLEEP.', 17.57, 4.9, 11.6, 3.3, 1.5, -Math.PI / 2, true);
    this._sign('AUSGANG', '←  NOTAUSGANG', -17.53, 4.8, 13.6, 2.5, 0.8, Math.PI / 2);
    this._sign('ACHTUNG', 'HOCHSPANNUNG  /  LEBENSGEFAHR', -17.5, 4.1, -17, 2.8, 1.2, Math.PI / 2);
  }

  _sign(title, subtitle, x, y, z, width, height, angle = 0, graffiti = false, dynamic = false) {
    const makeCanvas = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024; canvas.height = 384;
      return canvas;
    };
    // Sample the weathering once, in the original seeded order. Updating a
    // station must not flicker its scratches or advance the world RNG.
    const scratches = Array.from({ length: 160 }, () => [
      this.random() * 0.45, this.random() * 1024, this.random() * 384,
      1 + this.random() * 25, 1 + this.random() * 4,
    ]);
    const subtitleY = 268, subtitleFontSize = 42;
    const bandTop = subtitleY - subtitleFontSize, bandHeight = 2 * subtitleFontSize;
    const paint = (context, nextTitle, nextSubtitle, marks = scratches, bandOnly = false) => {
      if (!graffiti) {
        context.fillStyle = '#171e1c'; context.fillRect(0, 0, 1024, 384);
        context.strokeStyle = '#737265'; context.lineWidth = 9; context.strokeRect(14, 14, 996, 356);
        context.strokeStyle = '#b5a778'; context.lineWidth = 2; context.strokeRect(26, 26, 972, 332);
      }
      context.textAlign = 'center'; context.textBaseline = 'middle';
      if (!bandOnly) {
        context.fillStyle = graffiti ? '#86362c' : '#d0c7a7';
        context.font = `900 ${graffiti ? 138 : 114}px Arial, sans-serif`;
        context.fillText(nextTitle, 512, 152, 920);
      }
      context.font = `bold ${subtitleFontSize}px Arial, sans-serif`;
      context.fillStyle = graffiti ? '#86362c' : '#9b9f8d';
      context.fillText(nextSubtitle, 512, subtitleY, 925);
      for (const [alpha, sx, sy, sw, sh] of marks) {
        context.fillStyle = `rgba(13,20,17,${alpha})`;
        context.fillRect(sx, sy, sw, sh);
      }
    };
    const map = new THREE.Texture();
    map.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.9, transparent: graffiti, emissive: 0x293b32, emissiveIntensity: 0.16, side: dynamic ? THREE.FrontSide : THREE.DoubleSide });
    const mesh = this._mesh(new THREE.PlaneGeometry(width, height), mat, x, y, z);
    mesh.rotation.y = angle; mesh.castShadow = false;
    if (!dynamic) {
      // Static signs keep their exact raster and mipmaps without allocating a
      // canvas during world construction for a sign the camera cannot see.
      mesh.onBeforeRender = () => {
        const canvas = makeCanvas();
        paint(canvas.getContext('2d'), title, subtitle);
        map.image = canvas;
        map.needsUpdate = true;
        mesh.onBeforeRender = THREE.Object3D.prototype.onBeforeRender;
      };
      return mesh;
    }
    const canvas = makeCanvas(), ctx = canvas.getContext('2d');
    const bandScratches = scratches.filter(([, , y, , h]) => y + h > bandTop && y < bandTop + bandHeight);
    let previousTitle, previousSubtitle, resident = false, pendingPatch = false, patchTexture;
    map.image = canvas;
    map.onUpdate = () => { resident = true; pendingPatch = false; };
    const redraw = (nextTitle, nextSubtitle) => {
      if (nextTitle === previousTitle && nextSubtitle === previousSubtitle) return;
      if (resident && !graffiti && nextTitle === previousTitle) {
        if (!patchTexture) {
          const patch = document.createElement('canvas');
          patch.width = canvas.width; patch.height = bandHeight;
          patch.getContext('2d').translate(0, -bandTop);
          patchTexture = new THREE.Texture(patch);
        }
        paint(patchTexture.image.getContext('2d'), nextTitle, nextSubtitle, bandScratches, true);
        ctx.drawImage(patchTexture.image, 0, bandTop);
        pendingPatch = true;
      } else {
        paint(ctx, nextTitle, nextSubtitle);
        map.needsUpdate = true;
        pendingPatch = false;
      }
      previousTitle = nextTitle; previousSubtitle = nextSubtitle;
    };
    if (subtitle) redraw(title, subtitle);
    mesh.userData.dynamic = true;
    mesh.userData.redrawSign = redraw;
    const patchOffset = new THREE.Vector2(0, canvas.height - bandTop - bandHeight);
    mesh.onBeforeRender = renderer => {
      if (!pendingPatch) return;
      renderer.copyTextureToTexture(patchOffset, patchTexture, map);
      pendingPatch = false;
    };
    return mesh;
  }

  _stationMarker(station, x, y, z, angle = 0) {
    // Permanent equipment name above the live action, not a stale price plaque.
    const title = station.type === 'power' ? 'GENERATOR' : station.type === 'upgrade' ? 'WEAPON OVERCLOCK' : station.label;
    const mesh = this._sign(title, '', x, y, z, 2.55, 0.75, angle, false, true);
    this.stationSigns.set(station.id, { mesh, title });
    const ring = this._mesh(new THREE.RingGeometry(0.42, 0.47, 24), new THREE.MeshBasicMaterial({ color: station.type === 'power' ? 0xdfa65b : 0x63d5b1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }), station.x, 0.07, station.z);
    ring.rotation.x = -Math.PI / 2; ring.castShadow = false;
  }

  _stationIndicator(id, x, y, z, sx, sy, sz) {
    // Dedicated materials: changing a station cannot recolor shared green props.
    const material = new THREE.MeshBasicMaterial({ color: STATION_COLORS.offline, toneMapped: false });
    this.stationIndicators.set(id, material);
    this._box(x, y, z, sx, sy, sz, material);
  }

  syncStations(states) {
    for (const station of states) {
      const sign = this.stationSigns.get(station.id);
      if (sign) {
        let subtitle = station.prompt;
        if (station.enabled) {
          if (station.repairCooldown > 0) subtitle = 'REPAIRING';
          else subtitle = `[ E ]  ${station.prompt}${station.cost ? ` · ${station.cost.toLocaleString('en-US')} PTS` : ''}`;
        } else if (station.type === 'health' || station.type === 'medic') subtitle = 'HEALTH FULL';
        sign.mesh.userData.redrawSign(sign.title, subtitle);
      }
      const material = this.stationIndicators.get(station.id);
      const nextColor = STATION_COLORS[station.status];
      if (material && nextColor !== undefined && material.color.getHex() !== nextColor) material.color.setHex(nextColor);
    }
  }

  _stations() {
    const m = this.mat, stations = this.collision.stations;
    this.stationSigns = new Map();
    this.stationIndicators = new Map();
    this._box(-14, 0.25, -17.5, 3.4, 0.5, 2.1, m.concrete, 0.68);
    this._box(-14, 1.2, -17.5, 2.8, 1.5, 1.7, m.darkSteel);
    this._solid(-14, -17.5, 3.4, 2.1, 2.2);
    this._stationIndicator(stations[0].id ?? 'power', -14, 1.85, -16.415, .15, .10, .035);
    this._stationMarker(stations[0], -14, 3.0, -17.1);
    this._solid(-17.57, 15, 0.62, 2.1, 1.5, 0.85, true);
    this._coverBox(-17.57, 1.6, 15, 0.38, 1.3, 1.95, m.darkSteel);
    this._coverBox(-17.35, 1.6, 15, 0.18, 1.5, 2.1, m.darkSteel);
    this._stationMarker(stations[1], -17.18, 2.8, 15, Math.PI / 2);
    this._coverBox(17.23, 1.7, -5, 1, 1.6, 2.6, m.darkSteel);
    this._solid(17.16, -5, 1.25, 2.7, 1.7, 0.85, true);
    this._coverBox(16.7, 1.7, -5, 0.18, 1.7, 2.7, m.darkSteel);
    this._stationMarker(stations[2], 16.5, 3.0, -5, -Math.PI / 2);
    this._crate(14.3, 18.35, 2.3, 0.65, 1.15);
    for (const x of [13.6, 14.3, 15]) {
      this._box(x, 0.92, 18.35, 0.6, 0.5, 0.82, m.darkSteel);
      this._box(x, 1.19, 18.35, 0.64, 0.06, 0.86, m.steel);
      this._solid(x, 18.35, 0.64, 0.86, 0.55, 0.67);
      this._box(x, 0.94, 17.92, 0.26, 0.08, 0.02, m.sandbag, 1.6);
    }
    this._stationMarker(stations[3], 14.3, 2.2, 18.32, Math.PI);
    this._box(-16.1, 0.35, 2.8, 1.7, 0.7, 2, m.steel);
    this._box(-16.1, 1.4, 2.8, 1.25, 1.8, 1.5, m.darkSteel);
    this._solid(-16.1, 2.8, 1.7, 2, 2.6);
    this._stationIndicator(stations[4].id ?? 'upgrade', -15.422, 1.57, 2.8, .071, .18, .56);
    for (const z of [2.24, 3.36]) {
      this._cylinderSurface(-16.1, z, 0.12, 2, 3.5);
      this._pipe([-16.1, 2.0, z], [-16.1, 3.5, z], 0.12, m.steel);
      for (let y = 2.2; y < 3.6; y += 0.23) {
        this._cylinderSurface(-16.1, z, 0.295, y - 0.045, y + 0.045);
        this._mesh(new THREE.TorusGeometry(0.25, 0.045, 4, 12), m.rust, -16.1, y, z).rotation.x = Math.PI / 2;
      }
    }
    this._stationMarker(stations[4], -16.74, 4.24, 2.8, Math.PI / 2);
    this._box(0, 1.2, 20.64, 1.5, 2.0, 0.5, m.bone, 0.77);
    this._solid(0, 20.64, 1.6, 0.6, 2.3);
    this._box(0, 1.35, 20.36, 0.62, 0.16, 0.04, m.red);
    this._box(0, 1.35, 20.35, 0.16, 0.62, 0.05, m.red);
    this._stationMarker(stations[5], 0, 2.8, 20.35, Math.PI);
    this._stationMarker(stations[6], -17.12, 4.26, 7, Math.PI / 2);
    const stores = stations.find(s => s.id === 'pumpStores');
    for(const s of vaultStations) this._stationMarker(s,s.x,s.type==='playback'?.86:2.75,s.z-(s.type==='playback'?.982:2.10));
    if (stores) this._stationMarker(stores, 4.04, 2.66, -61.89);
  }

  locationLabel(z, recording) {
    if (z < VAULT.join) {
      if(recording?.pulse>0)return `VAULT IV / DEAD HELD · ${Math.ceil(recording.pulse)}s`;
      if(recording?.westCut && recording?.eastCut)return 'VAULT IV / RELEASE MASTER NEEDLE';
      if(recording?.westCut)return 'VAULT IV / FIND EAST LATHE';
      if(recording?.eastCut)return 'VAULT IV / FIND WEST LATHE';
      return 'KALTVAR / LISTENING VAULT IV';
    }
    if (z < WATERWORKS.join) return 'KALTVAR / WASSERWERK III';
    if (z < WING.join) return 'KALTVAR / SENDEHALLE';
    return 'KALTVAR / SEKTOR 09';
  }

  footSurface(x, z) {
    if (onWaterworksBridge(x,z)) return 'rail';
    if (z >= -21.5 && z <= 17.5 && Math.abs(Math.abs(x) - 2.4) <= .28) return 'rail';
    for (const p of this.puddles) {
      if (((x-p.x)/p.width)**2 + ((z-p.z)/p.length)**2 <= 1) return 'water';
    }
    return 'stone';
  }

  _decal(x, z, radius, material, stretch = 1) {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 16; i++) {
      const angle = i / 16 * Math.PI * 2;
      const rad = radius * (0.7 + this.random() * 0.3);
      const px = Math.cos(angle) * rad, py = Math.sin(angle) * rad * stretch;
      if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
    }
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape);
    if (material.alphaMap) {
      const uv=geometry.attributes.uv, pos=geometry.attributes.position;
      for(let i=0;i<uv.count;i++) uv.setXY(i,.5+pos.getX(i)/(2*radius),.5+pos.getY(i)/(2*radius*stretch));
    }
    const mesh = this._mesh(geometry, material, x, 0.052 + this.random() * 0.003, z);
    mesh.rotation.x = -Math.PI / 2; mesh.castShadow = false;
  }

  _debris() {
    const r = this.random, m = this.mat;
    const tracks = this.collision.shotObstacles.filter(o => o.minY < .17 && o.maxY <= .17);
    const groundFragment = (x, z, sx, sy, sz, material, tint, rotation) => {
      const reach = Math.hypot(sx, sz) / 2;
      if (this.collision.obstacles.some(o => o.minY < .3 && x+reach > o.minX && x-reach < o.maxX &&
          z+reach > o.minZ && z-reach < o.maxZ)) return;
      // Bare tile tops vary from .035 to .044. Use their midpoint unless a track supports the fragment.
      let support = .0395;
      for (const o of tracks) {
        if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) support = Math.max(support,o.maxY);
      }
      this._box(x, support+sy/2, z, sx, sy, sz, material, tint, rotation);
    };
    for (let i = 0; i < 940; i++) {
      let x = (r() - 0.5) * 34, z = (r() - 0.5) * 42;
      if (i % 3 === 0) x = (r() > 0.5 ? 1 : -1) * (15.9 + r() * 1.4);
      else if (i % 4 === 0) x = (r() > 0.5 ? 1 : -1) * (6.7 + r() * 1.5);
      if (Math.abs(x) < 3.3 && z > -9 && i % 8 !== 0) continue;
      const size = 0.025 + r() * (i % 5 === 0 ? 0.21 : 0.095);
      groundFragment(x, z, size * (0.7 + r()), size * 0.6, size * (0.7 + r()), i % 5 === 0 ? m.rust : m.concrete, 0.4 + r() * 0.8, r() * Math.PI);
    }
    for (let i = 0; i < 34; i++) {
      const x = (r() - 0.5) * 31, z = (r() - 0.5) * 39;
      groundFragment(x, z, 0.07, 0.08, 0.6 + r() * 1.5, m.wood, 0.5 + r() * 0.5, r() * Math.PI);
    }
    const film=document.createElement('canvas');film.width=film.height=128;
    const ctx=film.getContext('2d'), gradient=ctx.createRadialGradient(65,62,9,63,65,61);
    gradient.addColorStop(0,'#fff');gradient.addColorStop(.55,'#c8c8c8');gradient.addColorStop(1,'#000');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
    // Standing water keeps a faint sky sheen. Lamps, the torch and the moon pool
    // supply its highlights, so puddles in unlit bays stay dark.
    const water = new THREE.MeshPhysicalMaterial({ color:0x344743, envMap:this.receiving.skyMap,
      envMapIntensity:.14, roughness:.19, metalness:.17, transparent:true, opacity:.57,
      alphaMap:new THREE.CanvasTexture(film), clearcoat:.8, clearcoatRoughness:.12,depthWrite:false });
    for (let i=0;i<22;i++) {
      const x=(r()-.5)*28, z=(r()-.5)*31, radius=.55+r()*1.8, stretch=.33+r()*.49;
      this._decal(x,z,radius,water,stretch);
      this.puddles.push({x,z,width:radius*.84,length:radius*.84*stretch});
    }
    // A dragged casualty left twin streaks and two bloody palm impressions
    // beside the field cot. All marks share the gore-controlled material.
    const trace = seeded(774);
    for (let i = 0; i < 29; i++) {
      const t = i / 28, z = 18.65 - t * 8.8;
      const x = 3.35 - Math.sin(t * 2.7) * .95;
      for (const side of [-1, 1]) {
        if (trace() < .23) continue;
        this._decal(x + side * .18 + trace() * .08, z, .075 + trace() * .115, m.blood, 2.2 + trace() * 1.4);
      }
      this._decal(x + (trace() - .5) * 1.65, z + trace() * .26, .02 + .048 * trace(), m.blood);
    }
    for (const [x,z,side] of [[2.64,13.1,-1],[3.25,10.8,1]]) {
      this._decal(x,z,.112,m.blood,1.23);
      for (let finger=0; finger<4; finger++) {
        this._decal(x+(finger-1.5)*.054,z-.17+.016*Math.abs(finger-1),.023,m.blood,2.8);
      }
      this._decal(x+side*.13,z-.035,.032,m.blood,1.65);
    }
    for (const [x, z, rad] of [[3.6, 17.7, 0.8], [-4, 3.5, 1.1], [9.4, -10.6, 0.75], [-8, -15, 0.75]]) {
      this._decal(x, z, rad, m.blood, 0.6);
      for (let j = 0; j < 12; j++) this._decal(x + (r() - 0.5) * 2.7, z + (r() - 0.5) * 2.7, 0.025 + r() * 0.12, m.blood);
    }
    for (let i = 0; i < 12; i++) groundFragment(3.5 + (r() - 0.5), 17.6 + (r() - 0.5) * 1.2, 0.06 + r() * 0.15, 0.08, 0.05 + r() * 0.18, i % 3 ? m.blood : m.goreBone, 0.7, r() * Math.PI);
  }

  _lighting() {
    const scene = this.scene;
    // Keep enough contrast for the torch and infrared illuminator to reveal unlit routes.
    scene.background = new THREE.Color(0x04070a);
    scene.fog = new THREE.FogExp2(0x060a0d, 0.039);
    this.hemi = new THREE.HemisphereLight(0x889cb1, 0x201b19, 0.055);
    scene.add(this.hemi);
    // Moonlight enters through the broken roof and lands on the north track.
    this.moon = new THREE.SpotLight(0x93aeca, 16, 13, .29, .8, 2);
    this.moon.position.set(-5.5, 9.5, -7);
    this.moon.target.position.set(-1.8, .1, -10.6);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(512, 512);
    this.moon.shadow.camera.near = .25;
    this.moon.shadow.bias = -0.0005;
    this.moon.shadow.normalBias = 0.06;
    scene.add(this.moon, this.moon.target);
    const inspectionLamp = new THREE.SpotLight(0xffca97, 11, 4.6, .82, .76, 2);
    inspectionLamp.position.set(-16.68,3.94,8.70);
    inspectionLamp.target.position.set(-17.44,1.95,6.84);
    scene.add(inspectionLamp,inspectionLamp.target);
    lightNorthWing(this);
    const southernLights=lightReceivingHall(this);
    lightWaterworks(this,[...southernLights.spots,inspectionLamp],southernLights.bounce);
    this.fireLight = new THREE.PointLight(0xff7e30, 22, 6.4, 2);
    this.fireLight.position.set(7, 2.2, -13.9);
    scene.add(this.fireLight);
    this.lights.push(this.fireLight);
    // Station lamps throw a tight pool onto their task area and leave the hall
    // between them dark. Reach ends a short way past each lit station.
    const practicals = [
      [-12.6, 4.85, -14.35, 0xffcb91, 28, [-14.35, 1.65, -17.2], 6.6],
      [14.35, 3.8, -6.35, 0xffcf94, 16, [16.6, 2, -5], 5.4],
      [-14.8, 3.85, 13.4, 0xb8d6c3, 17, [-17.2, 1.9, 15], 5.6],
      [12.6, 4.55, 15.8, 0xffcd98, 27, [14.3, 1, 18.35], 6.8],
      [-13.7, 4.25, 4.95, 0xaedbc9, 21, [-16.1, 1.55, 2.85], 6.2],
    ];
    this.practicals = [];
    practicals.forEach(([x, y, z, c, intensity, target, reach], i) => {
      const light = new THREE.SpotLight(c, intensity, reach, .74, .72, 2);
      light.position.set(x, y - .08, z);
      light.target.position.set(...target);
      scene.add(light, light.target);
      this.practicals.push({ light, intensity, powered: i === 4, phase: i * 2.2 });
      const hood = this._mesh(new THREE.CylinderGeometry(0.12, 0.34, 0.18, 8), this.mat.darkSteel, x, y + 0.15, z);
      hood.castShadow = false;
      const bulb = this._mesh(new THREE.BoxGeometry(0.3, 0.07, 0.3), i === 2 || i === 4 ? this.mat.green : this.mat.lamp, x, y, z);
      bulb.castShadow = false;
      this._mesh(new THREE.BoxGeometry(0.28, 0.32, 0.28), this.mat.steel, x, 8.87, z);
      this._pipe([x, y + 0.25, z], [x, 8.91, z], 0.018, this.mat.grime);
    });
  }

  _shaft(top, bottom, radius, tint, opacity) {
    const a = new THREE.Vector3(...top), b = new THREE.Vector3(...bottom);
    const direction = a.clone().sub(b);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(tint).multiplyScalar(0.85) },
        uOpacity: { value: opacity * 0.14 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vViewPosition;
        void main() {
          vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = -mvPosition.xyz;
          vViewNormal = normalMatrix * normal;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vViewPosition;
        void main() {
          vec3 normal = normalize(vViewNormal);
          vec3 viewDirection = normalize(vViewPosition);
          float silhouette = pow(abs(dot(normal, viewDirection)), 2.0);
          float vertical = smoothstep(0.0, 0.24, vUv.y)
            * (1.0 - smoothstep(0.66, 1.0, vUv.y));
          float density = 0.86 + 0.14 * sin(vUv.y * 13.7 + sin(vUv.x * 19.3));
          gl_FragColor = vec4(uColor, uOpacity * silhouette * vertical * density);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: true,
    });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.15, radius, direction.length(), 32, 1, true), material);
    mesh.position.copy(a.add(b).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
    mesh.renderOrder = 2;
    this.root.add(mesh);
    this.shafts.push(mesh);
  }

  _atmosphere() {
    const r = this.random;
    this.shafts = [];
    this._shaft([-5.5, 9.5, -7], [-1.8, 0.1, -10.6], 2.9, 0xa3d4e2, 0.023);
    this._shaft([-1.0, 9.5, 1.8], [2.5, 0.1, -1.7], 2.2, 0xb7e5e9, 0.018);
    this._shaft([4.6, 9.5, -5], [8.1, 0.1, -8.5], 1.4, 0x85aec7, 0.021);
    this._shaft([7, 3.0, -15], [7, 0.1, -11], 3.1, 0xff8333, 0.026);
    const dustGeometry = new THREE.BufferGeometry();
    this.dustPositions = new Float32Array(1100 * 3);
    this.dustSpeeds = new Float32Array(1100);
    for (let i = 0; i < 1100; i++) {
      this.dustPositions[i * 3] = (r() - 0.5) * 35;
      this.dustPositions[i * 3 + 1] = r() * 9;
      this.dustPositions[i * 3 + 2] = (r() - 0.5) * 43;
      this.dustSpeeds[i] = 0.025 + r() * 0.09;
    }
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: 0xb8cac2, size: 0.033, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    this.dust.frustumCulled = false; this.root.add(this.dust);
    const emberGeometry = new THREE.BufferGeometry();
    this.emberPositions = new Float32Array(140 * 3);
    this.emberSeeds = new Float32Array(140 * 2);
    const emberColors = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i++) {
      this.emberPositions[i * 3] = 5.2 + r() * 3.7;
      this.emberPositions[i * 3 + 1] = 0.8 + r() * 5;
      this.emberPositions[i * 3 + 2] = -15.1 + r() * 2;
      this.emberSeeds[i * 2] = r() * 6.28;
      this.emberSeeds[i * 2 + 1] = 0.3 + r() * 0.8;
      color.setHSL(0.04 + r() * 0.09, 1, 0.4 + r() * 0.25);
      emberColors.set([color.r, color.g, color.b], i * 3);
    }
    emberGeometry.setAttribute('position', new THREE.BufferAttribute(this.emberPositions, 3).setUsage(THREE.DynamicDrawUsage));
    emberGeometry.setAttribute('color', new THREE.BufferAttribute(emberColors, 3));
    this.embers = new THREE.Points(emberGeometry, new THREE.PointsMaterial({ size: 0.048, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.embers.frustumCulled = false; this.root.add(this.embers);
    // A fine star field outside the broken roof, not a flat backdrop texture.
    const stars = new Float32Array(220 * 3);
    for (let i = 0; i < 220; i++) {
      stars[i * 3] = (r() - 0.5) * 160;
      stars[i * 3 + 1] = 45 + r() * 40;
      stars[i * 3 + 2] = (r() - 0.5) * 160;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(stars, 3));
    this.stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xa8c4ce, size: 0.085, transparent: true, opacity: 0.62, fog: false, depthWrite: false }));
    this.root.add(this.stars);
    // Lenslike haze around practical bulbs, kept small to preserve scene contrast.
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 64;
    const ctx = glowCanvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,0.72)');
    gradient.addColorStop(0.15, 'rgba(255,255,255,0.22)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    const glowMap = new THREE.CanvasTexture(glowCanvas);
    this.dust.material.map = glowMap;
    this.dust.material.size = .043;
    this.dust.material.opacity = .17;
    this.embers.material.map = glowMap;
    for (const p of this.practicals) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: p.light.color, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      sprite.position.copy(p.light.position); sprite.scale.set(1.7, 1.7, 1.7);
      this.root.add(sprite); p.glow = sprite;
    }
  }

  update(dt, time, power = false, reducedMotion = false, viewZ = 0, vaultState = null) {
    dt = Math.max(0, Math.min(Number(dt) || 0, 0.1));
    time = Number(time) || 0;
    updateWaterworksLights(this,viewZ);
    this.vaultGroup.visible=viewZ < -38;
    if(this.vaultGroup.visible){
      this.vaultParticles.update(dt,reducedMotion,vaultState);
      const handleAngle=vaultState?.pulse>0 ? -.92 : .42;
      this.masterLever.rotation.x=reducedMotion ? handleAngle :
        THREE.MathUtils.damp(this.masterLever.rotation.x,handleAngle,17,dt);
      for(const {id,mesh,signal,side} of this.cuttingDrums){
        const wound=vaultState?.[id] || vaultState?.pulse>0;
        const signalAngle=wound ? 0 : side*.98;
        signal.rotation.z=reducedMotion ? signalAngle : THREE.MathUtils.damp(signal.rotation.z,signalAngle,11,dt);
        if(!reducedMotion)mesh.rotateY(dt*(wound?3.1:.21));
      }
    }
    if (this.waterworks && !reducedMotion) this.waterworks.water.normalMap.offset.x += dt * (power ? .022 : .006);
    if (this.pumpWheel && power && !reducedMotion) this.pumpWheel.rotation.z += dt * 1.45;
    const motion = reducedMotion ? 0.12 : 1;
    const flicker = reducedMotion ? 1 : 0.94 + Math.sin(time * 13.4) * 0.045 + Math.sin(time * 7.9) * 0.035;
    this.fireLight.intensity = 22 * flicker;
    for (const p of this.practicals) {
      const powered = p.powered ? (power ? 1 : 0.38) : (power ? 1 : .67);
      const pulse = reducedMotion ? 1 : 0.96 + Math.sin(time * 3.5 + p.phase) * 0.035;
      p.light.intensity = p.intensity * powered * pulse;
      if (p.glow) p.glow.material.opacity = 0.45 * Math.min(powered, 1.3);
    }
    for (let i = 0; dt > 0 && i < this.dustCount; i++) {
      const j = i * 3;
      this.dustPositions[j] += Math.sin(time * 0.3 + i) * dt * 0.045 * motion;
      this.dustPositions[j + 1] += this.dustSpeeds[i] * dt * motion;
      if (this.dustPositions[j + 1] > 9) this.dustPositions[j + 1] = 0.1;
    }
    for (let i = 0; dt > 0 && i < this.emberCount; i++) {
      const j = i * 3, phase = this.emberSeeds[i * 2], speed = this.emberSeeds[i * 2 + 1];
      this.emberPositions[j] += Math.sin(time * 1.7 + phase) * dt * 0.18 * motion;
      this.emberPositions[j + 1] += speed * dt * motion;
      this.emberPositions[j + 2] += dt * 0.1 * motion;
      if (this.emberPositions[j + 1] > 6.7) {
        this.emberPositions[j] = 5.3 + ((i * 0.137) % 3.6);
        this.emberPositions[j + 1] = 1;
        this.emberPositions[j + 2] = -15.03;
      }
    }
    if (dt > 0) for (const [points, count] of [[this.dust, this.dustCount], [this.embers, this.emberCount]]) {
      const attribute = points.geometry.attributes.position;
      attribute.clearUpdateRanges(); attribute.addUpdateRange(0, count * 3); attribute.needsUpdate = true;
    }
    this.flameSeed.forEach((seed, i) => {
      const height = 0.15 + (0.5 + 0.5 * Math.sin(time * 8 * motion + seed.phase)) * 0.65;
      dummy.position.set(seed.x, 0.88 + height * 0.5, seed.z);
      dummy.rotation.set(0,seed.phase,Math.sin(time*5*motion+seed.phase)*.16);
      dummy.scale.set(seed.size, height, seed.size);
      dummy.updateMatrix(); this.flames.setMatrixAt(i, dummy.matrix);
    });
    this.flames.instanceMatrix.needsUpdate = true;
  }

  setGore(enabled) {
    this.gore = Boolean(enabled);
    // Shared materials cover every static blood decal and instanced fragment.
    // Bone-colored medical equipment keeps its independent, visible material.
    this.mat.blood.visible = this.gore;
    this.mat.goreBone.visible = this.gore;
    for (const material of [this.mat.blood, this.mat.goreBone]) {
      const variant = this.instancedMaterials?.get(material);
      if (variant) variant.visible = this.gore;
    }
    for (const mesh of this.goreMeshes || []) mesh.visible = this.gore;
    if (this.gore && !this.aftermath) {
      this.aftermath = buildAftermath(this.decalReceivers);
      this.root.add(this.aftermath);
      this.decalReceivers = null;
    }
    if (this.aftermath) this.aftermath.visible = this.gore;
  }

  shadowLights() {
    return [this.fireLight, ...this.practicals.map(p => p.light), this.moon, this.receivingSkylight].filter(Boolean);
  }

  hasPendingStaticShadows() {
    return this.shadowLights().some(light => light.castShadow && !light.shadow.autoUpdate && light.shadow.needsUpdate);
  }

  releaseShadowMaps() {
    for (const {shadow} of this.shadowLights()) {
      shadow.map?.dispose(); shadow.mapPass?.dispose();
      shadow.map = null; shadow.mapPass = null;
    }
  }

  setShaderVariants(low) {
    for (const light of this.shadowLights()) light.castShadow = !low;
    for (const material of [this.receiving.print, this.receiving.poster, this.receiving.archive]) {
      for (const variant of [material, this.instancedMaterials.get(material)].filter(Boolean)) {
        const bumpMap = low ? null : variant.map;
        if (variant.bumpMap !== bumpMap) { variant.bumpMap = bumpMap; variant.needsUpdate = true; }
      }
    }
  }

  withQualityShaders(quality, compile) {
    const wasLow = this.quality === 'low';
    this.setShaderVariants(quality === 'low');
    try { return compile(); }
    finally { this.setShaderVariants(wasLow); }
  }

  setQuality(quality = 'high') {
    this.quality = quality;
    this.vaultParticles?.quality(quality);
    const low = quality === 'low', medium = quality === 'medium';
    for (const { geometry, hiddenIndexCount } of this.buriedFaceBatches) {
      geometry.setDrawRange(0, geometry.index.count - (low ? hiddenIndexCount : 0));
    }
    this.dustCount = low ? 120 : medium ? 290 : 490;
    this.emberCount = low ? 45 : medium ? 85 : 140;
    if (this.dust) this.dust.geometry.setDrawRange(0, this.dustCount);
    if (this.embers) this.embers.geometry.setDrawRange(0, this.emberCount);
    // Cache stationary light occlusion while intensity flickers. Performance skips these maps.
    for (const light of [this.fireLight, ...(this.practicals || []).map(p => p.light)]) {
      if (!light) continue;
      light.layers.enable(2);
      light.shadow.mapSize.set(256, 256);
      light.shadow.camera.near = 0.12;
      light.shadow.bias = -0.001;
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = !low && !light.shadow.map;
    }
    this.setShaderVariants(low);
    if (this.receivingSkylight) {
      this.receivingSkylight.shadow.needsUpdate = !low && !this.receivingSkylight.shadow.map;
    }
    if (low) this.releaseShadowMaps();
    if (this.shafts) this.shafts.forEach((s, i) => { s.visible = !low || i === 0; });
  }
}
