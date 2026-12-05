import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NV, M_LO, peakMidi, featurize, classify, averageTemplate, dot, binRanges } from '../src/detect.js';

/** Semitone spectrum of a bell at `midi`: fundamental, octave and 12th, plus a little noise. */
function bellSpectrum(midi, { gain = 1, noise = 0.002 } = {}) {
  const v = new Float32Array(NV).map(() => Math.random() * noise);
  for (const [k, a] of [[0, 1], [12, 0.2], [19, 0.4]]) if (midi + k - M_LO < NV) v[midi + k - M_LO] += a * gain;
  return v;
}

test('peakMidi finds the fundamental, not the louder-looking partials', () => {
  for (const m of [60, 72, 79, 84, 96]) assert.equal(peakMidi(bellSpectrum(m)), m);
});

test('note-name mode maps pitch to bells and respects the bells in play', () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8];
  assert.deepEqual(classify(bellSpectrum(76), { allowed: all }).bells, [3]); // E
  assert.deepEqual(classify(bellSpectrum(72), { allowed: all }).bells, [1, 8]); // C is ambiguous
  assert.deepEqual(classify(bellSpectrum(72), { allowed: [8] }).bells, [8]);
  assert.deepEqual(classify(bellSpectrum(76), { allowed: [1, 2] }).bells, []); // E isn't held
  assert.deepEqual(classify(bellSpectrum(73), { allowed: all }).bells, []); // C♯ isn't a bell
  assert.equal(classify(new Float32Array(NV), { allowed: all }).mode, 'none');
});

test('sampled mode tells low C from high C', () => {
  const templates = {};
  const midis = { 1: 72, 2: 74, 3: 76, 4: 77, 5: 79, 6: 81, 7: 83, 8: 84 };
  for (const [n, m] of Object.entries(midis)) templates[n] = averageTemplate([1, 2, 3].map(() => featurize(bellSpectrum(m))));
  const allowed = Object.keys(midis).map(Number);
  for (const [n, m] of Object.entries(midis)) {
    const r = classify(bellSpectrum(m, { gain: 0.5 }), { allowed, templates, minMatch: 0.55 });
    assert.equal(r.mode, 'cal');
    assert.deepEqual(r.bells, [Number(n)], `bell ${n}`);
  }
  // a sound unlike any bell is rejected
  const r = classify(bellSpectrum(61), { allowed, templates, minMatch: 0.55 });
  assert.deepEqual(r.bells, []);
});

test('fingerprints are unit length and similar bells score high', () => {
  const a = featurize(bellSpectrum(76)), b = featurize(bellSpectrum(76)), c = featurize(bellSpectrum(79));
  assert.ok(Math.abs(dot(a, a) - 1) < 1e-5);
  assert.ok(dot(a, b) > 0.95);
  assert.ok(dot(a, c) < 0.3);
});

test('binRanges covers each semitone with at least one FFT bin', () => {
  const r = binRanges(48000 / 8192, 4096);
  assert.equal(r.length, NV);
  for (const [lo, hi] of r) assert.ok(hi > lo);
});
