import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, strike, results, nextHumanNote, LEAD, PENALTY } from '../src/engine.js';
import { makePlayers } from '../src/players.js';

const song = { id: 't', title: 'T', bpm: 60, notes: [[1, 1], [5, 1], [2, 1], [6, 1]] }; // 1 s per beat
const at = (g, t) => ({ t: g.now, bells: [t] });

/** Run the clock forward in small steps; returns all events. */
function run(g, seconds, clock) {
  const ev = [];
  for (let i = 0; i < seconds * 50; i++) {
    clock.now += 20;
    g.now = clock.now;
    ev.push(...step(g, 0.02, clock.now));
  }
  return ev;
}

test('follow mode waits at the next note until it is rung', () => {
  const clock = { now: 0 };
  const g = createGame({ song, mode: 'follow', players: makePlayers(1) });
  run(g, LEAD + 2, clock);
  assert.equal(g.clock, LEAD); // holding at bell 1
  assert.ok(g.waiting);
  assert.equal(strike(g, at(g, 5), clock.now).kind, 'wrong');
  const r = strike(g, at(g, 1), clock.now);
  assert.equal(r.kind, 'hit');
  run(g, 0.5, clock);
  assert.ok(g.clock > LEAD);
  assert.equal(nextHumanNote(g).bell, 5);
});

test('bells nobody holds are played automatically', () => {
  const clock = { now: 0 };
  const players = [{ id: 1, name: 'A', color: '#f00', bells: [1, 2] }];
  const g = createGame({ song, mode: 'follow', players });
  run(g, LEAD + 0.1, clock);
  strike(g, at(g, 1), clock.now);
  const ev = run(g, 1.2, clock); // bell 5 is nobody's
  assert.ok(ev.some((e) => e.type === 'auto' && e.note.bell === 5));
  assert.equal(nextHumanNote(g).bell, 2);
});

test('co-op shares one score; versus scores each player separately', () => {
  for (const style of ['coop', 'pvp']) {
    const clock = { now: 0 };
    const players = makePlayers(2); // P1: 1-4, P2: 5-8
    const g = createGame({ song, mode: 'follow', style, players });
    for (const b of [1, 5, 2, 6]) {
      run(g, 1.2 + (b === 1 ? LEAD : 0), clock);
      assert.equal(strike(g, at(g, b), clock.now).kind, 'hit', `${style} bell ${b}`);
    }
    run(g, 2, clock);
    assert.ok(g.done);
    const R = results(g);
    assert.equal(g.stats[1].perfect + g.stats[1].good, 2);
    assert.equal(g.stats[2].perfect + g.stats[2].good, 2);
    assert.equal(R.team.score, g.stats[1].score + g.stats[2].score);
    assert.equal(R.team.acc, 1);
    if (style === 'pvp') assert.equal(R.players.length, 2);
  }
});

test('a wrong bell counts against the player who rang it', () => {
  const clock = { now: 0 };
  const g = createGame({ song, mode: 'follow', style: 'pvp', players: makePlayers(2) });
  run(g, LEAD + 0.1, clock);
  const r = strike(g, at(g, 7), clock.now); // P2's bell while P1 is up
  assert.equal(r.kind, 'wrong');
  assert.equal(g.stats[2].wrong, 1);
  assert.equal(g.stats[1].wrong, 0);
});

test('keep-the-beat grades timing and counts misses', () => {
  const clock = { now: 0 };
  const g = createGame({ song, mode: 'tempo', players: makePlayers(1) });
  run(g, LEAD, clock); // exactly on bell 1
  assert.equal(strike(g, at(g, 1), clock.now).grade, 'perfect');
  run(g, 1.25, clock); // 0.25 s late for bell 5
  assert.equal(strike(g, at(g, 5), clock.now).grade, 'good');
  run(g, 4, clock); // ignore bells 2 and 6
  assert.equal(g.team.miss, 2);
  assert.ok(g.done);
  assert.equal(results(g).team.stars, 1); // 2 of 4
});

test('versus results rank players and report ties', () => {
  const clock = { now: 0 };
  const g = createGame({ song, mode: 'follow', style: 'pvp', players: makePlayers(2) });
  run(g, LEAD + 0.1, clock);
  strike(g, at(g, 1), clock.now);
  run(g, 1.2, clock);
  strike(g, at(g, 5), clock.now);
  let R = results(g);
  assert.equal(R.winners.length, 2); // level so far
  run(g, 1.2, clock);
  strike(g, at(g, 2), clock.now);
  R = results(g);
  assert.equal(R.winners.length, 1);
  assert.equal(R.winners[0].id, 1);
});

test('missed notes and wrong bells cost points, never below zero', () => {
  const clock = { now: 0 };
  const g = createGame({ song, mode: 'tempo', style: 'pvp', players: makePlayers(2) });
  run(g, LEAD, clock);
  const r = strike(g, at(g, 1), clock.now); // P1 hits bell 1
  run(g, 1.5, clock); // P2 misses bell 5
  assert.equal(g.stats[2].miss, 1);
  assert.equal(g.stats[2].score, 0); // clamped at zero
  assert.equal(g.stats[1].score, r.points);
  run(g, 0.5, clock); // bell 2 is due: P1 rings P2's bell 7 instead
  assert.equal(strike(g, at(g, 7), clock.now).kind, 'wrong');
  assert.equal(g.stats[2].wrong, 1);
  assert.equal(g.stats[1].score, r.points); // the ringer pays, not P1
  assert.equal(g.team.score, Math.max(0, r.points - PENALTY.miss - PENALTY.wrong));
});

test('the song keeps going past a miss unless waiting is on', () => {
  const clock = { now: 0 };
  const g = createGame({ song, mode: 'tempo', players: makePlayers(1) });
  run(g, LEAD + 2, clock);
  assert.ok(g.clock > LEAD + 1.9);
  assert.ok(g.team.miss >= 1);
});
