import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld } from '../src/world.js';
import { updateWaterworksLights, waterworksMaterials } from '../src/waterworks.js';
import { vaultMaterials } from '../src/listening-vault.js';

// Kaltvar is lit for the torch and the infrared goggles. Each lamp throws a pool
// onto its own equipment and the floor between the pools stays dark. These limits
// hold that balance in every zone the shared light rig serves.

// Run the production lighting pass without a canvas, renderer, textures or WebGL.
function litWorld() {
  const world = Object.assign(Object.create(BunkerWorld.prototype), {
    scene: new THREE.Scene(), lights: [], mat: {}, receiving: { skyMap: null }, waterworks: { water: {} },
  });
  world._mesh = () => ({ rotation: {} });
  world._pipe = () => {};
  world._lighting();
  return world;
}

// Physically based falloff as three.js shades it: inverse square, windowed to zero at the light's distance.
function illuminance(light, point) {
  const d = light.getWorldPosition(new THREE.Vector3()).distanceTo(point);
  const window = light.distance > 0 ? Math.max(0, 1 - (d / light.distance) ** 4) ** 2 : 1;
  return light.intensity * window / Math.max(d ** light.decay, .01);
}

const brightestChannel = color => {
  const hex = color.getHex();
  return Math.max(hex >> 16, (hex >> 8) & 255, hex & 255);
};

test('the bunker keeps a dark ambient floor under the cloud dome', () => {
  const world = litWorld(), { scene } = world;
  assert.ok(world.hemi.intensity <= .06, `ambient fill ${world.hemi.intensity} lifts every unlit corner`);
  assert.ok(scene.fog.density >= .035, 'fog must swallow the far end of each hall');
  assert.ok(brightestChannel(scene.background) <= 16, 'background must read as night');
  assert.ok(brightestChannel(scene.fog.color) <= 16, 'fog must fade toward black');
  const dome = scene.getObjectByName('Clouds above Kaltvar');
  assert.ok(brightestChannel(dome.material.color) <= 96, 'the broken roof must not glow like a lit window');
  assert.ok(world.waterworks.water.envMapIntensity <= .25, 'the wells must not mirror a bright sky');
});

test('every lamp lights a pool on its equipment instead of the whole room, in each shared rig', () => {
  const world = litWorld();
  for (const [zone, z] of [['south', 8], ['north', -45], ['vault', -80]]) {
    updateWaterworksLights(world, z);
    assert.equal(world.lightZone, zone);
    let lamps = 0;
    world.scene.traverse(light => {
      // The furnace fire is a flame, not a fitting, and is allowed to blaze.
      if (!light.isLight || light.isHemisphereLight || light === world.fireLight) return;
      const position = light.getWorldPosition(new THREE.Vector3());
      const lands = light.isSpotLight ? light.target.position : new THREE.Vector3(position.x, 0, position.z);
      const where = `${light.type} at ${position.toArray().map(v => v.toFixed(1)).join(', ')} in the ${zone} rig`;
      const pool = illuminance(light, lands);
      assert.ok(pool <= 2, `${where} lights its pool at ${pool.toFixed(2)}`);
      if (light.isSpotLight) {
        assert.ok(light.distance <= 2 * position.distanceTo(lands), `${where} reaches far past its pool`);
      }
      lamps++;
    });
    assert.ok(lamps >= 20, `${zone} rig should still light its stations`);
  }
});

test('lamp-lit surfaces keep only a trace of self-illumination', t => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const { water } = waterworksMaterials();
  assert.ok(brightestChannel(water.emissive) <= 32, 'reservoir water must stay black until light reaches it');
  for (const [name, material] of Object.entries(vaultMaterials())) {
    if (!material.isMaterial) continue;
    assert.ok(brightestChannel(material.emissive) <= 64, `vault ${name} glows on its own`);
  }
});
