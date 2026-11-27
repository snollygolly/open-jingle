import { resolve } from './engine.js';
import { createRig, playEvent } from './synth.js';

/** Real-time player with a lookahead scheduler (so long jingles don't pre-build thousands of nodes). */
class JinglePlayer {
  /** @param {AudioContext} [ctx] an existing context to share; one is created on first play otherwise */
  constructor(ctx = null) { this.ctx = ctx; this.bus = null; this.score = null; this.timer = null; }
  ensure() {
    if (!this.ctx) this.ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  play(score, volume = 0.8) {
    this.stop();
    this.ensure();
    const ctx = this.ctx;
    this.bus = ctx.createGain(); this.bus.gain.value = volume * volume; this.bus.connect(ctx.destination);
    this.rig = createRig(ctx, this.bus, score.meta.mood);
    this.score = score;
    this.queue = score.events.slice();
    this.qi = 0; this.horizon = 0;
    this.t0 = ctx.currentTime + 0.12;
    this.timer = setInterval(() => this.pump(), 25);
    this.pump();
  }
  pump() {
    if (!this.score) return;
    const now = this.ctx.currentTime;
    this.horizon = now + 0.25 - this.t0;
    while (this.qi < this.queue.length && this.queue[this.qi].t < this.horizon) playEvent(this.rig, this.queue[this.qi++], this.t0);
    if (this.qi >= this.queue.length && now > this.t0 + this.score.meta.duration + 1.5) this.finish();
  }
  get position() { return this.ctx && this.score ? this.ctx.currentTime - this.t0 : 0; }
  get playing() { return !!this.score; }
  setVolume(v) { if (this.bus) this.bus.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.02); }
  resolve() {
    if (!this.score) return null;
    const r = resolve(this.score, Math.max(this.horizon, this.position) + 0.08);
    if (!r) return null;
    const from = this.horizon;
    this.queue = this.score.events.filter(e => e.t >= from);
    this.qi = 0;
    return r;
  }
  finish() { clearInterval(this.timer); this.timer = null; this.score = null; if (this.onend) this.onend(); }
  stop() {
    clearInterval(this.timer); this.timer = null;
    if (this.bus) {
      const g = this.bus;
      g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      setTimeout(() => g.disconnect(), 400);
    }
    this.bus = null; this.score = null;
  }
}

export { JinglePlayer };
