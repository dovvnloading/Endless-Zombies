import { RadioChannel, radioCues } from './radio.js';
import { BunkerAmbience, productionEffects, playProductionEvent, roomBedTail, roomBeds } from './sound-design.js';
import { assetUrl } from './asset-url.js';
const effects = ['duct-answer', 'shambler-breath', 'runner-inhale', 'brute-call', 'breach', 'wet-impact', 'contactor', 'carrier-bed',
  'board-knock', 'board-strain', 'attack-bark', 'attack-rasp', ...productionEffects, 'crawler-drag', 'kennel-snarl', 'mutant-strain'];
const firstContact = ['radio-opening', 'report-pistol', 'step-stone', 'step-stone-return', 'lamp',
  'carrier-bed', 'bunker-air', 'duct-answer', 'attack-bark', 'attack-rasp'];
const openingCues = new Set(firstContact);
const interfaceEffects = ['selector', 'manual-paper'];
const runEffects = [...new Set([...firstContact, ...Object.keys(radioCues).map(key => 'radio-' + key), ...effects])];
const decodeConcurrency = 5;

function asset(name) {
  return assetUrl('audio/' + name).href;
}

export class EncounterAudio {
  constructor(context, output) {
    this.context = context;
    this.buffers = new Map();
    this.pending = new Map();
    this.activeDecodes = 0;
    this.requestedBeds = new Map();
    this.active = new Set();
    this.sceneBus = context.createGain();
    this.sceneBus.connect(output);
    this.ambience = new BunkerAmbience(context, this.sceneBus, this.buffers);
    this.nextCue = new Map();
    this.gore = true;
    this.music = new Audio(asset('bunker-combat.mp3'));
    this.music.preload = 'none';
    this.music.loop = true;
    this.musicGain = context.createGain();
    this.musicGain.gain.value = 0;
    this.musicSource = context.createMediaElementSource(this.music);
    const musicDuck = context.createGain();
    this.playbackDuck = context.createGain();
    this.musicSource.connect(this.musicGain).connect(musicDuck).connect(this.playbackDuck).connect(output);
    const speech = context.createGain();
    speech.gain.value = .80;
    speech.connect(output);
    this.radio = new RadioChannel(context, speech, musicDuck, this.buffers, this.sceneBus,
      key => this.pending.has('radio-' + key));
  }
  start(paused = false) {
    if (this.disposed) return;
    this.stop();
    this.running = true;
    this.audible = false;
    this.answered = false;
    this.nextAttack = 'attack-bark';
    this.powered = false;
    this.aiming = false;
    this.walker = null;
    this.player = null;
    this.age = 0;
    this.radio.request('opening');
    this.music.currentTime = 0;
    if (!paused) this.resume();
    for (const key of runEffects) this.load(key, openingCues.has(key));
  }
  prepareInterface() {
    this.interfaceLoading ??= Promise.all(interfaceEffects.map(key => this.load(key, true)));
  }
  load(key, priority = false) {
    if (this.disposed || this.buffers.has(key)) return Promise.resolve();
    const existing = this.pending.get(key);
    if (existing) {
      existing.priority ||= priority;
      return existing.done;
    }
    const request = { controller: new AbortController(), priority, started: false };
    request.done = new Promise(resolve => { request.finish = resolve; });
    this.pending.set(key, request);
    this.drainLoads();
    return request.done;
  }
  drainLoads() {
    if (this.activeDecodes >= decodeConcurrency) return;
    for (const priority of [true, false]) {
      for (const [key, request] of this.pending) {
        if (request.started || request.priority !== priority) continue;
        request.started = true;
        this.activeDecodes++;
        void this.decode(key, request.controller.signal).finally(() => {
          if (this.pending.get(key) === request) this.pending.delete(key);
          request.finish();
          this.activeDecodes--;
          this.drainLoads();
        });
        if (this.activeDecodes >= decodeConcurrency) return;
      }
    }
  }
  cancelLoad(key, request) {
    this.pending.delete(key);
    request.controller.abort();
    request.finish();
  }
  async decode(key, signal) {
    try {
      const response = await fetch(asset(key + '.ogg'), { signal });
      if (!response.ok) return;
      const data = await response.arrayBuffer();
      if (signal.aborted) return;
      const buffer = await this.context.decodeAudioData(data);
      if (!signal.aborted) this.buffers.set(key, buffer);
    } catch { /* Synthesized feedback remains available if a recording fails to load. */ }
  }
  resume() {
    if (this.running) {
      this.paused = false;
      void this.music.play().catch(() => {});
      const tail=this.pausedPlayback;
      if(tail){
        this.pausedPlayback=null;
        this.voice('vault-playback',tail.level,tail.position,0,false,1,tail.offset);
      }
    }
  }
  pause() {
    this.paused = true;
    const take=this.playbackVoice;
    if(take){
      const offset=this.context.currentTime-take.startedAt;
      this.pausedPlayback=offset<take.source.buffer.duration ? {offset,level:take.level,position:take.position} : null;
      this.playbackVoice=null;
    }
    this.radio.pause();
    this.music.pause();
    this.playbackDuck.gain.cancelScheduledValues(this.context.currentTime);
    this.playbackDuck.gain.setValueAtTime(1,this.context.currentTime);
    this.ambience.stop();
    this.walker = null;
    for (const voice of this.active) voice.stop();
    this.active.clear();
    this.bed = null;
  }
  stop() {
    this.running = false;
    this.pause();
    this.pausedPlayback=null;
    this.radio.reset();
    this.nextCue.clear();
    this.musicGain.gain.cancelScheduledValues(this.context.currentTime);
    this.musicGain.gain.setValueAtTime(0, this.context.currentTime);
    for (const [key, request] of this.pending) {
      if (!interfaceEffects.includes(key)) this.cancelLoad(key, request);
    }
    for (const bed of roomBeds) {
      if (bed.reach) this.buffers.delete(bed.key);
    }
    this.requestedBeds.clear();
  }
  dispose() {
    this.disposed = true;
    this.stop();
    for (const [key, request] of this.pending) this.cancelLoad(key, request);
    this.buffers.clear();
  }
  play(key, level, position, cooldown = 0, loop = false, rate = 1) {
    if (!this.running || this.paused) return;
    return this.voice(key, level, position, cooldown, loop, rate);
  }
  voice(key, level, position, cooldown = 0, loop = false, rate = 1, resumeOffset = null) {
    const buffer = this.buffers.get(key), now = this.context.currentTime;
    // Reserve one voice for the once-per-wave archive release.
    const limit = key === 'vault-playback' ? 20 : 19;
    if (!buffer || this.active.size >= limit || (resumeOffset===null && now < (this.nextCue.get(key) || 0))) return;
    const offset=resumeOffset ?? 0;
    const sourceLevel=level;
    const source = this.context.createBufferSource(), gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    const pan = this.context.createStereoPanner?.();
    if (pan && position && this.player) {
      const dx = position.x - this.player.x, dz = position.z - this.player.z, distance = Math.hypot(dx, dz);
      pan.pan.value = (dx * Math.cos(this.player.yaw) - dz * Math.sin(this.player.yaw)) / Math.max(1, distance);
      level /= 1 + distance * .10;
    }
    gain.gain.value = level;
    source.connect(gain);
    if (pan) gain.connect(pan).connect(this.sceneBus); else gain.connect(this.sceneBus);
    this.active.add(source);
    this.nextCue.set(key, now + cooldown);
    source.onended = () => {
      this.active.delete(source);
      if(this.playbackVoice?.source===source)this.playbackVoice=null;
      source.disconnect(); gain.disconnect(); pan?.disconnect();
    };
    source.start(0,offset);
    if (key === 'vault-playback') {
      this.playbackVoice={source,level:sourceLevel,position,startedAt:now-offset};
      const duck = this.playbackDuck.gain;
      duck.cancelScheduledValues(now);
      duck.setTargetAtTime(.32, now, .065);
      duck.setTargetAtTime(1, now + Math.max(0,Math.min(5, buffer.duration)-offset), .42);
    }
    return source;
  }
  update(dt, player, enemies, wave) {
    if (!this.running || this.paused) return;
    this.player = player;
    this.age += dt;
    this.loadNearbyBeds(player);
    this.ambience.update(player, this.powered, this.age);
    if (this.age > .45) this.radio?.update();
    if (!this.bed) this.bed = this.play('carrier-bed', .08, null, 0, true);
    if (this.age > 1.2 && !this.answered) this.answered = !!this.play('duct-answer', .25, { x: -4, z: 6 });
    let closest, distance = Infinity, nearby = 0;
    for (const enemy of enemies) {
      if (enemy.dead || enemy.listening) continue;
      const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      if (d < distance) { closest = enemy; distance = d; }
      if (d < 12) nearby++;
    }
    const combat = wave && (nearby >= 2 || distance < (this.audible ? 10 : 7));
    if (combat !== this.audible) {
      this.audible = combat;
      this.musicGain.gain.setTargetAtTime(combat ? .34 : 0, this.context.currentTime, combat ? .35 : .85);
    }
    this.updatePursuit(closest, distance);
    if (closest && distance < 10 && this.context.currentTime >= (this.nextCue.get('creature') || 0)) {
      const cue = { runner: 'runner-inhale', brute: 'brute-call', shambler: 'shambler-breath', crawler: 'crawler-drag', k9: 'runner-inhale', mutant: 'brute-call' }[closest.type];
      if (this.play(cue, .52, closest)) this.nextCue.set('creature', this.context.currentTime + 4 + Math.random() * 3);
    }
  }
  updatePursuit(enemy, distance) {
    if (!enemy || distance > 14 || enemy.arrival > 0 || enemy.attackPose > 0) {
      this.walker = null;
      return;
    }
    if (!this.walker || this.walker.id !== enemy.id) {
      this.walker = { id: enemy.id, x: enemy.x, z: enemy.z, travel: 0 };
      return;
    }
    const gait = this.walker;
    gait.travel += Math.min(.8, Math.hypot(enemy.x - gait.x, enemy.z - gait.z));
    gait.x = enemy.x;
    gait.z = enemy.z;
    const stride = enemy.type === 'runner' ? 1.24 : enemy.type === 'brute' ? 1.40 : .94;
    if (gait.travel < stride) return;
    gait.travel %= stride;
    const foot = { crawler: 'crawler-drag', k9: 'runner', mutant: 'brute' }[enemy.type] || enemy.type;
    this.play(foot, enemy.type === 'brute' ? .52 : .36, enemy, .30, false, .93 + Math.random() * .14);
  }
  loadNearbyBeds(player) {
    for (const bed of roomBeds) {
      const { key, reach } = bed;
      if (!reach || (key === 'generator-drive' && !this.powered)) continue;
      const near = Math.hypot(bed.x - player.x, bed.z - player.z) <= reach * 2;
      if (near) {
        this.requestBed(key);
        continue;
      }
      if (!this.requestedBeds.has(key)) continue;
      const outsideSince = this.requestedBeds.get(key) ?? this.age;
      this.requestedBeds.set(key, outsideSince);
      if (this.age - outsideSince < roomBedTail || this.ambience.voices.has(key)) continue;
      const request = this.pending.get(key);
      if (request) this.cancelLoad(key, request);
      this.buffers.delete(key);
      this.requestedBeds.delete(key);
    }
  }
  requestBed(key) {
    const firstRequest = !this.requestedBeds.has(key);
    this.requestedBeds.set(key, null);
    if (firstRequest) void this.load(key, true);
  }
  event(event) {
    if (!this.running || this.paused) return;
    playProductionEvent(this, event);
    if (event.type === 'creaturetell') this.play(event.creature === 'k9' ? 'kennel-snarl' : 'mutant-strain', .71, event, .20);
    if (event.type === 'power') {
      this.radio.request('power');
      if (!this.powered) this.requestBed('generator-drive');
      this.powered = true;
    }
    if (event.type === 'spawn' && event.enemy?.type === 'brute') this.radio.request('brute');
    if (event.type === 'kill' && this.gore) this.play('wet-impact', .34, event, .28);
    if (event.type === 'attack' && this.context.currentTime >= (this.nextCue.get('attack') ?? 0)) {
      if (this.play(this.nextAttack, .54, event)) {
        this.nextAttack = this.nextAttack === 'attack-bark' ? 'attack-rasp' : 'attack-bark';
        this.nextCue.set('attack', this.context.currentTime + .62);
      }
    }
    if (event.type === 'barricadehit') {
      if (event.integrity === 0) this.play('breach', .54, event, 2);
      else if (event.integrity === 1) this.play('board-strain', .49, event, .5);
      else if (event.integrity > 1) this.play('board-knock', .43, event, .45);
    }
    if (event.type === 'power') this.play('contactor', .38, { x: -14, z: -16 });
  }
}
