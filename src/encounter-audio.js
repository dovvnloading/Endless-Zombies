import { RadioChannel, radioCues } from './radio.js';
const effects = ['duct-answer', 'shambler-breath', 'runner-inhale', 'brute-call', 'breach', 'wet-impact', 'contactor', 'carrier-bed',
  'board-knock', 'board-strain', 'attack-bark', 'attack-rasp'];

function asset(name) {
  const url = new URL('../assets/audio/' + name, import.meta.url);
  url.search = new URL(import.meta.url).search;
  return url.href;
}

export class EncounterAudio {
  constructor(context, output) {
    this.context = context;
    this.output = output;
    this.buffers = new Map();
    this.active = new Set();
    this.nextCue = new Map();
    this.gore = true;
    this.music = new Audio(asset('bunker-combat.mp3'));
    this.music.preload = 'none';
    this.music.loop = true;
    this.musicGain = context.createGain();
    this.musicGain.gain.value = 0;
    this.musicSource = context.createMediaElementSource(this.music);
    const musicDuck = context.createGain();
    this.musicSource.connect(this.musicGain).connect(musicDuck).connect(output);
    const speech = context.createGain();
    speech.gain.value = .80;
    speech.connect(output);
    this.radio = new RadioChannel(context, speech, musicDuck, this.buffers);
  }
  start() {
    this.stop();
    this.running = true;
    this.audible = false;
    this.answered = false;
    this.nextAttack = 'attack-bark';
    this.player = null;
    this.age = 0;
    this.radio.request('opening');
    this.music.currentTime = 0;
    this.resume();
    if (!this.loading) {
      const load = async key => {
        try {
          const response = await fetch(asset(key + '.ogg'));
          if (response.ok) this.buffers.set(key, await this.context.decodeAudioData(await response.arrayBuffer()));
        } catch { /* The game's synthesized mix remains available offline. */ }
      };
      this.loading = Promise.all(Object.keys(radioCues).map(key => load('radio-' + key)))
        .then(() => { this.radioReady = true; });
      void Promise.all(effects.map(load));
    }
  }
  resume() {
    if (this.running) {
      this.paused = false;
      void this.music.play().catch(() => {});
    }
  }
  pause() {
    this.paused = true;
    this.radio.pause();
    this.music.pause();
    for (const voice of this.active) voice.stop();
    this.active.clear();
    this.bed = null;
  }
  stop() {
    this.running = false;
    this.pause();
    this.radio.reset();
    this.nextCue.clear();
    this.musicGain.gain.cancelScheduledValues(this.context.currentTime);
    this.musicGain.gain.setValueAtTime(0, this.context.currentTime);
  }
  play(key, level, position, cooldown = 0, loop = false) {
    const buffer = this.buffers.get(key), now = this.context.currentTime;
    if (!this.running || this.paused || !buffer || this.active.size >= 9 || now < (this.nextCue.get(key) || 0)) return;
    const source = this.context.createBufferSource(), gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    const pan = this.context.createStereoPanner?.();
    if (pan && position && this.player) {
      const dx = position.x - this.player.x, dz = position.z - this.player.z, distance = Math.hypot(dx, dz);
      pan.pan.value = (dx * Math.cos(this.player.yaw) - dz * Math.sin(this.player.yaw)) / Math.max(1, distance);
      level /= 1 + distance * .10;
    }
    gain.gain.value = level;
    source.connect(gain);
    if (pan) gain.connect(pan).connect(this.output); else gain.connect(this.output);
    this.active.add(source);
    this.nextCue.set(key, now + cooldown);
    source.onended = () => { this.active.delete(source); source.disconnect(); gain.disconnect(); pan?.disconnect(); };
    source.start();
    return source;
  }
  update(dt, player, enemies, wave) {
    if (!this.running || this.paused) return;
    this.player = player;
    this.age += dt;
    if (this.radioReady && this.age > .45) this.radio.update();
    if (!this.bed) this.bed = this.play('carrier-bed', .08, null, 0, true);
    if (this.age > 1.2 && !this.answered) this.answered = !!this.play('duct-answer', .25, { x: -4, z: 6 });
    let closest, distance = Infinity, nearby = 0;
    for (const enemy of enemies) {
      if (enemy.dead) continue;
      const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      if (d < distance) { closest = enemy; distance = d; }
      if (d < 12) nearby++;
    }
    const combat = wave && (nearby >= 2 || distance < (this.audible ? 10 : 7));
    if (combat !== this.audible) {
      this.audible = combat;
      this.musicGain.gain.setTargetAtTime(combat ? .34 : 0, this.context.currentTime, combat ? .35 : .85);
    }
    if (closest && distance < 10 && this.context.currentTime >= (this.nextCue.get('creature') || 0)) {
      const cue = { runner: 'runner-inhale', brute: 'brute-call', shambler: 'shambler-breath' }[closest.type];
      if (this.play(cue, .52, closest)) this.nextCue.set('creature', this.context.currentTime + 4 + Math.random() * 3);
    }
  }
  event(event) {
    if (!this.running || this.paused) return;
    if (event.type === 'power') this.radio.request('power');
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
