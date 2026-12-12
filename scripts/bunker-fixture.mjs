// Headless map for collision and encounter tests. All production builders run.
import * as THREE from '../vendor/three.module.js';
import { BunkerWorld, createBunkerLayout } from '../src/world.js';
import { buildNorthWing } from '../src/north-wing.js';
import { buildListeningVault } from '../src/listening-vault.js';
import { buildWaterworks } from '../src/waterworks.js';
import { buildServiceBays } from '../src/service-bays.js';
import { buildReceivingHall } from '../src/receiving-hall.js';

import { districtLayout } from '../src/district-layout.js';

export function productionMap({open=false}={}) {
  const world = Object.create(BunkerWorld.prototype);
  world.collision = createBunkerLayout();
  world.mat = {}; world.random = () => 0.5; world.root = { add() {} };
  world._box = world._pipe = world._sign = world._stationMarker = () => {};
  world._mesh = () => new THREE.Object3D();
  for (const build of ['_architecture', '_furnace', '_industrial', '_props', '_stations']) world[build]();
  world.receiving = {};
  buildNorthWing(world);
  buildWaterworks(world);
  world.vault={};
  buildListeningVault(world);
  buildServiceBays(world);
  buildReceivingHall(world);
  districtLayout(world,{open});
  return world.collision;
}
