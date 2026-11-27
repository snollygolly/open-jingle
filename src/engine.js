/**
 * Jingle engine: pure composition logic, no DOM and no audio.
 * generate({ duration, mood, seed }) -> score { meta, events[] }
 * event: { t (sec), dur (sec), v (voice name), m (MIDI note|null), vel (0..1) }
 */

const mod = (a, n) => ((a % n) + n) % n;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

function rngFrom(seed) {
  let a = (seed >>> 0) || 1;
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (x, y) => x + (y - x) * next(),
    int: (x, y) => x + Math.floor(next() * (y - x + 1)),
    pick: arr => arr[Math.floor(next() * arr.length)],
    chance: p => next() < p,
    weighted: items => {
      let tot = 0; for (const it of items) tot += it[1];
      let x = next() * tot;
      for (const it of items) { x -= it[1]; if (x <= 0) return it[0]; }
      return items[items.length - 1][0];
    }
  };
}

// Chord qualities as semitone intervals from the root.
const QUALITIES = {
  maj: [0, 4, 7], m: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10],
  m9: [0, 3, 7, 10, 14], '69': [0, 4, 7, 9, 14]
};
const QUAL_LABEL = { maj: '', m: 'm', maj7: 'maj7', m7: 'm7', '7': '7', '6': '6', m6: 'm6',
  dim7: '°7', m7b5: 'ø7', m9: 'm9', '69': '6/9' };

// Rhythms are one bar of [startEighth, lengthInEighths] (8 eighths per 4/4 bar).
const MOODS = {
  happy: {
    scale: [0, 2, 4, 5, 7, 9, 11], keys: [0, 2, 3, 5, 7, 8, 10], bpm: [128, 150], swing: 0.62,
    leadRegister: 74, modulate: true, tonic: [0, 4, 7],
    voices: { lead: 'lead', chords: 'epiano', bass: 'bassPluck' },
    chords: {
      I: [0, 'maj7'], I6: [0, '6'], ii: [2, 'm7'], iii: [4, 'm7'], IV: [5, 'maj7'], V: [7, '7'],
      vi: [9, 'm7'], VI7: [9, '7'], II7: [2, '7'], III7: [4, '7'], I7: [0, '7'], iv: [5, 'm6'],
      '♯i°': [1, 'dim7'], 'I⁶⁹': [0, '69']
    },
    templates: [
      ['I6', 'vi', 'ii', 'V'], ['I', 'VI7', 'ii', 'V'], ['I', 'I7', 'IV', 'iv'], ['IV', 'V', 'iii', 'vi'],
      ['iii', 'vi', 'ii', 'V'], ['I', '♯i°', 'ii', 'V'], ['I', 'III7', 'vi', ['II7', 'V']],
      ['IV', 'iv', 'I6', ['ii', 'V']], ['I', ['ii', 'V'], 'I', ['VI7', 'V']]
    ],
    cadence: [['ii', 'V'], 'I⁶⁹'],
    contour: [[1, 4], [-1, 4], [2, 2], [-2, 2], [3, 1], [-3, 1], [0, 1]],
    rhythms: [
      [[0, 1], [1, 1], [2, 2], [4, 1], [5, 1], [6, 2]],
      [[0, 2], [2, 1], [3, 1], [4, 3]],
      [[1, 1], [2, 1], [3, 2], [5, 1], [6, 2]],
      [[0, 1], [1, 2], [3, 1], [4, 1], [5, 2], [7, 1]],
      [[0, 3], [3, 1], [4, 2], [6, 2]],
      [[0, 1], [1, 1], [2, 1], [3, 1], [4, 4]],
      [[0, 2], [3, 1], [4, 1], [5, 3]]
    ],
    responses: [
      [[0, 1], [1, 1], [2, 6]], [[0, 2], [2, 2], [4, 4]], [[0, 3], [3, 5]],
      [[0, 1], [1, 1], [2, 1], [3, 5]], [[1, 1], [2, 1], [3, 5]]
    ]
  },
  sad: {
    scale: [0, 2, 3, 5, 7, 8, 10], keys: [9, 2, 4, 0, 7, 5], bpm: [72, 88], swing: 0.54,
    leadRegister: 71, modulate: false, tonic: [0, 3, 7],
    voices: { lead: 'leadSoft', chords: 'pad', bass: 'bassSoft' },
    chords: {
      i: [0, 'm7'], 'ii°': [2, 'm7b5'], III: [3, 'maj7'], iv: [5, 'm7'], v: [7, 'm7'], V: [7, '7'],
      VI: [8, 'maj7'], VII: [10, '7'], 'i⁹': [0, 'm9']
    },
    templates: [
      ['i', 'VI', 'III', 'VII'], ['i', 'iv', 'VII', 'III'], ['i', 'VI', 'iv', 'V'], ['VI', 'VII', 'i', 'i'],
      ['i', 'v', 'iv', 'i'], ['iv', 'i', ['ii°', 'V'], 'i'], ['VI', 'iv', 'i', 'V']
    ],
    cadence: [['iv', 'V'], 'i⁹'],
    contour: [[1, 3], [-1, 5], [2, 1], [-2, 2], [0, 2]],
    rhythms: [
      [[0, 4], [4, 2], [6, 2]], [[0, 2], [2, 2], [4, 4]], [[0, 6], [6, 1], [7, 1]],
      [[0, 3], [3, 1], [4, 4]], [[2, 2], [4, 4]], [[0, 2], [2, 1], [3, 1], [4, 4]]
    ],
    responses: [[[0, 8]], [[0, 2], [2, 6]], [[0, 4], [4, 4]], [[0, 3], [3, 5]]]
  }
};

// ---------- theory helpers ----------
const chordObj = (M, name, off) => ({ name, root: M.chords[name][0] + off, q: M.chords[name][1] });
const chordPcs = (S, c) => QUALITIES[c.q].map(i => mod(S.key + c.root + i, 12));
const chordLabel = (S, c) => NOTE_NAMES[mod(S.key + c.root, 12)] + QUAL_LABEL[c.q];

// Key scale bent toward the chord: any scale tone a semitone from a chord tone becomes that chord tone.
function chordScale(S, c, off) {
  const ct = chordPcs(S, c);
  const out = new Set(ct);
  for (const s of S.M.scale) {
    const pc = mod(S.key + off + s, 12);
    if (ct.includes(pc)) continue;
    const clash = ct.find(x => mod(x - pc, 12) === 1 || mod(pc - x, 12) === 1);
    out.add(clash !== undefined ? clash : pc);
  }
  return [...out];
}
function pool(pcs, lo, hi) {
  const arr = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(mod(m, 12))) arr.push(m);
  return arr;
}
function nearestIndex(arr, m) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < arr.length; i++) { const d = Math.abs(arr[i] - m); if (d < bd) { bd = d; bi = i; } }
  return bi;
}
const nearestIn = (arr, m) => arr.length ? arr[nearestIndex(arr, m)] : m;
function nearestPc(pc, near) { let d = mod(pc - near, 12); if (d > 6) d -= 12; return near + d; }
function stepBelow(pcs, m) { for (let x = m - 1; x > m - 13; x--) if (pcs.includes(mod(x, 12))) return x; return m - 1; }
function stepAbove(pcs, m) { for (let x = m + 1; x < m + 13; x++) if (pcs.includes(mod(x, 12))) return x; return m + 1; }
const chordAt = (b, e) => (e < 4 ? b.chords[0] : (b.chords[1] || b.chords[0]));

// Closed voicing inside G3..F#4: stable register = cheap automatic voice leading.
function voicing(S, c) {
  let ivs = QUALITIES[c.q];
  if (ivs.length > 4) ivs = ivs.filter(i => i !== 7);
  return ivs.map(i => 55 + mod(mod(S.key + c.root + i, 12) - 7, 12)).sort((a, b) => a - b);
}
function bassNote(S, pc, near) {
  const target = near == null ? S.prevBass : near;
  let best = null, bd = Infinity;
  for (let m = 31; m <= 50; m++) if (mod(m, 12) === pc) { const d = Math.abs(m - target); if (d < bd) { bd = d; best = m; } }
  S.prevBass = best;
  return best;
}

// Swung time of an eighth-note slot within a bar.
function tAt(S, bar, e) {
  const beatIdx = Math.floor(e / 2), off = e % 2;
  return bar * S.barDur + beatIdx * S.beat + (off ? S.swing * S.beat : 0);
}
function push(S, t, dur, v, m, vel) {
  S.events.push({ t, dur: Math.max(0.02, dur), v, m, vel: clamp(vel * (0.92 + S.rng.next() * 0.16), 0, 1) });
}

// ---------- form planning ----------
function planBars(S, totalBars) {
  const { M, rng } = S;
  const body = totalBars - 2;
  const phrases = [];
  for (let b = 0; b < body; b += 4) phrases.push({ start: b, len: Math.min(4, body - b) });
  const pat = ['A', 'A2', 'B', 'A3'];
  phrases.forEach((p, i) => { p.label = (i >= 4 && i % 4 === 2) ? 'C' : pat[i % 4]; p.base = p.label[0]; });

  const used = new Set();
  const pickT = () => {
    let t, guard = 0;
    do { t = rng.int(0, M.templates.length - 1); } while (used.has(t) && guard++ < 12);
    used.add(t); return M.templates[t];
  };
  const tpls = {};

  // Key change ("truck driver" lift) for longer happy songs.
  let modAt = -1, modBy = 0;
  if (M.modulate && S.duration >= 18 && phrases.length >= 3) {
    const cand = phrases.findIndex((p, i) => i >= 2 && p.start >= body * 0.55);
    if (cand > 0) { modAt = cand; modBy = rng.chance(0.6) ? 1 : 2; }
  }

  const bars = [];
  phrases.forEach((p, pi) => {
    if (!tpls[p.base]) tpls[p.base] = pickT();
    const tpl = tpls[p.base];
    const off = (modAt >= 0 && pi >= modAt) ? modBy : 0;
    for (let j = 0; j < p.len; j++) {
      const entry = tpl[j];
      const names = Array.isArray(entry) ? entry : [entry];
      bars.push({ i: p.start + j, chords: names.map(n => chordObj(M, n, off)), off, section: p.label });
    }
  });

  if (modAt > 0) {
    const pb = bars[phrases[modAt].start - 1];
    pb.chords = [{ name: 'V/→', root: 7 + modBy, q: '7' }];
    pb.off = modBy; pb.pivot = true; pb.fill = true;
    bars[phrases[modAt].start].crash = true;
  }
  // Section changes get a fill before and a crash on the downbeat.
  phrases.forEach((p, pi) => {
    if (pi > 0 && p.base !== phrases[pi - 1].base) { bars[p.start].crash = true; bars[p.start - 1].fill = true; }
  });

  const offEnd = modAt >= 0 ? modBy : 0;
  bars.push({ i: body, chords: M.cadence[0].map(n => chordObj(M, n, offEnd)), off: offEnd, section: 'End', role: 'approach', fill: true });
  bars.push({ i: body + 1, chords: [chordObj(M, M.cadence[1], offEnd)], off: offEnd, section: 'End', role: 'final' });

  // Intensity curve: drives drums, density, register, doubling.
  const startI = totalBars <= 4 ? 0.7 : totalBars <= 8 ? 0.5 : 0.28;
  bars.forEach(b => {
    const x = totalBars > 1 ? b.i / (totalBars - 1) : 1;
    let I = startI + (1 - startI) * Math.pow(x, 1.25);
    if (b.section === 'B' || b.section === 'C') I += 0.08;
    if (b.off > 0) I = Math.max(I, 0.82);
    if (b.role) I = 1;
    b.intensity = Math.min(1, I);
    b.center = S.center0 + Math.round(b.intensity * 4);
  });
  bars.forEach((b, i) => { b.next = bars[i + 1] || null; });
  return { bars, phrases };
}

function assignMelody(S, plan) {
  const { M, rng } = S;
  const motifs = {};
  const contour = n => Array.from({ length: n }, () => rng.weighted(M.contour));
  const mk = () => {
    const rA = rng.pick(M.rhythms);
    let rB = rng.pick(M.rhythms); if (rB === rA) rB = rng.pick(M.rhythms);
    const rC = rng.pick(M.responses);
    const cA = contour(rA.length);
    const cA2 = cA.slice(); cA2[0] += rng.chance(0.5) ? 1 : -1; // sequence: same shape, shifted start
    return { rA, rB, rC, cA, cA2, cB: contour(rB.length), cC: contour(rC.length) };
  };
  for (const p of plan.phrases) {
    const mo = motifs[p.base] || (motifs[p.base] = mk());
    // Call / answer / call' / response
    const specs = [{ r: mo.rA, c: mo.cA }, { r: mo.rB, c: mo.cB }, { r: mo.rA, c: mo.cA2 }, { r: mo.rC, c: mo.cC }];
    if (p.label === 'A2') { const r = rng.pick(M.responses); specs[3] = { r, c: contour(r.length) }; }
    if (p.label === 'A3') {
      const r = rng.pick(M.rhythms); specs[1] = { r, c: contour(r.length) };
      const r2 = rng.pick(M.responses); specs[3] = { r: r2, c: contour(r2.length) };
    }
    for (let j = 0; j < p.len; j++) plan.bars[p.start + j].mel = { ...specs[j], end: j === p.len - 1 };
  }
}

// ---------- bar renderers ----------
function melodyBar(S, b) {
  const { M } = S;
  const { r: rhythm, c: contour, end } = b.mel;
  const center = b.center, lo = center - 9, hi = center + 10;
  rhythm.forEach(([st, len], n) => {
    const c = chordAt(b, st);
    const sp = pool(chordScale(S, c, b.off), lo, hi);
    const cp = pool(chordPcs(S, c), lo, hi);
    if (!sp.length) return;
    let d = contour[n % contour.length];
    if (S.prevMel > center + 6 && d > 0) d = -d;
    if (S.prevMel < center - 5 && d < 0) d = -d;
    let m = sp[clamp(nearestIndex(sp, S.prevMel) + d, 0, sp.length - 1)];
    const strong = st % 4 === 0 || len >= 3;
    if (end && n === rhythm.length - 1) {
      const pcs = chordPcs(S, c);
      m = nearestIn(pool([pcs[0], pcs[1]], lo, hi), m); // phrase ends on root or 3rd
    } else if (strong) m = nearestIn(cp, m);
    S.prevMel = m;
    const t = tAt(S, b.i, st), t2 = tAt(S, b.i, Math.min(8, st + len));
    const dur = (t2 - t) * (len >= 2 ? 0.92 : 0.8);
    push(S, t, dur, M.voices.lead, m, 0.62 + 0.25 * b.intensity + (strong ? 0.06 : 0));
    if (b.intensity > 0.72) push(S, t, dur, 'bell', m + 12, 0.3 + 0.2 * b.intensity);
  });
}

function approachMelody(S, b) {
  const { M, rng } = S;
  const happy = S.mood === 'happy';
  const target = nearestPc(mod(S.key + b.off, 12), b.center + (happy ? 3 : 0));
  S.target = target;
  const rhythm = happy
    ? (rng.chance(0.6) ? [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]]
                       : [[0, 2], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]])
    : (rng.chance(0.5) ? [[0, 2], [2, 2], [4, 2], [6, 2]] : [[0, 3], [3, 1], [4, 2], [6, 2]]);
  // Work backward from the target so the run lands on it, every note fitting its chord.
  const notes = new Array(rhythm.length);
  let cur = target;
  for (let n = rhythm.length - 1; n >= 0; n--) {
    const pcs = chordScale(S, chordAt(b, rhythm[n][0]), b.off);
    cur = happy ? stepBelow(pcs, cur) : stepAbove(pcs, cur);
    notes[n] = cur;
  }
  rhythm.forEach(([st, len], n) => {
    const t = tAt(S, b.i, st), t2 = tAt(S, b.i, st + len);
    push(S, t, (t2 - t) * 0.85, M.voices.lead, notes[n], 0.72 + 0.22 * n / rhythm.length);
    if (happy) push(S, t, t2 - t, 'bell', notes[n] + 12, 0.35);
  });
  S.prevMel = notes[notes.length - 1];
}

function accompBar(S, b) {
  const { M } = S;
  const I = b.intensity, halves = b.chords.length === 2;
  if (S.mood === 'happy') {
    let pat;
    if (halves) pat = I > 0.75 ? [[0, 3], [3, 1], [4, 3], [7, 1]] : [[0, 3], [4, 3]];
    else pat = I < 0.4 ? [[0, 6]] : I < 0.75 ? [[0, 3], [3, 2]] : [[0, 2], [3, 1], [4, 2], [7, 1]];
    for (const [st, len] of pat) {
      const c = chordAt(b, st);
      const t = tAt(S, b.i, st), d = (tAt(S, b.i, Math.min(8, st + len)) - t) * 0.9;
      voicing(S, c).forEach((m, k) => push(S, t + k * 0.006, d, M.voices.chords, m, 0.5 + 0.2 * I));
    }
  } else {
    b.chords.forEach((c, h) => {
      const st = h * 4, len = halves ? 4 : 8;
      const t = tAt(S, b.i, st), d = tAt(S, b.i, st + len) - t;
      voicing(S, c).forEach(m => push(S, t, d * 0.95, M.voices.chords, m, 0.7));
    });
    if (I > 0.45) { // music-box arpeggio
      const pat = [0, 1, 2, 3, 4, 3, 2, 1];
      for (let e = 0; e < 8; e++) {
        const v = voicing(S, chordAt(b, e)).map(m => m + 12);
        const up = [...v, v[0] + 12];
        push(S, tAt(S, b.i, e), S.beat * 0.5, 'bell', up[Math.min(up.length - 1, pat[e])], 0.16 + 0.1 * I);
      }
    }
  }
  bassBar(S, b);
}

function bassBar(S, b) {
  const { M, rng } = S;
  const I = b.intensity, v = M.voices.bass, q = S.beat;
  const rootPc = c => mod(S.key + c.root, 12);
  const tonePc = (c, deg) => mod(S.key + c.root + QUALITIES[c.q][deg], 12);
  const c1 = chordAt(b, 0), c2 = chordAt(b, 4);
  if (S.mood === 'happy') {
    if (I < 0.45) { // two-feel
      push(S, tAt(S, b.i, 0), q * 1.8, v, bassNote(S, rootPc(c1)), 0.85);
      push(S, tAt(S, b.i, 4), q * 1.8, v, bassNote(S, c2 !== c1 ? rootPc(c2) : tonePc(c1, 2)), 0.75);
    } else { // walking quarters with a chromatic approach into the next bar
      const nextC = b.next ? b.next.chords[0] : b.chords[0];
      for (let j = 0; j < 4; j++) {
        const c = chordAt(b, j * 2);
        let pc;
        if (j === 0) pc = rootPc(c);
        else if (j === 1) pc = tonePc(c, rng.chance(0.6) ? 1 : 2);
        else if (j === 2) pc = c2 !== c1 ? rootPc(c) : tonePc(c, rng.chance(0.5) ? 2 : 1);
        else pc = mod(rootPc(nextC) + (rng.chance(0.5) ? 1 : -1), 12);
        push(S, tAt(S, b.i, j * 2), q * 0.85, v, bassNote(S, pc), j === 0 ? 0.9 : 0.72);
      }
    }
  } else {
    if (c2 !== c1) {
      push(S, tAt(S, b.i, 0), q * 1.9, v, bassNote(S, rootPc(c1)), 0.8);
      push(S, tAt(S, b.i, 4), q * 1.9, v, bassNote(S, rootPc(c2)), 0.75);
    } else {
      push(S, tAt(S, b.i, 0), q * (I > 0.6 ? 2.9 : 3.9), v, bassNote(S, rootPc(c1)), 0.8);
      if (I > 0.6) push(S, tAt(S, b.i, 6), q * 0.9, v, bassNote(S, tonePc(c1, 2)), 0.6);
    }
  }
}

function drumBar(S, b) {
  const I = b.intensity, i = b.i, happy = S.mood === 'happy';
  const fillFrom = b.fill ? (I > 0.85 ? 4 : 6) : 8;
  if (b.crash) push(S, tAt(S, i, 0), 1.2, happy ? 'crash' : 'brush', null, happy ? 0.55 : 0.4);
  if (happy) {
    if (I >= 0.3) {
      const pos = I < 0.7 ? [0, 2, 3, 4, 6, 7] : [0, 1, 2, 3, 4, 5, 6, 7];
      for (const e of pos) if (e < fillFrom) push(S, tAt(S, i, e), 0.05, 'hat', null, e % 2 ? 0.38 : 0.55);
    }
    if (I >= 0.25) {
      push(S, tAt(S, i, 0), 0.3, 'kick', null, 0.85);
      if (fillFrom > 4) push(S, tAt(S, i, 4), 0.3, 'kick', null, 0.75);
      if (I > 0.8 && fillFrom > 7) push(S, tAt(S, i, 7), 0.3, 'kick', null, 0.5);
    }
    if (I >= 0.45) for (const e of [2, 6]) if (e < fillFrom) push(S, tAt(S, i, e), 0.2, 'snare', null, 0.6);
  } else {
    if (I >= 0.45) push(S, tAt(S, i, 0), 0.3, 'kick', null, 0.45);
    if (I >= 0.55) for (const e of [2, 6]) if (e < fillFrom) push(S, tAt(S, i, e), 0.2, 'brush', null, 0.5);
    if (I >= 0.75) for (const e of [1, 3, 5, 7]) if (e < fillFrom) push(S, tAt(S, i, e), 0.15, 'brush', null, 0.22);
  }
  if (b.fill && (happy || I > 0.5)) {
    const start = i * S.barDur + (fillFrom / 2) * S.beat;
    const n = (8 - fillFrom) * 2;
    for (let k = 0; k < n; k++) push(S, start + k * S.beat / 4, 0.15, happy ? 'snare' : 'brush', null, 0.3 + 0.5 * k / n);
  }
}

function finalBar(S, b) {
  const { M } = S;
  const happy = S.mood === 'happy';
  const t = b.i * S.barDur, hold = S.barDur * 0.92 - 0.1;
  const c = b.chords[0];
  const target = S.target != null ? S.target : nearestPc(mod(S.key + b.off, 12), b.center + 3);
  voicing(S, c).forEach((m, k) => push(S, t + k * 0.008, hold, M.voices.chords, m, 0.8));
  if (happy) voicing(S, c).forEach(m => push(S, t, hold, M.voices.chords, m + 12, 0.4));
  push(S, t, hold, M.voices.bass, bassNote(S, mod(S.key + c.root, 12), 36), 0.9);
  push(S, t, hold, M.voices.lead, target, 0.85);
  push(S, t, hold, 'bell', target + 12, 0.5);
  pool(chordPcs(S, c), target - 12, target).slice(-6).forEach((m, k) =>
    push(S, t + 0.04 + k * (happy ? 0.035 : 0.09), 0.4, 'bell', m + 12, happy ? 0.35 : 0.25));
  if (happy) { push(S, t, 1.5, 'crash', null, 0.7); push(S, t, 0.3, 'kick', null, 0.9); }
  else push(S, t, 1, 'brush', null, 0.4);
}

function renderBar(S, b) {
  b.snap = { prevMel: S.prevMel, prevBass: S.prevBass };
  if (b.role === 'final') { finalBar(S, b); return; }
  accompBar(S, b);
  drumBar(S, b);
  if (b.role === 'approach') approachMelody(S, b);
  else if (b.mel) melodyBar(S, b);
}

// ---------- top-level forms ----------
function song(S, targetBpm) {
  const D = S.duration;
  let bars = 2, err = Infinity;
  for (let n = 2; n <= 80; n++) { const e = Math.abs(240 * n / D - targetBpm); if (e < err) { err = e; bars = n; } }
  S.bpm = 240 * bars / D; S.beat = 60 / S.bpm; S.barDur = 4 * S.beat; S.swing = S.M.swing;
  const plan = planBars(S, bars);
  assignMelody(S, plan);
  for (const b of plan.bars) renderBar(S, b);
  const score = { meta: { mode: 'song' }, events: S.events, _S: S, _bars: plan.bars };
  refreshMeta(score);
  return score;
}

function flourish(S) {
  // Too short for bars: a quick run up (or down) into a single "ding" chord.
  const { M } = S;
  const D = S.duration, happy = S.mood === 'happy';
  const tf = happy ? Math.min(D * 0.42, 1.1) : Math.min(D * 0.5, 1.8);
  const n = clamp(Math.round(tf / (happy ? 0.075 : 0.16)), 2, happy ? 10 : 6);
  const target = nearestPc(mod(S.key, 12), S.center0 + (happy ? 5 : 1));
  S.target = target;
  const tonicPcs = M.tonic.map(x => mod(S.key + x, 12));
  const notes = happy ? pool(tonicPcs, target - 30, target - 1).slice(-n)
                      : pool(tonicPcs, target + 1, target + 30).slice(0, n).reverse();
  const sp = tf / notes.length;
  notes.forEach((m, i) => {
    push(S, i * sp, sp * 0.9, M.voices.lead, m, 0.55 + 0.35 * i / notes.length);
    if (happy) push(S, i * sp, sp, 'bell', m + 12, 0.3);
  });
  if (D >= 1.8) {
    const V = chordObj(M, 'V', 0);
    voicing(S, V).forEach(m => push(S, 0, tf * 0.95, M.voices.chords, m, 0.55));
    push(S, 0, tf * 0.95, M.voices.bass, bassNote(S, mod(S.key + V.root, 12), 40), 0.7);
  }
  const fd = Math.max(0.2, D - tf - 0.12);
  const fc = chordObj(M, M.cadence[1], 0);
  voicing(S, fc).forEach((m, k) => push(S, tf + k * 0.008, fd, M.voices.chords, m, 0.8));
  push(S, tf, fd, M.voices.bass, bassNote(S, mod(S.key, 12), 36), 0.9);
  push(S, tf, fd, M.voices.lead, target, 0.9);
  push(S, tf, fd, 'bell', target + 12, 0.5);
  pool(chordPcs(S, fc), target - 12, target).slice(-5).forEach((m, k) =>
    push(S, tf + 0.03 + k * (happy ? 0.03 : 0.08), 0.35, 'bell', m + 12, 0.3));
  if (happy && D >= 1.5) push(S, tf, 1.2, 'crash', null, 0.55);
  if (happy) push(S, tf, 0.3, 'kick', null, 0.8);
  const vLabel = D >= 1.8 ? chordLabel(S, chordObj(M, 'V', 0)) + ' → ' : '';
  return {
    meta: {
      mode: 'flourish', duration: D, bpm: null, bars: 0,
      sections: [{ label: 'Run', start: 0, end: tf }, { label: 'Ding', start: tf, end: D }],
      chordText: vLabel + chordLabel(S, fc), modBar: -1
    },
    events: S.events, _S: S
  };
}

const prettySection = s => ({ A: 'A', A2: 'A′', A3: 'A″', B: 'B', C: 'C', End: 'Cadence' }[s] || s);

function refreshMeta(score) {
  const S = score._S, bars = score._bars;
  const m = score.meta;
  m.bpm = S.bpm; m.barDur = S.barDur; m.bars = bars.length; m.duration = bars.length * S.barDur;
  m.sections = [];
  for (const b of bars) {
    const label = prettySection(b.section);
    const last = m.sections[m.sections.length - 1];
    if (last && last.label === label) last.end = (b.i + 1) * S.barDur;
    else m.sections.push({ label, start: b.i * S.barDur, end: (b.i + 1) * S.barDur });
  }
  m.barChords = bars.map(b => b.chords.map(c => chordLabel(S, c)));
  m.barRoman = bars.map(b => b.chords.map(c => c.name));
  const mb = bars.find(b => b.off > 0 && !b.pivot);
  m.modBar = mb ? mb.i : -1;
}

function generate(opts = {}) {
  const duration = clamp(+opts.duration || 8, 0.5, 120);
  const mood = MOODS[opts.mood] ? opts.mood : 'happy';
  const seed = (opts.seed == null ? Math.floor(Math.random() * 1e9) : +opts.seed) >>> 0;
  const M = MOODS[mood], rng = rngFrom(seed);
  const key = rng.pick(M.keys);
  const S = { M, mood, rng, key, duration, events: [], center0: M.leadRegister + (key > 6 ? key - 12 : key), prevBass: 40 };
  S.prevMel = S.center0 + rng.int(-2, 3);
  const targetBpm = rng.range(M.bpm[0], M.bpm[1]);
  const minSong = 2 * 240 / (M.bpm[1] * 1.18);
  const score = duration < minSong ? flourish(S) : song(S, targetBpm);
  Object.assign(score.meta, { seed, mood, key: NOTE_NAMES[key] + (mood === 'happy' ? ' major' : ' minor') });
  score.events.sort((a, b) => a.t - b.t);
  return score;
}

/** Cut a song short: everything from the first bar line at/after minTime becomes a 2-bar cadence.
 *  Returns { boundary, duration } or null if it can't end sooner. Mutates score. */
function resolve(score, minTime) {
  if (!score || score.meta.mode !== 'song') return null;
  const S = score._S, bars = score._bars;
  const k = Math.max(0, Math.ceil((minTime - 1e-6) / S.barDur));
  if (k >= bars.length - 2) return null;
  const boundary = k * S.barDur;
  score.events = S.events = score.events.filter(e => e.t < boundary - 1e-6);
  S.prevMel = bars[k].snap.prevMel; S.prevBass = bars[k].snap.prevBass;
  const off = k > 0 ? bars[k - 1].off : 0;
  const center = bars[k].center;
  const nb = [
    { i: k, chords: S.M.cadence[0].map(n => chordObj(S.M, n, off)), off, section: 'End', role: 'approach', fill: true, intensity: 1, center },
    { i: k + 1, chords: [chordObj(S.M, S.M.cadence[1], off)], off, section: 'End', role: 'final', intensity: 1, center }
  ];
  nb[0].next = nb[1]; nb[1].next = null;
  if (k > 0) bars[k - 1].next = nb[0];
  bars.splice(k, bars.length - k, ...nb);
  S.target = null;
  nb.forEach(b => renderBar(S, b));
  score.events.sort((a, b) => a.t - b.t);
  refreshMeta(score);
  return { boundary, duration: score.meta.duration };
}

export { generate, resolve, MOODS, QUALITIES };
