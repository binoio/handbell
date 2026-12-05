import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBells, alternateBells, makePlayers, assignBell, ownerOf, assignedBells, validatePlayers, MAX_PLAYERS } from '../src/players.js';

test('splitting deals all 8 bells exactly once for 1–8 players', () => {
  for (let k = 1; k <= MAX_PLAYERS; k++) {
    for (const groups of [splitBells(k), alternateBells(k)]) {
      assert.equal(groups.length, k);
      assert.deepEqual(groups.flat().sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
      const sizes = groups.map((g) => g.length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
    }
  }
  assert.deepEqual(splitBells(4), [[1, 2], [3, 4], [5, 6], [7, 8]]);
  assert.deepEqual(alternateBells(2), [[1, 3, 5, 7], [2, 4, 6, 8]]);
});

test('makePlayers keeps existing names and clamps the count', () => {
  const two = makePlayers(2);
  two[0].name = 'Axl';
  const three = makePlayers(3, two);
  assert.equal(three[0].name, 'Axl');
  assert.equal(three[2].name, 'Player 3');
  assert.equal(makePlayers(20).length, MAX_PLAYERS);
  assert.equal(makePlayers(0).length, 1);
});

test('assignBell moves a bell between players or to nobody', () => {
  let ps = makePlayers(2); // [1-4], [5-8]
  ps = assignBell(ps, 5, 1);
  assert.equal(ownerOf(ps, 5).id, 1);
  assert.ok(!ps[1].bells.includes(5));
  ps = assignBell(ps, 5, null);
  assert.equal(ownerOf(ps, 5), null);
  assert.deepEqual(assignedBells(ps), [1, 2, 3, 4, 6, 7, 8]);
});

test('validation flags players without bells or names', () => {
  let ps = makePlayers(2);
  assert.deepEqual(validatePlayers(ps), []);
  for (const b of [5, 6, 7, 8]) ps = assignBell(ps, b, 1);
  assert.match(validatePlayers(ps).join(), /Player 2 has no bells/);
  ps[0].name = '  ';
  assert.match(validatePlayers(ps).join(), /needs a name/);
});
