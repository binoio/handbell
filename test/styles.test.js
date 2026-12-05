import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BELLS } from '../src/bells.js';
import { PLAYER_COLORS } from '../src/players.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = read('src/styles.css');

test('CSS colour classes match the bell and player colours in JS', () => {
  for (const b of BELLS) assert.ok(css.includes(`.bell-${b.n}{--bc:${b.color}}`), `bell-${b.n}`);
  PLAYER_COLORS.forEach((c, i) => assert.ok(css.includes(`.pl-${i + 1}{--pc:${c}}`), `pl-${i + 1}`));
});

test('no inline style attributes (the CSP has no unsafe-inline)', () => {
  const files = ['index.html', ...readdirSync(new URL('../src', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`),
    ...readdirSync(new URL('../src/ui', import.meta.url)).map((f) => `src/ui/${f}`)];
  for (const f of files) assert.doesNotMatch(read(f), /\sstyle=/, f);
  assert.doesNotMatch(read('nginx.conf'), /unsafe-inline/);
});
