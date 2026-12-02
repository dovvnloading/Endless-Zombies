import test from 'node:test';
import assert from 'node:assert/strict';
import { DragLook } from '../src/input-state.js';
import { EncounterAudio } from '../src/encounter-audio.js';

test('looking and returning to the starting pixel never fires a shot', () => {
  const gesture = new DragLook();
  gesture.begin(1, 100, 100);
  assert.deepEqual(gesture.move(1, 121, 102), { x: 21, y: 2 });
  gesture.move(1, 100, 100);
  assert.equal(gesture.finish(1, 100, 100), false);
  gesture.begin(1, 100, 100);
  assert.equal(gesture.finish(2, 101, 101), false);
  assert.equal(gesture.finish(1, 101, 101), true);
});

test('one combat score rises with nearby enemies and falls at wave clear', () => {
  const gains = [];
  const audio = Object.assign(Object.create(EncounterAudio.prototype), {
    running: true, age: 2, answered: true, bed: true, audible: false,
    context: { currentTime: 1 }, nextCue: new Map(), play() {},
    musicGain: { gain: { setTargetAtTime(level) { gains.push(level); } } },
  });
  const player = { x: 0, z: 0, yaw: 0 };
  const contact = { x: 0, z: 19, type: 'runner' };
  audio.update(.1, player, [contact], true);
  contact.z = 6;
  audio.update(.1, player, [contact], true);
  contact.z = 8;
  audio.update(.1, player, [contact], true);
  audio.update(.1, player, [contact], false);
  assert.deepEqual(gains, [.34, 0]);
});
