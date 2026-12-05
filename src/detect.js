// Bell identification from spectra. Pure (no Web Audio), so it is unit-tested in Node.
import { PC2BELLS } from './bells.js';
import { mtof } from './bells.js';

export const M_LO = 45; // A2
export const M_HI = 110; // D8
export const NV = M_HI - M_LO + 1; // one bin per semitone

/** For each semitone, the FFT bin range [lo, hi) that falls within ±½ semitone. */
export function binRanges(binHz, nBins) {
  const out = [];
  for (let i = 0; i < NV; i++) {
    const m = M_LO + i;
    const lo = Math.floor(mtof(m - 0.5) / binHz);
    const hi = Math.min(Math.max(Math.ceil(mtof(m + 0.5) / binHz), lo + 1), nBins - 1);
    out.push([lo, hi]);
  }
  return out;
}

/** dB spectrum → linear peak amplitude per semitone. */
export function semitoneVector(db, ranges) {
  const v = new Float32Array(NV);
  for (let i = 0; i < NV; i++) {
    const [lo, hi] = ranges[i];
    let mx = 0;
    for (let k = lo; k < hi; k++) {
      const a = 10 ** (db[k] / 20);
      if (a > mx) mx = a;
    }
    v[i] = mx;
  }
  return v;
}

export const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

/** Unit-length fingerprint keeping only clear peaks (drops strike noise and leakage). */
export function featurize(d) {
  let mx = 0;
  for (const x of d) if (x > mx) mx = x;
  const f = new Float32Array(NV);
  const floor = mx * 0.06;
  let n = 0;
  for (let i = 0; i < NV; i++) {
    f[i] = d[i] > floor ? (d[i] - floor) ** 0.75 : 0;
    n += f[i] * f[i];
  }
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < NV; i++) f[i] /= n;
  return f;
}

/** Strongest note, crediting its octave and 12th (typical bell partials). Returns MIDI. */
export function peakMidi(d) {
  let best = -1;
  let bi = 0;
  for (let i = 0; i < NV; i++) {
    const s = d[i] + 0.5 * (d[i + 12] || 0) + 0.35 * (d[i + 19] || 0);
    if (s > best) {
      best = s;
      bi = i;
    }
  }
  return M_LO + bi;
}

/** Average several fingerprints into one unit-length template. */
export function averageTemplate(samples) {
  const mean = new Float32Array(NV);
  for (const s of samples) for (let k = 0; k < NV; k++) mean[k] += s[k];
  return featurize(mean);
}

/**
 * Identify a strike.
 * @param diff     spectrum gained since just before the strike (semitone vector)
 * @param opts.allowed   bell numbers that are in play
 * @param opts.templates {bell: fingerprint}; used when every allowed bell has one
 * @param opts.minMatch  similarity needed for a calibrated match
 */
export function classify(diff, { allowed, templates = {}, minMatch = 0.55 }) {
  let energy = 0;
  for (const x of diff) energy += x;
  const midi = peakMidi(diff);
  if (energy < 1e-4 || !allowed.length) return { mode: 'none', bells: [], guess: 0, conf: 0, midi };
  if (allowed.every((n) => templates[n])) {
    const f = featurize(diff);
    let guess = 0;
    let conf = -1;
    for (const n of allowed) {
      const c = dot(f, templates[n]);
      if (c > conf) {
        conf = c;
        guess = n;
      }
    }
    return { mode: 'cal', bells: conf >= minMatch ? [guess] : [], guess, conf, midi };
  }
  const bells = (PC2BELLS[((midi % 12) + 12) % 12] || []).filter((n) => allowed.includes(n));
  return { mode: 'pc', bells, guess: bells[0] || 0, conf: bells.length ? 1 : 0, midi };
}
