import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
    ambience: { update() {} }, running: true, age: 2, answered: true, bed: true, audible: false, nextPresence: Infinity,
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

function vocalFixture(keys) {
  const starts = [], ducks = [];
  const node = { connect: next => next, disconnect() {} };
  const context = {
    currentTime: 1,
    createGain: () => ({ ...node, gain: { value: 1, setTargetAtTime() {} } }),
    createBufferSource() {
      return {
        ...node, playbackRate: {},
        start(at) { starts.push({ at, key: this.buffer.key, rate: this.playbackRate.value }); },
        stop() { this.onended(); },
      };
    },
  };
  const audio = Object.assign(Object.create(EncounterAudio.prototype), {
    context, player: { x: 0, z: 0, yaw: 0 }, running: true, age: 2, answered: true, bed: true,
    active: new Set(), nextCue: new Map(), creatureVoices: new Map(), lastTake: new Map(),
    buffers: new Map(keys.map(key => [key, { key, duration: .52 }])),
    nextPresence: 0, taunted: new WeakSet(), audible: false, gore: false,
    loadNearbyBeds() {}, ambience: { update() {} },
    musicGain: { gain: { setTargetAtTime() {} } },
    creatureDuck: { gain: { cancelScheduledValues() {}, setTargetAtTime(level) { ducks.push(level); } } },
  });
  return { audio, starts, ducks };
}

test('simultaneous enemies share the attack cooldown and each strike varies the take', () => {
  const { audio, starts } = vocalFixture(['infected-attack-bark', 'infected-attack-rasp']);
  const strike = { type: 'attack', id: 1, creature: 'shambler', x: -4, z: 2 };
  audio.event(strike);
  audio.event({ ...strike, id: 2, x: 3 });
  assert.equal(starts.length, 1);
  audio.context.currentTime += .2;
  audio.event({ ...strike, id: 2, x: 3 });
  assert.equal(starts.length, 2);
  assert.notEqual(starts[0].key, starts[1].key);
  audio.paused = true;
  audio.context.currentTime++;
  audio.event({ ...strike, id: 3 });
  assert.equal(starts.length, 2);
});

test('nearby infected grunt, taunt once, and give one pain reaction to a burst', () => {
  const { audio, starts } = vocalFixture(['infected-idle-grunt', 'infected-taunt-growl', 'infected-damage-choke']);
  const enemy = { id: 1, type: 'runner', x: 0, z: 10 };
  audio.update(.1, audio.player, [enemy], false);
  audio.update(.1, audio.player, [{ ...enemy, listening: true }], true);
  assert.equal(starts.length, 0);
  audio.update(.1, audio.player, [enemy], true);
  assert.equal(starts.at(-1).key, 'infected-idle-grunt');
  audio.creatureVoices.get(enemy.id).source.stop();
  audio.context.currentTime = 10;
  enemy.z = 6;
  audio.update(.1, audio.player, [enemy], true);
  assert.equal(starts.at(-1).key, 'infected-taunt-growl');
  audio.event({ type: 'damage' });
  audio.event({ type: 'hit', enemy });
  audio.event({ type: 'hit', enemy });
  assert.equal(starts.length, 3);
  assert.equal(starts.at(-1).key, 'infected-damage-choke');
  assert.ok(starts.at(-1).at > 10 && starts.at(-1).rate > 1);
  audio.creatureVoices.get(enemy.id).source.stop();
  audio.context.currentTime = 20;
  audio.update(.1, audio.player, [enemy], true);
  assert.equal(starts.at(-1).key, 'infected-idle-grunt');
});

test('a hound warning lowers the combat score and its pounce barks once on launch', () => {
  const { audio, starts, ducks } = vocalFixture(['hound-tell', 'hound-attack-snarl']);
  const hound = { enemyId: 2, creature: 'k9', x: 2, z: 3 };
  audio.event({ ...hound, type: 'creaturetell' });
  audio.context.currentTime += .54;
  audio.event({ ...hound, type: 'creaturelunge' });
  audio.context.currentTime += .3;
  audio.event({ ...hound, type: 'attack', pounce: true });
  assert.deepEqual(starts.map(voice => voice.key), ['hound-tell', 'hound-attack-snarl']);
  assert.deepEqual(ducks, [.55, 1]);
  assert.equal(audio.creatureVoices.size, 1);
});

test('the run preloads the complete enemy bank from its deployed Ogg paths', async t => {
  const decoded = [];
  const directory = new URL('../assets/audio/enemies/', import.meta.url);
  const expected = readdirSync(directory).sort();
  assert.ok(expected.length > 0);
  t.mock.method(globalThis, 'fetch', async url => {
    const file = new URL(url);
    if (!file.href.startsWith(directory.href)) return { ok: false };
    const bytes = readFileSync(file);
    return { ok: true, arrayBuffer: async () => ({ name: file.pathname.split('/').pop(), bytes }) };
  });
  const audio = Object.assign(Object.create(EncounterAudio.prototype), {
    stop() {}, music: {}, radio: { request() {} }, pending: new Map(), activeDecodes: 0, buffers: new Map(),
    context: { decodeAudioData({ name, bytes }) { decoded.push([name, bytes]); return Promise.resolve({}); } },
  });
  audio.start(true);
  await Promise.all([...audio.pending.values()].map(request => request.done));
  assert.deepEqual(decoded.map(([name]) => name).sort(), expected);
  for (const [name, bytes] of decoded) {
    assert.equal(bytes.toString('ascii', 0, 4), 'OggS', name);
    assert.ok(bytes.length > 1000, name);
  }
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


test('director score anticipates incoming groups but never suppresses nearby danger or exceeds combat mix',()=>{
  const gains=[];
  const audio=Object.assign(Object.create(EncounterAudio.prototype),{
    loadNearbyBeds(){},ambience:{update(){}},running:true,age:2,answered:true,bed:true,audible:false,nextPresence:Infinity,
    context:{currentTime:1},musicGain:{gain:{setTargetAtTime(level){gains.push(level);}}},updatePursuit(){}
  });
  const player={x:0,z:0,yaw:0};
  audio.update(.1,player,[],true,{phase:'lull'});
  audio.update(.1,player,[],true,{phase:'warning'});
  audio.update(.1,player,[],true,{phase:'warning'}); // no repeated automation
  audio.update(.1,player,[],true,{phase:'lull',warden:'signaling'});
  audio.update(.1,player,[{type:'runner',x:0,z:4}],true,{phase:'lull',warden:'signaling'});
  audio.update(.1,player,[{type:'runner',x:0,z:4}],true,{phase:'lull'});
  audio.update(.1,player,[],true,{phase:'lull'});
  audio.update(.1,player,[],false,{phase:'warning',warden:'signaling'});
  assert.deepEqual(gains,[.12,.18,.34,0]);
  audio.paused=true;audio.update(.1,player,[],true,{phase:'warning'});
  assert.deepEqual(gains,[.12,.18,.34,0]);
});
