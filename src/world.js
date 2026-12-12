import * as THREE from '../vendor/three.module.js';
import { buildProceduralSign } from './procedural-signs.js';
import { buildNorthWing, lightNorthWing, northWallSpans, NORTH_PORTALS, WING } from './north-wing.js';
import { damagedPier, packingCase, oilDrum, revetment, roofBreak } from './freight-work.js';
import { WATERWORKS, WELLS, waterworksMaterials, buildWaterworks, lightWaterworks, updateWaterworksLights, onWaterworksBridge, pumpDoors } from './waterworks.js';
import { VAULT, vaultDoors, vaultStations } from './vault-layout.js';
import { assembleVault } from './listening-vault.js';
import { buildServiceBays } from './service-bays.js';
import { buildFreightDetails, buildTransmitterDetails, buildPumpDetails } from './environment-details.js';
import { buildAftermath } from './bunker-aftermath.js';
import { buildWeathering } from './environment-weathering.js';
import { isMicroDetail, buildEnvironmentLayer, detailBatchOrder } from './environment-quality.js';
import { buildFreightMacro, buildTransmitterMacro, buildPumpMacro } from './environment-macro.js';
import { buildFreightLandmarks, buildTransmitterLandmarks, buildPumpLandmarks } from './environment-landmarks.js';
import { buildFreightDressing, buildTransmitterDressing, buildPumpDressing } from './environment-dressing.js';
import { buildReceivingHall, lightReceivingHall, receivingMaterials } from './receiving-hall.js';
import { BunkerVisibility, movingMoonCasters } from './bunker-visibility.js';
import { airborneDust, createAir, setIlluminator, shaftMaterial } from './bunker-air.js';
import { groundShadows } from './ground-shadows.js';
import { lightBunker } from './bunker-bounce.js';
import { kiln, serviceWindows, returnLeak, weatherGlass } from './plant-effects.js';
import { buildPassages } from './passage-details.js';
import { rubble } from './spall.js';
import { exit, sectorAt, sectors } from './signal-route.js';
import { initPassages } from './passage-art.js';
import { buildWestPassages } from './west-passages.js';
import { assembleDistrict, updateDistrict } from './district.js';

// Original procedural environment. No asset downloads or runtime dependencies.
const BOX = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const dummy = new THREE.Object3D();
const color = new THREE.Color();
const clamp = THREE.MathUtils.clamp;
// BoxGeometry face order for the faces fully buried in the backing walls.
const WALL_BACK_FACE = { east: 0, west: 1, south: 4, north: 5 };
const STATION_COLORS = Object.freeze({ offline: 0x96513b, online: 0x87e8c0, unavailable: 0xdfa65b });
// Mount the original interaction signs on the cabinet, console or wall behind
// them. Local +Z faces the player; all hardware extends into local -Z.
const STATION_SIGN_MOUNTS = Object.freeze({
  power: { legs: .70, legInset: .09 },
  smg: { legs: .13, legInset: .12 },
  shotgun: { legs: .13, legInset: .16 },
  ammo: { legs: .65, legInset: .12 },
  upgrade: { standoff: .98 },
  health: { legs: .26, legInset: .08, spread: .54 },
  repair: { standoff: .61 },
});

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
  return { barrierId: REPAIR_WINDOW.id, plankIndex: index, soundMaterial: 'wood', debrisShape:{sx:p.sx,sy:p.sy,sz:p.sz,tilt:p.tilt},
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
    // Inside approaches at the winch, dispatch booth, piers and return aisles.
    // All still pass the same sight, separation and reachable-path filters.
    { x: -7.4, z: -.34 }, { x: 6.29, z: .7 }, { x: -9.04, z: 2.91 }, { x: 7.1, z: .57 },
    { x: -7.4, z: 17.8 }, { x: 8.8, z: 17.1 },
    { x: -9.5, z: -13.5 }, { x: 8.9, z: -13.3 },
    { x: -11, z: -25.1 }, { x: 6.1, z: -27.1 },
    { x: -11.5, z: -44.8 }, { x: 5.8, z: -47 },
    { x: -6.5, z: -69, vault: true }, { x: 9.6, z: -81.4, vault: true },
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
    weatherGlass(this.mat.coldGlass);
    this.receiving = receivingMaterials();
    initPassages(this);
    // Furniture and sleepers share the grain of the load-bearing timbers.
    this.mat.wood.map=this.mat.wood.bumpMap=this.receiving.timber.map;
    this.mat.wood.color.setHex(0xbca78e);
    this.mat.ochre.map=this.mat.steel.map;
    this.waterworks = waterworksMaterials();
    this._architecture();
    // Preserve the old post-shell state (15,755 draws) independently of
    // changes to wall coursing, aperture trim or structural damage.
    this.random = seeded(837099390);
    this._furnace();
    this._industrial();
    this._props();
    this._stations();
    buildReceivingHall(this);
    buildServiceBays(this);
    this._debris();
    buildEnvironmentLayer(this,buildFreightDetails,buildFreightMacro,buildFreightLandmarks,buildFreightDressing);
    const decalReceivers = [...this.pierFaces], pavementReceivers = [];
    this._flushBatches(decalReceivers,pavementReceivers);
    buildNorthWing(this);
    buildWaterworks(this);
    buildPassages(this);
    buildEnvironmentLayer(this,buildWestPassages,buildTransmitterDetails,buildPumpDetails,buildTransmitterMacro,buildPumpMacro,
      buildTransmitterLandmarks,buildPumpLandmarks,buildTransmitterDressing,buildPumpDressing);
    this._flushBatches(decalReceivers,pavementReceivers);
    for(const sector of ['freight','transmitter','pump']) buildWeathering(this,sector,pavementReceivers);
    this._lighting();
    this._atmosphere();
    this.decalReceivers = decalReceivers;
    this.setGore(gore);
    this._mergeStaticMeshes();
    assembleVault(this);
    assembleDistrict(this);
    this.distantSurfaces = [...new Set(Object.values(this.vault).map(value => value.isTexture ? value : value.map))];
    this.nextDistantSurface = 0;
    this._separateMaterialVariants();
    this._indirectLight();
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
    this.visibility=new BunkerVisibility([...this.root.children,...this.vaultGroup.children,
      ...this.relief.children,...this.eastGroup.children],[
      {z:WING.join,left:-18.7,right:18.7,height:9,doors:NORTH_PORTALS},
      {z:WATERWORKS.join-.22,left:WING.west,right:WING.east,height:6.6,doors:pumpDoors},
      {z:VAULT.join-.20,left:-14.42,right:8.92,height:8,doors:vaultDoors},
      ...[-22,-63].map(z=>({z,left:18,right:54,height:7,doors:[25,48].map(x=>({x,width:4,height:3.65,unlock:z===-22?6:5}))})),
      // Clip the view into the original building from the new wing, and
      // vice versa. Derive openings from the same shutters as collision.
      ...[[17.84,-104,-63,6.76,4],[18.46,-63,-22,7.95,5],[17.94,-22,21.4,8.75,7]]
        .map(([z,left,right,height,unlock])=>({side:true,z,left,right,height,
          doors:this.doors.filter(d=>d.side&&d.unlock===unlock).map(d=>({...d,x:d.z,width:d.width+.15}))})),
    ]);
    this.setQuality(quality);
  }

  _indirectLight() {
    this.probeMap=lightBunker(this);
  }

  illuminate(light,white,infrared) {
    setIlluminator(light,this.air,white,infrared);
  }

  prepareView(camera,actors) {
    const shadow=this.moon.shadow;
    const moving=this.moon.castShadow && movingMoonCasters(this.moonVolume,actors);
    shadow.autoUpdate=!!(this.moon.castShadow && (moving||this.moonWasOccupied));
    this.moonWasOccupied=moving;
    this.visibility.update(camera,shadow.autoUpdate?this.moonVolume:null);
    this.contacts?.update(camera,actors.actors,this.quality==='low');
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
    this.mergedBatches??=[];
    // Transform and concatenate opaque static geometry once. Keep material
    // identity (including gore visibility), UVs, normals, and shadow behavior.
    const groups = new Map();
    let eligible = 0;
    for (const mesh of [...this.root.children]) {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || Array.isArray(mesh.material)) continue;
      if (mesh.material.transparent || mesh.material.isShaderMaterial || mesh.userData.dynamic) continue;
      if (mesh.geometry.morphAttributes.position || mesh.geometry.attributes.skinIndex) continue;
      const key = `${mesh.material.uuid}/${mesh.castShadow}/${mesh.receiveShadow}/${mesh.renderOrder}/${this.locationLabel(mesh.position.z,null,mesh.position.x)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(mesh);
      eligible++;
    }
    let removed = 0, added = 0;
    const vertex=new THREE.Vector3(),normalMatrix=new THREE.Matrix3();
    for (const meshes of groups.values()) {
      if (meshes.length < 2) continue;
      // Transform directly into the final buffers. A chain link, for
      // instance, may use the same source geometry in dozens of places.
      let vertexCount=0,indexCount=0;
      for(const {geometry} of meshes){
        vertexCount+=geometry.attributes.position.count;
        indexCount+=geometry.index?.count??geometry.attributes.position.count;
      }
      const indices = new (vertexCount > 65535 ? Uint32Array : Uint16Array)(indexCount);
      // Preserve a single material submission, but pack nearby fixtures
      // together so occluded ends of large index buffers can be omitted.
      const spans=[];
      const tile=mesh=>Math.floor(mesh.position.x/3)*128+Math.floor(mesh.position.z/4);
      const tiled=meshes.length>3&&indexCount>=1500;
      if(tiled)meshes.sort((a,b)=>tile(a)-tile(b));
      const positions = new Float32Array(vertexCount * 3);
      const normals = new Float32Array(vertexCount * 3);
      const uvs = new Float32Array(vertexCount * 2);
      const colors = meshes[0].material.vertexColors ? new Float32Array(vertexCount*3).fill(1) : null;
      let offset = 0, indexOffset = 0;
      for (const mesh of meshes) {
        let span;
        if(tiled){
          const id=tile(mesh);
          span=spans.at(-1);
          if(span?.id!==id){
            span={id,start:indexOffset,end:0,bounds:new THREE.Box3()};
            spans.push(span);
          }
        }
        mesh.updateMatrix();
        const geometry=mesh.geometry;
        if (!geometry.attributes.normal) geometry.computeVertexNormals();
        normalMatrix.getNormalMatrix(mesh.matrix);
        const position = geometry.attributes.position;
        const normal = geometry.attributes.normal;
        const uv = geometry.attributes.uv;
        for (let i = 0; i < position.count; i++) {
          const target = offset + i;
          vertex.fromBufferAttribute(position,i).applyMatrix4(mesh.matrix).toArray(positions,target*3);
          if(span)span.bounds.expandByPoint(vertex);
          vertex.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix).toArray(normals,target*3);
          if (uv) { uvs[target * 2] = uv.getX(i); uvs[target * 2 + 1] = uv.getY(i); }
          if(colors&&geometry.attributes.color)
            vertex.fromBufferAttribute(geometry.attributes.color,i).toArray(colors,target*3);
        }
        if (geometry.index) {
          for (const index of geometry.index.array) indices[indexOffset++] = offset + index;
        } else {
          for (let i = 0; i < position.count; i++) indices[indexOffset++] = offset + i;
        }
        if(span)span.end=indexOffset;
        offset += position.count;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      if(colors)geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const first = meshes[0];
      const combined = new THREE.Mesh(geometry, first.material);
      if(spans.length>1)combined.userData.spans=spans;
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
      this.mergedBatches.push(combined);
      removed += meshes.length; added++;
    }
    this.staticMergeStats = { eligible, removed, added, drawCallsSaved: removed - added };
  }

  _materials() {
    const loader = new THREE.TextureLoader();
    const concrete = surfaceTexture(loader, new URL('../assets/bunker-materials/concrete.webp', import.meta.url));
    const brick = surfaceTexture(loader, new URL('../assets/bunker-materials/clinker.webp', import.meta.url));
    const pointing = surfaceTexture(loader, new URL('../assets/bunker-materials/pointing.webp', import.meta.url));
    pointing.colorSpace = THREE.NoColorSpace;
    const burlap = surfaceTexture(loader, new URL('../assets/bunker-materials/sacking.webp', import.meta.url));
    const steel = surfaceTexture(loader, new URL('../assets/bunker-materials/metal.webp', import.meta.url));
    const standard = (options) => new THREE.MeshStandardMaterial(options);
    this.mat = {
      masonry: standard({ map: brick, bumpMap: pointing, bumpScale: .018, roughness: .93 }),
      hessian: standard({ map: burlap, bumpMap: burlap, bumpScale: .004, roughness: 1, vertexColors:true }),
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

  _box(x, y, z, sx, sy, sz, material = this.mat.concrete, tint = 1, rotation = 0, buriedFace = null, essential = false) {
    if (!this.batches.has(material)) this.batches.set(material, []);
    const microDetail = Boolean(this.environmentDetailPass && !essential && isMicroDetail(sx,sy,sz));
    this.batches.get(material).push({ x, y, z, sx, sy, sz, tint, rotation, buriedFace, microDetail });
  }

  _coverBox(x, y, z, sx, sy, sz, material, tint = 1, rotation = 0) {
    this._box(x, y, z, sx, sy, sz, material, tint, rotation, null, true);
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

  _flushBatches(decalReceivers = null, pavementReceivers = null) {
    this.instances ||= [];
    this.buriedFaceBatches ||= [];
    this.detailBatches ||= [];
    for (const [material, cells] of this.batches) {
      // Only the actual paving finish can receive floor weathering. Avoid
      // matching a thin metal cover or decorative surface by thickness alone.
      if (pavementReceivers && material === this.receiving?.pavement)
        for (const cell of cells) if (!cell.rotation) pavementReceivers.push(cell);
      // Sub-pixel fasteners and paint strokes would generate many redundant
      // decal triangles and could disappear at the low preset.
      if (decalReceivers && material.isMeshStandardMaterial && material !== this.mat.blood && material !== this.mat.goreBone)
        for (const cell of cells) if (!cell.microDetail && !cell.rotation && cell.y-cell.sy/2 < 5) decalReceivers.push(cell);
      const sectors = new Map();
      for (const cell of cells) {
        const sector = this.locationLabel(cell.z,null,cell.x) + '/' + (cell.buriedFace ?? '');
        if (!sectors.has(sector)) sectors.set(sector, []);
        sectors.get(sector).push(cell);
      }
      for (const sectorCells of sectors.values()) {
        const {cells:batch,essential}=detailBatchOrder(sectorCells);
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
        // Compute both bounds during the upload. These are unit boxes
        // scaled and turned around Y. Read back the packed float values
        // so the bounds also include rounding of the instance positions.
        const bounds=mesh.boundingBox=new THREE.Box3();
        const {min,max}=bounds,values=mesh.instanceMatrix.array;
        batch.forEach((c, i) => {
          dummy.position.set(c.x, c.y, c.z);
          dummy.scale.set(c.sx, c.sy, c.sz);
          dummy.rotation.set(0, c.rotation, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          const k=i*16,x=values[k+12],y=values[k+13],z=values[k+14];
          const dx=(Math.abs(values[k])+Math.abs(values[k+8]))*.5;
          const dy=Math.abs(values[k+5])*.5;
          const dz=(Math.abs(values[k+2])+Math.abs(values[k+10]))*.5;
          min.set(Math.min(min.x,x-dx),Math.min(min.y,y-dy),Math.min(min.z,z-dz));
          max.set(Math.max(max.x,x+dx),Math.max(max.y,y+dy),Math.max(max.z,z+dz));
          color.setRGB(c.tint, c.tint, c.tint);
          mesh.setColorAt(i, color);
        });
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
        if(essential<batch.length)this.detailBatches.push({mesh,essential,full:batch.length});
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
    // Project the courses continuously across reveals. Only the actual
    // openings split the draw geometry; pointing comes from the relief map.
    for (const side of [-1,1]) {
      const lo=exit.z-exit.half,hi=exit.z+exit.half;
      if(side<0)this._box(side*18.3,4.5,0,.8,9,44.8,m.grime);
      else {
        for(const [p,q] of [[-22.4,lo],[hi,22.4]])this._box(18.3,4.5,(p+q)/2,.8,9,q-p,m.grime);
        this._box(18.3,6.2,exit.z,.8,5.6,hi-lo,m.grime);
      }
      const wall=(a,b,low,high)=>this._box(side*17.96,(low+high)/2,(a+b)/2,.52,high-low,b-a,
        m.masonry,.88,0,side>0?WALL_BACK_FACE.east:WALL_BACK_FACE.west);
      if(side>0){
        for(const [p,q] of [[-22.4,lo],[hi,-10.05]])wall(p,q,0,3.72);
        wall(lo,hi,3.4,3.72);wall(-10.05,22.4,0,1.4);
      }else wall(-22.4,22.4,0,1.4);
      wall(-22.4,22.4,3.72,9);
      if(side<0)wall(-22.4,-10.05,1.4,3.72);
      for(const [a,b] of [[-6.45,5.2],[8.8,22.4]])wall(a,b,1.4,3.72);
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
    this._box(0,4.5,22.15,37,9,.6,m.grime);
    this._box(0,4.5,21.96,37,9,.52,m.masonry,.88,0,WALL_BACK_FACE.south);
    for(const {left,right,bottom} of northWallSpans()){
      this._box((left+right)/2,(9+bottom)/2,-22.15,right-left,9-bottom,.6,m.grime);
      this._box((left+right)/2,(9+bottom)/2,-21.96,right-left,9-bottom,.52,
        m.masonry,.88,0,WALL_BACK_FACE.north);
    }
    this.pierFaces=[];
    for (const x of [-10.5,10.5]) for (const z of [-12,7]) {
      damagedPier(this,x,z);
      this._boxSurface(x,4.25,z,1.05,8.5,1.05);
      this._boxSurface(x,.25,z,1.65,.5,1.65);
      this._boxSurface(x,8.45,z,1.7,.45,1.7);
      this._solid(x,z,1.65,1.65,9,0,true);
      // Keep the aftermath transfers on the unbroken faces of the casting.
      this.pierFaces.push({x,y:4.25,z,sx:1.05,sy:8.5,sz:1.05,rotation:0});
    }
    for (const z of [-18, -4, 10, 20]) {
      this._coverBox(0, 8.4, z, 36, 0.65, 0.55, m.steel, 0.6);
      this._coverBox(0, 8.0, z, 36, 0.10, 0.95, m.rust, 0.75);
    }
    // The skylight sits on fractured slabs rather than a grid of loose blocks.
    for(const side of [-1,1]){
      this._coverBox(side*12.45,9.02,0,11.1,.56,44,m.concrete,.68);
      roofBreak(this,side*6.9,-2,20,-side*Math.PI/2);
    }
    this._coverBox(0,9.02,-17,13.8,.56,10,m.concrete,.67);
    this._coverBox(0,9.02,15,13.8,.56,14,m.concrete,.67);
    roofBreak(this,0,-12,13.8,0);
    roofBreak(this,0,8,13.8,Math.PI);
    this._sign('SENDEHALLE', 'SEKTOR 04  /  GLEIS 1', 0, 5.38, -21.55, 5.4, .95, 0, { style: 'wayfinding', mount: { standoff: .11 } });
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
    for (let y = 3; y < 5.4; y += 0.36) this._box(7, y, -15.39, 4.7, 0.12, 0.18, m.steel, 0.75);
    for (let i = 0; i < 46; i++) {
      const x=4.45+r()*5.1, y=r()*5.5+.25, width=.1+r()*.33, height=.1+r()*.35, tint=.4+r()*.7;
      if(y>2.66||x<4.68||x>9.32)this._box(x,y,-15.34,width,height,.07,m.rust,tint);
    }
    this._pipe([7, 5.6, -17], [7, 10.9, -17], 0.72, m.rust);
    for (const y of [5.8, 7.6, 9.1, 10.5]) this._mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.17, 12), m.darkSteel, 7, y, -17);
    this._sign('VERBRENNUNG', 'KAMMER III  /  NICHT ÖFFNEN', 7, 4.2, -15.2, 3.4, 0.85, 0, { style: 'warning', mount: { standoff: .25 } });
    this.kilnTime=kiln(this);
    // Preserve placement of props originally seeded after the 36 flame meshes.
    for(let i=0;i<36*4;i++)r();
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
    for (const [x, z, h] of [[-23, -17, 16], [-22, 8, 13], [58, -19, 18], [34, 25, 14]]) {
      this._box(x, h / 2, z, 2.5, h, 3.0, m.grime, 0.5);
      this._box(x, h - 0.5, z, 3.1, 0.6, 3.7, m.concrete, 0.4);
    }
  }

  _crate(x, z, sx = 1.5, sy = 1.35, sz = 1.4, y = 0) {
    packingCase(this,x,y,z,sx,sy,sz);
    // Include raised stacks and their top rails in bullet collision, not just the base crate.
    this._solid(x, z, sx + 0.1, sz + 0.14, sy + 0.075, y);
  }

  _barrel(x, z, red = false) {
    oilDrum(this,x,z,red);
    this._solid(x, z, 0.82, 0.82, 1.22, 0, true);
    // Keep the rolled ribs and filling cap at their individual heights.
    this._cylinderSurface(x, z, 0.39, 0, 1.22);
    for (const y of [0.08, 0.35, 0.92, 1.17]) this._cylinderSurface(x, z, 0.41, y-0.025, y+0.025);
    this._cylinderSurface(x + 0.2, z, 0.06, 1.23, 1.27);
  }

  _props() {
    const m = this.mat;
    for (const [x, z] of [[-13.6, 11], [-13.5, 12.7], [13.5, 11.5], [14.4, -10], [-12.7, -3.9], [11.9, 19]]) this._crate(x, z);
    this._crate(-13.6, 11, 1.25, 0.95, 1.2, 1.35);
    this._crate(13.5, 11.5, 1.15, 0.8, 1.0, 1.35);
    for (const [x, z, red] of [[15.8, -9.45, true], [16.1, -10.6, true], [15.8, 12.3, false], [-16, -12.7, false], [-15.1, -12.7, true], [15.7, 19.7, true]]) this._barrel(x, z, red);
    for (const side of [-1, 1]) {
      revetment(this,side);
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
    this._sign('KEIN SIGNAL', 'EMPFÄNGER  1945 / 6', -15.88, 2.25, -1.6, 1.1, 0.55, Math.PI / 2, { style: 'equipment', mount: { standoff: .12 } });
    this.graffitiSign=this._sign('THE DEAD', 'DO NOT SLEEP.', 17.675, 4.9, 11.6, 3.3, 1.5, -Math.PI / 2, { style: 'graffiti' });
    this._sign('AUSGANG', '←  NOTAUSGANG', -17.53, 4.8, 13.6, 2.5, 0.8, Math.PI / 2, { style: 'wayfinding', mount: { standoff: .18 } });
    this._sign('ACHTUNG', 'HOCHSPANNUNG  /  LEBENSGEFAHR', -17.5, 4.1, -17, 2.8, 1.2, Math.PI / 2, { style: 'warning', mount: { standoff: .22 } });
  }

  _sign(title, subtitle, x, y, z, width, height, angle = 0, options) {
    return buildProceduralSign(this, title, subtitle, x, y, z, width, height, angle, options);
  }

  _stationMarker(station, x, y, z, angle = 0) {
    // Permanent equipment name above the live action, not a stale price plaque.
    const title = station.type === 'power' ? 'GENERATOR' : station.type === 'upgrade' ? 'WEAPON OVERCLOCK' : station.label;
    const mesh = this._sign(title, '', x, y, z, 2.55, 0.75, angle, {
      style: 'station', dynamic: true, mount: STATION_SIGN_MOUNTS[station.id],
    });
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

  locationLabel(z, recording, x=0) {
    const sector=sectorAt(x,z);
    if(sector>=4)return 'KALTVAR / '+sectors[sector].toUpperCase();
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
    if(x>18&&z>-22)return 'water';
    if(x>18&&z<-22&&z>-63&&(Math.abs(x-31)<1.32||Math.abs(x-42)<1.32))return 'rail';
    if (z >= -21.5 && z <= 17.5 && Math.abs(Math.abs(x) - 2.4) <= .28) return 'rail';
    for (const p of this.puddles) {
      if (((x-p.x)/p.width)**2 + ((z-p.z)/p.length)**2 <= 1) return 'water';
    }
    return 'stone';
  }

  _decal(x, z, radius, material, stretch = 1, random = this.random) {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 16; i++) {
      const angle = i / 16 * Math.PI * 2;
      const rad = radius * (0.7 + random() * 0.3);
      const px = Math.cos(angle) * rad, py = Math.sin(angle) * rad * stretch;
      if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
    }
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape);
    if (material.alphaMap) {
      const uv=geometry.attributes.uv, pos=geometry.attributes.position;
      for(let i=0;i<uv.count;i++) uv.setXY(i,.5+pos.getX(i)/(2*radius),.5+pos.getY(i)/(2*radius*stretch));
    }
    const mesh = this._mesh(geometry, material, x, 0.052 + random() * 0.003, z);
    mesh.rotation.x = -Math.PI / 2; mesh.castShadow = false;
  }

  _debris() {
    const r = this.random, m = this.mat;
    const tracks = this.collision.shotObstacles.filter(o => o.minY < .17 && o.maxY <= .17);
    const chips=rubble(this,seeded(908));
    const groundFragment = (x, z, sx, sy, sz, material, tint, rotation) => {
      const reach = Math.hypot(sx, sz) / 2;
      if (this.collision.obstacles.some(o => o.minY < .3 && x+reach > o.minX && x-reach < o.maxX &&
          z+reach > o.minZ && z-reach < o.maxZ)) return;
      // Bare tile tops vary from .035 to .044. Use their midpoint unless a track supports the fragment.
      let support = .0395;
      for (const o of tracks) {
        if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) support = Math.max(support,o.maxY);
      }
      if(material===m.blood||material===m.goreBone)
        this._box(x,support+sy/2,z,sx,sy,sz,material,tint,rotation);
      else chips.add(x,support,z,sx,sy,sz,material,tint,rotation);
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
    chips.finish();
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
    // The wet route follows the fall from the burst coupling to the drain.
    // Use the same footprints for reflections and the footstep mixer.
    const spill=seeded(418);
    for(const [x,z,radius,stretch] of [[6.31,-50.71,2,1.23],[4.88,-51.1,1.64,.57],
      [5.68,-48.51,.84,1.31],[-10.38,-57.59,1.93,.79],[5.71,-34.1,1.89,.74],
      [-9.39,-30.4,1.71,.74]]){
      this._decal(x,z,radius,water,stretch,spill);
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
    scene.fog = new THREE.FogExp2(0x080d10, 0.039);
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
    this.moon.shadow.autoUpdate=false;
    this.moon.layers.enable(2);
    // Enclose the full cone and the off-axis reach of a falling body.
    const radius=this.moon.distance*Math.tan(this.moon.angle)+3;
    this.moonVolume=new THREE.Box3().setFromPoints([this.moon.position,this.moon.target.position]).expandByScalar(radius);
    scene.add(this.moon, this.moon.target);
    const inspectionLamp = new THREE.SpotLight(0xffca97, 11, 4.6, .82, .76, 2);
    inspectionLamp.position.set(-16.68,3.94,8.70);
    inspectionLamp.target.position.set(-17.44,1.95,6.84);
    scene.add(inspectionLamp,inspectionLamp.target);
    this.fixedSpots=[];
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
      const bulb = this._mesh(new THREE.SphereGeometry(.13,14,8), i === 2 || i === 4 ? this.mat.green : this.mat.lamp, x, y+.016, z);
      bulb.castShadow = false;
      this._mesh(new THREE.BoxGeometry(0.28, 0.32, 0.28), this.mat.steel, x, 8.87, z);
      this._pipe([x, y + 0.25, z], [x, 8.91, z], 0.018, this.mat.grime);
    });
  }

  _shaft(top, bottom, radius, tint, opacity) {
    const a = new THREE.Vector3(...top), b = new THREE.Vector3(...bottom);
    const direction = a.clone().sub(b);
    const material=shaftMaterial(this.air,tint,opacity);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.15, radius, direction.length(), 32, 1, true), material);
    mesh.position.copy(a.add(b).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
    mesh.renderOrder = 2;
    this.root.add(mesh);
    this.shafts.push(mesh);
  }

  _atmosphere() {
    const r = this.random;
    this.air=createAir();
    serviceWindows(this);
    returnLeak(this);
    this.contacts=groundShadows(WELLS);
    this.root.add(this.contacts.mesh);
    this.shafts = [];
    this._shaft([-5.5, 9.5, -7], [-1.8, 0.1, -10.6], 2.9, 0xa3d4e2, 0.023);
    this._shaft([-1.0, 9.5, 1.8], [2.5, 0.1, -1.7], 2.2, 0xb7e5e9, 0.018);
    this._shaft([4.6, 9.5, -5], [8.1, 0.1, -8.5], 1.4, 0x85aec7, 0.021);
    this._shaft([7, 3.0, -15], [7, 0.1, -11], 3.1, 0xff8333, 0.026);
    this._shaft([-3.2,10.3,8.4],[-.8,.1,1.2],3.18,0x98bccb,.024);
    this._shaft([-5.55,4.29,6.93],[-6,.18,3.45],2.15,0xf4ba76,.014);
    this._shaft([4.15,7.91,4.48],[3.08,.14,1.81],1.76,0x9dc3d3,.013);
    this._shaft([7.52,3.88,6.24],[7.45,.5,4.65],1.72,0xffc48a,.013);
    this._shaft([.15,5.95,-39.55],[-1.55,.15,-32.48],2.58,0x9acae1,.019);
    this._shaft([-3.42,5.79,-62.55],[-1.8,.25,-55.6],3.28,0x9dc6da,.022);
    this._shaft([-4.9,7.4,-79.1],[1.3,2.6,-85],2.24,0xeab98c,.017);
    this._shaft([-8.2,6.86,-77.3],[-6.64,.2,-77.85],1.91,0x8fbed5,.017);
    this._shaft([8.2,6.86,-83.35],[6.52,.12,-84.74],2.14,0xf2bd83,.015);
    const positions=new Float32Array(490*3),speeds=new Float32Array(490);
    for(let i=0;i<speeds.length;i++){
      positions[i*3]=(r()-.5)*14;
      positions[i*3+1]=r()*6;
      positions[i*3+2]=(r()-.5)*14;
      speeds[i]=.025+r()*.09;
    }
    // Leave subsequent authored ember and star fields on their original seed.
    for(let i=speeds.length;i<1100;i++){r();r();r();r();}
    this.dust=airborneDust(this.air,positions,speeds);
    this.root.add(this.dust);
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
    emberGeometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(7,3.8,-14.9),5);
    this.root.add(this.embers);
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
    gradient.addColorStop(0.12, 'rgba(255,255,255,0.20)');
    gradient.addColorStop(0.34, 'rgba(255,255,255,0.045)');
    gradient.addColorStop(0.65, 'rgba(255,255,255,0.009)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    const glowMap = new THREE.CanvasTexture(glowCanvas);
    this.embers.material.map = glowMap;
    for (const p of this.practicals) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: p.light.color, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      sprite.position.copy(p.light.position); sprite.scale.set(1.7, 1.7, 1.7);
      this.root.add(sprite); p.glow = sprite;
    }
  }

  update(dt, time, power = false, reducedMotion = false, viewZ = 0, vaultState = null, viewX = 0, route = null) {
    dt = Math.max(0, Math.min(Number(dt) || 0, 0.1));
    time = Number(time) || 0;
    updateWaterworksLights(this,viewZ,viewX);
    updateDistrict(this,dt,viewX,viewZ,route,reducedMotion);
    for(const update of this.passageUpdates||[])update(route,reducedMotion,viewX,viewZ);
    this.vaultGroup.visible=viewZ < -38&&viewX<48;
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
    if (this.waterworks && !reducedMotion) {
      this.waterworks.water.normalMap.offset.x += dt * (power ? .022 : .006);
      this.waterworks.flow.value+=dt*(power?1:.29);
    }
    if (this.pumpWheel && power && !reducedMotion) this.pumpWheel.rotation.z += dt * 1.45;
    const flicker = reducedMotion ? 1 : 0.94 + Math.sin(time * 13.4) * 0.045 + Math.sin(time * 7.9) * 0.035;
    this.fireLight.intensity = 22 * flicker;
    for (const p of this.practicals) {
      const powered = p.powered ? (power ? 1 : 0.38) : (power ? 1 : .67);
      const pulse = reducedMotion ? 1 : 0.96 + Math.sin(time * 3.5 + p.phase) * 0.035;
      p.light.intensity = p.intensity * powered * pulse;
      if(this.fixedField?.enabled.value){
        const {flux}=this.fixedField,k=p.fluxIndex,c=p.light.color;
        flux[k]=c.r*p.light.intensity;flux[k+1]=c.g*p.light.intensity;flux[k+2]=c.b*p.light.intensity;
      }
      if (p.glow) p.glow.material.opacity = 0.45 * Math.min(powered, 1.3);
    }
    if(!reducedMotion)this.air.time.value+=dt;
    if(dt===0||reducedMotion||viewZ < -48)return;
    this.kilnTime.value+=dt;
    for (let i = 0; i < this.emberCount; i++) {
      const j = i * 3, phase = this.emberSeeds[i * 2], speed = this.emberSeeds[i * 2 + 1];
      this.emberPositions[j] += Math.sin(time * 1.7 + phase) * dt * 0.18;
      this.emberPositions[j + 1] += speed * dt;
      this.emberPositions[j + 2] += dt * 0.1;
      if (this.emberPositions[j + 1] > 6.7) {
        this.emberPositions[j] = 5.3 + ((i * 0.137) % 3.6);
        this.emberPositions[j + 1] = 1;
        this.emberPositions[j + 2] = -15.03;
      }
    }
    const attribute = this.embers.geometry.attributes.position;
    attribute.clearUpdateRanges(); attribute.addUpdateRange(0, this.emberCount * 3); attribute.needsUpdate = true;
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
    if(this.fixedField?.enabled.value)return [this.fireLight,this.moon];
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

  _setDetailQuality(low) {
    for(const {mesh,essential,full} of this.detailBatches || []){
      mesh.count=low?essential:full;
      // These batches retain the full-quality bounds and GPU buffers.
      // The empty, detail-only batches don't need a draw at all.
      mesh.visible=mesh.count>0;
    }
  }

  setQuality(quality = 'high') {
    this.quality = quality;
    this.vaultParticles?.quality(quality);
    const low = quality === 'low', medium = quality === 'medium';
    this._setDetailQuality(low);
    for (const { geometry, hiddenIndexCount } of this.buriedFaceBatches) {
      geometry.setDrawRange(0, geometry.index.count - hiddenIndexCount);
    }
    this.dustCount = low ? 120 : medium ? 290 : 490;
    this.emberCount = low ? 45 : medium ? 85 : 140;
    if (this.dust) this.dust.geometry.setDrawRange(0, this.dustCount);
    if (this.embers) this.embers.geometry.setDrawRange(0, this.emberCount);
    // The furnace retains its cubemap. Native fixture maps are a fallback
    // for an unavailable sheet. Never allocate them on the baked path.
    const baked=this.fixedField?.enabled.value;
    for (const light of baked?[this.fireLight]:[this.fireLight, ...(this.practicals || []).map(p => p.light)]) {
      if (!light) continue;
      light.layers.enable(2);
      light.shadow.mapSize.set(256, 256);
      light.shadow.camera.near = 0.12;
      light.shadow.bias = -0.001;
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = !low && !light.shadow.map;
    }
    this.setShaderVariants(low);
    if(this.moon){
      this.moon.shadow.autoUpdate=false;
      this.moon.shadow.needsUpdate=!low&&(!this.moon.shadow.map||!!this.moonWasOccupied);
      this.moonWasOccupied=false;
    }
    if (this.receivingSkylight&&!baked) {
      this.receivingSkylight.shadow.needsUpdate = !low && !this.receivingSkylight.shadow.map;
    }
    if (low) this.releaseShadowMaps();
    if (this.shafts) this.shafts.forEach((s, i) => { s.visible = !low || i === 0; });
  }
}
