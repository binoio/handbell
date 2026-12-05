import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSettings, sanitizePlayers, sanitizeCal, cleanName, DEFAULTS } from '../src/store.js';
import { PLAYER_COLORS } from '../src/players.js';
import { NV } from '../src/detect.js';

test('garbage settings fall back to defaults', () => {
  for (const raw of [null, 42, 'x', [], { sens: 'loud', tempo: NaN, mode: 'chaos', song: '<img>', music: 'yes' }]) {
    const s = sanitizeSettings(raw);
    assert.equal(s.sens, DEFAULTS.sens);
    assert.equal(s.tempo, DEFAULTS.tempo);
    assert.equal(s.mode, DEFAULTS.mode);
    assert.equal(s.song, DEFAULTS.song);
    assert.equal(s.music, DEFAULTS.music);
    assert.equal(s.players.length, 1);
  }
});

test('numbers are clamped to the slider ranges and unknown keys dropped', () => {
  const s = sanitizeSettings({ sens: 99, rise: 0, latency: -5, tempo: 1e9, evil: '<script>' });
  assert.deepEqual([s.sens, s.rise, s.latency, s.tempo], [12, 1.1, 0, 140]);
  assert.equal('evil' in s, false);
});

test('players: seats renumbered, palette colours forced, bells deduped and in range', () => {
  const ps = sanitizePlayers([
    { id: '"><img src=x>', name: 'Axl', color: 'red;background:url(//evil)', bells: [1, 2, 2, 9, '3', -1] },
    { id: 7, name: 'Slash', color: '#000', bells: [2, 3, 4] },
  ]);
  assert.deepEqual(ps.map((p) => p.id), [1, 2]);
  assert.deepEqual(ps.map((p) => p.color), PLAYER_COLORS.slice(0, 2));
  assert.deepEqual(ps[0].bells, [1, 2]);
  assert.deepEqual(ps[1].bells, [3, 4]); // bell 2 already held by player 1
  assert.equal(sanitizePlayers(new Array(20).fill({ name: 'x', bells: [] })).length, 8);
  assert.equal(sanitizePlayers('nope').length, 1);
});

test('names: control and bidi characters stripped, length capped, spaces kept while typing', () => {
  assert.equal(cleanName('Ax\u0000l‮ '), 'Axl ');
  assert.equal(cleanName('x'.repeat(40)).length, 16);
  assert.equal(cleanName({ toString: () => 'x' }), '');
});

test('bell samples: malformed entries are dropped', () => {
  const tpl = new Array(NV).fill(0.1);
  const cal = sanitizeCal({ bells: { 1: { tpl, freq: 523, midi: 72 }, 2: { tpl: [1, 2], freq: 587 }, 3: { tpl, freq: 'x' }, 9: { tpl, freq: 600 } } });
  assert.deepEqual(Object.keys(cal.bells), ['1']);
  assert.deepEqual(sanitizeCal(null), { bells: {} });
});
