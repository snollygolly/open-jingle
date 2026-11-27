# open-jingle

Procedural jingles of arbitrary length (0.5 to 120 seconds), synthesized with Web Audio. No samples, no dependencies, no build step.

## Try the demo

```sh
npm run demo          # PORT=8000 npm run demo to pick another port
```

Open <http://localhost:5173/demo/>. The page imports the module from `src/`, so it runs exactly what other projects get. It has to be served over HTTP because browsers don't load ES modules from `file://`.

The server only listens on `127.0.0.1`. To open the demo from another device, run `HOST=0.0.0.0 npm run demo`.

## Use it in another project

Add it from a local checkout or from wherever the repo is hosted:

```sh
npm install ../open-jingle
npm install github:<owner>/open-jingle
```

Only `src/` is included in a packed install.

```js
import { generate, JinglePlayer } from 'open-jingle';

const player = new JinglePlayer();           // or new JinglePlayer(yourAudioContext)
button.onclick = () => {                     // browsers need a user gesture to start audio
  const score = generate({ duration: 8, mood: 'happy', seed: 1234 });
  player.play(score, 0.8);
};
```

The package is ES modules. `require('open-jingle')` also works on Node `^20.19.0` or `>=22.12.0`. Browser projects without a bundler can import `src/index.js` by path.

## API

### Composition (`open-jingle/engine`, runs anywhere)

| Export | Description |
| --- | --- |
| `generate({ duration, mood, seed })` | Returns a score. `duration` is in seconds (default 8, clamped to 0.5–120), `mood` is `'happy'` (default) or `'sad'`, and `seed` is random if omitted. The same options give the same score. |
| `resolve(score, minTime)` | Ends a song early with a cadence starting at the first bar line at or after `minTime`. Changes `score` in place and returns `{ boundary, duration }`, or `null` if it can't end sooner. |
| `MOODS`, `QUALITIES` | Mood definitions and chord qualities. |

A score is `{ meta, events }`. Each event is `{ t, dur, v, m, vel }`: start time (s), length (s), voice name, MIDI note (`null` for drums) and velocity (0–1). `meta` includes `seed`, `mood`, `key`, `mode`, `duration` and `sections`; songs also have `bpm`, `bars` and chord names.

`meta.duration` is the actual musical length, which can differ slightly from the requested one.

### Playback (`open-jingle/player`, needs Web Audio)

`new JinglePlayer(audioContext?)`

| Member | Description |
| --- | --- |
| `play(score, volume = 0.8)` | Stops anything playing and starts `score`. |
| `stop()` | Fades out and stops. |
| `resolve()` | Wraps up the playing song early. Returns the same as `resolve` above. |
| `setVolume(v)` | 0–1. |
| `position`, `playing` | Seconds into the score, and whether it is playing. |
| `onend` | Set a function to be called when a score finishes on its own. |

### Synth (`open-jingle/synth`, needs Web Audio)

| Export | Description |
| --- | --- |
| `renderToWav(score, volume = 0.8, { OfflineAudioContext }?)` | Resolves to a WAV `Blob`. Node has no Web Audio, so pass an implementation there. |
| `encodeWav(audioBuffer)` | 16-bit PCM WAV `Blob`. |
| `createRig(ctx, destination, mood)`, `playEvent(rig, event, t0)` | Schedule events on your own audio graph. |
| `VOICES` | The instrument functions, keyed by voice name. |

## Tests

```sh
npm test
```
