// Persistent settings and bell samples (localStorage, with an in-memory fallback).
import { makePlayers, PLAYER_COLORS, MAX_PLAYERS } from './players.js';
import { BELL_NUMS } from './bells.js';
import { SONGS } from './songs.js';
import { NV } from './detect.js';

const mem = new Map();
const ls = typeof localStorage !== 'undefined' ? localStorage : {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
};
const load = (k, fallback) => {
  try {
    return JSON.parse(ls.getItem(k)) ?? fallback;
  } catch {
    return fallback;
  }
};

export const DEFAULTS = {
  // detection
  sens: 4, rise: 1.5, minMatch: 0.55, latency: 80, noise: 0.003,
  // play
  tempo: 100, mode: 'tempo', style: 'coop', song: 'jingle', others: 'computer',
  // setup
  setupDone: false, players: makePlayers(1), layout: 'split',
  // splash
  music: true,
};

/* ---------------- validation ----------------
 * Everything read from storage or set by the UI passes through here before it
 * is used or saved, so a hand-edited or corrupted localStorage (or another app
 * on the same origin) can't put unexpected values into the page. */
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
export const NAME_MAX = 16;
// Printable text only: no control or bidi-override characters.
export const cleanName = (v) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, NAME_MAX) : '');

export function sanitizePlayers(v) {
  if (!Array.isArray(v) || !v.length) return makePlayers(1);
  const taken = new Set();
  return v.slice(0, MAX_PLAYERS).map((p, i) => {
    const bells = [];
    for (const b of Array.isArray(p?.bells) ? p.bells : []) {
      if (BELL_NUMS.includes(b) && !taken.has(b)) {
        taken.add(b);
        bells.push(b);
      }
    }
    // ids and colours always follow the seat, as makePlayers deals them
    return { id: i + 1, name: cleanName(p?.name), color: PLAYER_COLORS[i], bells: bells.sort((a, b) => a - b) };
  });
}

export function sanitizeSettings(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const D = DEFAULTS;
  return {
    sens: num(r.sens, 1.5, 12, D.sens),
    rise: num(r.rise, 1.1, 3, D.rise),
    minMatch: num(r.minMatch, 0.3, 0.95, D.minMatch),
    latency: num(r.latency, 0, 400, D.latency),
    noise: num(r.noise, 0.0001, 0.5, D.noise),
    tempo: num(r.tempo, 40, 140, D.tempo),
    mode: oneOf(r.mode, ['tempo', 'follow'], D.mode),
    style: oneOf(r.style, ['coop', 'pvp'], D.style),
    song: oneOf(r.song, SONGS.map((x) => x.id), D.song),
    others: oneOf(r.others, ['computer', 'people'], D.others),
    setupDone: bool(r.setupDone, D.setupDone),
    players: sanitizePlayers(r.players),
    layout: oneOf(r.layout, ['split', 'alternate'], D.layout),
    music: bool(r.music, D.music),
    v: num(r.v, 0, 1e6, 0) | 0,
  };
}

/** Keep only well-formed bell samples: {n: {tpl: NV finite numbers, freq, midi}}. */
export function sanitizeCal(raw) {
  const bells = {};
  const src = raw && typeof raw.bells === 'object' && raw.bells ? raw.bells : {};
  for (const n of BELL_NUMS) {
    const e = src[n];
    if (!e || !Array.isArray(e.tpl) || e.tpl.length !== NV || !e.tpl.every((x) => typeof x === 'number' && Number.isFinite(x))) continue;
    const freq = num(e.freq, 20, 20000, null);
    if (freq === null) continue;
    bells[n] = { tpl: e.tpl, freq, midi: num(e.midi, 0, 127, 0) | 0 };
  }
  return { bells };
}

const stored = load('hh.settings', {});
// v1 stored a single player's bells as `mine`
if (stored && Array.isArray(stored.mine)) stored.players = [{ name: 'Player 1', bells: stored.mine }];
export const S = sanitizeSettings(stored);
// v3: the song keeps going by default (waiting became an opt-in practice mode)
if (S.v < 3) {
  S.mode = 'tempo';
  S.v = 3;
}
/** Validate S in place (the UI writes straight into it), then persist. */
export const saveSettings = () => {
  Object.assign(S, sanitizeSettings(S));
  ls.setItem('hh.settings', JSON.stringify(S));
};

/** CAL.bells[n] = {tpl:number[], freq, midi} — the baseline sample of each bell. */
export const CAL = sanitizeCal(load('hh.cal', null));
export const saveCal = () => {
  CAL.bells = sanitizeCal(CAL).bells;
  ls.setItem('hh.cal', JSON.stringify(CAL));
};
export const clearCal = () => {
  CAL.bells = {};
  saveCal();
};
export const hasSample = (n) => !!(CAL.bells[n] && CAL.bells[n].tpl);
export const templates = () =>
  Object.fromEntries(Object.entries(CAL.bells).filter(([, v]) => v && v.tpl).map(([k, v]) => [k, v.tpl]));
