import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFreightDetails, buildTransmitterDetails, buildPumpDetails, buildArchiveDetails} from '../src/environment-details.js';

const cases = [
  [buildFreightDetails, -22, 21.4],
  [buildTransmitterDetails, -40, -22],
  [buildPumpDetails, -63, -40],
  [buildArchiveDetails, -104, -63],
];

function collect(build) {
  const receiving = Object.fromEntries(['timber','dial','cloth','seal','oxide','ochre','worn','brass','iron'].map(key => [key, key]));
  const boxes = [];
  const collision = { obstacles: [], shotObstacles: [], stations: [], spawnPoints: [] };
  const world = { receiving, mat: { porcelain: 'porcelain' }, collision,
    _box(...args) { boxes.push(args); },
    random() { assert.fail('detail builders must not consume the bunker layout RNG'); },
  };
  build(world);
  assert.deepEqual(collision, { obstacles: [], shotObstacles: [], stations: [], spawnPoints: [] });
  return boxes;
}

test('environment props are deterministic, bounded, batched, and do not change gameplay geometry', () => {
  for (const [build, north, south] of cases) {
    const boxes = collect(build);
    assert.deepEqual(boxes, collect(build));
    assert.ok(boxes.length >= 15 && boxes.length <= 650, build.name);
    for (const [x,y,z,sx,sy,sz,material,tint,yaw] of boxes) {
      assert.ok([x,y,z,sx,sy,sz,tint,yaw].every(Number.isFinite));
      assert.ok(sx > 0 && sy > 0 && sz > 0 && Math.max(sx,sy,sz) <= .65);
      assert.ok(z > north && z < south, build.name);
      assert.ok(y >= 0 && Math.abs(x) < 17.6);
      assert.ok(tint > 0 && tint <= 1);
      assert.ok(['timber','dial','cloth','seal','oxide','ochre','worn','brass','iron','porcelain'].includes(material));
    }
  }
});

test('pump floor details stay on solid side aisles and remain flush with the floor', () => {
  const hatches = collect(buildPumpDetails).filter(([,y]) => y < .15);
  assert.ok(hatches.length > 20);
  for (const [x,y,z,sx,sy,sz] of hatches) {
    assert.ok(x+sx/2 < -8 || x-sx/2 > 2, 'keep the well and bridge clear');
    assert.ok(y-sy/2 >= .0455-1e-8 && y+sy/2 < .07);
    assert.ok(z-sz/2 > -63 && z+sz/2 < -40);
  }
});

test('expanded details populate all four authored work areas', () => {
  const has = (boxes,x,y,z,r=.35) => boxes.some(([bx,by,bz]) =>
    Math.abs(bx-x)<r && Math.abs(by-y)<r && Math.abs(bz-z)<r);
  const freight = collect(buildFreightDetails);
  assert.ok(has(freight,6.52,1.53,4.02));
  assert.ok(has(freight,14.4,1.16,-9.275));
  const transmitter = collect(buildTransmitterDetails);
  assert.ok(has(transmitter,-7.08,1.205,-28.65));
  assert.ok(has(transmitter,-10.56,2.25,-38.72));
  const pump = collect(buildPumpDetails);
  assert.ok(has(pump,-12.42,1.14,-48.46));
  assert.ok(has(pump,4.52,.78,-61.96));
  const archive = collect(buildArchiveDetails);
  assert.ok(has(archive,-13.48,1.335,-78.02));
  assert.ok(has(archive,10.52,1.335,-91.02));
  assert.ok(has(archive,16.085,.65,-96.8));
});
