// Game rules: timing, hits, misses, co-op and PvP scoring. Pure — the UI feeds it
// time and strikes, and draws whatever state it holds.
import { songNotes } from './songs.js';
import { ownerOf } from './players.js';

export const LEAD = 3; // seconds before the first note
export const WIN = 0.32; // ± hit window, Keep-the-beat mode
export const PERFECT = 0.12; // ± perfect window
export const EARLY = 0.8; // how early you may ring in Follow mode
const POINTS = { perfect: 300, good: 150 };
/** Points lost for a missed note or a wrong bell (scores never go below zero). */
export const PENALTY = { miss: 100, wrong: 50 };

const blankStats = () => ({ score: 0, streak: 0, maxStreak: 0, perfect: 0, good: 0, miss: 0, wrong: 0, total: 0 });
const multiplier = (streak) => 1 + Math.min(3, Math.floor(streak / 8));

/**
 * @param o.song, o.tempo (%), o.mode 'follow'|'tempo', o.style 'coop'|'pvp', o.players
 */
export function createGame({ song, tempo = 100, mode = 'follow', style = 'coop', players }) {
  const notes = songNotes(song, tempo, LEAD).map((n, i) => {
    const owner = ownerOf(players, n.bell);
    return { ...n, i, owner: owner ? owner.id : null, auto: !owner, state: 0, grade: null, hitAt: 0 };
  });
  const stats = Object.fromEntries(players.map((p) => [p.id, blankStats()]));
  for (const n of notes) if (n.owner) stats[n.owner].total++;
  return {
    song, tempo, mode, style, players, notes, stats,
    team: blankStats(),
    clock: 0, next: 0, waiting: false, waitStart: 0, done: false, endAt: 0,
  };
}

export const playerNotesTotal = (g) => g.notes.filter((n) => !n.auto).length;
/** Next note a person must ring (not yet resolved). */
export const nextHumanNote = (g) => g.notes.find((n) => !n.state && !n.auto) || null;

function bumpStreak(s, ok) {
  if (ok) {
    s.streak++;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
  } else s.streak = 0;
}

function hit(g, n, grade, now) {
  n.state = 1;
  n.grade = grade;
  n.hitAt = now;
  const ps = g.stats[n.owner];
  bumpStreak(ps, true);
  bumpStreak(g.team, true);
  const streak = g.style === 'coop' ? g.team.streak : ps.streak;
  const pts = POINTS[grade] * multiplier(streak);
  ps.score += pts;
  ps[grade]++;
  g.team.score += pts;
  g.team[grade]++;
  return { kind: 'hit', grade, note: n, player: n.owner, points: pts };
}

function penalize(g, kind, playerId) {
  const lose = (s) => {
    s[kind]++;
    s.score = Math.max(0, s.score - PENALTY[kind]);
    bumpStreak(s, false);
  };
  if (playerId && g.stats[playerId]) lose(g.stats[playerId]);
  lose(g.team);
}

/**
 * Advance by dt seconds. Returns events: {type:'auto', note} for bells nobody holds
 * (the UI may sound them), {type:'miss', note} for missed notes, {type:'end'}.
 */
export function step(g, dt, now) {
  const events = [];
  if (g.done) return events;
  let target = g.clock + dt;
  let wait = false;
  for (let i = g.next; i < g.notes.length; i++) {
    const n = g.notes[i];
    if (n.t > target) break;
    if (n.state) continue;
    if (n.auto) {
      n.state = 2;
      n.hitAt = now;
      events.push({ type: 'auto', note: n });
      continue;
    }
    if (g.mode === 'follow') {
      target = n.t; // the music holds here until someone rings it
      wait = true;
      break;
    }
  }
  if (wait && !g.waiting) g.waitStart = now;
  g.waiting = wait;
  g.clock = target;
  if (g.mode === 'tempo') {
    for (let i = g.next; i < g.notes.length; i++) {
      const n = g.notes[i];
      if (n.t > g.clock - WIN) break;
      if (!n.state) {
        n.state = -1;
        penalize(g, 'miss', n.owner);
        events.push({ type: 'miss', note: n });
      }
    }
  }
  while (g.next < g.notes.length && g.notes[g.next].state) g.next++;
  if (g.next >= g.notes.length) {
    if (!g.endAt) g.endAt = now + 1200;
    else if (now >= g.endAt) {
      g.done = true;
      events.push({ type: 'end' });
    }
  }
  return events;
}

/**
 * Apply a detected strike. ev = {t (ms, same clock as now), bells:[...]}.
 * Returns {kind:'hit'|'wrong'|'ignored', ...}.
 */
export function strike(g, ev, now, latencyMs = 0) {
  if (g.done || !ev.bells.length) return { kind: 'ignored' };
  const ringer = ownerOf(g.players, ev.bells[0]);
  if (g.mode === 'follow') {
    const n = nextHumanNote(g);
    if (!n || n.t - g.clock > EARLY) return { kind: 'ignored' };
    if (ev.bells.includes(n.bell)) {
      const quick = !g.waiting || now - g.waitStart < 350;
      g.waiting = false;
      return hit(g, n, quick ? 'perfect' : 'good', now);
    }
    penalize(g, 'wrong', ringer && ringer.id);
    return { kind: 'wrong', bell: ev.bells[0], player: ringer && ringer.id };
  }
  const st = g.clock - (now - ev.t) / 1000 - latencyMs / 1000;
  let best = null;
  for (let i = g.next; i < g.notes.length; i++) {
    const n = g.notes[i];
    if (n.t > st + WIN) break;
    if (n.state || n.auto || !ev.bells.includes(n.bell)) continue;
    if (Math.abs(n.t - st) <= WIN && (!best || Math.abs(n.t - st) < Math.abs(best.t - st))) best = n;
  }
  if (best) return hit(g, best, Math.abs(best.t - st) <= PERFECT ? 'perfect' : 'good', now);
  if (g.notes.some((n) => !n.state && !n.auto && Math.abs(n.t - st) < 1)) {
    penalize(g, 'wrong', ringer && ringer.id);
    return { kind: 'wrong', bell: ev.bells[0], player: ringer && ringer.id };
  }
  return { kind: 'ignored' };
}

export const starsFor = (acc) => (acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : acc >= 0.5 ? 1 : 0);

/** Final standings. PvP ranks players by score; co-op reports the team. */
export function results(g) {
  const players = g.players.map((p) => {
    const s = g.stats[p.id];
    const acc = s.total ? (s.perfect + s.good) / s.total : 0;
    return { ...p, ...s, acc, stars: starsFor(acc) };
  });
  const total = playerNotesTotal(g);
  const teamAcc = total ? (g.team.perfect + g.team.good) / total : 0;
  const ranked = [...players].sort((a, b) => b.score - a.score || b.acc - a.acc);
  const top = ranked[0];
  const winners = g.style === 'pvp' && top ? ranked.filter((p) => p.score === top.score && p.acc === top.acc) : [];
  return {
    style: g.style,
    team: { ...g.team, total, acc: teamAcc, stars: starsFor(teamAcc) },
    players: g.style === 'pvp' ? ranked : players,
    winners,
  };
}
