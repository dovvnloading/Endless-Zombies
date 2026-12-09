import { RadioChannel, radioCues } from './radio.js';
import { BunkerAmbience, productionEffects, playProductionEvent, roomBedTail, roomBeds } from './sound-design.js';
import { assetUrl } from './asset-url.js';
const infectedCues = {
  attack: ['infected-attack-bark', 'infected-attack-rasp', 'infected-attack-snarl'],
  damage: ['infected-damage-choke', 'infected-damage-gasp', 'infected-damage-yelp'],
  taunt: ['infected-taunt-growl', 'infected-taunt-roar', 'infected-taunt-rattle'],
  idle: ['infected-idle-grunt', 'infected-idle-moan', 'infected-idle-rasp'],
  tell: ['mutant-tell'],
};
const houndCues = {
  attack: ['hound-attack-bark', 'hound-attack-snap', 'hound-attack-snarl'],
  damage: ['hound-damage-yelp', 'hound-damage-whine', 'hound-damage-gasp'],
  taunt: ['hound-taunt-rumble', 'hound-taunt-growl'],
  idle: ['hound-idle-breath', 'hound-idle-snuffle', 'hound-idle-whine'],
  tell: ['hound-tell'],
};
const speciesRate = { shambler: 1, runner: 1.12, crawler: .89, brute: .83, mutant: .78, k9: .96 };
const vocalMix = {
  idle: { level: .48, range: 12, cooldown: 0, priority: 0 },
  taunt: { level: .72, range: 8, cooldown: 0, priority: 1 },
  damage: { level: .81, range: 16, cooldown: .10, delay: .065, priority: 2 },
  tell: { level: .92, range: 12, cooldown: .12, priority: 3 },
  attack: { level: .86, range: 12, cooldown: .12, priority: 4 },
};
const enemyFiles = new Set([...Object.values(infectedCues).flat(), ...Object.values(houndCues).flat()]);
const effectVoiceLimit = 19;
const effects = ['breach', 'wet-impact', 'contactor', 'carrier-bed', 'board-knock', 'board-strain',
  ...enemyFiles, ...productionEffects, 'crawler-drag'];
const firstContact = ['radio-opening', 'report-pistol', 'step-stone', 'step-stone-return', 'lamp',
  'carrier-bed', 'bunker-air', 'infected-idle-moan', 'infected-attack-bark', 'infected-taunt-growl', 'infected-damage-choke'];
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
    this.creatureVoices = new Map();
    this.lastTake = new Map();
    this.gore = true;
    this.music = new Audio(asset('bunker-combat.mp3'));
    this.music.preload = 'none';
    this.music.loop = true;
    this.musicGain = context.createGain();
    this.musicGain.gain.value = 0;
    this.musicSource = context.createMediaElementSource(this.music);
    const musicDuck = context.createGain();
    this.playbackDuck = context.createGain();
    this.creatureDuck = context.createGain();
    this.musicSource.connect(this.musicGain).connect(musicDuck).connect(this.playbackDuck).connect(this.creatureDuck).connect(output);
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
    this.musicLevel=0;
    this.answered = false;
    this.nextPresence = 0;
    this.taunted = new WeakSet();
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
      const file = (enemyFiles.has(key) ? 'enemies/' : '') + key + '.ogg';
      const response = await fetch(asset(file), { signal });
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
    const now = this.context.currentTime;
    for (const duck of [this.playbackDuck, this.creatureDuck]) {
      duck.gain.cancelScheduledValues(now);
      duck.gain.setValueAtTime(1, now);
    }
    this.ambience.stop();
    this.walker = null;
    for (const voice of this.active) voice.stop();
    this.active.clear();
    this.creatureVoices.clear();
    this.bed = null;
  }
  stop() {
    this.running = false;
    this.pause();
    this.pausedPlayback=null;
    this.radio.reset();
    this.nextCue.clear();
    this.lastTake.clear();
    this.musicGain.gain.cancelScheduledValues(this.context.currentTime);
    this.musicGain.gain.setValueAtTime(0, this.context.currentTime);
    this.musicLevel=0;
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
  voice(key, level, position, cooldown = 0, loop = false, rate = 1, resumeOffset = null, vocal) {
    const buffer = this.buffers.get(key), now = this.context.currentTime;
    const channel = vocal?.action ?? key;
    const replace = vocal?.replace;
    // Reserve one voice for the once-per-wave archive release.
    const limit = key === 'vault-playback' ? effectVoiceLimit + 1 : effectVoiceLimit;
    if (!buffer || (!replace && this.active.size >= limit) ||
        (resumeOffset === null && now < (this.nextCue.get(channel) ?? 0))) return;
    if (replace) {
      this.active.delete(replace.source);
      this.creatureVoices.delete(replace.id);
      replace.gain.gain.setTargetAtTime(0, now, .009);
      replace.source.stop(now + .035);
    }
    const offset=resumeOffset ?? 0;
    const sourceLevel=level;
    const source = this.context.createBufferSource(), gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    const pan = this.context.createStereoPanner?.();
    if (position && this.player) {
      const dx = position.x - this.player.x, dz = position.z - this.player.z, distance = Math.hypot(dx, dz);
      if (pan) pan.pan.value = (dx * Math.cos(this.player.yaw) - dz * Math.sin(this.player.yaw)) / Math.max(1, distance);
      level /= 1 + distance * .10;
    }
    gain.gain.value = level;
    source.connect(gain);
    if (pan) gain.connect(pan).connect(this.sceneBus); else gain.connect(this.sceneBus);
    this.active.add(source);
    this.nextCue.set(channel, now + cooldown);
    if (vocal) this.creatureVoices.set(vocal.id, { id: vocal.id, priority: vocal.priority, source, gain });
    source.onended = () => {
      this.active.delete(source);
      if (vocal && this.creatureVoices.get(vocal.id)?.source === source) this.creatureVoices.delete(vocal.id);
      if(this.playbackVoice?.source===source)this.playbackVoice=null;
      source.disconnect(); gain.disconnect(); pan?.disconnect();
    };
    source.start(vocal?.delay ? now + vocal.delay : 0, offset);
    if (key === 'vault-playback') {
      this.playbackVoice={source,level:sourceLevel,position,startedAt:now-offset};
      const duck = this.playbackDuck.gain;
      duck.cancelScheduledValues(now);
      duck.setTargetAtTime(.32, now, .065);
      duck.setTargetAtTime(1, now + Math.max(0,Math.min(5, buffer.duration)-offset), .42);
    }
    return source;
  }

  vocalize(action, enemy) {
    if (!this.running || this.paused || !this.player || !enemy || enemy.id == null) return false;
    const { id, type } = enemy;
    const { level, range, cooldown, delay, priority } = vocalMix[action];
    if (Math.hypot(enemy.x - this.player.x, enemy.z - this.player.z) > range) return false;
    let replace = this.creatureVoices.get(id);
    if (replace && replace.priority >= priority) return false;
    // Close combat cues can displace quieter voices when a crowd fills the mix.
    if (!replace && this.active.size >= effectVoiceLimit) {
      for (const entry of this.creatureVoices.values()) {
        if (entry.priority < (replace?.priority ?? priority)) replace = entry;
      }
    }
    const bank = (type === 'k9' ? houndCues : infectedCues)[action];
    const loaded = bank.filter(key => this.buffers.has(key));
    if (!loaded.length) return false;
    const choices = loaded.length > 1 ? loaded.filter(key => key !== this.lastTake.get(bank)) : loaded;
    const key = choices[Math.floor(Math.random() * choices.length)];
    const rate = (speciesRate[type] ?? 1) * (.97 + (id % 7) * .01);
    const voice = this.voice(key, level, enemy, cooldown, false, rate, null, { action, id, priority, delay, replace });
    if (!voice) return false;
    this.lastTake.set(bank, key);
    if (action === 'tell') {
      const now = this.context.currentTime;
      const gain = this.creatureDuck.gain;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(.55, now, .025);
      gain.setTargetAtTime(1, now + this.buffers.get(key).duration / rate, .16);
    }
    return true;
  }

  update(dt, player, enemies, wave, horde = null) {
    if (!this.running || this.paused) return;
    this.player = player;
    this.age += dt;
    this.loadNearbyBeds(player);
    this.ambience.update(player, this.powered, this.age);
    if (this.age > .45) this.radio?.update();
    if (!this.bed) this.bed = this.play('carrier-bed', .08, null, 0, true);
    if (this.age > 1.2 && !this.answered) {
      this.answered = !!this.play('infected-idle-moan', .30, { x: -4, z: 6 }, 0, false, .80);
    }
    const canCall = wave && this.context.currentTime >= this.nextPresence;
    let closest, distance = Infinity, nearby = 0;
    let idle, taunt, idleDistance = vocalMix.idle.range, tauntDistance = vocalMix.taunt.range;
    for (const enemy of enemies) {
      if (enemy.dead || enemy.listening) continue;
      const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      if (d < distance) { closest = enemy; distance = d; }
      if (d < 12) nearby++;
      if (!canCall || d < 3.2 || enemy.arrival > 0 || enemy.action || enemy.attackPose > 0 ||
          enemy.stagger > 0 || this.creatureVoices.has(enemy.id)) continue;
      if (d < idleDistance) { idle = enemy; idleDistance = d; }
      if (d < tauntDistance && !this.taunted.has(enemy)) { taunt = enemy; tauntDistance = d; }
    }
    const combat = wave && (nearby >= 2 || distance < (this.audible ? 10 : 7));
    this.audible = combat;
    // A distant inbound group can bring the score in quietly before contact.
    // Existing local danger always wins over the director; lulls never silence
    // nearby threats. Original radio, creature and playback ducking remain downstream.
    const level = combat ? .34 : wave && horde?.warden==='signaling' ? .18
      : wave && horde?.phase==='warning' ? .12 : 0;
    if (level !== (this.musicLevel??0)) {
      const rising=level>(this.musicLevel??0);
      this.musicLevel=level;
      this.musicGain.gain.setTargetAtTime(level,this.context.currentTime,rising?.35:.85);
    }
    this.updatePursuit(closest, distance);
    if (taunt && this.vocalize('taunt', taunt)) {
      this.taunted.add(taunt);
      this.nextPresence = this.context.currentTime + 4 + Math.random() * 2;
    } else if (idle && this.vocalize('idle', idle)) {
      this.nextPresence = this.context.currentTime + 2.6 + Math.random() * 2;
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
    if (event.type === 'creaturetell' || event.type === 'creaturelunge' || (event.type === 'attack' && !event.pounce)) {
      this.vocalize(event.type === 'creaturetell' ? 'tell' : 'attack', {
        id: event.enemyId ?? event.id, type: event.creature, x: event.x, z: event.z,
      });
    }
    if (event.type === 'hit') this.vocalize('damage', event.enemy);
    if (event.type === 'power') {
      this.radio.request('power');
      if (!this.powered) this.requestBed('generator-drive');
      this.powered = true;
    }
    if (event.type === 'spawn' && event.enemy?.type === 'brute') this.radio.request('brute');
    if (event.type === 'kill' && this.gore) this.play('wet-impact', .34, event, .28);
    if (event.type === 'barricadehit') {
      this.vocalize('attack', event.enemy);
      if (event.integrity === 0) this.play('breach', .54, event, 2);
      else if (event.integrity === 1) this.play('board-strain', .49, event, .5);
      else if (event.integrity > 1) this.play('board-knock', .43, event, .45);
    }
    if (event.type === 'power') this.play('contactor', .38, { x: -14, z: -16 });
  }
}
