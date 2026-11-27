import { generate, renderToWav, JinglePlayer } from '../src/index.js';

const $ = s => document.querySelector(s);
const player = new JinglePlayer();
let mood = 'happy', current = null, staticLayer = null;

const dur = $('#dur'), durOut = $('#durOut'), seedEl = $('#seed'), vol = $('#vol');
const randSeed = () => Math.floor(Math.random() * 1e6);
seedEl.value = randSeed();

const showDur = () => { durOut.textContent = (+dur.value).toFixed(1) + ' s'; };
dur.oninput = showDur; showDur();
$('#presets').onclick = e => { const d = e.target.dataset.d; if (d) { dur.value = d; showDur(); } };
$('#mood').onclick = e => {
  const m = e.target.dataset.mood; if (!m) return;
  mood = m;
  document.querySelectorAll('#mood button').forEach(b => b.classList.toggle('on', b.dataset.mood === m));
  document.body.classList.toggle('sad', m === 'sad');
};
$('#dice').onclick = () => { seedEl.value = randSeed(); };
vol.oninput = () => player.setVolume(+vol.value);

function go() {
  current = generate({ duration: +dur.value, mood, seed: +seedEl.value || 1 });
  player.play(current, +vol.value);
  drawStatic(current); showInfo(current);
  setStatus('');
  $('#resolve').disabled = current.meta.mode !== 'song';
}
$('#play').onclick = () => { seedEl.value = randSeed(); go(); };
$('#replay').onclick = go;
$('#stop').onclick = () => { player.stop(); $('#resolve').disabled = true; };
$('#resolve').onclick = () => {
  const r = player.resolve();
  if (r) { drawStatic(current); showInfo(current); setStatus(`Resolving: cadence from ${r.boundary.toFixed(2)}s, ends at ${r.duration.toFixed(2)}s`); }
  else setStatus('Already on the final cadence.');
  $('#resolve').disabled = true;
};
player.onend = () => { $('#resolve').disabled = true; };

$('#wav').onclick = async () => {
  const btn = $('#wav');
  const score = current || generate({ duration: +dur.value, mood, seed: +seedEl.value || 1 });
  btn.disabled = true; btn.textContent = 'Rendering…';
  try {
    const blob = await renderToWav(score, +vol.value);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jingle-${score.meta.mood}-${score.meta.duration.toFixed(1)}s-${score.meta.seed}.wav`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (err) { setStatus('Render failed: ' + err.message); }
  btn.disabled = false; btn.textContent = '⬇ Download WAV';
};

function setStatus(s) { $('#status').textContent = s; }

function showInfo(score) {
  const m = score.meta;
  let html = `<b>${m.key}</b> · ${m.bpm ? Math.round(m.bpm) + ' BPM' : 'free time'} · ${m.duration.toFixed(2)} s`;
  html += m.bars ? ` · ${m.bars} bars` : ' · flourish';
  html += ` · seed ${m.seed}`;
  html += `<br>Form: ${m.sections.map(s => s.label).join(' → ')}`;
  if (m.modBar >= 0) html += ` · key change at bar ${m.modBar + 1}`;
  const chords = m.mode === 'song' ? m.barChords.map(c => c.join(' ')).join(' | ') : m.chordText;
  html += `<div class="chords">${chords}</div>`;
  $('#info').innerHTML = html;
}

// ---------- piano roll ----------
const COLORS = {
  lead: 'accent', leadSoft: 'accent', bell: 'rgba(255,255,255,.75)', epiano: 'rgba(139,147,255,.5)',
  pad: 'rgba(139,147,255,.45)', bassPluck: '#ff6b8a', bassSoft: '#ff6b8a'
};
const SECTION_TINTS = ['rgba(255,255,255,.06)', 'rgba(255,255,255,.11)'];

function drawStatic(score) {
  const cv = $('#roll'), dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const off = document.createElement('canvas'); off.width = w * dpr; off.height = h * dpr;
  const g = off.getContext('2d'); g.scale(dpr, dpr);
  const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim();
  const D = score.meta.duration + 0.4, X = t => t / D * w;
  const top = 34, bottom = h - 16;
  const pitched = score.events.filter(e => e.m != null);
  let lo = 127, hi = 0; pitched.forEach(e => { lo = Math.min(lo, e.m); hi = Math.max(hi, e.m); });
  const span = Math.max(12, hi - lo + 1), rowH = (bottom - top) / span;
  const Y = m => top + (hi - m) * rowH;

  g.font = '600 10px system-ui, sans-serif'; g.textBaseline = 'middle';
  score.meta.sections.forEach((s, i) => {
    g.fillStyle = s.label === 'Cadence' || s.label === 'Ding' ? accent + '33' : SECTION_TINTS[i % 2];
    g.fillRect(X(s.start), 0, X(s.end) - X(s.start), h);
    g.fillStyle = '#cfc9e6'; g.fillText(s.label, X(s.start) + 4, 9);
  });
  if (score.meta.mode === 'song') {
    const bd = score.meta.barDur, bw = X(bd);
    g.font = '9px ui-monospace, Menlo, monospace';
    for (let i = 0; i < score.meta.bars; i++) {
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(X(i * bd), 18, 1, h - 18);
      if (bw > 30) { g.fillStyle = '#8a84a3'; g.fillText(score.meta.barChords[i][0], X(i * bd) + 3, 25); }
    }
    if (score.meta.modBar >= 0) { g.fillStyle = accent; g.fillText('▲ key', X(score.meta.modBar * bd) + 3, 25); }
  }
  for (const e of pitched) {
    const col = COLORS[e.v] === 'accent' ? accent : (COLORS[e.v] || '#aaa');
    g.fillStyle = col;
    g.fillRect(X(e.t), Y(e.m), Math.max(1.5, X(e.t + e.dur) - X(e.t)), Math.max(2, rowH - 0.5));
  }
  for (const e of score.events) {
    if (e.m != null) continue;
    const y = { kick: h - 5, snare: h - 9, brush: h - 9, hat: h - 13, crash: h - 13 }[e.v] || h - 5;
    g.fillStyle = e.v === 'crash' ? accent : 'rgba(255,255,255,.45)';
    g.fillRect(X(e.t), y - 1, 2, 3);
  }
  staticLayer = { canvas: off, D, w, h, X };
}

function frame() {
  if (staticLayer && current) {
    const cv = $('#roll'), g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(staticLayer.canvas, 0, 0);
    if (player.playing) {
      const x = staticLayer.X(Math.max(0, player.position)) * dpr;
      g.fillStyle = '#fff'; g.fillRect(x, 0, 2 * dpr, cv.height);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('resize', () => { if (current) drawStatic(current); });
