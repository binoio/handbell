# How Handbell Hero was built

Handbell Hero was built in a single conversation with an AI coding agent (Claude Code) running in a terminal on
macOS. The owner described what they wanted in plain language and tried each build in the browser. The agent wrote
the code, ran the tests, drove a headless Chrome to check the game end to end, built the container and pushed to
GitHub. This document covers how the project grew, how the game learns each bell's sound, and the commands that
automated the pipeline.

> **A note on "training".** No neural network is trained, and the game doesn't listen for voices. During Setup, the
> game records a few strikes of each physical bell and builds a spectral fingerprint for it. While you play, it
> compares every strike against those fingerprints. This is closer to few-shot enrolment than to model training. It
> takes seconds, runs entirely in the browser, and nothing leaves the device.

## 1. How the project evolved

```mermaid
flowchart LR
  A["Idea<br/>play-along chart site,<br/>but interactive"] --> B["v1 · single page<br/>mic + calibration<br/>+ Jingle Bells"]
  B --> C["Setup flow<br/>assign bells,<br/>sample each one"]
  C --> D["Multiplayer<br/>1–8 players, co-op / versus,<br/>splash + theme"]
  D --> E["Modular ES modules<br/>pure logic unit-tested"]
  E --> F["Polish rounds<br/>styling, collapsible setup,<br/>more songs, scoring modes"]
  F --> G["Ship<br/>Docker + nginx, CI,<br/>public GitHub repo"]
  G --> H["Theme track<br/>beat-reactive splash,<br/>versioned assets"]
```

Each step began with a short request (for example, "make the default mode continue the song if someone misses a
bell and penalize them"). The agent then followed the same loop:

```mermaid
flowchart LR
  R[Request] --> P[Read the relevant code<br/>grep / line ranges]
  P --> W[Edit modules]
  W --> T[node --test]
  T -->|fail| W
  T --> E2E[Headless Chrome<br/>with simulated bells]
  E2E -->|bug| W
  E2E --> S[Screenshot reviewed<br/>by the agent]
  S --> O[Open local instance<br/>for the owner]
  O --> R
```

### Milestones

| Stage | What changed | Why |
|---|---|---|
| v1 | One HTML file: mic meter, spectrum, pitch-class detection, calibration, Jingle Bells | Get a playable loop quickly |
| Setup refactor | Calibration became "Sample the bells" inside a 3-step Setup | The game needs a per-bell baseline, not a generic one |
| Multiplayer | Players, bell dealing (neighbours/alternating), co-op vs versus, computer-rung bells | Several people play together around one microphone |
| Architecture | Split into `bells`, `songs`, `detect`, `players`, `engine` (pure) + `audio`, `store`, `theme`, `ui/*` | The game logic can be unit-tested in Node without a browser |
| Scoring modes | Default *tempo* mode keeps the song going and penalizes misses; *practice* waits for each bell | Real-band feel by default, a forgiving mode for learning |
| Shipping | Two-stage Dockerfile, nginx with a mic `Permissions-Policy` and a CSP, GitHub Actions on Ubuntu | Hosted later on a homelab behind a reverse proxy |
| Splash | Supplied theme MP3, analyser-driven shimmer and pulse, mute icon | Make the title screen feel like a game |

## 2. Teaching the game each bell's sound

### Why a fingerprint and not just pitch

Detecting pitch alone fails on a real handbell set in two ways:

- **Octaves.** C/1 and C/8 have the same note name. Pitch detectors often lock onto the strong octave partial, so the
  two bells get confused.
- **Overtones and the room.** A handbell has a strong 12th (3× the fundamental) and inharmonic partials. Bells that
  are still ringing, room noise and the mic's frequency response all shift which peak looks loudest.

Recording each bell in the room where it will be played captures all of that in one template.

![How a strike becomes a fingerprint](img/fingerprint.svg)

### The pipeline

```mermaid
sequenceDiagram
  participant Mic as Microphone (getUserMedia, raw)
  participant An as AnalyserNode (FFT 8192)
  participant On as Onset detector
  participant Fe as featurize()
  participant Cl as classify()
  participant Game as Setup / Game
  Mic->>An: audio (echo cancel, noise suppression,<br/>auto gain all OFF)
  loop every frame
    An->>On: RMS of last 1024 samples
    On->>On: loud > room noise × sensitivity<br/>and jump > slow envelope × attack?
  end
  On->>An: capture peak spectrum for 115 ms
  An->>Fe: peak − spectrum 70 ms before the strike
  Fe->>Fe: 66 semitone bins (MIDI 45–110)<br/>6% floor, ^0.75, L2 normalise
  alt Setup: sampling a bell
    Fe->>Game: keep if ≥ 50% like earlier strikes<br/>3 strikes → average = template
  else Playing
    Fe->>Cl: cosine vs. templates of bells in play
    Cl->>Game: best bell if ≥ min match (0.55)
  end
```

Key details, all in `src/audio.js`, `src/detect.js` and `src/ui/setup.js`:

1. **Room baseline.** Step 1 of Setup listens for 2 seconds of quiet and stores the noise floor. A strike must be
   louder than *noise × sensitivity* (default 4×) and louder than a slow loudness envelope × *attack* (default 1.5×).
   A refractory period of 140 ms stops one strike from counting twice.
2. **Difference spectrum.** The spectrum ~70 ms before the strike is subtracted from the peak after it, so a bell
   that is still ringing from the last note doesn't pollute the next one.
3. **Feature vector.** Energy is folded into one bin per semitone. A 6% floor removes noise, a 0.75 power keeps the
   loudest partial from dominating, and normalising makes the vector independent of how hard the bell was struck.
4. **Enrolment.** Each bell in play is struck 3 times. A strike that matches the earlier ones less than 50% is
   rejected, and two rejects restart that bell. The template is the average of the 3 accepted vectors, saved in
   `localStorage` with the median frequency.
5. **Separability check.** After sampling, Setup warns about any two bells whose templates are more than 80% alike,
   which is usually a sign of a bad strike or a noisy room.
6. **Fallback.** If some bells have no sample, detection uses the strongest pitch. Each bin is scored with its
   octave and 12th as `d[i] + 0.5·d[i+12] + 0.35·d[i+19]`, and the result is mapped to a note name. C/1 and C/8 then
   count as the same bell.
7. **Ignoring the speakers.** When the computer rings a bell that nobody holds, or plays the "Hear it" preview, the
   mic ignores that window so the game doesn't score its own sound.

### Tuning loop used during development

Real bells weren't available to the agent, so it generated synthetic bells with handbell-like partials
(1×, 2×, 3×, 4.2× the fundamental, each with its own decay) and fed them through the real detector:

```js
// scratch/gen.js — 16 strikes up and down the scale, 0.9 s apart, over faint noise
for (const [mult, amp, decay] of [[1, 1, 1.5], [2, .15, 3], [3, .4, 2.5], [4.2, .1, 5]])
  y += amp * Math.sin(2 * Math.PI * f * mult * t) * Math.exp(-t * decay);
```

The first templates were 82–90% alike across different bells, too close to tell apart reliably. Adding the noise
floor and the ^0.75 compression brought same-bell strikes to above 95% and different bells to well below the
0.55 threshold. C/1 and C/8 were then told apart correctly.

## 3. Automating the pipeline end to end

```mermaid
flowchart LR
  subgraph Local["Local (macOS, zsh)"]
    direction TB
    U["npm test<br/>(node --test)"] --> H["Headless Chrome<br/>puppeteer-core"]
    H --> D["./docker-run.sh"]
  end
  subgraph GH["GitHub"]
    direction TB
    CI["Actions (ubuntu-latest)<br/>tests → docker build → smoke test"]
  end
  subgraph Host["Homelab"]
    direction TB
    RP["Reverse proxy<br/>HTTPS /handbell/"] --> N["nginx container<br/>v/&lt;hash&gt;/ immutable"]
  end
  Local -->|git push| GH
  GH -->|image| Host
```

The agent wrapped every command in a Perl alarm so no step could hang the session:
`perl -e 'alarm shift; exec @ARGV' 60 <command>`.

### Run locally

```zsh
./serve.sh                       # python3 -m http.server on 127.0.0.1:8000, opens the browser
open http://localhost:8000       # "open the local instance for testing"
```

### Unit tests (pure modules)

```zsh
perl -e 'alarm shift; exec @ARGV' 60 npm test 2>&1 | grep -E '^# (pass|fail)'
# → # pass 21   # fail 0
```

These cover song validity, bell dealing and assignment, detection maths, and the game engine (timing windows,
co-op versus versus scoring, penalties that never drop a score below zero).

### Browser tests with simulated bells

The trick that made microphone tests automatic was to replace `getUserMedia` before the page loads, so the
"microphone" plays a generated WAV through the real Web Audio graph:

```js
await page.evaluateOnNewDocument(() => {
  navigator.mediaDevices.getUserMedia = async () => {
    const { A } = await import('/src/audio.js');
    const buf = await A.ac.decodeAudioData(await (await fetch('.test-bells.wav')).arrayBuffer());
    const src = A.ac.createBufferSource(); src.buffer = buf;
    const out = A.ac.createMediaStreamDestination(); src.connect(out); src.start();
    return out.stream;
  };
});
```

A full scripted run then went through the whole game: splash → Start → 2 players named → enable mic → sample all
bells → pick a song → play (keys `1`–`8` for right and wrong bells) → results table. The agent reviewed the
screenshots after each change.

```zsh
node gen.js                                   # write bells.wav
perl -e 'alarm shift; exec @ARGV' 120 node e2e.js
```

Other headless checks used Chrome's built-in fake devices and an autoplay flag:

```js
puppeteer.launch({ headless: 'new', args: [
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required' ] });
```

For example, the splash test sampled the beat and loudness values 30 times while the theme played, to confirm the
title really pulses with the music:

```
playing  live  --beat  --level
true     true  0.703   0.874
true     true  0.155   0.866
true     true  0.539   0.944
```

### Container

```zsh
./docker-run.sh      # docker build (unit tests run in stage 1) → nginx on 127.0.0.1:8080
curl -sI http://localhost:8080/ | grep -i -e permissions-policy -e content-security-policy
```

Stage 1 (`node:22-alpine`) runs the tests, so a failing test fails the image build. Stage 2 (`nginx:1.27-alpine`)
serves the static files. It moves `src/` and `assets/` under `v/<content-hash>/` so those files can be cached
forever, and only `index.html` is revalidated.

### Publishing and CI

```zsh
git init && git add -A && git commit -m "Handbell Hero: mic-driven handbell play-along game"
gh repo create binoio/handbell --public --description "..." --source . --push
gh run watch "$(gh run list -L 1 --json databaseId -q '.[0].databaseId')" --exit-status
gh run list -L 1      # → completed  success
```

CI runs on `ubuntu-latest` (no macOS runners). It runs the unit tests, builds the image, then smoke-tests the
container: health check, the versioned `main.js` and theme MP3 resolve, immutable cache headers, and the microphone
`Permissions-Policy`.

## 4. Problems found along the way

| Symptom | Cause | Fix |
|---|---|---|
| Headless mic always read 0 | An analyser not connected to the output isn't processed | Route through a silent gain to the destination |
| Bells 82–90% alike | Raw spectra dominated by one partial | 6% floor + ^0.75 compression |
| Theme never started | `AudioContext.resume()` never resolves without a user gesture | Don't await it. Check the state, and retry on the first click or key press |
| Music kept playing after Start | Theme start finished after the user had left the splash | Re-check `theme.wanted` after starting |
| Docker build failed | `node --test test/` unsupported in the container's Node | Use the glob `test/*.test.js` |
| CSP blocked styles | Inline `style=` attributes | `style-src 'self' 'unsafe-inline'` |
| Splash shimmer stuck at maximum | Loudness not normalised to the track | Divide by a slowly decaying running peak |
