import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, resolve, encodeWav, JinglePlayer, VOICES } from 'open-jingle';

const plain = score => JSON.stringify({ meta: score.meta, events: score.events });

test('same options give the same jingle', () => {
  const opts = { duration: 8, mood: 'happy', seed: 1234 };
  assert.equal(plain(generate(opts)), plain(generate(opts)));
  assert.notEqual(plain(generate(opts)), plain(generate({ ...opts, seed: 1235 })));
});

test('length tracks the requested duration', () => {
  for (const mood of ['happy', 'sad']) {
    for (const duration of [1, 8, 30, 60]) {
      for (let seed = 1; seed <= 20; seed++) {
        const { meta, events } = generate({ duration, mood, seed });
        assert.ok(Math.abs(meta.duration - duration) <= duration * 0.25,
          `${mood} ${duration}s seed ${seed}: got ${meta.duration}`);
        assert.ok(events.length > 0);
        for (const e of events) assert.ok(VOICES[e.v], `unknown voice ${e.v}`);
      }
    }
  }
});

test('short jingles are flourishes, long ones are songs', () => {
  assert.notEqual(generate({ duration: 1, seed: 1 }).meta.mode, 'song');
  assert.equal(generate({ duration: 30, seed: 1 }).meta.mode, 'song');
});

test('resolve ends a song early', () => {
  const score = generate({ duration: 30, seed: 7 });
  const before = score.meta.duration;
  const r = resolve(score, 5);
  assert.ok(r.boundary >= 5);
  assert.ok(r.duration < before);
  assert.equal(score.meta.duration, r.duration);
});

test('encodeWav writes a PCM WAV', async () => {
  const buf = { numberOfChannels: 2, length: 10, sampleRate: 44100, getChannelData: () => new Float32Array(10) };
  const bytes = Buffer.from(await encodeWav(buf).arrayBuffer());
  assert.equal(bytes.length, 44 + 10 * 2 * 2);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
});

test('player accepts a shared AudioContext', () => {
  const ctx = {};
  assert.equal(new JinglePlayer(ctx).ctx, ctx);
});
