import * as THREE from '../vendor/three.module.js';
import { createInfectedActor, poseInfectedActor, finishInfectedPose, syncInfectedSurface, syncInfectedHeadScale, loadInfectedSurfaces, infectedFloorOffset } from './infected-mesh.js';
import { getWeaponProfile, sampleReloadPose, sampleShotPose, ShotMotion } from './weapon-motion.js';
import { MeleeMotion } from './melee-motion.js';
import { buildMeleeView, poseMeleeView, disposeMeleeView } from './melee-view.js';
import { sprayFrame, sampleSpray, integrateDroplet, depositShape } from './impact-spray.js';
import { VoxelFragments } from './voxel-fragments.js';
import { deathFallProgress, deathOrientation } from './impact-physics.js';
import { constrainCorpse } from './corpse-constraints.js';
import { MAX_BLAST_FLASHES, selectBlastFlash, createBlastLayers, blastPuffAppearance } from './blast-effects.js';
import { plankFragments } from './plank-fragments.js';
import { surfaceProfile, surfaceScatter } from './surface-response.js';
import { SurfaceMarks } from './surface-marks.js';

// Original procedural voxel art and bounded effects; no model or texture downloads.
const CUBE = new THREE.BoxGeometry(1, 1, 1);
const TEMP = new THREE.Object3D();
const FORWARD = new THREE.Vector3(0, 0, 1);
const SMOKE_FRUSTUM = new THREE.Frustum();
const SMOKE_PROJECTION = new THREE.Matrix4();
const SMOKE_BOUNDS = new THREE.Sphere();
const SMOKE_VIEW_CENTER = new THREE.Vector3();
const PARTICLE_VELOCITY = new THREE.Vector3();
const PARTICLE_DELTA = new THREE.Vector3();
const BLOOD_DIRECTION = new THREE.Vector3();
const SPRAY_ORIGIN = new THREE.Vector3();
const TRAIL_POINT = new THREE.Vector3();
const GROUND_DELTA = new THREE.Vector3(0,-1.2,0);
const STAIN_TANGENT = new THREE.Vector3();
const STAIN_UP = new THREE.Vector3();
const STAIN_BASIS = new THREE.Matrix4();
const STAIN_COLOR = new THREE.Color();
const FRESH_STAIN = new THREE.Color(0x651516);
const DRY_STAIN = new THREE.Color(0x270b0b);
const STAIN_NORMAL = new THREE.Vector3();
const STAIN_CONTACT = new THREE.Vector3();
const SPARK_COLOR = new THREE.Color();
const BLOOD_COLORS = [0x5e0f10, 0x8b2020, 0x381014, 0x70231c];
const DEBRIS_COLORS = [0x6e6a57, 0x3d4138, 0x8c7b5a];
const BLOOD_PARTICLE = { blood:true, gravity:9 };
const MAX_STAINS = 128;
const SPARK_PARTICLE = { spark:true, gravity:5, stretch:3 };
const DEBRIS_PARTICLE = { gravity:11 };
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
  for (const [name, size] of [['center',3], ['aSize',1], ['aAlpha',1], ['aTint',3]]) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity*size),size).setUsage(THREE.DynamicDrawUsage));
  }
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`
      attribute vec3 center;
      attribute float aSize, aAlpha;
      attribute vec3 aTint;
      varying vec3 vTint;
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
        vTint = aTint;
      }`,
    fragmentShader:`
      varying vec3 vTint;
      varying vec2 vCorner;
      varying float vAlpha;
      void main() {
        float r = dot(vCorner,vCorner);
        if (r > 1.) discard;
        gl_FragColor = vec4(vTint,pow(1.-r,2.)*vAlpha);
      }`,
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.frustumCulled = false;
  return mesh;
}

function smokeIntersectsView(puff, camera) {
  const center = SMOKE_VIEW_CENTER.set(puff.x, puff.y, puff.z).applyMatrix4(camera.matrixWorldInverse);
  const depth = -center.z;
  const projection = camera.projectionMatrix.elements;
  // Match the shader's camera-facing quad and its maximum screen diameter.
  // Leave a small margin for the uploaded float32 attributes and shader math.
  const margin = 1e-5 * Math.max(1, depth, puff.size, Math.abs(puff.x), Math.abs(puff.y), Math.abs(puff.z));
  if (depth + margin < camera.near || depth - margin > camera.far) return false;
  const radius = .5 * Math.min(puff.size, Math.max(0, depth) / projection[5]);
  return Math.abs(projection[0] * center.x - projection[8] * depth) <= depth + projection[0] * radius + margin
    && Math.abs(projection[5] * center.y - projection[9] * depth) <= depth + projection[5] * radius + margin;
}

const MAX_DEBRIS = 340, MAX_SPARKS = 110, MAX_SMOKE = 60;

function uploadPrefix(attribute, count) {
  if (!count) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

function showInstances(mesh, count) {
  mesh.count = count;
  mesh.visible = count > 0;
}

export class ActorSystem {
  constructor(scene, { quality = 'high', gore = true, simulation = null, onContact = null } = {}) {
    this.simulation = simulation;this.onContact=onContact;
    this.infectedSurfaces = loadInfectedSurfaces();
    this.scene = scene; this.gore = gore; this.quality = quality; this.reducedMotion = false; this.actors = new Map(); this.retired = new Set();
    this.materials = { eyes: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }) };
    this.particles = []; this.sparks = []; this.smoke = []; this.puddles = []; this.tracers = []; this.shockwaves = []; this.grenades = new Map(); this.pickups = new Map(); this.time = 0;
    this.particlePool = [];
    this.fragments=new VoxelFragments(scene,simulation,quality);
    this.surfaceMarks=new SurfaceMarks(scene,simulation,quality);
    this.debrisMaterial = new THREE.MeshStandardMaterial({ roughness: .54, metalness: .06 });
    this.sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.debrisMesh = new THREE.InstancedMesh(CUBE, this.debrisMaterial, MAX_DEBRIS); this.sparkMesh = new THREE.InstancedMesh(CUBE, this.sparkMaterial, MAX_SPARKS);
    for (const mesh of [this.debrisMesh, this.sparkMesh]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3)
        .setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      showInstances(mesh, 0);
      scene.add(mesh);
    }
    this.smokeMesh = makeSmoke(MAX_SMOKE); this.smokeMesh.visible = false; scene.add(this.smokeMesh);
    this.setQuality(quality);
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
    this.puddleMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .34, metalness: .06, transparent: true, opacity: .91, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    this.puddleMesh = new THREE.InstancedMesh(this.puddleGeometry, this.puddleMaterial, MAX_STAINS); this.puddleMesh.frustumCulled = false;
    this.puddleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puddleMesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(MAX_STAINS*3).fill(1),3).setUsage(THREE.DynamicDrawUsage);
    showInstances(this.puddleMesh,0);scene.add(this.puddleMesh);
    this.tracerMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.7, .7), transparent: true, opacity: .65, toneMapped: false, depthWrite: false });
    this.tracerMesh = new THREE.InstancedMesh(CUBE, this.tracerMaterial, 16); this.tracerMesh.frustumCulled = false; showInstances(this.tracerMesh, 0); scene.add(this.tracerMesh);
    this.shockGeometry = new THREE.RingGeometry(.76, 1, 36); this.explosionLight = new THREE.PointLight(0xff9c38, 0, 13, 2); this.flashLife = 0; this.blastFlashes=[]; scene.add(this.explosionLight);
    this.grenadeGeometry = new THREE.IcosahedronGeometry(.105, 0); this.grenadeMaterial = new THREE.MeshStandardMaterial({ color: 0x455142, roughness: .7, metalness: .5 });
    // Shape and color distinguish reward types, including without color perception.
    this.pickupGeometry = new THREE.BoxGeometry(.32, .21, .24);
    this.pickupCoinGeometry = new THREE.CylinderGeometry(.17, .17, .075, 12);
    this.pickupMaterials = {};
    this.pickupHaloMaterials = {};
    for (const [type, color] of Object.entries({ ammo: 0xc7bc78, health: 0x71d8b0, points: 0xe6a754 })) {
      this.pickupMaterials[type] = new THREE.MeshStandardMaterial({ color, roughness: .65, metalness: .25, emissive: color, emissiveIntensity: .25 });
      this.pickupHaloMaterials[type] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    }
  }
  setQuality(quality) {
    this.quality = quality;
    this.fragments.setQuality(quality);
    this.surfaceMarks.setQuality(quality);
    this.maxParticles = quality === 'low' ? 180 : MAX_DEBRIS;
    this.maxSparks = quality === 'low' ? 55 : MAX_SPARKS;
    this.maxSmoke = quality === 'low' ? 24 : MAX_SMOKE;
    this.maxMist = quality === 'low' ? 5 : 16;
    this.maxStains = quality === 'low' ? 52 : MAX_STAINS;
    let mist=0;
    for(let i=this.smoke.length-1;i>=0;i--)if(this.smoke[i].mist && ++mist>this.maxMist)this.smoke.splice(i,1);
    while(this.puddles.length>this.maxStains){
      const small=this.puddles.findIndex(p=>!p.pool);this.puddles.splice(small<0?0:small,1);this.puddlesDirty=true;
    }
    for (const [list, limit] of [[this.particles, this.maxParticles], [this.sparks, this.maxSparks], [this.smoke, this.maxSmoke]]) {
      if (list.length <= limit) continue;
      const removed = list.splice(0, list.length - limit);
      if (list !== this.smoke) this.particlePool.push(...removed);
    }
  }
  warmup(player) {
    const enemy = { id: -1, type: 'shambler', x: player.x, z: player.z, yaw: player.yaw, health: 100 };
    enemy.x -= Math.sin(player.yaw) * 3;
    enemy.z -= Math.cos(player.yaw) * 3;
    this.warmActor ??= createInfectedActor(enemy, this.materials.eyes, this.infectedSurfaces, this.gore);
    this._animate(this.warmActor, enemy, 0, player, this.time);
    this.scene.add(this.warmActor.group);
    return () => this.scene.remove(this.warmActor.group);
  }
  combatEffectPrograms() {
    const effects = new THREE.Group();
    for (const mesh of [this.debrisMesh, this.sparkMesh, this.puddleMesh, this.tracerMesh,this.fragments.mesh,this.surfaceMarks.mesh]) {
      const standIn = new THREE.InstancedMesh(mesh.geometry, mesh.material, 0);
      standIn.instanceColor = mesh.instanceColor;
      effects.add(standIn);
    }
    effects.add(new THREE.Mesh(this.smokeMesh.geometry, this.smokeMesh.material));
    return effects;
  }
  setReducedMotion(value) {
    this.reducedMotion=!!value;
    if(value){
      this.explosionLight.intensity=0;this.blastFlashes.length=0;this.flashLife=0;
      this.smoke=this.smoke.filter(p=>!p.mist&&p.kind!=='core');
      for(const wave of this.shockwaves){this.scene.remove(wave.mesh);wave.mesh.material.dispose();}
      this.shockwaves.length=0;
    }
  }
  setInfrared(active) {
    this.infrared = active;
    for (const actor of this.actors.values()) actor.mesh.material.color.setScalar(active ? 2.2 : 1);
  }
  setGore(value) {
    if (this.gore === !!value) return;
    this.gore = !!value;
    if (!this.gore) {
      this.fragments.clearBiological();
      this.particles = this.particles.filter(p => {
        if (!p.blood) return true;
        this.particlePool.push(p);
        return false;
      });
      this.puddles.length = 0;showInstances(this.puddleMesh,0);
      this.smoke=this.smoke.filter(p=>!p.mist);
      // Immediately clear the packed mist instances, even on a paused frame.
      this.smokeMesh.geometry.instanceCount=0;this.smokeMesh.visible=false;
    }
    for(const actor of this.actors.values()){
      if(!this.gore){actor.trailRemaining=0;actor.trailContact=null;}
      syncInfectedSurface(actor,null,this.gore);
    }
  }
  _particle(pos, velocity, color, size, life, { spark = false, blood = false, gravity = 7, stretch = 1, stamp = false, drag = 0, alignVelocity = false } = {}) {
    const list = spark ? this.sparks : this.particles, capacity = spark ? this.maxSparks : this.maxParticles;
    const recycled = list.length >= capacity ? list.shift() : this.particlePool.pop();
    const p = recycled ?? { color: new THREE.Color() };
    p.x = pos.x; p.y = pos.y; p.z = pos.z;
    p.vx = velocity.x; p.vy = velocity.y; p.vz = velocity.z;
    p.color.set(color);
    p.size = size; p.life = life;
    p.rx = Math.random() * 6; p.ry = Math.random() * 6; p.spin = (Math.random() - .5) * 12;
    p.gravity = gravity; p.blood = blood; p.stretch = stretch; p.stamp = stamp;
    p.drag=drag;p.alignVelocity=alignVelocity;
    list.push(p);
  }
  _smoke(pos, count, scale = 1) {
    count = Math.min(count, this.maxSmoke);
    for (let i = 0; i < count; i++) { if (this.smoke.length >= this.maxSmoke) {const mist=this.smoke.findIndex(p=>p.mist);this.smoke.splice(mist<0?0:mist,1);} const life = 1.2 + Math.random() * 1.5;
      this.smoke.push({ x: pos.x + (Math.random() - .5) * .4 * scale, y: pos.y, z: pos.z + (Math.random() - .5) * .4 * scale, vx: (Math.random() - .5) * .5 * scale, vy: .22 + Math.random() * .6 * scale, vz: (Math.random() - .5) * .5 * scale, size: (.2 + Math.random() * .5) * scale, life, maxLife: life }); }
  }
  _mist(pos,frame,count,source,force) {
    if(!this.gore||this.reducedMotion)return;
    let occupied=this.smoke.reduce((n,p)=>n+(p.mist?1:0),0);
    count=Math.min(count,this.maxMist);
    for(let i=0;i<count;i++){
      if(occupied>=this.maxMist||this.smoke.length>=this.maxSmoke){
        const oldest=this.smoke.findIndex(p=>p.mist);
        if(oldest<0)return;
        this.smoke.splice(oldest,1);occupied--;
      }
      const drop=sampleSpray(frame,source,i+1,Math.random,false,force), life=.22+Math.random()*.23;
      this.smoke.push({x:pos.x,y:pos.y,z:pos.z,vx:drop.velocity.x*.43,vy:drop.velocity.y*.43,vz:drop.velocity.z*.43,
        size:.085+Math.random()*.13,life,maxLife:life,mist:true});
      occupied++;
    }
  }
  _stain(pos, size, growing = false, normal = null, shape = null, surface = null) {
    if (!this.gore || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return;
    if(this.puddles.length>=this.maxStains){
      // Retain larger pools rather than allowing a spray of tiny dots to erase them immediately.
      const small=this.puddles.findIndex(p=>!p.pool);this.puddles.splice(small<0?0:small,1);
    }
    const stain={x:pos.x,z:pos.z,size,angle:Math.random()*6.28,age:growing?0:2,wetAge:0,pool:growing};
    if(normal && Number.isFinite(pos.y)){
      stain.y=pos.y;stain.normal={x:normal.x||0,y:normal.y||0,z:normal.z||0};
    }
    if(shape){stain.stretch=shape.stretch;stain.tangent=shape.tangent;}
    if(surface?.barrierId!=null)stain.surface=surface;
    this.puddles.push(stain);
    this.puddlesDirty=true;
  }
  _blood(pos,count=18,direction,heavy=false,source,normal,force=1) {
    if(!this.gore)return this._sparks(pos,5,.65);
    const frame=sprayFrame(direction,normal,source);
    SPRAY_ORIGIN.copy(pos);
    if(frame.normal)SPRAY_ORIGIN.addScaledVector(BLOOD_DIRECTION.set(frame.normal.x,frame.normal.y,frame.normal.z),.024);
    count=Math.min(count,this.maxParticles);
    for(let i=0;i<count;i++){
      const drop=sampleSpray(frame,source,i,Math.random,heavy,force);
      this._particle(SPRAY_ORIGIN,drop.velocity,BLOOD_COLORS[i%BLOOD_COLORS.length],drop.size,drop.life,{
        ...BLOOD_PARTICLE,gravity:9.8,stretch:drop.stretch,drag:drop.drag,stamp:drop.stamp,alignVelocity:drop.kind!=='bead'});
    }
    if(count>=8)this._mist(SPRAY_ORIGIN,frame,this.quality==='low'?1:Math.min(4,Math.ceil(count/12)),source,force);
  }
  _blastLayers(pos,radius){
    for(const puff of createBlastLayers(pos,this.quality,this.reducedMotion)){
      if(this.smoke.length>=this.maxSmoke){
        const mist=this.smoke.findIndex(p=>p.mist);this.smoke.splice(mist<0?0:mist,1);
      }
      this.smoke.push(puff);
    }
    if(!this.reducedMotion){
      const energy=clamp(radius/6.2,.35,1.25);
      this.blastFlashes.push({x:pos.x,y:pos.y+.55,z:pos.z,age:0,energy});
      if(this.blastFlashes.length>MAX_BLAST_FLASHES)this.blastFlashes.shift();
    }
  }
  _updateBlastLight(dt,viewer){
    for(let i=this.blastFlashes.length-1;i>=0;i--){
      const flash=this.blastFlashes[i];flash.age+=dt;
      if(flash.age>=.36)this.blastFlashes.splice(i,1);
    }
    const selected=this.reducedMotion?null:selectBlastFlash(this.blastFlashes,viewer);
    if(!selected){this.explosionLight.intensity=0;this.flashLife=0;return;}
    const {flash,color,intensity,range}=selected;
    this.explosionLight.position.set(flash.x,flash.y,flash.z);
    this.explosionLight.color.setRGB(...color);
    const clear=!viewer||!this.simulation?._blastClear||this.simulation._blastClear(flash,viewer);
    this.explosionLight.intensity=intensity*(clear?1:.24);
    this.explosionLight.distance=range;
    this.flashLife=.36-flash.age;
  }
  _waterContact(pos,speed){
    // A local ripple is distinct from the large grenade shockwave.
    if(!this.reducedMotion){
      const material=new THREE.MeshBasicMaterial({color:0x8eacaa,transparent:true,opacity:.32,
        side:THREE.DoubleSide,forceSinglePass:true,depthWrite:false,blending:THREE.AdditiveBlending});
      const ring=new THREE.Mesh(this.shockGeometry,material);ring.rotation.x=-Math.PI/2;ring.position.set(pos.x,pos.y+.012,pos.z);
      this.scene.add(ring);this.shockwaves.push({mesh:ring,age:0,radius:Math.min(.65,.18+speed*.085),water:true});
      if(this.shockwaves.length>6){const old=this.shockwaves.shift();this.scene.remove(old.mesh);old.mesh.material.dispose();}
    }
    for(let i=0;i<(this.quality==='low'?3:6);i++){
      const v=PARTICLE_VELOCITY.set((Math.random()-.5)*1.2,.7+Math.random()*1.3,(Math.random()-.5)*1.2);
      this._particle(pos,v,0x819898,.013+Math.random()*.014,.35+Math.random()*.24,{gravity:9.8,stretch:1.3});
    }
  }
  _fragmentContact(event){
    const pos=pointFor(event,null,.15);
    if(event.material==='water')this._waterContact(pos,event.speed);
    else if(event.speed>1.6&&event.material==='masonry')this._smoke(pos,1,.22+event.speed*.025);
    // The owner routes only these bounded presentation events to spatial audio.
    this.onContact?.(event);
  }
  _surfaceStrike(trace,weapon){
    const pos=pointFor({position:trace.end},null);
    const contact=trace.contact;
    if(!contact){this._sparks(pos,4,1.7);this._smoke(pos,1,.35);return;}
    if(contact.material==='water'){this._waterContact(pos,1.5);return;}
    this.surfaceMarks.add(trace,weapon);
    const profile=surfaceProfile(contact.material),quality=this.quality==='low'?.55:1;
    const n=contact.normal,source=new THREE.Vector3(pos.x+n.x*.043,pos.y+n.y*.043,pos.z+n.z*.043);
    for(let i=0;i<Math.ceil(profile.chips*quality);i++){
      const d=surfaceScatter(contact);
      const speed=.8+Math.random()*2;
      this._particle(source,{x:d.x*speed,y:d.y*speed,z:d.z*speed},profile.color,.018+Math.random()*.014,.45+Math.random()*.65,
        {gravity:9.8,stretch:profile.stretch,alignVelocity:profile.stretch>2});
    }
    for(let i=0;i<Math.ceil(profile.sparks*quality);i++){
      const d=surfaceScatter(contact),speed=2.0+Math.random()*3.8;
      SPARK_COLOR.setRGB(4+Math.random()*2,1.6+Math.random(),.23);
      this._particle(source,{x:d.x*speed,y:d.y*speed,z:d.z*speed},SPARK_COLOR,.012+Math.random()*.006,.12+Math.random()*.25,
        {spark:true,gravity:5,stretch:2.6,alignVelocity:true});
    }
    for(let i=0;i<Math.ceil(profile.dust*quality);i++){
      if(this.smoke.length>=this.maxSmoke){const mist=this.smoke.findIndex(p=>p.mist);this.smoke.splice(mist<0?0:mist,1);}
      const d=surfaceScatter(contact),life=.32+Math.random()*.38;
      this.smoke.push({x:source.x,y:source.y,z:source.z,vx:d.x*.65,vy:d.y*.65,vz:d.z*.65,
        size:.07+Math.random()*.055,life,maxLife:life,tint:profile.tint,surfaceDust:true});
    }
  }
  _sparks(pos, count = 10, speed = 3) {
    count = Math.min(count, this.maxSparks);
    for (let i = 0; i < count; i++) {
      const velocity = PARTICLE_VELOCITY.set((Math.random() - .5) * speed, Math.random() * speed * .8, (Math.random() - .5) * speed);
      SPARK_COLOR.setRGB(4 + Math.random() * 3, 1 + Math.random() * 1.8, .14);
      this._particle(pos, velocity, SPARK_COLOR, .014 + Math.random() * .015, .16 + Math.random() * .4, SPARK_PARTICLE);
    }
  }
  event(event, camera) {
    if (!event?.type) return;
    if(event.type==='shoot')this.fragments.strikeTraces(event.traces);
    if(event.type==='barricadehit'&&event.surface){
      const pieces=plankFragments(event.surface);
      if(pieces.length){
        const s=event.surface,center=new THREE.Vector3((s.minX+s.maxX)*.5,(s.minY+s.maxY)*.5,(s.minZ+s.maxZ)*.5),from=event.enemy||event.origin;
        const direction=from?{x:from.x-center.x,y:.25,z:from.z-center.z}:{x:1,y:.2,z:0};
        this.fragments.emit({source:event.source||'enemy',direction,origin:event.origin,pieces});
        this._smoke(center,this.quality==='low'?1:3,.45);
      }
    }
    const actor = this.actors.get(event.enemyId ?? event.enemy?.id ?? event.id);
    if(event.type==='partbreak'){
      if(this.gore)this.fragments.emit(event,event.enemy?.dead?actor:null);
      if(event.shattered&&actor)actor.group.visible=false;
      return;
    }
    if (event.type === 'hit' || event.type === 'kill') {
      const kill = event.type === 'kill', pos = pointFor(event, camera, event.headshot ? 1.65 : 1.2);
      const blast=event.source==='grenade', pellet=event.source==='shotgun';
      // A fatal hit emits both hit and kill; only the latter emits the heavy burst.
      if(kill || event.enemy?.health!==0){
        const count=kill?(blast?48:event.headshot?38:29):blast?23:pellet?10:event.headshot?20:14;
        // Gear contact gives a smaller liquid burst and more neutral fragments.
        const covered=event.contact?.material==='fabric'||event.contact?.material==='gear';
        const budget=(this.quality==='low'?.55:1)*(blast?Math.max(.24,event.exposure??1):1)*(event.contact?.gear?.55:covered?.78:1);
        this._blood(pos,Math.ceil(count*budget),event.direction,kill,event.source,event.contact?.worldNormal,event.impactForce);
      }
      if(blast && (event.exposure??1)>.5 && (kill || event.enemy?.health!==0)){
        this._smoke(pos,kill?4:2,kill?.8:.42);
        for(let j=0;j<(kill?7:3);j++){
          const velocity=PARTICLE_VELOCITY.set((Math.random()-.5)*3+(event.direction?.x||0)*2.5,1+Math.random()*2.5,(Math.random()-.5)*3+(event.direction?.z||0)*2.5);
          this._particle(pos,velocity,DEBRIS_COLORS[j%DEBRIS_COLORS.length],.027+Math.random()*.04,1+Math.random(),DEBRIS_PARTICLE);
        }
      }
      if(!kill&&event.contact?.material==='fabric'&&event.contact.worldNormal){
        // A few neutral fabric fibres inherit the garment's palette and hit direction.
        const n=event.contact.worldNormal;
        for(let j=0;j<(this.quality==='low'?1:3);j++){
          const v=PARTICLE_VELOCITY.set(n.x*.85+(Math.random()-.5)*.55,n.y*.85+.25+Math.random()*.35,n.z*.85+(Math.random()-.5)*.55);
          this._particle(pos,v,event.contact.color??0x766e59,.010+Math.random()*.007,.26+Math.random()*.25,{gravity:3,stretch:2.7,alignVelocity:true});
        }
      }
      if (!kill && event.contact?.gear) {
        for(let j=0;j<4;j++) this._particle(pos,{x:(Math.random()-.5)*2.5+(event.direction?.x||0)*2,y:1.3+Math.random(),z:(Math.random()-.5)*2.5+(event.direction?.z||0)*2},
          j%2?0x525247:0x807861,.032+j*.008,.85,{gravity:9,stretch:1.8});
      }
      if (!kill && event.contact?.severed && this.gore) {
        this._particle(pos,{x:(event.direction?.x||0)*1.6,y:.9,z:(event.direction?.z||0)*1.6},0x864b40,.076,2,{gravity:9,blood:true,stretch:1.7});
      }
      if (actor && kill && actor.deathAge < 0) {
        actor.deathAge = 0; actor.headshot = !!event.headshot;
        syncInfectedHeadScale(actor, this.gore);
      }
    } else if(event.type==='bodycontact'){
      const pos=pointFor(event,camera,.3),speed=clamp(event.speed||0,0,8.5);
      const wall=event.kind==='wall',floor=event.kind==='floor';
      if(wall||floor)this._smoke(pos,this.quality==='low'?1:Math.min(4,1+Math.ceil(speed*.4)),.3+speed*.045);
      const normal=event.normal||{x:0,y:1,z:0};
      if(wall||floor){
        for(let j=0;j<(this.quality==='low'?2:5);j++){
          const v=PARTICLE_VELOCITY.set((Math.random()-.5)*1.6+(normal.x||0)*speed*.2,
            .25+Math.random()*1.2+(normal.y||0)*speed*.12,(Math.random()-.5)*1.6+(normal.z||0)*speed*.2);
          this._particle(pos,v,DEBRIS_COLORS[j%DEBRIS_COLORS.length],.018+Math.random()*.027,.6+Math.random()*.6,DEBRIS_PARTICLE);
        }
      }
      if(wall&&this.gore&&speed>2.1){
        // Resolve the actual surface rather than stamping a guessed wall plane.
        const start={x:pos.x+(normal.x||0)*.12,y:pos.y,z:pos.z+(normal.z||0)*.12};
        const delta={x:-(normal.x||0)*.24,y:0,z:-(normal.z||0)*.24};
        const hit=this.simulation?.sweepEnvironment(start,delta,.006);
        if(hit&&!hit.overlapping){
          const n=hit.normal||{x:0,y:0,z:0};
          if(hit.axis)n[hit.axis]=hit.sign;
          STAIN_CONTACT.set(start.x+delta.x*hit.t-n.x*.003,start.y+delta.y*hit.t-n.y*.003,start.z+delta.z*hit.t-n.z*.003);
          this._stain(STAIN_CONTACT,Math.min(.19,.06+speed*.015),false,n,null,hit.surface);
        }
      }
    } else if(event.type==='corpseimpact'){
      const pos=pointFor(event,camera,.3),force=clamp(event.impactForce||0,0,8.5);
      const blast=event.source==='grenade';
      this._blood(pos,this.quality==='low'?3:Math.min(blast?18:8,3+Math.ceil(force*1.5)),event.direction,false,event.source);
      if(blast&&(event.exposure??1)>.5)this._smoke(pos,this.quality==='low'?1:3,.38+force*.06);
    } else if (event.type === 'explosion') {
      this.fragments.disturb(event);
      const pos=pointFor(event,camera,.25);
      this._sparks(pos,this.quality==='low'?25:55,9);
      this._blastLayers(pos,event.radius||6.2);
      for(let i=0;i<(this.quality==='low'?14:30);i++){
        const velocity = PARTICLE_VELOCITY.set((Math.random() - .5) * 10, 2 + Math.random() * 6, (Math.random() - .5) * 10);
        this._particle(pos, velocity, DEBRIS_COLORS[i % DEBRIS_COLORS.length], .03 + Math.random() * .08, 1.2 + Math.random(), DEBRIS_PARTICLE);
      }
      if(!this.reducedMotion){
        const material = new THREE.MeshBasicMaterial({ color: 0xe9b16b, transparent: true, opacity: .5, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, blending: THREE.AdditiveBlending });
        const ring = new THREE.Mesh(this.shockGeometry, material); ring.rotation.x = -Math.PI / 2; ring.position.set(pos.x,Math.max(.075,pos.y*.12),pos.z); this.scene.add(ring); this.shockwaves.push({ mesh: ring, age: 0, radius: event.radius || 6.2 });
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
            length: Math.min(distance - offset, 22), life: .048, fresh: true });
        }
        if(trace.impact==='world'&&trace.end)this._surfaceStrike(trace,event.weaponId||event.weapon);
      }
      if (Math.random() > .45) this._smoke(pos.clone().addScaledVector(direction, .4), 1, .35);
    } else if (event.type === 'impact' || event.type === 'wallhit') {
      const pos = pointFor(event, camera); this._sparks(pos, 10, 2); this._smoke(pos, 2, .5);
    }
  }
  _animate(actor, enemy, dt, player, time) {
    const { bones, group } = actor;
    syncInfectedSurface(actor, enemy, this.gore);
    if (enemy) { group.position.x = enemy.x; group.position.z = enemy.z; }
    if (actor.deathAge < 0 && enemy) {
      group.position.y = enemy.y || 0;
      if (Number.isFinite(enemy.yaw)) group.rotation.y = enemy.yaw;
      poseInfectedActor(actor, enemy, time);
      if (enemy.arrival > 0 && !actor.arriving) {
        this._smoke(new THREE.Vector3(enemy.x,.2,enemy.z),5,.8);
        actor.arriving = true;
      }
    } else if (enemy?.deathFall || actor.impactFall) {
      this._animateImpactDeath(actor,enemy,dt,time);
    } else {
      const low = actor.type === 'k9' || actor.type === 'crawler';
      if (actor.fallLimit === undefined) {
        actor.fallLimit = 1;
        group.rotation.order = 'YXZ';
        // Freeze the actual hit pose, including a pouncing hound or raised mutant arm.
        poseInfectedActor(actor, enemy || {}, time);
        if (this.simulation && !low) {
          const yaw = group.rotation.y, large = actor.type === 'brute' || actor.type === 'mutant';
          const length = large ? 2.48 : 2.08, radius = large ? .48 : .36;
          actor.fallLimit = 0;
          for (const offset of [0,.25,-.25,.5,-.5,.75,-.75,1]) {
            const angle = yaw+offset*Math.PI;
            const end = { x:group.position.x-Math.sin(angle)*length, z:group.position.z-Math.cos(angle)*length };
            const shoulder = { x:group.position.x-.55*Math.sin(angle), z:group.position.z-.55*Math.cos(angle) };
            if (this.simulation._pathOpen(group.position,end,radius) &&
                this.simulation._pathOpen(shoulder,end,radius+.16)) {
              group.rotation.y=angle;actor.fallLimit=1;break;
            }
          }
        }
        actor.deathPose = {hip:bones.pelvis.position.y, left:bones.leftArm.rotation.x, right:bones.rightArm.rotation.x};
      }
      actor.deathAge += dt;
      const fall = Math.sin(Math.min(1,actor.deathAge/(low ? .43 : .62))*Math.PI/2);
      actor.eyes.visible = false;
      if(fall!==actor.fallPose){
        actor.fallPose=fall;
        actor.poseDirty=true;
        if(low){
          group.rotation.z=actor.fallSign*fall*(actor.type==='k9'?1.36:.68);
          bones.pelvis.position.y=actor.deathPose.hip*(1-.63*fall);
          group.position.y=fall*(actor.type==='k9'?.14:.075);
        }else{
          group.rotation.x=-actor.fallLimit*.5*Math.PI*fall;group.rotation.z=actor.fallSign*.035*fall;
          group.position.y=.17*fall;
          bones.leftArm.rotation.x=THREE.MathUtils.lerp(actor.deathPose.left,-.25,fall);
          bones.rightArm.rotation.x=THREE.MathUtils.lerp(actor.deathPose.right,-.35,fall);
          bones.leftForearm.rotation.x=-.4;bones.rightForearm.rotation.x=-.5;
        }
      }
      if(!low&&!actor.fallLimit) group.scale.multiplyScalar(Math.exp(-dt*4));
      if(actor.deathAge>7) group.scale.multiplyScalar(Math.max(0,1-dt*1.6));
    }
    finishInfectedPose(actor);
    this._updateAftermath(actor,enemy,dt);
  }

  _groundStain(point,size,pool=false,shape=null){
    if(!this.gore)return false;
    // Deposit onto a real support under the current pose, including prop tops.
    // Do not paint across an open floor recess or use an arbitrary wall face.
    const start={x:point.x,y:Math.max(.15,point.y+.08),z:point.z};
    const hit=this.simulation?.sweepEnvironment(start,GROUND_DELTA,.005,false,false,true);
    if(hit){
      const n=hit.normal||{x:0,y:0,z:0};
      if(hit.axis)n[hit.axis]=hit.sign;
      if(n.y<.95||hit.surface?.soundMaterial==='water')return false;
      STAIN_CONTACT.set(start.x,start.y+GROUND_DELTA.y*hit.t-.004,start.z);
      this._stain(STAIN_CONTACT,size,pool,n,shape,hit.surface);return true;
    }
    if(this.simulation?.world?.floorRecesses?.some(r=>start.x>r.minX&&start.x<r.maxX&&start.z>r.minZ&&start.z<r.maxZ))return false;
    if(start.y>1.2)return false;
    STAIN_CONTACT.set(start.x,.056,start.z);
    this._stain(STAIN_CONTACT,size,pool,{x:0,y:1,z:0},shape);return true;
  }

  _updateAftermath(actor,enemy,dt){
    if(!this.gore)return;
    const group=actor.group;
    if(actor.deathAge>=0){
      actor.trailRemaining=0;
      if(!actor.impactFall||!actor.impactSettled)return;
      if(!actor.pendingPool&&(!enemy?.impactPhysics||!actor.lastSmear||Math.hypot(enemy.impactPhysics.vx||0,enemy.impactPhysics.vz||0)<.025))return;
      const lift=enemy?.impactPhysics?.lift||0;
      if(lift>.04)return;
      const bone=actor.bones.torso;
      group.updateWorldMatrix(true,false);
      TRAIL_POINT.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(group.matrixWorld);
      if(actor.pendingPool){
        actor.pendingPool=false;
        this._groundStain(TRAIL_POINT,(actor.impactFall.source==='grenade'?.36:.25)+Math.random()*.12,true);
        actor.lastSmear={x:TRAIL_POINT.x,z:TRAIL_POINT.z};
      }else if(dt>0 && this.trailBudget>0 && actor.lastSmear){
        const dx=TRAIL_POINT.x-actor.lastSmear.x,dz=TRAIL_POINT.z-actor.lastSmear.z;
        const travel=Math.hypot(dx,dz);
        if(travel>.16 && travel<1.5){
          const shape=depositShape({x:dx,y:0,z:dz},{x:0,y:1,z:0},.065);
          if(this._groundStain(TRAIL_POINT,.09,false,shape))this.trailBudget--;
          actor.lastSmear={x:TRAIL_POINT.x,z:TRAIL_POINT.z};
        }
      }
      return;
    }
    if(!enemy||enemy.arrival>0)return;
    const version=enemy.woundVersion||0;
    if(actor.trailVersion!==version){
      actor.trailVersion=version;
      const hit=enemy.lastImpact;
      if(hit&&enemy.impactTime>0&&!hit.severed&&Number.isInteger(hit.bone)){
        actor.trailContact={bone:hit.bone,x:hit.x,y:hit.y,z:hit.z,nx:hit.nx,ny:hit.ny,nz:hit.nz};
        actor.trailRemaining=1.8;
        actor.trailTimer=.18;
      }
    }
    const remaining=actor.trailRemaining||0;
    actor.trailRemaining=Math.max(0,remaining-dt);
    if(dt<=0||remaining<=0||!actor.trailContact)return;
    actor.trailTimer=Math.max(0,(actor.trailTimer||0)-dt);
    if(actor.trailTimer>0||this.trailBudget<=0)return;
    const w=actor.trailContact,bone=actor.skeletonBones[w.bone];
    if(!bone || (actor.model.bones[w.bone].mask & (enemy.lostParts||0)))return;
    group.updateWorldMatrix(true,false);
    TRAIL_POINT.set(w.x+w.nx*.024,w.y+w.ny*.024,w.z+w.nz*.024)
      .applyMatrix4(bone.matrixWorld).applyMatrix4(group.matrixWorld);
    if(TRAIL_POINT.y<.09)return;
    // This is a short-lived decorative aftermath, not a damage-over-time effect.
    // Source moves with the wound on the skinned model; no new simulation RNG.
    const p=enemy.impactPhysics, speed=Math.min(1,enemy.motion||0),yaw=enemy.yaw||0;
    const velocity=PARTICLE_VELOCITY.set(Math.sin(yaw)*speed*.45+(p?.vx||0)*.18,-.38,
      Math.cos(yaw)*speed*.45+(p?.vz||0)*.18);
    this._particle(TRAIL_POINT,velocity,0x70231c,.024,1.6,{...BLOOD_PARTICLE,gravity:9.8,drag:.8,stamp:true});
    actor.trailTimer=(this.quality==='low'?.60:.33)+(1-remaining/1.8)*.18;
    this.trailBudget--;
  }

  _animateImpactDeath(actor,enemy,dt,time) {
    const {group,bones}=actor;
    if(!actor.impactFall){
      const fall=enemy.deathFall, physics=enemy.impactPhysics;
      actor.impactFall={...fall,startYaw:fall.startYaw??enemy.yaw??group.rotation.y,force:physics?.deathForce||0,source:physics?.deathSource};
      poseInfectedActor(actor,enemy,time);
      actor.impactDeathPose=Object.fromEntries(Object.entries(bones).map(([name,b])=>[name,{x:b.rotation.x,y:b.rotation.y,z:b.rotation.z,hip:b.position.y}]));
      group.rotation.order='YXZ';
      actor.eyes.visible=false;
    }
    const f=actor.impactFall, start=actor.impactDeathPose;
    // While simulation retains the corpse, use its clock. Reconstructed
    // actors must not advance a second independent copy of the same tick.
    if(enemy?.dead&&Number.isFinite(enemy.deathAge))actor.deathAge=enemy.deathAge;
    else actor.deathAge+=dt;
    const {duration,t,fall}=deathFallProgress(f,f.force,actor.deathAge);
    const settleTime=Math.max(0,actor.deathAge-duration);
    const disturbance=enemy?.impactPhysics?.disturbance;
    const secondary=this.reducedMotion||!disturbance||disturbance.age>1?0:
      Math.sin(disturbance.age*21+.7)*Math.exp(-disturbance.age*6)*Math.min(.30,disturbance.force*.06);
    const wobble=(this.reducedMotion||settleTime>1.1?0:
      t*Math.sin(settleTime*18)*Math.exp(-settleTime*6)*Math.min(.23,.06+f.force*.018))+secondary;
    const lift=enemy?.impactPhysics?.lift||0;
    // Preserve original heading and tip around the world-space fall axis.
    // A confined body folds rather than shrinking out of existence.
    group.quaternion.fromArray(deathOrientation(f,fall,wobble,actor.type));
    const shrink=actor.deathAge>7?Math.max(.03,1-(actor.deathAge-7)/1.2):1;
    group.scale.setScalar(actor.model.scale*(f.clear?1:1-.19*fall)*shrink);
    const poseAge=Math.min(actor.deathAge,duration+.12);
    const supportKey=[actor.lostParts,actor.lostHands,actor.brokenGear,actor.gore,shrink].join(':');
    const rootMoved=actor.contactRootX!==group.position.x||actor.contactRootZ!==group.position.z||actor.contactRootLift!==lift;
    const poseChanged=actor.impactFallAmount!==fall || actor.impactWobble!==wobble || actor.impactPoseAge!==poseAge;
    const needsPose=poseChanged||rootMoved||actor.floorSupportKey!==supportKey||actor.floorSupport===undefined||actor.contactDeferred;
    if(needsPose){
      actor.impactFallAmount=fall;actor.impactWobble=wobble;actor.impactPoseAge=poseAge;actor.poseDirty=true;
      const angle=(name,x,y,z,delay=0)=>{
        const bone=bones[name], rest=start[name];if(!bone||!rest)return;
        const k=Math.sin(clamp((actor.deathAge-delay)/duration,0,1)*Math.PI/2);
        // Offset phase and amplitude by joint: distal limbs lag behind the root.
        const sign=name.startsWith('left')?-1:1;
        const trailing=name.endsWith('Hand')||name.endsWith('Foot')?1.35:name.endsWith('Forearm')||name.endsWith('Shin')?1.15:.75;
        bone.rotation.set(THREE.MathUtils.lerp(rest.x,x,k)+wobble*trailing,
          THREE.MathUtils.lerp(rest.y,y,k)+secondary*sign*.28,THREE.MathUtils.lerp(rest.z,z,k)+wobble*sign*.22);
      };
      bones.pelvis.position.y=start.pelvis.hip*(1-(f.clear?(f.low?.63:0):.66)*fall);
      const lowHuman=f.low&&actor.type!=='crawler'&&actor.type!=='k9';
      angle('torso',lowHuman?1.02:f.clear?.04:.44,0,0);
      angle('head',lowHuman?-.80:f.low?-.15:.04,0,f.sign*.10,.04);
      angle('jaw',.16,0,0,.06);
      for(const [side,sign] of [['left',-1],['right',1]]){
        angle(side+'Arm',!f.clear?-.35:f.low?-.55:-.30,0,f.clear?sign*.13:sign*.06,.045);
        angle(side+'Forearm',!f.clear?-1.20:f.low?-.70:-.46,0,-sign*.06,.085);
        angle(side+'Hand',.13,0,sign*.08,.11);
        angle(side+'Thigh',f.low?.35:f.clear?-.12:.68,0,sign*.055,.025);
        angle(side+'Shin',f.low?.56:f.clear?.20:1.1,0,0,.065);
        angle(side+'Foot',f.low?-.18:.08,0,0,.095);
      }
    }
    // Ground clearance is measured from the rotated, visible solids, not a
    // fixed root offset. Recalculate only while pose, damage or scale changes.
    if(needsPose||actor.poseDirty){
      actor.floorSupport=infectedFloorOffset(actor);actor.floorSupportKey=supportKey;
      group.position.y=lift+actor.floorSupport;
      actor.contactRootX=group.position.x;actor.contactRootZ=group.position.z;actor.contactRootLift=lift;
      // The global query budget keeps a simultaneous horde collapse bounded.
      actor.contactDeferred=fall>.12&&!!this.simulation&&this.corpseQueryBudget<=0;
      if(fall>.12&&this.corpseQueryBudget>0&&this.simulation){
        const result=constrainCorpse(actor,this.simulation,{iterations:this.quality==='low'?1:2,
          budget:Math.min(this.corpseQueryBudget,this.quality==='low'?16:34),previous:actor.corpseContactSamples});
        this.corpseQueryBudget-=result.queries;this.corpseContactQueries+=result.queries;
        this.corpseCorrections+=result.corrections;
        if(result.corrections){
          const oldSupport=actor.floorSupport;actor.floorSupport=infectedFloorOffset(actor);
          for(const point of actor.corpseContactSamples.values())point.y+=actor.floorSupport-oldSupport;
        }
      }
    }
    group.position.y=lift+actor.floorSupport;
    const landed=(actor.lastDeathLift||0)>.025&&lift<=.025;
    if(landed&&(f.source==='grenade'||f.force>2.5))this._smoke(new THREE.Vector3(group.position.x,.14,group.position.z),this.quality==='low'?1:3,.52);
    if(!actor.impactSettled&&t===1&&lift<=.025){
      actor.impactSettled=true;actor.pendingPool=this.gore;
    }
    actor.lastDeathLift=lift;
  }
  _updateParticles(list, mesh, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]; p.life -= dt;
      if (p.life <= 0) {
        this.particlePool.push(p);
        list[i] = null;
        continue;
      }
      let delta;
      if(p.blood && p.drag>0){const d=integrateDroplet(p,dt);delta=PARTICLE_DELTA.set(d.x,d.y,d.z);}
      else {p.vy-=p.gravity*dt;delta=PARTICLE_DELTA.set(p.vx*dt,p.vy*dt,p.vz*dt);}
      const radius = p.size * .5 * Math.hypot(1,1,p.stretch);
      const hit = this.simulation?.sweepEnvironment(p,delta,radius,true,false,true);
      const t = hit?.t ?? 1;
      p.x += delta.x*t; p.y += delta.y*t; p.z += delta.z*t;
      p.rx += p.spin*dt; p.ry += p.spin*.7*dt;
      if (hit) {
        if (hit.overlapping || list === this.sparks) {
          this.particlePool.push(p);
          list[i] = null;
          continue;
        }
        const n = hit.normal || { x:0, y:0, z:0 };
        if (hit.axis) n[hit.axis] = hit.sign;
        const dot = p.vx*n.x + p.vy*n.y + p.vz*n.z;
        if(p.stamp && p.blood && dot<-.1){
          // Sphere sweep reports the center; project back to the contact plane.
          STAIN_CONTACT.set(p.x-n.x*(radius-.003),p.y-n.y*(radius-.003),p.z-n.z*(radius-.003));
          if(hit.surface?.soundMaterial!=='water'){
            const shape=depositShape({x:p.vx,y:p.vy,z:p.vz},n,p.size);
            this._stain(STAIN_CONTACT,shape.size,false,n,shape,hit.surface);
          }
          p.stamp=false;
          this.particlePool.push(p);list[i]=null;continue;
        }
        p.vx = .72*(p.vx-1.2*dot*n.x); p.vy = .72*(p.vy-1.2*dot*n.y); p.vz = .72*(p.vz-1.2*dot*n.z);
        p.x += n.x*.0001; p.y += n.y*.0001; p.z += n.z*.0001;
        p.spin *= .75;
      }
      // The old floor clamp never lost energy; settle debris and stamp a few
      // real landing locations instead of placing every stain below the hit.
      const floor=.0395+radius;
      const recess=this.simulation?.world?.floorRecesses?.some(r=>p.x>r.minX&&p.x<r.maxX&&p.z>r.minZ&&p.z<r.maxZ);
      const onFloor=!recess&&p.y<=floor+.002 && (p.vy<=0 || hit?.axis==='y' && hit.sign===1);
      if(onFloor){
        if(p.stamp && p.blood){
          const n={x:0,y:1,z:0},shape=depositShape({x:p.vx,y:p.vy,z:p.vz},n,p.size);
          STAIN_CONTACT.set(p.x,.056,p.z);
          this._stain(STAIN_CONTACT,shape.size,false,n,shape);
          p.stamp=false;
        }
        if(!hit && p.vy<0)p.vy=Math.abs(p.vy)>.8?-p.vy*(p.blood?.12:.28):0;
        p.vx*=.67;p.vz*=.67;p.spin*=.65;
      }
      if(!recess)p.y=Math.max(floor,p.y);
      else if(p.y< -4){this.particlePool.push(p);list[i]=null;}
    }
    // Pack the surviving instances in their original draw order.
    let colorDirty = false, visible = 0;
    for (const p of list) {
      if (!p) continue;
      list[visible] = p;
      const size = p.size * Math.min(1, p.life / .18);
      TEMP.position.set(p.x,p.y,p.z);
      if(p.alignVelocity && Math.hypot(p.vx,p.vy,p.vz)>.08){
        PARTICLE_VELOCITY.set(p.vx,p.vy,p.vz).normalize();
        TEMP.quaternion.setFromUnitVectors(FORWARD,PARTICLE_VELOCITY);
      }else TEMP.rotation.set(p.rx,p.ry,0);
      TEMP.scale.set(size,size,size*p.stretch);
      TEMP.updateMatrix(); mesh.setMatrixAt(visible, TEMP.matrix);
      const color = mesh.instanceColor;
      if (!color || color.getX(visible) !== Math.fround(p.color.r) || color.getY(visible) !== Math.fround(p.color.g) || color.getZ(visible) !== Math.fround(p.color.b)) {
        mesh.setColorAt(visible, p.color); colorDirty = true;
      }
      visible++;
    }
    list.length = visible;
    showInstances(mesh, list.length);
    uploadPrefix(mesh.instanceMatrix, list.length);
    if (colorDirty) uploadPrefix(mesh.instanceColor, list.length);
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
  _updateSmoke(dt, camera) {
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const puff = this.smoke[i];
      puff.life -= dt;
      if (puff.life <= 0) {
        this.smoke.splice(i, 1);
        continue;
      }
      if(puff.blast){
        const decay=Math.exp(-dt*puff.drag),factor=(1-decay)/puff.drag;
        const delta=PARTICLE_DELTA.set(puff.vx*factor,puff.vy*factor,puff.vz*factor);
        const hit=this.simulation?.sweepEnvironment(puff,delta,.025,false,true);
        if(hit){
          const n=hit.normal||{x:hit.axis==='x'?hit.sign:0,y:hit.axis==='y'?hit.sign:0,z:hit.axis==='z'?hit.sign:0};
          puff.x+=delta.x*(hit.t||0);puff.y+=delta.y*(hit.t||0);puff.z+=delta.z*(hit.t||0);
          if(hit.overlapping){puff.x+=n.x*Math.min(.12,hit.depth||0);puff.y+=n.y*Math.min(.12,hit.depth||0);puff.z+=n.z*Math.min(.12,hit.depth||0);}
          const into=puff.vx*n.x+puff.vy*n.y+puff.vz*n.z;
          if(into<0){puff.vx-=into*n.x;puff.vy-=into*n.y;puff.vz-=into*n.z;}
        }else{puff.x+=delta.x;puff.y+=delta.y;puff.z+=delta.z;}
        puff.vx*=decay;puff.vy*=decay;puff.vz*=decay;puff.size+=dt*puff.expansion;
      }else if(puff.mist||puff.surfaceDust){
        const decay=Math.exp(-dt*6),factor=(1-decay)/6;
        const delta=PARTICLE_DELTA.set(puff.vx*factor,puff.vy*factor,puff.vz*factor);
        const hit=this.simulation?.sweepEnvironment(puff,delta,.018,true);
        if(hit){this.smoke.splice(i,1);continue;}
        puff.x+=delta.x;puff.y=Math.max(.06,puff.y+delta.y);puff.z+=delta.z;
        puff.vx*=decay;puff.vy*=decay;puff.vz*=decay;puff.size+=dt*.62;
      }else{
        puff.x+=puff.vx*dt;puff.y+=puff.vy*dt;puff.z+=puff.vz*dt;puff.size+=dt*.35;
      }
    }
    const cull = camera && this.smoke.length > 0;
    if (cull) {
      camera.updateWorldMatrix(true, false);
      if (!camera.isPerspectiveCamera) {
        SMOKE_PROJECTION.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        SMOKE_FRUSTUM.setFromProjectionMatrix(SMOKE_PROJECTION);
      }
    }
    const geometry = this.smokeMesh.geometry;
    const { center, aSize, aAlpha, aTint } = geometry.attributes;
    let visible = 0;
    for (const puff of this.smoke) {
      if (cull && camera.isPerspectiveCamera) {
        if (!smokeIntersectsView(puff, camera)) continue;
      } else if (cull) {
        SMOKE_BOUNDS.center.set(puff.x, puff.y, puff.z);
        // This sphere encloses the full quad in every orientation. The vertex
        // shader may shrink the quad further when it is near the camera.
        SMOKE_BOUNDS.radius = puff.size * Math.SQRT1_2;
        if (!SMOKE_FRUSTUM.intersectsSphere(SMOKE_BOUNDS)) continue;
      }
      center.setXYZ(visible, puff.x, puff.y, puff.z);
      aSize.setX(visible, puff.size);
      if(puff.blast){
        const appearance=blastPuffAppearance(puff);aAlpha.setX(visible,appearance.alpha);aTint.setXYZ(visible,...appearance.tint);
      }else{
        aAlpha.setX(visible,Math.sin(Math.PI*puff.life/puff.maxLife)*(puff.mist?.40:.25));
        if(puff.mist)aTint.setXYZ(visible,.34,.032,.041);
        else if(puff.tint)aTint.setXYZ(visible,...puff.tint);
        else aTint.setXYZ(visible,.22,.24,.22);
      }
      visible++;
    }
    geometry.instanceCount = visible;
    this.smokeMesh.visible = visible > 0;
    uploadPrefix(center, visible);
    uploadPrefix(aSize, visible);
    uploadPrefix(aAlpha,visible);
    uploadPrefix(aTint,visible);
  }
  update(dt, { enemies = [], projectiles = [], pickups = [], player, time } = {}, camera) {
    dt=clamp(dt,0,.1);this.time=Number.isFinite(time)?time:this.time+dt;
    this.trailBudget=this.quality==='low'?2:6;
    this.corpseQueryBudget=this.quality==='low'?48:136;
    this.corpseContactQueries=0;this.corpseCorrections=0;
    const simulationIds = new Set(enemies.map(enemy => enemy.id));
    for (const id of this.retired) if (!simulationIds.has(id)) this.retired.delete(id);
    const present = new Set();
    for (const enemy of enemies) {
      if(enemy.shattered){
        const gone=this.actors.get(enemy.id);if(gone){this.scene.remove(gone.group);gone.dispose();this.actors.delete(enemy.id);}
        this.retired.add(enemy.id);continue;
      }
      // A burst of kills must not recreate corpses evicted by the visual budget.
      if (this.retired.has(enemy.id) && (enemy.dead || enemy.health <= 0)) continue;
      present.add(enemy.id); let actor = this.actors.get(enemy.id);
      if (!actor) {
        actor = createInfectedActor(enemy, this.materials.eyes, this.infectedSurfaces, this.gore);
        actor.mesh.material.color.setScalar(this.infrared ? 2.2 : 1);
        actor.group.position.set(enemy.x, 0, enemy.z);
        if (Number.isFinite(enemy.yaw)) actor.group.rotation.y = enemy.yaw;
        this.actors.set(enemy.id, actor); this.scene.add(actor.group);
      }
      if ((enemy.dead || enemy.health <= 0) && actor.deathAge < 0) {
        actor.deathAge = Math.max(0, enemy.deathAge || 0); actor.headshot = !!enemy.headshot;
        syncInfectedHeadScale(actor, this.gore);
      }
      this._animate(actor, enemy, dt, player, this.time);
    }
    const corpses = [];
    for (const [id, actor] of this.actors) { if (!present.has(id)) { if (actor.deathAge < 0) actor.deathAge = 0; this._animate(actor, null, dt, player, this.time); } if (actor.deathAge >= 0) corpses.push(actor); }
    corpses.sort((a, b) => b.deathAge - a.deathAge); const limit = this.quality === 'low' ? 5 : 12;
    for (let i = 0; i < corpses.length; i++) { const actor = corpses[i]; if (actor.deathAge > 8.2 || corpses.length - i > limit) { this.scene.remove(actor.group); actor.dispose(); this.actors.delete(actor.id); if (simulationIds.has(actor.id)) this.retired.add(actor.id); } }
    this.fragments.update(dt,player);
    for(const contact of this.fragments.drainContacts())this._fragmentContact(contact);
    this.surfaceMarks.update();
    this._updateParticles(this.particles, this.debrisMesh, dt); this._updateParticles(this.sparks, this.sparkMesh, dt);
    this._updateSmoke(dt, camera);
    // A removed barricade must not leave its deposits floating in the air.
    if(this.simulation?._surfaceActive){
      for(let i=this.puddles.length-1;i>=0;i--){
        const surface=this.puddles[i].surface;
        if(surface&&!this.simulation._surfaceActive(surface)){this.puddles.splice(i,1);this.puddlesDirty=true;}
      }
    }
    let growing=this.puddlesDirty, tintDirty=this.puddlesDirty;
    for(let i=0;i<this.puddles.length;i++){
      const p=this.puddles[i];
      const wetAge=p.wetAge||0;
      p.wetAge=Math.min(24,wetAge+dt);
      if(this.puddlesDirty||p.wetAge!==wetAge){
        STAIN_COLOR.copy(FRESH_STAIN).lerp(DRY_STAIN,Math.min(1,p.wetAge/24));
        this.puddleMesh.setColorAt(i,STAIN_COLOR);tintDirty=true;
      }
      if(!this.puddlesDirty&&p.age>=1.875)continue;
      p.age+=dt;const scale=p.size*Math.min(1,.25+p.age*.4);
      if(p.normal){
        STAIN_NORMAL.set(p.normal.x,p.normal.y,p.normal.z).normalize();
        TEMP.position.set(p.x,p.y,p.z).addScaledVector(STAIN_NORMAL,.0015+i*.000035);
        if(p.tangent){
          STAIN_TANGENT.set(p.tangent.x,p.tangent.y,p.tangent.z).normalize();
          STAIN_UP.crossVectors(STAIN_NORMAL,STAIN_TANGENT).normalize();
          STAIN_BASIS.makeBasis(STAIN_TANGENT,STAIN_UP,STAIN_NORMAL);
          TEMP.quaternion.setFromRotationMatrix(STAIN_BASIS);
        }else{TEMP.quaternion.setFromUnitVectors(FORWARD,STAIN_NORMAL);TEMP.rotateZ(p.angle);}
      }else{
        TEMP.position.set(p.x, .056 + i * .00015, p.z); TEMP.rotation.set(-Math.PI / 2, 0, p.angle);
      }
      TEMP.scale.set(scale*(p.stretch||1.5),scale,1);TEMP.updateMatrix();this.puddleMesh.setMatrixAt(i,TEMP.matrix);
      growing = true;
    }
    showInstances(this.puddleMesh, this.gore ? this.puddles.length : 0);
    if(growing)uploadPrefix(this.puddleMesh.instanceMatrix,this.puddleMesh.count);
    if(tintDirty)uploadPrefix(this.puddleMesh.instanceColor,this.puddleMesh.count);
    this.puddlesDirty = false;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tracer = this.tracers[i]; tracer.life -= dt;
      if (tracer.life <= 0 && !tracer.fresh) this.tracers.splice(i, 1);
      tracer.fresh = false;
    }
    for (let i = 0; i < this.tracers.length; i++) { const t = this.tracers[i]; TEMP.position.copy(t.position).addScaledVector(t.direction, t.length * .5); TEMP.quaternion.setFromUnitVectors(FORWARD, t.direction); TEMP.scale.set(.007, .007, t.length); TEMP.updateMatrix(); this.tracerMesh.setMatrixAt(i, TEMP.matrix); }
    showInstances(this.tracerMesh, this.tracers.length);
    uploadPrefix(this.tracerMesh.instanceMatrix, this.tracers.length);
    this._updateBlastLight(dt,camera?camera.getWorldPosition(TRAIL_POINT):player);
    for (let i = this.shockwaves.length - 1; i >= 0; i--) { const s = this.shockwaves[i]; s.age += dt; const duration=s.water?.58:.42; s.mesh.scale.setScalar((s.water?.025:.25) + s.radius * Math.min(1,s.age/duration)); s.mesh.material.opacity = Math.max(0, (s.water?.30:.46)*(1-s.age/duration)); if (s.age > duration) { this.scene.remove(s.mesh); s.mesh.material.dispose(); this.shockwaves.splice(i, 1); } }
    this._objects(projectiles, pickups, dt, this.time);
  }
  combatStats(){
    let corpses=0;for(const actor of this.actors.values())if(actor.deathAge>=0)corpses++;
    return {actors:this.actors.size,corpses,fragments:this.fragments.pieces.length,fragmentCells:this.fragments.mesh.count,
      particles:this.particles.length,sparks:this.sparks.length,smoke:this.smoke.length,visibleSmoke:this.smokeMesh.geometry.instanceCount,
      stains:this.puddles.length,marks:this.surfaceMarks.marks.length,flashes:this.blastFlashes.length,
      contactQueries:this.corpseContactQueries||0,contactCorrections:this.corpseCorrections||0};
  }
  reset() {
    this.fragments.reset();this.surfaceMarks.reset();
    this.corpseContactQueries=0;this.corpseCorrections=0;
    for (const a of this.actors.values()) { this.scene.remove(a.group); a.dispose(); } this.actors.clear(); this.retired.clear();
    for (const m of this.grenades.values()) this.scene.remove(m); for (const m of this.pickups.values()) this.scene.remove(m); this.grenades.clear(); this.pickups.clear();
    for (const s of this.shockwaves) { this.scene.remove(s.mesh); s.mesh.material.dispose(); }
    this.particlePool.push(...this.particles, ...this.sparks);
    for (const key of ['particles', 'sparks', 'smoke', 'puddles', 'tracers', 'shockwaves']) this[key].length = 0;
    for (const mesh of [this.debrisMesh, this.sparkMesh, this.puddleMesh, this.tracerMesh]) showInstances(mesh, 0);
    this.smokeMesh.geometry.instanceCount = 0; this.smokeMesh.visible = false;
    this.puddlesDirty=false;this.flashLife=0;this.blastFlashes.length=0;this.explosionLight.intensity=0;
  }
  dispose() {
    this.reset();
    this.particlePool.length = 0;
    this.fragments.dispose();this.surfaceMarks.dispose();
    if (this.warmActor) { this.scene.remove(this.warmActor.group); this.warmActor.dispose(); this.warmActor = null; }
    this.infectedSurfaces?.dispose();
    for (const mesh of [this.debrisMesh, this.sparkMesh, this.smokeMesh, this.puddleMesh, this.tracerMesh, this.explosionLight]) this.scene.remove(mesh);
    for (const m of [...Object.values(this.materials), this.debrisMaterial, this.sparkMaterial, this.puddleMaterial, this.tracerMaterial, this.grenadeMaterial, ...Object.values(this.pickupMaterials), ...Object.values(this.pickupHaloMaterials), this.smokeMesh.material]) m.dispose();
    for (const g of [this.puddleGeometry, this.shockGeometry, this.grenadeGeometry, this.pickupGeometry, this.pickupCoinGeometry, this.smokeMesh.geometry]) g.dispose();
    for (const mesh of [this.debrisMesh, this.sparkMesh, this.puddleMesh, this.tracerMesh]) mesh.dispose();
  }
}

function buildWeapon(id, materials, mounted = false) {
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
  if (mounted) {
    const cells = [...parts.body, ...parts.magazine, ...parts.bolt, ...parts.pump];
    const display = new THREE.InstancedMesh(CUBE, materials.voxel, cells.length);
    for (const [i, cell] of cells.entries()) {
      display.setMatrixAt(i, cell.matrix);
      display.setColorAt(i, cell.color);
    }
    display.castShadow = display.receiveShadow = true;
    display.name = id + ' / rack display';
    return display;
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

export function mountedWeapon(id, material) {
  return buildWeapon(id, {voxel: material}, true);
}

export class WeaponView {
  constructor(camera, viewScene = camera.userData.viewScene || camera) {
    this.camera = camera; this.viewScene = viewScene;
    this.root = new THREE.Group(); this.root.name = 'First-person weapon'; this.root.position.set(.27, -.27, -.38); viewScene.add(this.root);
    this.previousCameraLayerMask = camera.layers.mask; camera.layers.enable(1); camera.userData.viewModelRoot = this.root;
    this.materials = { voxel: new THREE.MeshStandardMaterial({ roughness: .47, metalness: .44 }), steel: new THREE.MeshStandardMaterial({ color: 0x424c50, roughness: .4, metalness: .75 }), hands: new THREE.MeshStandardMaterial({ roughness: .94, metalness: .015 }) };
    this.models = new Map(); for (const id of ['pistol', 'smg', 'shotgun']) { const model = buildWeapon(id, this.materials); model.visible = id === 'pistol'; this.models.set(id, model); this.root.add(model); }
    this.current = 'pistol'; this.recoil = 0; this.muzzleTime = 0; this.aim = 0; this.reloadTime = 0; this.reloadDuration = 1.8; this.movePhase = 0; this.reducedMotion = false;
    this.meleeMotion = new MeleeMotion(); this.meleeView = buildMeleeView(); viewScene.add(this.meleeView);
    this.shotMotion = new ShotMotion(); this.flashFresh = false; this.drawTime = 0; this.sprint = 0; this.moveWeight = 0;
    this.swayX = 0; this.swayY = 0; this.lastLook = null; this.currentAmmo = 8; this.lastState = {};
    this.light = new THREE.PointLight(0xffc472, 0, 7.5, 2); camera.add(this.light);
    // The renderer draws this layer separately. Close world lights such as the
    // player's flashlight cannot wash out gunmetal and fabric at arm's length.
    this.lightingRig = new THREE.Group(); this.lightingRig.name = 'Weapon-only neutral lighting'; viewScene.add(this.lightingRig);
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
  setVisible(value) {
    this.root.visible = !!value;
    this.lightingRig.visible = !!value;
    // A dark muzzle keeps the same world light layout in menus and gameplay.
    if (!value) { this.light.intensity = 0; this._clearMelee(); }
  }
  _clearMelee() {
    this.meleeMotion.reset(); poseMeleeView(this.meleeView, this.meleeMotion.update(0), false);
    const model = this.models.get(this.current);
    if (model) model.userData.supportHand.visible = true;
  }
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
      this.recoil = this.muzzleTime = this.drawTime = this.sprint = this.moveWeight = this.swayX = this.swayY = 0;
      this._clearMelee();
      this.shotMotion.reset(); this.flashFresh = false; this.lastLook = null;
      this.light.intensity = 0; this.flash.visible = false; this.flashMaterial.uniforms.uAlpha.value = 0;
      for (const model of this.models.values()) this._resetParts(model);
      this.update(0, this.lastState);
    }
  }
  reset() {
    this.recoil = this.muzzleTime = this.aim = this.reloadTime = this.movePhase = 0;
    this._clearMelee();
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
    this.reloadTime = this.aim = this.muzzleTime = this.recoil = 0;
    this._clearMelee();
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
      this.drawTime = 0; this._clearMelee();
      this.recoil = this.reducedMotion ? 0 : this.current === 'shotgun' ? 1.5 : 1;
      if (!this.reducedMotion) this.shotMotion.fire(this.current);
      this.muzzleTime = this.reducedMotion ? 0 : .045; this.flashFresh = !this.reducedMotion;
      this.flashMaterial.uniforms.uSeed.value = Math.random() * 20; this.flash.rotation.z = Math.random() * 6.28;
    } else if (event.type === 'reload') {
      this._selectWeapon(event.weapon); this._clearMelee(); this.shotMotion.reset(); this.recoil = this.drawTime = 0;
      this.reloadDuration = Number.isFinite(event.duration) && event.duration > 0 ? event.duration : 1.8;
      this.reloadTime = this.reloadDuration;
    } else if (event.type === 'reloaded') {
      this.reloadTime = 0;
      if (Number.isFinite(event.ammo)) this.currentAmmo = event.ammo;
    } else if (event.type === 'melee') {
      // A confirmed gunshot wins if both actions arrive in the same frame.
      if (!this.reducedMotion && this.root.visible && !this.flashFresh) this.meleeMotion.start(event.hit);
    } else if (event.type === 'gameover' || event.type === 'grenade') this._clearMelee();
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
    this.drawTime = Math.max(0, this.drawTime - dt);
    const melee = this.meleeMotion.update(dt);
    poseMeleeView(this.meleeView, melee, !!motion && this.root.visible);
    const stow = this.meleeView.visible ? melee.stow : 0;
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

    this.root.position.set(
      THREE.MathUtils.lerp(.245, 0, this.aim) + Math.sin(this.movePhase) * bob + this.swayX * sway + reload.x + stow * .12,
      THREE.MathUtils.lerp(-.255, profile.aimHeight, this.aim) + Math.sin(this.movePhase * 2) * bob * .55 + breath + this.swayY * sway + reload.y - this.sprint * .045 - draw * .19 - stow * .30,
      -.37 + shot.kick * recoilScale + reload.z + draw * .09 + stow * .045);
    this.root.rotation.set(
      shot.pitch * recoilScale + reload.pitch - this.sprint * .17 - draw * .32 - this.swayY * sway - stow * .19,
      hip * -.035 + reload.yaw + this.swayX * sway - stow * .13,
      hip * -.035 + shot.roll * recoilScale + reload.roll + this.sprint * .08 + draw * .16 - this.swayX * sway + stow * .12);

    const emptyPistol = weaponId === 'pistol' && this.currentAmmo === 0 && (!reloading || progress < .83);
    rig.slide.position.z = Math.max(emptyPistol ? .072 : 0, reload.slide, shot.slide * motion);
    rig.bolt.position.z = Math.max(reload.bolt, shot.bolt * motion);
    rig.pump.position.z = Math.max(reload.pump, shot.pump * motion);
    rig.magazine.position.set(0, reload.magazineY, reload.magazineZ); rig.magazine.rotation.z = reload.magazineRoll;
    rig.supportHand.visible = !this.meleeView.visible;
    rig.supportHand.position.set(reload.handX, reload.handY, reload.handZ + (reloading ? 0 : shot.pump * motion));
    rig.supportHand.rotation.set(reload.handPitch, 0, reload.handRoll); rig.shell.visible = reload.shellVisible;

    this.flash.position.set(0, rig.muzzleY, rig.muzzleZ - .02);
    this.root.updateMatrix();
    this.light.position.copy(this.flash.position).applyMatrix4(this.root.matrix);
    this.flash.visible = !!motion && this.muzzleTime > 0;
    this.flashMaterial.uniforms.uAlpha.value = this.muzzleTime / .045;
    this.light.intensity = motion && this.muzzleTime > 0 ? 12 * this.muzzleTime / .045 : 0;
    this.flash.scale.setScalar((weaponId === 'shotgun' ? 1.2 : weaponId === 'smg' ? .68 : .82) * (1 - this.aim * .22));
  }
  dispose() {
    this.viewScene.remove(this.root, this.lightingRig, this.meleeView);this.camera.remove(this.light);
    disposeMeleeView(this.meleeView);
    if (this.camera.userData.viewModelRoot === this.root) delete this.camera.userData.viewModelRoot;
    this.camera.layers.mask = this.previousCameraLayerMask;
    // Articulated parts share CUBE with enemies and effects; release instance
    // buffers without disposing that shared geometry.
    for (const model of this.models.values()) for (const mesh of model.userData.instanceMeshes) mesh.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
    this.flash.geometry.dispose(); this.flashMaterial.dispose();
  }
}
