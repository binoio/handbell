// Microphone input, strike (onset) detection and the bell synthesizer.
import { binRanges, semitoneVector, NV, M_LO, classify } from './detect.js';
import { mtof, bell } from './bells.js';
import { S, CAL, templates } from './store.js';

export const A = {
  ac: null, an: null, on: false, rms: 0, slow: 0, hist: [], pending: null, lastOnset: 0,
  muteUntil: 0, ignore: [], vec: null, fb: null, tb: null, ranges: null, binHz: 0,
  master: null, listeners: new Set(), allowed: () => [1, 2, 3, 4, 5, 6, 7, 8], onStatus: () => {},
};

export const dbfs = (x) => 20 * Math.log10(Math.max(x, 1e-6));
export const threshold = () => Math.max(S.noise * S.sens, 0.0015);
export const emit = (ev) => A.listeners.forEach((f) => f(ev));
export const onStrike = (fn) => (A.listeners.add(fn), () => A.listeners.delete(fn));

/** The shared AudioContext (created on first use; may still be suspended). */
export function getCtx() {
  if (!A.ac) {
    A.ac = new (window.AudioContext || window.webkitAudioContext)();
    A.master = A.ac.createGain();
    A.master.connect(A.ac.destination);
  }
  return A.ac;
}

/** Context, resumed. Call from a user gesture: without one the browser keeps it suspended. */
export async function ensureCtx() {
  const ac = getCtx();
  if (ac.state !== 'running') await ac.resume();
  return ac;
}

export async function startMic() {
  if (A.on) return true;
  let stream;
  try {
    await ensureCtx();
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('insecure'), { name: 'InsecureContext' });
    // Browser voice processing would chop off a bell's ring, so turn it all off.
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    A.onStatus('err', 'Mic unavailable');
    alert(
      e.name === 'NotAllowedError'
        ? 'Microphone permission was denied. Allow it in your browser’s site settings and try again.'
        : e.name === 'InsecureContext'
          ? 'The microphone needs a secure page (https or localhost).'
          : 'Could not open the microphone: ' + e.message,
    );
    return false;
  }
  const src = A.ac.createMediaStreamSource(stream);
  A.an = A.ac.createAnalyser();
  A.an.fftSize = 8192;
  A.an.smoothingTimeConstant = 0;
  A.an.minDecibels = -130;
  A.an.maxDecibels = 0;
  src.connect(A.an);
  const sink = A.ac.createGain(); // silent sink keeps the graph pulling audio in every browser
  sink.gain.value = 0;
  A.an.connect(sink).connect(A.ac.destination);
  A.fb = new Float32Array(A.an.frequencyBinCount);
  A.tb = new Float32Array(A.an.fftSize);
  A.binHz = A.ac.sampleRate / A.an.fftSize;
  A.ranges = binRanges(A.binHz, A.fb.length);
  A.on = true;
  A.onStatus('on', 'Listening');
  return true;
}

/** Frequency of the strongest FFT bin within semitone `m`, parabolically interpolated. */
function refineFreq(m, lo, hi) {
  let k = lo;
  for (let j = lo; j < hi; j++) if (A.fb[j] > A.fb[k]) k = j;
  const a = A.fb[k - 1], b = A.fb[k], c = A.fb[k + 1];
  const den = a - 2 * b + c;
  const off = a !== undefined && c !== undefined && den !== 0 ? (0.5 * (a - c)) / den : 0;
  return (k + Math.max(-0.5, Math.min(0.5, off))) * A.binHz || mtof(m);
}

/** Call once per animation frame. Detects strikes and emits classified events. */
export function analyzeFrame(now) {
  if (!A.on) return;
  const tb = A.tb, N = tb.length;
  A.an.getFloatTimeDomainData(tb);
  let s = 0;
  for (let i = N - 1024; i < N; i++) s += tb[i] * tb[i];
  const rms = Math.sqrt(s / 1024);
  A.rms = rms;
  A.an.getFloatFrequencyData(A.fb);
  const v = semitoneVector(A.fb, A.ranges);
  A.vec = v;
  A.hist.push({ t: now, v });
  if (A.hist.length > 30) A.hist.shift();

  while (A.ignore.length && A.ignore[0] < now - 300) A.ignore.shift();
  const selfRung = A.ignore.some((t) => now > t - 40 && now < t + 260); // our own speaker
  // onset: louder than the room AND a sharp jump over the recent envelope
  if (!A.pending && !selfRung && now > A.muteUntil && rms > threshold() && rms > A.slow * S.rise && now - A.lastOnset > 140) {
    let base = null;
    for (let i = A.hist.length - 1; i >= 0; i--) if (A.hist[i].t <= now - 70) { base = A.hist[i].v; break; }
    A.pending = { t: now, base: base || new Float32Array(NV), peak: Float32Array.from(v), rms };
    A.lastOnset = now;
  }
  A.slow = A.slow * 0.8 + rms * 0.2;

  if (A.pending) {
    const p = A.pending;
    for (let i = 0; i < NV; i++) if (v[i] > p.peak[i]) p.peak[i] = v[i];
    p.rms = Math.max(p.rms, rms);
    if (now - p.t >= 115) { // let the FFT window fill with the new strike
      A.pending = null;
      // what the strike added: ignores bells that are still ringing
      const diff = new Float32Array(NV);
      for (let i = 0; i < NV; i++) diff[i] = Math.max(0, p.peak[i] - p.base[i]);
      const res = classify(diff, { allowed: A.allowed(), templates: templates(), minMatch: S.minMatch });
      const [lo, hi] = A.ranges[res.midi - M_LO];
      emit({ t: p.t, diff, rms: p.rms, freq: refineFreq(res.midi, lo, hi), ...res });
    }
  }
}

/** Simulated strike (keyboard / tap) for testing without bells. */
export const fakeStrike = (n) => emit({ t: performance.now(), bells: [n], guess: n, conf: 1, mode: 'key' });

/* ---------------- Synth ---------------- */
export const bellFreq = (n) => (CAL.bells[n] && CAL.bells[n].freq) || mtof(bell(n).midi);

/** A struck bell: fundamental, octave, 12th and a few inharmonic partials. */
export function bellTone(f, when, gain = 0.22, dest = A.master) {
  const ac = A.ac;
  const g = ac.createGain();
  g.connect(dest);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 1.8);
  for (const [mul, amp] of [[1, 1], [2, 0.18], [3, 0.35], [4.2, 0.08], [5.4, 0.04]]) {
    const o = ac.createOscillator();
    const og = ac.createGain();
    o.frequency.value = f * mul;
    og.gain.value = amp;
    o.connect(og).connect(g);
    o.start(when);
    o.stop(when + 1.9);
  }
}

/** Ring a bell through the speakers without the mic hearing it as a strike. */
export function ringOut(n, gain = 0.18) {
  if (!A.ac) return;
  bellTone(bellFreq(n), A.ac.currentTime, gain);
  A.ignore.push(performance.now());
}

/** Stop everything scheduled on the master bus. */
export function hushMaster() {
  if (!A.master) return;
  const old = A.master;
  old.gain.setTargetAtTime(0, A.ac.currentTime, 0.05);
  A.master = A.ac.createGain();
  A.master.connect(A.ac.destination);
  setTimeout(() => old.disconnect(), 400);
}
