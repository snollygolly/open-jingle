/** Jingle synth: every sound is oscillators + noise + envelopes (Web Audio). */
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function makeNoise(ctx) {
  const len = ctx.sampleRate * 2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function makeImpulse(ctx, secs, decay) {
  const sr = ctx.sampleRate, len = Math.floor(sr * secs), b = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return b;
}

/** Signal chain: voices -> (dry + algorithmic reverb) -> compressor -> destination */
function createRig(ctx, destination, mood) {
  const sad = mood === 'sad';
  const dry = ctx.createGain();
  const send = ctx.createGain(); send.gain.value = sad ? 0.38 : 0.2;
  const conv = ctx.createConvolver(); conv.buffer = makeImpulse(ctx, sad ? 2.8 : 1.6, 3);
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 5000;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
  const master = ctx.createGain(); master.gain.value = 0.9;
  dry.connect(comp); send.connect(conv); conv.connect(tone); tone.connect(comp);
  comp.connect(master); master.connect(destination);
  return { ctx, in: dry, send, master, noise: makeNoise(ctx) };
}

function out(rig, node, wet = true) { node.connect(rig.in); if (wet) node.connect(rig.send); }
// Attack -> optional decay toward sustain -> release. Returns time the sound is fully gone.
function env(g, t, peak, a, dur, r, sus = 1, tau = 0.2) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  if (sus < 1) g.gain.setTargetAtTime(peak * sus, t + a, tau);
  const end = Math.max(t + a + 0.005, t + dur);
  g.gain.setTargetAtTime(0.0001, end, r / 4);
  return end + r;
}
function vibrato(ctx, oscs, f, start, end, depth, rate) {
  const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
  const lg = ctx.createGain(); lg.gain.setValueAtTime(0, start); lg.gain.linearRampToValueAtTime(depth, start + 0.25);
  lfo.connect(lg); oscs.forEach(o => lg.connect(o.frequency));
  lfo.start(start); lfo.stop(end);
}
function noiseSrc(rig, t, len) {
  const s = rig.ctx.createBufferSource(); s.buffer = rig.noise;
  s.start(t, Math.random() * 0.5, len);
  return s;
}

const VOICES = {
  lead(rig, t, m, dur, vel) { // bright square/saw lead
    const c = rig.ctx, f = mtof(m);
    const o1 = c.createOscillator(); o1.type = 'square'; o1.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f; o2.detune.value = 7;
    const g1 = c.createGain(); g1.gain.value = 0.5; const g2 = c.createGain(); g2.gain.value = 0.35;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 3;
    fl.frequency.setValueAtTime(Math.min(12000, f * 10), t); fl.frequency.setTargetAtTime(Math.min(8000, f * 3.2), t, 0.08);
    const g = c.createGain();
    o1.connect(g1); g1.connect(fl); o2.connect(g2); g2.connect(fl); fl.connect(g); out(rig, g);
    const end = env(g, t, 0.15 * vel, 0.006, dur, 0.08, 0.7, 0.12);
    if (dur > 0.35) vibrato(c, [o1, o2], f, t + 0.18, end, 0.005 * f, 5.5);
    o1.start(t); o2.start(t); o1.stop(end + 0.05); o2.stop(end + 0.05);
  },
  leadSoft(rig, t, m, dur, vel) { // breathy flute-ish
    const c = rig.ctx, f = mtof(m);
    const o1 = c.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const o2 = c.createOscillator(); o2.frequency.value = f * 2;
    const g2 = c.createGain(); g2.gain.value = 0.12;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 3000;
    const g = c.createGain();
    o1.connect(fl); o2.connect(g2); g2.connect(fl); fl.connect(g); out(rig, g);
    const end = env(g, t, 0.2 * vel, 0.05, dur, 0.25, 0.85, 0.3);
    if (dur > 0.3) vibrato(c, [o1, o2], f, t + 0.2, end, 0.006 * f, 5);
    o1.start(t); o2.start(t); o1.stop(end + 0.05); o2.stop(end + 0.05);
  },
  bell(rig, t, m, dur, vel) { // FM chime
    const c = rig.ctx, f = mtof(m);
    const car = c.createOscillator(); car.frequency.value = f;
    const md = c.createOscillator(); md.frequency.value = f * 3.5;
    const mg = c.createGain(); mg.gain.setValueAtTime(f * 2.2, t); mg.gain.setTargetAtTime(f * 0.15, t, 0.08);
    md.connect(mg); mg.connect(car.frequency);
    const g = c.createGain(); const decay = Math.min(1.8, dur + 0.7);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 * vel, t + 0.003);
    g.gain.setTargetAtTime(0.0001, t + 0.003, decay / 5);
    car.connect(g); out(rig, g);
    car.start(t); md.start(t); car.stop(t + decay + 0.1); md.stop(t + decay + 0.1);
  },
  epiano(rig, t, m, dur, vel) { // FM electric piano (ratio 1 + tine)
    const c = rig.ctx, f = mtof(m);
    const car = c.createOscillator(); car.frequency.value = f;
    const md = c.createOscillator(); md.frequency.value = f;
    const mg = c.createGain(); mg.gain.setValueAtTime(f * 1.6, t); mg.gain.setTargetAtTime(f * 0.25, t, 0.25);
    md.connect(mg); mg.connect(car.frequency);
    const tine = c.createOscillator(); tine.frequency.value = f * 4;
    const tg = c.createGain(); tg.gain.setValueAtTime(0.03 * vel, t); tg.gain.setTargetAtTime(0.0001, t, 0.02);
    const g = c.createGain();
    car.connect(g); tine.connect(tg); tg.connect(g); out(rig, g);
    const end = env(g, t, 0.085 * vel, 0.004, dur, 0.15, 0.45, 0.5);
    [car, md, tine].forEach(o => { o.start(t); o.stop(end + 0.05); });
  },
  pad(rig, t, m, dur, vel) { // warm detuned saws
    const c = rig.ctx, f = mtof(m);
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1100; fl.Q.value = 0.7;
    const g = c.createGain(); fl.connect(g); out(rig, g);
    const end = env(g, t, 0.045 * vel, Math.min(0.35, dur * 0.3), dur, 0.6);
    [-8, 8].forEach(dt => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt;
      o.connect(fl); o.start(t); o.stop(end + 0.05);
    });
  },
  bassPluck(rig, t, m, dur, vel) { // upright-ish pluck
    const c = rig.ctx, f = mtof(m);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const sub = c.createOscillator(); sub.frequency.value = f;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 1;
    fl.frequency.setValueAtTime(900, t); fl.frequency.setTargetAtTime(420, t, 0.08);
    const g = c.createGain();
    o.connect(fl); sub.connect(fl); fl.connect(g); out(rig, g, false);
    const end = env(g, t, 0.26 * vel, 0.004, dur, 0.06, 0.35, 0.18);
    o.start(t); sub.start(t); o.stop(end + 0.05); sub.stop(end + 0.05);
  },
  bassSoft(rig, t, m, dur, vel) {
    const c = rig.ctx, f = mtof(m);
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const sub = c.createOscillator(); sub.frequency.value = f;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 400;
    const g = c.createGain();
    o.connect(fl); sub.connect(fl); fl.connect(g); out(rig, g, false);
    const end = env(g, t, 0.3 * vel, 0.03, dur, 0.25, 0.8, 0.4);
    o.start(t); sub.start(t); o.stop(end + 0.05); sub.stop(end + 0.05);
  },
  kick(rig, t, m, dur, vel) {
    const c = rig.ctx;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = c.createGain(); g.gain.setValueAtTime(0.9 * vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    o.connect(g); out(rig, g, false); o.start(t); o.stop(t + 0.35);
  },
  snare(rig, t, m, dur, vel) {
    const c = rig.ctx;
    const n = noiseSrc(rig, t, 0.2);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
    const g = c.createGain(); g.gain.setValueAtTime(0.3 * vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    n.connect(bp); bp.connect(g); out(rig, g);
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 185;
    const og = c.createGain(); og.gain.setValueAtTime(0.15 * vel, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(og); out(rig, og, false); o.start(t); o.stop(t + 0.1);
  },
  hat(rig, t, m, dur, vel) {
    const c = rig.ctx;
    const n = noiseSrc(rig, t, 0.08);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = c.createGain(); g.gain.setValueAtTime(0.09 * vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(hp); hp.connect(g); out(rig, g, false);
  },
  crash(rig, t, m, dur, vel) {
    const c = rig.ctx;
    const n = noiseSrc(rig, t, 2.2);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200;
    const g = c.createGain(); g.gain.setValueAtTime(0.16 * vel, t); g.gain.setTargetAtTime(0.0001, t, 0.45);
    n.connect(hp); hp.connect(g); out(rig, g);
  },
  brush(rig, t, m, dur, vel) {
    const c = rig.ctx;
    const n = noiseSrc(rig, t, 0.3);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2500; bp.Q.value = 0.6;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07 * vel, t + 0.015);
    g.gain.setTargetAtTime(0.0001, t + 0.015, 0.06);
    n.connect(bp); bp.connect(g); out(rig, g);
  }
};

function playEvent(rig, e, t0) { const fn = VOICES[e.v]; if (fn) fn(rig, t0 + e.t, e.m, e.dur, e.vel); }

/**
 * Render a score offline to a WAV Blob.
 * Pass { OfflineAudioContext } to supply an implementation where there is no global one.
 */
async function renderToWav(score, volume = 0.8, { OfflineAudioContext } = {}) {
  const sr = 44100, len = Math.ceil((score.meta.duration + 1.8) * sr);
  const OAC = OfflineAudioContext || globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const oc = new OAC(2, len, sr);
  const bus = oc.createGain(); bus.gain.value = volume * volume; bus.connect(oc.destination);
  const rig = createRig(oc, bus, score.meta.mood);
  for (const e of score.events) playEvent(rig, e, 0.02);
  const buf = await oc.startRendering();
  return encodeWav(buf);
}
function encodeWav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, bytes = 44 + n * ch * 2;
  const dv = new DataView(new ArrayBuffer(bytes));
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, bytes - 8, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, buf.sampleRate, true); dv.setUint32(28, buf.sampleRate * ch * 2, true);
  dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); ws(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  const data = []; for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const s = Math.max(-1, Math.min(1, data[c][i])); dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return new Blob([dv], { type: 'audio/wav' });
}

export { createRig, playEvent, renderToWav, encodeWav, VOICES };
