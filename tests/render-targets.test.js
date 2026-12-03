import test from 'node:test';
import assert from 'node:assert/strict';
import { planRenderTargets, targetSampleCounts } from '../src/renderer.js';

const limits = { width: 4096, height: 4096, hdr: true, samples: [4, 2] };

test('Ultra sample counts intersect color and depth renderbuffer support', () => {
  assert.deepEqual(targetSampleCounts(new Int32Array([2, 8, 4, 4]), new Int32Array([8, 2])), [2]);
  const noHdrMSAA = { ...limits, samples: targetSampleCounts([], [4, 2]) };
  const { candidates } = planRenderTargets(1280, 720, 1.25, 'ultra', noHdrMSAA);
  assert.equal(candidates[0].samples, 0);
  assert.deepEqual([candidates[0].width, candidates[0].height], [1600, 900]);
  assert.equal(candidates[0].hdr, true);
});

test('an attachment cap scales both axes for wide or tall viewports', () => {
  const wide = planRenderTargets(8192, 2048, 1.5, 'ultra', limits).candidates[0];
  const tall = planRenderTargets(2048, 8192, 1.5, 'ultra', limits).candidates[0];
  assert.deepEqual([wide.width, wide.height], [4096, 1024]);
  assert.deepEqual([tall.width, tall.height], [1024, 4096]);
});

test('an allocation budget skips oversized MSAA and has bounded lower-size LDR candidates', () => {
  const budget = 25 * 1024 * 1024;
  const { requestedScale, candidates } = planRenderTargets(1280, 720, 1, 'ultra', limits, budget);
  assert.equal(requestedScale, 1);
  assert.deepEqual(candidates.map(c => [c.width, c.height, c.hdr, c.samples]), [
    [1280, 720, true, 0], [1024, 576, false, 0], [512, 288, false, 0],
  ]);
  assert.ok(candidates.every(c => c.bytes <= budget));
  const tiny = planRenderTargets(8000, 100, 2, 'ultra', limits, 24).candidates;
  assert.deepEqual(tiny.map(c => [c.width, c.height, c.bytes]), [[1, 1, 24]]);
});

test('transient zero dimensions and invalid device scale still produce a usable candidate', () => {
  const { candidates } = planRenderTargets(0, NaN, Infinity, 'low', { ...limits, hdr: false });
  assert.deepEqual(candidates.map(c => [c.width, c.height, c.bloomWidth, c.bloomHeight]), [[1, 1, 1, 1]]);
});
