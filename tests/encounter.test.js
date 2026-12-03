import test from 'node:test';
import assert from 'node:assert/strict';
import { RadioChannel } from '../src/radio.js';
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
    loadNearbyBeds() {},
    ambience: { update() {} }, running: true, age: 2, answered: true, bed: true, audible: false,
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

test('pausing mid-exchange resumes the recording and caption at the same offset', () => {
  const starts = [], duckLevels = [];
  const context = {
    currentTime: 0,
    createBufferSource() {
      return { connect() {}, stop() {}, disconnect() {}, start(_, offset) { starts.push(offset); } };
    },
  };
  const duck = { gain: { setTargetAtTime(level) { duckLevels.push(level); } } };
  const radio = new RadioChannel(context, {}, duck, new Map([['radio-opening', { duration: 5.72 }]]));
  radio.request('opening');
  radio.update();
  assert.match(radio.text, /LT VALE/);
  context.currentTime = 3.2;
  radio.update();
  assert.match(radio.text, /KELLER/);
  radio.pause();
  assert.equal(radio.text, '');
  context.currentTime = 20;
  radio.update();
  assert.match(radio.text, /KELLER/);
  assert.deepEqual(starts, [0, 3.2]);
  context.currentTime = 23;
  radio.update();
  assert.equal(radio.text, '');
  assert.equal(duckLevels.at(-1), 1);
});

test('power and first brute queue once, have caption fallback and reset on retry', () => {
  const context = { currentTime: 0 };
  const radio = new RadioChannel(context, {}, { gain: { setTargetAtTime() {} } }, new Map());
  const audio = Object.assign(Object.create(EncounterAudio.prototype), { radio, running: true, requestBed() {}, play() {} });
  const brute = { type: 'spawn', enemy: { type: 'brute' } };
  audio.event({ type: 'power' });
  audio.event(brute);
  audio.event(brute);
  radio.update();
  assert.match(radio.text, /transmitter/);
  context.currentTime = 4;
  radio.update();
  radio.update();
  assert.match(radio.text, /grating/);
  context.currentTime = 6;
  radio.update();
  audio.event(brute);
  radio.update();
  assert.equal(radio.text, '');
  radio.reset();
  audio.event(brute);
  radio.update();
  assert.match(radio.text, /grating/);
});

test('barricade damage voices the remaining plank count, then the breach', () => {
  const cues = [];
  const audio = Object.assign(Object.create(EncounterAudio.prototype), {
    running: true, play(key, _level, position) { cues.push([key, position.x]); },
  });
  for (const integrity of [2, 1, 0]) audio.event({ type: 'barricadehit', integrity, x: 7, z: -9 });
  assert.deepEqual(cues, [['board-knock', 7], ['board-strain', 7], ['breach', 7]]);
});

test('simultaneous attackers share a cooldown and alternate only after playback starts', () => {
  const starts = [], context = { currentTime: 4 };
  let available = false;
  const audio = Object.assign(Object.create(EncounterAudio.prototype), {
    running: true, nextCue: new Map(), nextAttack: 'attack-bark', context,
    play(key, _level, position) {
      if (!available) return;
      starts.push([key, position.x]);
      return {};
    },
  });
  const attack = { type: 'attack', x: -4, z: 2 };
  audio.event(attack);
  available = true;
  audio.event(attack);
  audio.event(attack);
  context.currentTime += .7;
  audio.event({ ...attack, x: 3 });
  audio.paused = true;
  context.currentTime++;
  audio.event(attack);
  assert.deepEqual(starts, [['attack-bark', -4], ['attack-rasp', 3]]);
});

test('a cancelled decode keeps its slot until it settles and cannot replace a retry', async t => {
  const started = [];
  t.mock.method(globalThis, 'fetch', async url => ({
    ok: true, arrayBuffer: async () => new URL(url).pathname.split('/').pop(),
  }));
  const audio = Object.assign(Object.create(EncounterAudio.prototype), {
    activeDecodes: 0, pending: new Map(), buffers: new Map(),
    context: { decodeAudioData: key => new Promise(resolve => started.push({ key, resolve })) },
  });
  const nextTurn = () => new Promise(resolve => setImmediate(resolve));
  const first = Array.from({ length: 5 }, (_, index) => audio.load('clip-' + index));
  const background = audio.load('background');
  const opening = audio.load('radio-opening', true);
  assert.equal(audio.load('radio-opening'), opening);
  await nextTurn();
  assert.equal(started.length, 5);

  audio.cancelLoad('clip-0', audio.pending.get('clip-0'));
  const retry = audio.load('clip-0', true);
  await first[0];
  started[0].resolve('cancelled sample');
  await nextTurn();
  assert.equal(audio.buffers.has('clip-0'), false);
  assert.equal(started[5].key, 'radio-opening.ogg');
  started[5].resolve('opening sample');
  await opening;
  await nextTurn();
  assert.equal(started[6].key, 'clip-0.ogg');
  started[6].resolve('replacement sample');
  await retry;
  await nextTurn();
  assert.equal(started[7].key, 'background.ogg');
  for (const entry of [...started.slice(1, 5), started[7]]) entry.resolve('sample');
  await Promise.all([...first, background]);
  assert.equal(audio.buffers.get('clip-0'), 'replacement sample');
  assert.equal(audio.activeDecodes, 0);
});

test('positional PCM survives movement at the preload edge and an active tail', () => {
  const loads = [];
  const audio = Object.assign(Object.create(EncounterAudio.prototype), {
    age: 0, pending: new Map(), requestedBeds: new Map(), buffers: new Map(),
    ambience: { voices: new Map() },
    load(key) { loads.push(key); this.buffers.set(key, {}); },
  });
  const near = { x: 7, z: 17 }, far = { x: 7, z: 19 }, key = 'furnace-draft';
  audio.loadNearbyBeds(near);
  audio.loadNearbyBeds(far);
  audio.age = 1;
  audio.loadNearbyBeds(near);
  audio.age = 2;
  audio.loadNearbyBeds(far);
  audio.age = 4;
  audio.ambience.voices.set(key, {});
  audio.loadNearbyBeds(far);
  assert.deepEqual(loads, [key]);
  assert.equal(audio.buffers.has(key), true);
  audio.ambience.voices.delete(key);
  audio.loadNearbyBeds(far);
  assert.equal(audio.buffers.has(key), false);
  audio.loadNearbyBeds(near);
  assert.deepEqual(loads, [key, key]);
});
