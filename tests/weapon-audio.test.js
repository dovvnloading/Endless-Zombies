import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine } from '../src/audio.js';

function harness() {
  const audio = new AudioEngine(), cues = [], sounds = [];
  let ready = true;
  audio._ready = () => ready && !audio.paused && !audio.disposed;
  audio._limited = () => true;
  audio._noise = options => sounds.push({ kind: 'noise', ...options });
  audio._tone = (frequency, options) => sounds.push({ kind: 'tone', frequency, ...options });
  const renderCue = audio._weaponCue.bind(audio);
  audio._weaponCue = (type, weaponId) => { cues.push({ type, weaponId }); renderCue(type, weaponId); };
  return { audio, cues, sounds, setReady(value) { ready = value; } };
}

function advance(audio, weaponId, from, to, reloadRounds = 6) {
  for (let i = Math.round(from * 100); i <= Math.round(to * 100); i++) {
    audio.updateWeapon({ weaponId, reloading: true, reloadProgress: i / 100, reloadRounds });
  }
}

test('the reverb interpolation preserves the original decay to a 24-bit sample step', t => {
  function random() {
    let seed = 1945;
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  const source = t.mock.method(Math, 'random', random());
  for (const sampleRate of [48000, 96000]) {
    source.mock.mockImplementation(random());
    const audio = new AudioEngine(), channels = [];
    audio.context = {
      sampleRate,
      createBuffer(count, length) {
        for (let i = 0; i < count; i++) channels.push(new Float32Array(length));
        return { getChannelData: channel => channels[channel] };
      },
    };
    audio._impulse(2.15);
    const next = random();
    let maxDifference = 0;
    for (const [channel, samples] of channels.entries()) {
      const reflections = new Map([[.037, .34], [.079, .19], [.143, .1]]
        .map(([delay, gain]) => [Math.floor(sampleRate * (delay + channel * .0023)), gain]));
      let smooth = 0;
      for (let i = 0; i < samples.length; i++) {
        smooth = smooth * .72 + (next() * 2 - 1) * .28;
        const expected = i < sampleRate * .012 ? 0 : smooth * Math.pow(1 - i / samples.length, 3.7);
        const value = Math.fround(Math.fround(expected) + (reflections.get(i) ?? 0));
        maxDifference = Math.max(maxDifference, Math.abs(value - samples[i]));
      }
    }
    assert.ok(maxDifference <= 2 ** -23, `sample rate ${sampleRate}, max error ${maxDifference}`);
  }
});

test('transient routes reuse routing nodes and give each cue a fresh envelope', () => {
  function node() {
    return {
      outputs: new Set(),
      connect(destination) { this.outputs.add(destination); return destination; },
      disconnect() { this.outputs.clear(); },
    };
  }
  function parameter() {
    return {
      events: [],
      cancelScheduledValues(at) { this.events = this.events.filter(([, time]) => time < at); },
      setValueAtTime(value, time) { this.events.push([value, time]); },
      linearRampToValueAtTime(value, time) { this.events.push([value, time]); },
      exponentialRampToValueAtTime(value, time) { this.events.push([value, time]); },
    };
  }
  function source() {
    return Object.assign(node(), {
      start(time) { this.startedAt = time; },
      stop(time) { this.stoppedAt = time; },
    });
  }
  const audio = new AudioEngine(), created = [];
  audio.context = {
    currentTime: 1,
    createGain() {
      const gain = Object.assign(node(), { gain: parameter() }); created.push(gain); return gain;
    },
    createStereoPanner() {
      const panner = Object.assign(node(), { pan: parameter() }); created.push(panner); return panner;
    },
    close() { return Promise.resolve(); },
  };
  audio.effectsBus = node();
  audio.reverb = node();
  audio.maxVoices = 1;
  const first = source(), noiseFilter = node();
  audio._route(first, { volume: .2, duration: .4, delay: .2, pan: -.5, wet: .3 }, [noiseFilter]);
  const oldEnd = first.onended;
  const [panner, gain, send] = created;
  assert.deepEqual([...panner.outputs], [audio.effectsBus, send]);
  audio.context.currentTime = 1.1;
  const second = source();
  audio._route(second, { volume: .1, duration: .1, pan: .8, wet: 0 });
  const nextGain = created[3];
  assert.deepEqual(created, [panner, gain, send, nextGain]);
  assert.deepEqual([...second.outputs], [nextGain]);
  assert.deepEqual([...panner.outputs], [audio.effectsBus]);
  assert.equal(panner.pan.value, .8);
  assert.equal(first.outputs.size, 0);
  assert.equal(noiseFilter.outputs.size, 0);
  assert.equal(send.outputs.size, 0);
  assert.equal(second.startedAt, 1.1);
  assert.equal(nextGain.gain.events.length, 3);
  assert.deepEqual(nextGain.gain.events[0], [0, 1.1]);
  assert.equal(gain.outputs.size, 0);
  oldEnd();
  assert.equal(audio.voices.size, 1, 'a delayed event from an old source cannot release a reused route');
  second.onended();
  assert.equal(audio.voices.size, 0);
  assert.equal(audio.transientRoutes.length, 1);
  audio.dispose();
  assert.equal(gain.outputs.size, 0);
  assert.equal(audio.transientRoutes.length, 0);
});

test('magazine foley follows authoritative phases once and never schedules future reload sounds', () => {
  for (const weaponId of ['pistol', 'smg']) {
    const { audio, cues, sounds } = harness();
    audio.event({ type: 'reload', weapon: weaponId });
    advance(audio, weaponId, 0, 0.23);
    assert.equal(cues.length, 0);
    advance(audio, weaponId, 0.24, 0.65);
    assert.deepEqual(cues.map(cue => cue.type), ['remove']);
    advance(audio, weaponId, 0.66, 0.82);
    assert.deepEqual(cues.map(cue => cue.type), ['remove', 'seat']);
    advance(audio, weaponId, 0.83, 1);
    assert.deepEqual(cues.map(cue => cue.type), ['remove', 'seat', 'action']);
    for (let i = 0; i < 5; i++) audio.updateWeapon({ weaponId, reloading: true, reloadProgress: 1 });
    assert.equal(cues.length, 3, 'a held or completed pose cannot repeat its cue');
    audio.event({ type: 'reloaded', weapon: weaponId });
    assert.equal(audio.weaponHandling, null);
    assert.ok(sounds.every(sound => !sound.delay), 'reload layers begin now, never after a future phase');
    assert.ok(sounds.every(sound => sound.volume > 0 && sound.volume < 0.08 && sound.duration <= 0.1));
  }
});

test('shotgun insertion foley reflects rounds loaded and then closes the action', () => {
  for (const rounds of [1, 3, 6, 10]) {
    const { audio, cues } = harness();
    audio.event({ type: 'reload', weapon: 'shotgun' });
    advance(audio, 'shotgun', 0, 1, rounds);
    assert.equal(cues.filter(cue => cue.type === 'shell').length, Math.min(rounds, 10));
    assert.equal(cues.at(-1).type, 'pump');
    assert.equal(cues.filter(cue => cue.type === 'pump').length, 1);
    assert.ok(cues.every(cue => cue.weaponId === 'shotgun'));
  }
});

test('seeks, newly observed reloads and unavailable audio do not replay missed phases', () => {
  const { audio, cues, setReady } = harness();
  audio.updateWeapon({ weaponId: 'pistol', reloading: true, reloadProgress: 0.7 });
  assert.equal(cues.length, 0, 'first late observation only establishes the cursor');
  advance(audio, 'pistol', 0.71, 0.85);
  assert.deepEqual(cues.map(cue => cue.type), ['action']);
  cues.length = 0;
  audio.event({ type: 'reload', weapon: 'pistol' });
  audio.updateWeapon({ weaponId: 'pistol', reloading: true, reloadProgress: 0.9 });
  assert.equal(cues.length, 0, 'large progress jump does not make a burst');
  audio.event({ type: 'reload', weapon: 'shotgun' });
  setReady(false);
  advance(audio, 'shotgun', 0, 0.8);
  setReady(true);
  advance(audio, 'shotgun', 0.81, 0.9);
  assert.deepEqual(cues.map(cue => cue.type), ['pump'], 'only a future crossing is audible after unlocking');
});

test('cancel, switch, supply, upgrade, pause and run reset clear the reload cursor', () => {
  const operations = [
    audio => audio.updateWeapon({ weaponId: 'pistol', reloading: false, reloadProgress: 0 }),
    audio => audio.event({ type: 'switch', weapon: 'smg' }),
    audio => audio.event({ type: 'purchase', stationType: 'ammo' }),
    audio => audio.event({ type: 'purchase', stationType: 'upgrade' }),
    audio => audio.event({ type: 'purchase', weapon: 'smg' }),
    audio => audio.event({ type: 'gameover' }),
    audio => audio.setPaused(true),
    audio => audio.resetWeaponHandling(),
  ];
  for (const cancel of operations) {
    const { audio, cues, setReady } = harness();
    audio.event({ type: 'reload', weapon: 'pistol' });
    advance(audio, 'pistol', 0, 0.4);
    assert.equal(cues.length, 1);
    setReady(false);
    cancel(audio);
    assert.equal(audio.weaponHandling, null, 'lifecycle updates still apply without an audio context');
    audio.setPaused(false); setReady(true); cues.length = 0;
    audio.updateWeapon({ weaponId: 'pistol', reloading: true, reloadProgress: 0.7 });
    assert.equal(cues.length, 0, 'resuming at an existing pose must not replay old cues');
    audio.event({ type: 'reload', weapon: 'pistol' });
    advance(audio, 'pistol', 0, 0.3);
    assert.deepEqual(cues.map(cue => cue.type), ['remove'], 'a fresh reload can play its phases normally');
  }
});

test('malformed or regressing progress is bounded and cannot repeatedly trigger the same mechanism', () => {
  const { audio, cues } = harness();
  audio.event({ type: 'reload', weapon: 'pistol' });
  advance(audio, 'pistol', 0, 0.3);
  for (let i = 0; i < 5; i++) {
    audio.updateWeapon({ weaponId: 'pistol', reloading: true, reloadProgress: 0.2 });
    audio.updateWeapon({ weaponId: 'pistol', reloading: true, reloadProgress: 0.3 });
  }
  assert.equal(cues.length, 1);
  for (const progress of [NaN, Infinity, -Infinity, '0.7']) {
    assert.doesNotThrow(() => audio.updateWeapon({ reloading: true, reloadProgress: progress }));
    assert.equal(audio.weaponHandling, null);
  }
  assert.doesNotThrow(() => audio.updateWeapon());
  assert.doesNotThrow(() => audio.event(null));
  audio.dispose();
  assert.equal(audio.weaponHandling, null);
});


test('directed arrival and carrier cues are bounded, directional and safe before audio unlock',()=>{
  const audio=new AudioEngine(),sounds=[];
  audio.context={currentTime:10,state:'running'};
  audio.buffers={};
  audio.encounter={player:{x:0,z:0,yaw:0},event(){}};
  audio._noise=opts=>sounds.push(['noise',opts]);
  audio._tone=(freq,opts)=>sounds.push(['tone',opts]);
  audio.event({type:'spawn',closeArrival:false,x:4,z:0});
  assert.equal(sounds.length,0);
  audio.event({type:'spawn',closeArrival:true,x:4,z:0});
  assert.equal(sounds.length,1);
  assert.equal(sounds[0][1].pan,1);
  audio.event({type:'spawn',closeArrival:true,x:-4,z:0});
  assert.equal(sounds.length,1,'arrival sound must be rate-limited');
  audio.context.currentTime+=.31;
  audio.event({type:'spawn',closeArrival:true,x:-4,z:0});
  assert.equal(sounds.at(-1)[1].pan,-1);
  audio.event({type:'hordewarning'});
  assert.equal(sounds.length,5);
  audio.event({type:'hordewarning'});
  assert.equal(sounds.length,5);
  audio.muted=true;audio.context.currentTime+=2;
  audio.event({type:'hordewarning'});
  assert.equal(sounds.length,5);
  audio.muted=false;audio.paused=true;
  audio.event({type:'spawn',closeArrival:true,x:4,z:0});
  assert.equal(sounds.length,5);
  assert.doesNotThrow(()=>new AudioEngine().event({type:'hordewarning'}));
});


test('Warden carrier cues are rate limited and obey mute and pause',()=>{
  const audio=new AudioEngine(),sounds=[];
  audio.context={currentTime:1,state:'running'};audio.buffers={};
  audio._tone=(f,o)=>sounds.push({f,...o});audio._noise=o=>sounds.push(o);
  audio.encounter={player:{x:0,z:0,yaw:0},event(){}};
  audio.event({type:'wardensignal',x:8,z:0});
  audio.event({type:'wardensignal',x:8,z:0});
  assert.equal(sounds.length,2);
  assert.ok(sounds.every(s=>s.pan===1));
  audio.event({type:'wardenjam',x:-8,z:0});audio.event({type:'wardenrally'});audio.event({type:'wardendown'});
  assert.equal(sounds.length,5);
  assert.equal(sounds[2].pan,-1);
  assert.equal(sounds[3].pan,0);
  assert.equal(sounds[4].pan,0);
  assert.ok(sounds.every(s=>s.volume<=.055));
  audio.muted=true;audio.event({type:'wardenjam'});
  audio.muted=false;audio.paused=true;audio.event({type:'wardenrally'});
  assert.equal(sounds.length,5);
});
