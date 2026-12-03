export const radioCues = {
  opening: {
    duration: 5.72,
    lines: [
      [0, 'LT VALE', 'Station Four. How many came through?'],
      [2.93, 'KELLER', 'I locked that door from the inside.'],
    ],
  },
  power: { duration: 3.97, lines: [[0, 'LT VALE', 'That was the receiver. Who turned on the transmitter?']] },
  brute: { duration: 1.72, lines: [[0, 'KELLER', 'Get away from the grating.']] },
};

export class RadioChannel {
  constructor(context, output, musicDuck, buffers, sceneDuck, isLoading) {
    this.context = context;
    this.output = output;
    this.musicDuck = musicDuck;
    this.sceneDuck = sceneDuck;
    this.buffers = buffers;
    this.isLoading = isLoading;
    this.reset();
  }
  reset() {
    this.pause();
    this.queue = [];
    this.heard = new Set();
    this.current = null;
    this.offset = 0;
  }
  request(key) {
    if (!this.heard.has(key)) {
      this.heard.add(key);
      this.queue.push(key);
    }
  }
  pause() {
    const now = this.context.currentTime;
    if (this.started != null) this.offset += now - this.started;
    this.started = null;
    if (this.source) {
      this.source.stop();
      this.source.disconnect();
      this.source = null;
    }
    this.musicDuck.gain.setTargetAtTime(1, now, .12);
    this.sceneDuck?.gain.setTargetAtTime(1, now, .18);
    this.caption('');
  }
  caption(text) {
    if (this.text === text) return;
    this.text = text;
    this.onCaption?.(text);
  }
  update() {
    if (!this.current) {
      if (!this.queue.length || this.isLoading?.(this.queue[0])) return;
      this.current = this.queue.shift();
      this.offset = 0;
    }
    const now = this.context.currentTime, cue = radioCues[this.current];
    const buffer = this.buffers.get('radio-' + this.current);
    const elapsed = this.offset + (this.started == null ? 0 : now - this.started);
    if (elapsed >= (buffer?.duration ?? cue.duration)) {
      this.pause();
      this.current = null;
      return;
    }
    if (this.started == null) {
      this.started = now;
      if (buffer) {
        this.source = this.context.createBufferSource();
        this.source.buffer = buffer;
        this.source.connect(this.output);
        this.musicDuck.gain.setTargetAtTime(.31, now, .045);
        this.sceneDuck?.gain.setTargetAtTime(.65, now, .045);
        this.source.start(0, elapsed);
      }
    }
    const line = cue.lines.findLast(([start]) => start <= elapsed);
    this.caption(line[1] + '  ·  ' + line[2]);
  }
}
