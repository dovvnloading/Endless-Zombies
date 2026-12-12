/**
 * Endless Zombies — procedural audio, created December 2026.
 * Weapon and movement synthesis, mixed with local encounter recordings.
 * Distributed under the repository's AGPL-3.0 license.
 */
import { EncounterAudio } from './encounter-audio.js';
import { playPassage } from './passage-sound.js';
import { TRENCH_TIMING, trenchReloadCues } from './weapon-motion.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const randomBetween = (a, b) => a + Math.random() * (b - a);
// Linear interpolation of this decay stays within one 24-bit sample step.
// Prepare it once at module load and reuse it at the device's actual rate.
const impulseSteps = 4096;
const impulseDecay = Float32Array.from({ length: impulseSteps + 1 },
  (_, i) => Math.pow(1 - i / impulseSteps, 3.7));
const ambienceControlPeriod = 1 / 30;
const deathToneDuration = 3.5;
const MAGAZINE_CUES = Object.freeze([
  { progress: 0.24, type: 'remove' },
  { progress: 0.66, type: 'seat' },
  { progress: 0.83, type: 'action' },
]);

function reloadCues(weaponId, rounds) {
  if (weaponId !== 'shotgun') return MAGAZINE_CUES;
  return trenchReloadCues(rounds);
}

/**
 * A deliberately restrained horror mix. Call unlock() directly in the first
 * pointer/key activation; everything else is safe before an audio context exists.
 */
export class AudioEngine {
  constructor() {
    this.context = null;
    this.volume = 0.7;
    this.musicVolume = 0.8;
    this.muted = false;
    this.paused = false;
    this.disposed = false;
    this.voices = new Set();
    this.transientRoutes = [];
    this.ambientNodes = [];
    this.maxVoices = 72;
    this.stepClock = 0.15;
    this.heartbeatClock = 0.7;
    this.ambientClock = 5.0;
    this.lastEvents = new Map();
    this.unhealthy = 0;
    this._unlocking = null;
    this.weaponHandling = null;
    this.trenchShot = null;
  }

  async unlock() {
    if (this.disposed) return false;
    if (this._unlocking) return this._unlocking;
    this._unlocking = this._unlock();
    try {
      return await this._unlocking;
    } finally {
      this._unlocking = null;
    }
  }

  async _unlock() {
    try {
      if (!this.context) {
        const AudioContextType = typeof window !== 'undefined'
          ? window.AudioContext || window.webkitAudioContext
          : null;
        if (!AudioContextType) return false;
        this.context = new AudioContextType({ latencyHint: 'interactive' });
      }
      // Claim user activation immediately. Let input dispatch and the game's
      // Start transition finish before synthesizing the shared audio buffers.
      const resumed = this.context.state === 'suspended' ? this.context.resume().catch(() => {}) : null;
      if (!this.buffers) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (this.disposed) return false;
        this._buildGraph();
      }
      await resumed;
      this._applyGain();
      if (this.paused) this._schedulePause();
      return this.context.state === 'running';
    } catch (error) {
      // An unsupported device, rejected autoplay, or exhausted audio resource
      // must never prevent the game from starting. A later gesture can retry.
      return false;
    }
  }

  _buildGraph() {
    const c = this.context;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.gameGate = c.createGain();
    this.gameGate.gain.value = this.paused ? 0 : 1;
    this.effectsBus = c.createGain();
    this.effectsBus.gain.value = 0.8;
    this.ambienceBus = c.createGain();
    this.ambienceBus.gain.value = 0.64;
    this.reverb = c.createConvolver();
    this.reverb.buffer = this._impulse(2.15);
    this.reverbGain = c.createGain();
    this.reverbGain.gain.value = 0.23;
    this.compressor = c.createDynamicsCompressor();
    this.compressor.threshold.value = -15;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 9;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.22;
    // Remove inaudible subsonic movement before the limiter.
    this.masterHighpass = c.createBiquadFilter();
    this.masterHighpass.type = 'highpass';
    this.masterHighpass.frequency.value = 25;
    this.effectsBus.connect(this.gameGate);
    this.ambienceBus.connect(this.gameGate);
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.gameGate);
    this.gameGate.connect(this.master);
    this.master.connect(this.masterHighpass);
    this.masterHighpass.connect(this.compressor);
    this.compressor.connect(c.destination);
    this.buffers = this._noiseBuffers();
    this._buildAmbience();
    if (typeof Audio !== 'undefined' && c.createMediaElementSource) {
      this.encounter = new EncounterAudio(c, this.gameGate);
      this.encounter.score.setVolume(this.musicVolume);
    }
  }

  _noiseBuffers() {
    const c = this.context;
    const length = Math.floor(c.sampleRate * 2);
    const white = c.createBuffer(1, length, c.sampleRate);
    const brown = c.createBuffer(1, length, c.sampleRate);
    const pink = c.createBuffer(1, length, c.sampleRate);
    const w = white.getChannelData(0);
    const b = brown.getChannelData(0);
    const p = pink.getChannelData(0);
    let last = 0;
    let p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < length; i++) {
      const n = Math.random() * 2 - 1;
      w[i] = n;
      last = (last + n * 0.02) / 1.02;
      b[i] = last * 3.5;
      p0 = p0 * 0.99765 + n * 0.099046;
      p1 = p1 * 0.963 + n * 0.2965164;
      p2 = p2 * 0.57 + n * 1.0526913;
      p[i] = (p0 + p1 + p2 + n * 0.1848) * 0.12;
    }
    // Looping ambience must not click at its seam.
    const seam = Math.min(512, Math.floor(length / 10));
    for (const data of [w, b, p]) {
      for (let i = 0; i < seam; i++) {
        const mix = i / seam;
        data[length - seam + i] = data[length - seam + i] * (1 - mix) + data[i] * mix;
      }
    }
    return { white, brown, pink };
  }

  _impulse(seconds) {
    const c = this.context;
    const length = Math.floor(c.sampleRate * seconds);
    const buffer = c.createBuffer(2, length, c.sampleRate);
    const step = impulseSteps / length;
    const predelay = c.sampleRate * .012;
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let smooth = 0;
      for (let i = 0; i < length; i++) {
        // Dense, dark concrete reflections with a delayed onset.
        smooth = smooth * 0.72 + (Math.random() * 2 - 1) * 0.28;
        if (i < predelay) continue;
        const t = i * step;
        const base = Math.floor(t);
        const decay = impulseDecay[base] + (impulseDecay[base + 1] - impulseDecay[base]) * (t - base);
        data[i] = smooth * decay;
      }
      for (const [delay, gain] of [[0.037, 0.34], [0.079, 0.19], [0.143, 0.1]]) {
        const i = Math.floor(c.sampleRate * (delay + channel * 0.0023));
        if (i < length) data[i] += gain;
      }
    }
    return buffer;
  }

  _buildAmbience() {
    const c = this.context;
    this.wind = this._ambientNoise('brown', 460, 0.115, -0.2);
    this.air = this._ambientNoise('pink', 1100, 0.022, 0.35, 'bandpass');
    this.drones = [];
    for (const [frequency, volume, pan] of [[38, 0.025, -0.5], [38.28, 0.022, 0.5], [76.15, 0.009, 0]]) {
      const source = c.createOscillator();
      source.type = 'sine';
      source.frequency.value = frequency;
      const gain = c.createGain();
      gain.gain.value = volume;
      const panner = this._panner(pan);
      source.connect(gain);
      gain.connect(panner);
      panner.connect(this.ambienceBus);
      source.start();
      this.ambientNodes.push(source, gain, panner);
      this.drones.push({ source, gain, volume });
    }
    // A slow fluctuating ventilation rumble, mixed below the gun tails.
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;
    lfoGain.gain.value = 0.022;
    lfo.connect(lfoGain);
    lfoGain.connect(this.wind.gain.gain);
    lfo.start();
    this.ambientNodes.push(lfo, lfoGain);
  }

  _ambientNoise(kind, frequency, volume, pan, filterType = 'lowpass') {
    const c = this.context;
    const source = c.createBufferSource();
    source.buffer = this.buffers[kind];
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = 0.6;
    const gain = c.createGain();
    gain.gain.value = volume;
    const panner = this._panner(pan);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.ambienceBus);
    source.start();
    this.ambientNodes.push(source, filter, gain, panner);
    return { source, filter, gain, panner };
  }

  _panner(pan = 0) {
    const c = this.context;
    if (c.createStereoPanner) {
      const panner = c.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      return panner;
    }
    return c.createGain();
  }

  _applyGain() {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * 0.64, now, 0.025);
  }

  setVolume(value) {
    this.volume = clamp(Number.isFinite(Number(value)) ? Number(value) : 0.7, 0, 1);
    this._applyGain();
  }

  setMusicVolume(value) {
    this.musicVolume = clamp(Number.isFinite(Number(value)) ? Number(value) : 0.8, 0, 1);
    this.encounter?.score.setVolume(this.musicVolume);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyGain();
  }

  setPaused(paused) {
    clearTimeout(this.pauseTimer);
    clearTimeout(this.deathTimer);
    this.paused = Boolean(paused);
    if (this.paused) this.encounter?.pause(); else this.encounter?.resume();
    if (this.paused) {
      this.resetWeaponHandling();
      for (const voice of this.voices) voice.finish();
    }
    if (!this.context || !this.gameGate) return;
    const now = this.context.currentTime;
    this.gameGate.gain.cancelScheduledValues(now);
    this.gameGate.gain.setTargetAtTime(this.paused ? 0 : 1, now, 0.045);
    if (this.paused) {
      this._schedulePause();
    } else if (this.context.state === 'suspended' && !this._unlocking) {
      void this.context.resume().catch(() => {});
    }
    this.stepClock = 0.15;
  }

  _schedulePause() {
    clearTimeout(this.pauseTimer);
    const context = this.context;
    if (!context?.suspend) return;
    // Keep the pause fade and recover if Resume arrives while suspension is in flight.
    this.pauseTimer = setTimeout(() => {
      if (!this.paused || this.disposed || context.state !== 'running') return;
      void context.suspend().then(() => {
        if (!this.paused && !this.disposed && context.state === 'suspended') return context.resume();
      }).catch(() => {});
    }, 225);
  }

  finishRun() {
    this.encounter?.stop();
    if (!this._ready()) {
      this.setPaused(true);
      return;
    }
    const recording = this.encounter?.voice('signal-loss', .38);
    const synthTail = deathToneDuration + .025 + this.reverb.buffer.duration;
    const cueDuration = Math.max(synthTail, recording?.buffer?.duration ?? 0);
    clearTimeout(this.deathTimer);
    this.deathTimer = setTimeout(() => this.setPaused(true), cueDuration * 1000);
  }

  _ready() {
    return this.buffers && this.context?.state === 'running' && !this.paused && !this.muted && this.volume > 0 && !this.disposed;
  }

  resetWeaponHandling() {
    this.weaponHandling = null;
    this.trenchShot = null;
  }

  _updateTrenchShot(weaponId, reloading, dt) {
    const state=this.trenchShot;
    if (!state) return;
    if (weaponId!=='shotgun'||reloading||this.paused||this.disposed) {
      this.trenchShot=null;return;
    }
    const previous=state.age;
    state.age+=clamp(Number.isFinite(dt)?dt:0,0,.1);
    // Advance the cursor even while muted; never replay missed mechanical cues.
    const t=TRENCH_TIMING;
    if (this._ready()) {
      if(previous<t.pumpStart&&state.age>=t.pumpStart)this._trenchCue('open');
      if(previous<t.eject&&state.age>=t.eject)this._trenchCue('eject');
      if(previous<t.pumpLock&&state.age>=t.pumpLock)this._trenchCue('lock');
    }
    if(state.age>=t.pumpLock)this.trenchShot=null;
  }

  _trenchCue(type) {
    if(type==='open'){
      this.encounter?.play('pump-slide',.28,null,.055);
      this._noise({type:'bandpass',frequency:1480,endFrequency:620,volume:.078,duration:.085,pan:-.12,wet:.12});
      this._tone(230,{end:112,type:'triangle',volume:.045,duration:.06,wet:.10});
    }else if(type==='eject'){
      this._tone(970,{end:520,type:'triangle',volume:.029,duration:.05,pan:.34,wet:.14});
      this._noise({type:'highpass',frequency:2600,volume:.024,duration:.045,pan:.44,wet:.20});
    }else if(type==='lock'){
      this._noise({type:'bandpass',frequency:1900,endFrequency:700,volume:.074,duration:.044,pan:-.06,wet:.11});
      this._tone(310,{end:122,type:'triangle',volume:.052,duration:.065,wet:.10});
    }
  }

  /**
   * Foley follows the same authoritative progress as the visible mechanism.
   * Nothing is scheduled ahead: cancellation and pause leave no future reload
   * sounds behind, and a seek or resumed frame never replays missed phases.
   */
  updateWeapon({ weaponId = 'pistol', reloading = false, reloadProgress = 0, reloadRounds = 6 } = {}, dt = 0) {
    this._updateTrenchShot(weaponId,reloading,dt);
    if (!reloading || !Number.isFinite(reloadProgress)) {
      this.weaponHandling = null;
      return;
    }
    const progress = clamp(reloadProgress, 0, 1);
    const rounds = clamp(Number.isFinite(reloadRounds) ? Math.floor(reloadRounds) : 6, 1, 10);
    let state = this.weaponHandling;
    if (!state || state.weaponId !== weaponId) {
      // A reload first observed partway through is a resynchronization, not a
      // request to play everything that happened before this frame.
      this.weaponHandling = { weaponId, progress, cues: reloadCues(weaponId, rounds) };
      return;
    }
    if (!state.cues) state.cues = reloadCues(weaponId, rounds);
    const previous = state.progress;
    if (progress <= previous) return;
    state.progress = progress;
    if (!this._ready() || progress - previous > 0.12) return;
    // Even an unusually long frame emits at most one mechanical gesture.
    const cue = state.cues.findLast(item => item.progress > previous && item.progress <= progress);
    if (cue) this._weaponCue(cue.type, weaponId);
  }

  _weaponCue(type, weaponId) {
    const mechanical = { remove: 'mag-out', seat: 'mag-seat', action: 'bolt-travel', shell: 'shell-feed', pump: 'pump-slide' };
    this.encounter?.play(mechanical[type], type === 'shell' ? .19 : .26, null, .055, false, weaponId === 'smg' ? .88 : 1);
    if (weaponId==='shotgun') {
      if(type==='shell'){
        this._noise({type:'bandpass',frequency:1820,endFrequency:910,volume:.043,duration:.042,pan:-.16,wet:.045});
        this._tone(710,{end:265,type:'triangle',volume:.028,duration:.045,pan:-.12,wet:.045});
      }else if(type==='pump'){
        this._noise({kind:'pink',type:'bandpass',frequency:1260,endFrequency:640,volume:.070,duration:.085,wet:.07});
        this._tone(260,{end:118,type:'triangle',volume:.052,duration:.055,wet:.07});
      }
      return;
    }
    if (weaponId === 'pistol') {
      // Close, distinct hand contacts layered under the existing recorded cue.
      // All voices begin at the visual phase crossing, never in the future.
      if (type === 'remove') {
        this._noise({kind:'pink',type:'bandpass',frequency:1350,endFrequency:580,volume:.043,duration:.075,pan:-.14,wet:.045});
        this._tone(355,{end:155,type:'triangle',volume:.022,duration:.044,pan:-.10,wet:.04});
      } else if (type === 'seat') {
        this._noise({type:'bandpass',frequency:2400,endFrequency:870,volume:.061,duration:.045,pan:-.06,wet:.06});
        this._tone(480,{end:142,type:'triangle',volume:.043,duration:.055,wet:.055});
        this._noise({kind:'brown',frequency:260,endFrequency:105,volume:.026,duration:.065,wet:.035});
      } else if (type === 'action') {
        this._noise({type:'highpass',frequency:3100,endFrequency:1250,volume:.052,duration:.055,pan:.08,wet:.065});
        this._tone(825,{end:220,type:'triangle',volume:.033,duration:.045,pan:.08,wet:.05});
      }
      return;
    }
    if (weaponId === 'smg') {
      // Lower, heavier close-up hand contacts under the recorded foley.
      // These events are synchronous with the animation phase cursor.
      if (type === 'remove') {
        this._noise({kind:'pink',type:'bandpass',frequency:920,endFrequency:410,volume:.046,duration:.085,pan:-.17,wet:.05});
        this._tone(210,{end:92,type:'triangle',volume:.035,duration:.055,wet:.06});
      } else if (type === 'seat') {
        this._noise({type:'bandpass',frequency:1480,endFrequency:710,volume:.065,duration:.052,pan:-.12,wet:.08});
        this._tone(285,{end:118,type:'triangle',volume:.047,duration:.068,wet:.065});
        this._noise({kind:'brown',frequency:240,endFrequency:90,volume:.028,duration:.063,wet:.04});
      } else if (type === 'action') {
        this._noise({type:'bandpass',frequency:1840,endFrequency:650,volume:.055,duration:.078,pan:.12,wet:.065});
        this._tone(490,{end:147,type:'triangle',volume:.042,duration:.051,pan:.12,wet:.06});
      }
      return;
    }
    const weight = 1;
    if (type === 'remove') {
      this._noise({ kind: 'pink', type: 'bandpass', frequency: 1150 * weight, endFrequency: 540, volume: 0.043, duration: 0.065, pan: -0.12, wet: 0.06 });
      this._tone(270 * weight, { end: 115, type: 'triangle', volume: 0.025, duration: 0.045, wet: 0.06 });
    } else if (type === 'seat') {
      this._noise({ type: 'bandpass', frequency: 1950 * weight, volume: 0.065, duration: 0.045, wet: 0.08 });
      this._tone(420 * weight, { end: 150, type: 'triangle', volume: 0.043, duration: 0.055, wet: 0.07 });
    } else if (type === 'action') {
      this._noise({ type: 'highpass', frequency: 2550 * weight, volume: 0.046, duration: 0.045, pan: 0.1, wet: 0.07 });
      this._tone(680 * weight, { end: 210, type: 'triangle', volume: 0.028, duration: 0.04, wet: 0.06 });
    } else if (type === 'shell') {
      this._noise({ type: 'highpass', frequency: 2100, volume: 0.029, duration: 0.035, pan: -0.12, wet: 0.05 });
      this._tone(980, { end: 380, type: 'triangle', volume: 0.018, duration: 0.045, pan: -0.12, wet: 0.06 });
    } else if (type === 'pump') {
      this._noise({ type: 'bandpass', frequency: 1450, endFrequency: 850, volume: 0.06, duration: 0.09, wet: 0.08 });
      this._tone(285, { end: 125, type: 'triangle', volume: 0.045, duration: 0.055, wet: 0.08 });
    }
  }

  _track(source, middle, gain, route) {
    const voice = { finish: null };
    let finished = false;
    voice.finish = () => {
      if (finished) return;
      finished = true;
      source.onended = null;
      try { source.stop(); } catch (_) { /* Already ended. */ }
      source.disconnect();
      for (const node of middle) node.disconnect();
      gain.disconnect();
      route.panner.disconnect();
      route.send?.disconnect();
      this.voices.delete(voice);
      if (!this.disposed && this.transientRoutes.length < this.maxVoices) this.transientRoutes.push(route);
    };
    source.onended = voice.finish;
    this.voices.add(voice);
  }

  _route(source, { volume, duration, attack = 0.002, delay = 0, pan = 0, wet = 0.2, bus = this.effectsBus }, middle = []) {
    const c = this.context;
    while (this.voices.size >= this.maxVoices) this.voices.values().next().value.finish();
    const route = this.transientRoutes.pop() ?? { panner: this._panner(), send: null };
    const { panner } = route;
    const gain = c.createGain();
    const now = c.currentTime, start = now + Math.max(0, delay);
    if (panner.pan) panner.pan.value = clamp(pan, -1, 1);
    const sustain = Math.max(start + attack + 0.001, start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, volume), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, sustain);
    let previous = source;
    for (const node of middle) {
      previous.connect(node);
      previous = node;
    }
    previous.connect(gain);
    gain.connect(panner);
    panner.connect(bus);
    if (wet > 0) {
      const send = route.send ??= c.createGain();
      send.gain.value = wet;
      panner.connect(send);
      send.connect(this.reverb);
    }
    this._track(source, middle, gain, route);
    source.start(start);
    source.stop(sustain + 0.025);
    return source;
  }

  _tone(frequency, { end = frequency, type = 'sine', volume = 0.1, duration = 0.2, cutoff = 0, ...rest } = {}) {
    if (!this._ready()) return;
    const c = this.context;
    const source = c.createOscillator();
    const start = c.currentTime + Math.max(0, rest.delay || 0);
    source.type = type;
    source.frequency.setValueAtTime(Math.max(1, frequency), start);
    source.frequency.exponentialRampToValueAtTime(Math.max(1, end), start + duration);
    const middle = [];
    if (cutoff) {
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      middle.push(filter);
    }
    return this._route(source, { volume, duration, ...rest }, middle);
  }

  _noise({ kind = 'white', type = 'lowpass', frequency = 2000, endFrequency = frequency, q = 0.6, volume = 0.12, duration = 0.15, rate = 1, ...rest } = {}) {
    if (!this._ready()) return;
    const c = this.context;
    const source = c.createBufferSource();
    source.buffer = this.buffers[kind] || this.buffers.white;
    source.loop = true;
    source.playbackRate.value = rate;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    const start = c.currentTime + Math.max(0, rest.delay || 0);
    filter.frequency.setValueAtTime(Math.max(30, frequency), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), start + duration);
    return this._route(source, { volume, duration, ...rest }, [filter]);
  }

  _limited(name, seconds) {
    const now = this.context.currentTime;
    const last = this.lastEvents.get(name) ?? -1000;
    if (now - last < seconds) return false;
    this.lastEvents.set(name, now);
    return true;
  }

  _shot(weaponId = 'pistol') {
    if (!this._limited('shot', 0.035)) return;
    const id = String(weaponId).toLowerCase();
    const shotgun = /shotgun|trench|m1897/.test(id);
    const smg = /smg|mp40|mp-40|submachine/.test(id);
    const pitch = randomBetween(0.94, 1.06);
    if(shotgun){
      // The existing recorded report provides the room identity; transient,
      // weight and short decay layers are tuned beneath it. Mechanical foley
      // is emitted by the shared phase clock, not queued on this shot.
      this._noise({type:'highpass',frequency:5100,endFrequency:2200,volume:.15,duration:.032,wet:.24,rate:pitch});
      this._noise({frequency:3850,endFrequency:480,volume:.32,duration:.21,wet:.64,rate:pitch});
      this._noise({kind:'brown',frequency:310,endFrequency:76,volume:.25,duration:.27,wet:.46});
      this._tone(96*pitch,{end:43,volume:.24,duration:.18,wet:.32});
      this._noise({kind:'pink',type:'bandpass',frequency:940,endFrequency:210,volume:.072,duration:.21,wet:.65});
      return;
    }
    if (smg) {
      // Short envelopes retain a distinct pulse under the recorded report
      // without stacking long synthetic tails during sustained automatic fire.
      this._noise({type:'highpass',frequency:4700,endFrequency:2050,volume:.108,duration:.023,wet:.18,rate:pitch});
      this._noise({frequency:3200,endFrequency:740,volume:.195,duration:.074,wet:.47,rate:pitch});
      this._noise({kind:'brown',frequency:290,endFrequency:85,volume:.135,duration:.105,wet:.36});
      this._tone(126*pitch,{end:54,volume:.105,duration:.073,wet:.23});
      this._noise({type:'bandpass',frequency:1880,endFrequency:810,volume:.049,duration:.039,delay:.026,pan:.19,wet:.09});
      this._tone(randomBetween(2650,3250),{end:1850,type:'triangle',volume:.013,duration:.057,delay:.12,pan:.51,wet:.45});
      return;
    }
    if (!shotgun && !smg) {
      // The production report supplies the room identity; these quieter layers
      // add a sharp transient, compact body, and close mechanical tail.
      this._noise({type:'highpass',frequency:5200,endFrequency:2300,volume:.145,duration:.025,wet:.22,rate:pitch});
      this._noise({frequency:3700,endFrequency:720,volume:.23,duration:.105,wet:.54,rate:pitch});
      this._noise({kind:'brown',frequency:305,endFrequency:82,volume:.18,duration:.145,wet:.42});
      this._tone(143*pitch,{end:54,type:'sine',volume:.15,duration:.105,wet:.21});
      this._noise({type:'bandpass',frequency:2250,endFrequency:1050,volume:.046,duration:.037,delay:.037,pan:.14,wet:.09});
      this._tone(randomBetween(3050,3700),{end:1620,type:'triangle',volume:.017,duration:.073,delay:.18,pan:.58,wet:.46});
      return;
    }
  }

  _footstep(sprint, surface) {
    const side = (this.lastFoot = !this.lastFoot) ? -0.14 : 0.14;
    const material = surface?.() || 'stone';
    const key = 'step-' + material + (this.lastFoot ? '' : '-return');
    if (sprint) this.encounter?.play('gear', .12, null, .56, false, .94 + Math.random() * .1);
    if (this.encounter?.play(key, sprint ? .38 : .27, null, .1, false, .96 + Math.random() * .08)) return;
    this._noise({ kind: 'brown', frequency: 420, endFrequency: 110, volume: sprint ? 0.115 : 0.078, duration: 0.16, pan: side, wet: 0.27 });
    this._noise({ type: 'highpass', frequency: 1850, volume: sprint ? 0.026 : 0.018, duration: 0.075, delay: 0.016, pan: side, wet: 0.15 });
    this._tone(randomBetween(72, 96), { end: 44, volume: sprint ? 0.085 : 0.05, duration: 0.1, pan: side, wet: 0.1 });
  }

  _heartbeat(strength) {
    const volume = 0.04 + strength * 0.15;
    this._tone(67, { end: 39, volume, duration: 0.18, wet: 0 });
    this._tone(59, { end: 35, volume: volume * 0.7, duration: 0.15, delay: 0.18, wet: 0 });
    this._noise({ kind: 'brown', frequency: 145, volume: volume * 0.2, duration: 0.2, wet: 0 });
  }

  _ambientEvent(threat) {
    const pan = randomBetween(-0.85, 0.85);
    const type = Math.random();
    if (type < 0.4) {
      // A resonant pipe settling somewhere behind a wall.
      const frequency = randomBetween(160, 330);
      for (const [ratio, amplitude] of [[1, 0.028], [2.76, 0.014], [5.4, 0.006]]) {
        this._tone(frequency * ratio, { end: frequency * ratio * 0.98, volume: amplitude, duration: randomBetween(1.5, 2.6), pan, wet: 1.2 });
      }
      this._noise({ frequency: 900, volume: 0.025, duration: 0.055, pan, wet: 0.9 });
    } else if (type < 0.8) {
      // Low, slowly descending, breathy vocal texture; never a loud jump sting.
      const frequency = randomBetween(48, 80);
      this._tone(frequency, { end: frequency * 0.63, type: 'sawtooth', cutoff: 240, attack: 0.3, duration: 2.6, volume: 0.018 + threat * 0.012, pan, wet: 1.4 });
      this._noise({ kind: 'pink', type: 'bandpass', frequency: 420, endFrequency: 190, q: 2, volume: 0.025, attack: 0.32, duration: 2.0, pan, wet: 1.3 });
    } else {
      this._noise({ kind: 'pink', type: 'bandpass', frequency: 1900, endFrequency: 700, volume: 0.032, attack: 0.1, duration: 0.7, pan, wet: 0.8 });
      this._tone(74, { end: 45, volume: 0.045, duration: 0.38, delay: 0.16, pan, wet: 0.8 });
    }
  }

  update(dt, { health = 100, round = 1, threat = 0, moving = false, sprinting = false, surface, stamina = 100 } = {}) {
    if (!this._ready()) return;
    dt = clamp(Number(dt) || 0, 0, 0.25);
    const danger = clamp(Number(threat) || 0, 0, 1);
    if (stamina < 25 && moving) this.encounter?.play('player-breath', .29, null, 3.3);
    const healthPressure = clamp((48 - Number(health)) / 48, 0, 1);
    this.unhealthy = healthPressure;
    const now = this.context.currentTime;
    if ((this.nextAmbienceUpdate ?? 0) <= now) {
      this.nextAmbienceUpdate = now + ambienceControlPeriod;
      if (this.ambientDanger !== danger) {
        this.air.gain.gain.setTargetAtTime(0.018 + danger * 0.025, now, 1.2);
        this.wind.filter.frequency.setTargetAtTime(340 + danger * 240, now, 1.0);
        this.ambientDanger = danger;
      }
      const droneLevel = 1 + danger * 0.6 + Math.min(round, 20) * 0.015;
      if (this.droneLevel !== droneLevel) {
        for (const drone of this.drones) drone.gain.gain.setTargetAtTime(drone.volume * droneLevel, now, 1.0);
        this.droneLevel = droneLevel;
      }
    }
    if (moving) {
      this.stepClock -= dt;
      if (this.stepClock <= 0) {
        this._footstep(Boolean(sprinting), surface);
        this.stepClock = sprinting ? 0.29 : 0.44;
      }
    } else {
      this.stepClock = Math.min(this.stepClock, 0.13);
    }
    if (healthPressure > 0) {
      this.heartbeatClock -= dt;
      if (this.heartbeatClock <= 0) {
        this._heartbeat(healthPressure);
        this.heartbeatClock = 1.05 - healthPressure * 0.38;
      }
    } else {
      this.heartbeatClock = 0.4;
    }
    this.ambientClock -= dt;
    if (this.ambientClock <= 0) {
      this._ambientEvent(danger);
      this.ambientClock = randomBetween(7, 15) - danger * 3;
    }
  }

  _eventPan(event) {
    const player=this.encounter?.player;
    if (!player || ![player.x,player.z,player.yaw,event.x,event.z].every(Number.isFinite)) return 0;
    const dx=event.x-player.x,dz=event.z-player.z;
    return Math.max(-1,Math.min(1,(dx*Math.cos(player.yaw)-dz*Math.sin(player.yaw))/Math.max(1,Math.hypot(dx,dz))));
  }

  event(event = {}) {
    event = event || {};
    this.encounter?.event(event);
    const type = typeof event === 'string' ? event : event.type;
    // Keep the cursor correct even before audio unlocks or while it is paused.
    if (type === 'shoot') {
      const weaponId=event.weaponId||event.weapon?.id||event.weapon||'pistol';
      this.trenchShot=weaponId==='shotgun'&&!this.paused?{age:0}:null;
    } else if (type === 'reload') {
      this.trenchShot=null;
      const weaponId = event.weaponId || event.weapon?.id || event.weapon || 'pistol';
      this.weaponHandling = { weaponId, progress: 0, cues: null };
    } else if (type === 'reloaded' || type === 'switch' || type === 'gameover'
      || (type === 'purchase' && (event.weapon || event.stationType === 'ammo' || event.stationType === 'upgrade'))) {
      this.resetWeaponHandling();
    }
    if (!this._ready()) return;
    switch (type) {
      case 'ui':
        this._noise({ type: 'bandpass', frequency: event.paper ? 1800 : 950, volume: .04, duration: event.paper ? .10 : .027, wet: .02 });
        this.encounter?.voice(event.paper ? 'manual-paper' : 'selector', .19, null, .09);
        break;
      case 'goggleMount':
        if (!this._limited('goggleMount', .085)) break;
        this._noise({kind:'pink',type:'bandpass',frequency:event.lowering?1100:730,endFrequency:410,
          volume:.062,duration:.14,attack:.018,pan:-.25,wet:.015});
        this._tone(235,{end:135,type:'triangle',cutoff:1150,volume:.039,duration:.038,pan:-.21,wet:.015});
        break;
      case 'goggleContact':
        if (!this._limited('goggleContact', .085)) break;
        this._noise({type:'bandpass',frequency:1900,endFrequency:800,volume:.055,duration:.032,pan:.14,wet:.015});
        this._tone(event.powered?650:1180,{end:event.powered?1380:370,volume:.016,duration:.14,
          attack:.015,pan:.09,wet:.01});
        break;
      case 'shoot':
        if (event.upgraded) this._tone(715, { end: 195, type: 'triangle', cutoff: 1600, volume: .055, duration: .115, wet: .38 });
        if (event.ammo === 0 && (event.weaponId || event.weapon?.id || event.weapon) !== 'shotgun') this._noise({ type:'bandpass', frequency:2340, endFrequency:920, volume:.06, duration:.07, delay:.11, wet:.05 });
        this._shot(event.weaponId || event.weapon?.id || event.weapon || 'pistol');
        break;
      case 'reload':
        if (!this._limited('reload', 0.3)) break;
        this._noise({ kind: 'pink', type: 'bandpass', frequency: 950, endFrequency: 500, volume: 0.032, duration: 0.10, pan: -0.1, wet: 0.05 });
        break;
      case 'reloaded':
        this._noise({ type: 'bandpass', frequency: 1800, volume: 0.025, duration: 0.04, wet: 0.06 });
        this._tone(340, { end: 130, type: 'triangle', volume: 0.022, duration: 0.035, wet: 0.05 });
        break;
      case 'dryfire':
        if (this._limited('dryfire', 0.18)) {
          this._noise({ type: 'highpass', frequency: 1700, volume: 0.045, duration: 0.025, wet: 0.05 });
          this._tone(480, { end: 200, type: 'triangle', volume: 0.04, duration: 0.035, wet: 0.05 });
        }
        break;
      case 'hit':
        if (!this._limited('hit', 0.045)) break;
        this._noise({ kind: 'brown', frequency: 750, endFrequency: 120, volume: 0.13, duration: 0.16, wet: 0.15 });
        this._noise({ type: 'bandpass', frequency: event.headshot ? 2800 : 1700, volume: event.headshot ? 0.1 : 0.055, duration: 0.06, wet: 0.13 });
        if (event.headshot) this._tone(1120, { end: 590, type: 'triangle', volume: 0.028, duration: 0.09, wet: 0.15 });
        break;
      case 'kill':
        if (this._limited('kill', 0.08)) {
          this._noise({ kind: 'brown', frequency: 430, volume: 0.10, duration: 0.30, wet: 0.35 });
          this._tone(116, { end: 38, volume: 0.065, duration: 0.24, wet: 0.4 });
        }
        break;
      case 'damage':
        if (!this._limited('damage', 0.12)) break;
        this._noise({ kind: 'brown', frequency: 620, volume: 0.24, duration: 0.25, wet: 0.14 });
        this._tone(86, { end: 32, volume: 0.24, duration: 0.30, wet: 0.05 });
        this._noise({ type: 'bandpass', frequency: 1700, endFrequency: 700, volume: 0.05, duration: 0.16, wet: 0.08 });
        this.heartbeatClock = 0.15;
        break;
      case 'wave':
        if (!this._limited('wave', 1)) break;
        for (const [frequency, delay] of [[73.42, 0], [77.78, 0.08], [146.83, 0.17]]) {
          this._tone(frequency, { end: frequency * 0.975, type: 'sawtooth', cutoff: 420, volume: 0.055, attack: 0.14, duration: 2.4, delay, wet: 1.3 });
        }
        this._noise({ kind: 'brown', frequency: 700, endFrequency: 95, volume: 0.09, attack: 0.09, duration: 1.5, wet: 1 });
        break;
      case 'spawn': {
        if (!event.closeArrival || !this._limited('closeArrival',.30)) break;
        const pan=this._eventPan(event);
        // Brief directional scrape for an unavoidable close surfacing contact.
        this._noise({kind:'brown',type:'bandpass',frequency:480,endFrequency:180,volume:.085,duration:.23,attack:.025,pan,wet:.24});
        break;
      }
      case 'passage':
        playPassage(this,event);
        break;
      case 'wardring': {
        // Unequal bells strike in pairs at the distant night desk.
        const pan=this._eventPan(event);
        for(const delay of [0,.38])for(const hz of [837,1110]){
          this._tone(hz,{end:hz*.988,type:'triangle',volume:.041*event.level,delay,attack:.004,duration:.33,wet:.68,pan});
          this._tone(hz*1.016,{end:hz,volume:.013*event.level,delay:delay+.05,duration:.3,wet:.78,pan});
        }
        break;
      }
      case 'routeact': {
        const pan=this._eventPan(event);
        this._noise({type:'bandpass',frequency:870,endFrequency:295,volume:.066,duration:.17,wet:.22,pan});
        if(event.id==='feed'||event.id==='bleed'){
          this._noise({kind:'pink',type:'bandpass',frequency:530,endFrequency:2120,volume:.089,attack:.16,duration:2,pan,wet:.41});
        }else if(event.id==='tune'||event.id==='mast'||event.id==='call'){
          this._tone(436,{end:event.id==='call'?83:615,volume:.032,attack:.12,duration:1.4,pan,wet:.65});
          this._noise({kind:'pink',type:'bandpass',frequency:1700,endFrequency:670,volume:.035,duration:1.22,wet:.37,pan});
        }
        break;
      }
      case 'sectoropen': {
        this._noise({kind:'brown',frequency:410,endFrequency:89,volume:.11,duration:.74,attack:.06,wet:.56});
        this._noise({type:'bandpass',frequency:640,endFrequency:224,volume:.095,duration:.19,delay:.57,wet:.71});
        if(event.stage===3)this._noise({kind:'pink',type:'bandpass',frequency:1970,endFrequency:450,
          volume:.10,attack:.13,duration:3.3,wet:.69});
        if(event.stage===7){
          for(const [i,frequency] of [392,523,659,784].entries())
            this._tone(frequency,{type:'triangle',volume:.043,delay:i*.34,attack:.05,duration:1.55,wet:.82});
        }
        break;
      }
      case 'departure': {
          // Steam whistle and wheel joints speed up with the departing train.
          for(const frequency of [213,263,318])this._tone(frequency,{end:frequency*.92,type:'triangle',volume:.036,attack:.33,duration:2.8,pan:.47,wet:.83});
          for(let i=0;i<9;i++)this._noise({type:'bandpass',frequency:370,endFrequency:190,volume:.048-i*.003,delay:Math.sqrt(i)*1.9,duration:.28,pan:.38,wet:.4});
        break;
      }
      case 'wardensignal': {
        if (!this._limited('wardensignal',1)) break;
        // Rising directional carrier, never a siren/strobe; leaves the
        // normal attack mix intact. Visual tell/status is always available.
        const pan=this._eventPan(event);
        this._tone(145,{end:310,type:'triangle',cutoff:750,volume:.055,duration:1.0,attack:.10,pan,wet:.28});
        this._noise({kind:'pink',type:'bandpass',frequency:650,endFrequency:1250,volume:.035,duration:.50,attack:.06,pan,wet:.15});
        break;
      }
      case 'wardenjam':
        this._noise({type:'bandpass',frequency:1600,endFrequency:240,volume:.055,duration:.18,pan:this._eventPan(event),wet:.08});
        break;
      case 'wardenrally':
        this._tone(310,{end:160,type:'triangle',volume:.052,duration:.25,pan:this._eventPan(event),wet:.24});
        break;
      case 'wardendown':
        this._tone(180,{end:65,type:'triangle',volume:.045,duration:.32,pan:this._eventPan(event),wet:.30});
        break;
      case 'hordewarning':
        // Low-level carrier pulse: distinct from creature attack tells and
        // the round-start sting. The HUD gives the same warning with audio off.
        if (!this._limited('hordewarning', 1)) break;
        this._noise({ kind:'pink',type:'bandpass',frequency:890,endFrequency:610,volume:.035,duration:.24,attack:.035,wet:.12 });
        this._tone(196,{end:185,type:'triangle',cutoff:950,volume:.035,duration:.12,attack:.015,wet:.16});
        this._tone(233,{end:219,type:'triangle',cutoff:950,volume:.032,duration:.16,delay:.18,attack:.015,wet:.16});
        break;
      case 'roundclear':
        for (const [frequency, delay] of [[146.83, 0], [220, 0.16], [293.66, 0.32]]) {
          this._tone(frequency, { volume: 0.035, attack: 0.025, duration: 1.5, delay, wet: 1.2 });
        }
        break;
      case 'purchase':
      case 'pickup':
        if (!this._limited('reward', 0.12)) break;
        this._tone(520, { volume: 0.045, duration: 0.12, wet: 0.3 });
        this._tone(780, { volume: 0.037, duration: 0.20, delay: 0.07, wet: 0.5 });
        this._noise({ type: 'highpass', frequency: 3200, volume: 0.025, duration: 0.08, wet: 0.1 });
        break;
      case 'pickupdrop':
        this._tone(940, { end: 710, type:'triangle', volume:.032, duration:.12, wet:.35 });
        break;
      case 'pickupfade':
        this._tone(620, { end: 270, volume:.025, duration:.18, wet:.22 });
        break;
      case 'grenade':
        this._noise({ kind:'pink', type:'highpass', frequency:2900, endFrequency:1800, volume:.03, duration:.30, wet:.08 });
        break;
      case 'explosion':
        if (!this._limited('explosion', 0.04)) break;
        this._noise({ volume: 0.42, duration: 0.7, frequency: 4300, endFrequency: 160, wet: 1.1 });
        this._noise({ kind: 'brown', volume: 0.42, duration: 1.2, frequency: 600, endFrequency: 70, wet: 1.3 });
        this._tone(84, { end: 28, volume: 0.40, duration: 0.65, wet: 0.6 });
        for (let i = 0; i < 5; i++) {
          this._noise({ type: 'bandpass', frequency: randomBetween(1200, 3500), volume: 0.045, duration: 0.065, delay: 0.2 + i * 0.095, pan: randomBetween(-0.7, 0.7), wet: 0.6 });
        }
        break;
      case 'melee':
        if (!this._limited('melee', 0.2)) break;
        // Close cloth and air layers share the confirmed melee event. A hit
        // gets a short muted contact accent under the existing recording;
        // a miss gets only the longer passing-air gesture.
        this._noise({kind:'pink',type:'bandpass',frequency:870,endFrequency:390,volume:.045,duration:.073,pan:-.21,wet:.06});
        this._noise({kind:'pink',type:'highpass',frequency:2350,endFrequency:640,volume:event.hit?.069:.105,attack:.008,duration:event.hit?.095:.15,pan:.04,wet:.11});
        if(event.hit){
          this._noise({kind:'brown',frequency:410,endFrequency:110,volume:.065,duration:.08,wet:.12});
          this._tone(185,{end:85,type:'triangle',volume:.027,duration:.05,wet:.09});
        }
        break;
      case 'gameover':
        this._tone(92.5, { end: 27.5, type: 'sawtooth', cutoff: 240, volume: 0.08, attack: 0.08, duration: 3.2, wet: 1.4 });
        this._tone(97.99, { end: 29.14, volume: 0.05, attack: 0.08, duration: deathToneDuration, wet: 1.4 });
        break;
      case 'power':
        this._noise({ type: 'bandpass', frequency: 3800, endFrequency: 600, volume: 0.14, duration: 0.75, wet: 0.6 });
        this._tone(35, { end: 110, type: 'sawtooth', cutoff: 330, volume: 0.07, attack: 0.15, duration: 2, wet: 0.5 });
        for (let i = 0; i < 3; i++) this._tone(150 + i * 95, { end: 75, type: 'triangle', volume: 0.065, duration: 0.07, delay: i * 0.23, wet: 0.7 });
        break;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.pauseTimer);
    clearTimeout(this.deathTimer);
    this.encounter?.dispose();
    this.resetWeaponHandling();
    for (const voice of [...this.voices]) voice.finish();
    this.transientRoutes.length = 0;
    for (const node of this.ambientNodes) {
      try { if (typeof node.stop === 'function') node.stop(); } catch (_) { /* Already stopped. */ }
      try { node.disconnect(); } catch (_) { /* Already disconnected. */ }
    }
    this.ambientNodes.length = 0;
    if (this.context) {
      for (const node of [this.master, this.gameGate, this.effectsBus, this.ambienceBus, this.reverb, this.reverbGain, this.masterHighpass, this.compressor]) {
        try { node?.disconnect(); } catch (_) { /* Already disconnected. */ }
      }
      this.context.close().catch(() => {});
    }
    this.context = null;
    this.buffers = null;
    this.lastEvents.clear();
  }
}
