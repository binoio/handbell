// Persistent settings and bell samples (localStorage, with an in-memory fallback).
import { makePlayers, PLAYER_COLORS } from './players.js';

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

export const S = Object.assign({}, DEFAULTS, load('hh.settings', {}));
// v1 stored a single player's bells as `mine`
if (Array.isArray(S.mine)) {
  S.players = [{ id: 1, name: 'Player 1', color: PLAYER_COLORS[0], bells: S.mine }];
  delete S.mine;
}
// v3: the song keeps going by default (waiting became an opt-in practice mode)
if ((S.v || 0) < 3) {
  S.mode = 'tempo';
  S.v = 3;
}
export const saveSettings = () => ls.setItem('hh.settings', JSON.stringify(S));

/** CAL.bells[n] = {tpl:number[], freq, midi} — the baseline sample of each bell. */
export const CAL = load('hh.cal', null) || { bells: {} };
export const saveCal = () => ls.setItem('hh.cal', JSON.stringify(CAL));
export const clearCal = () => {
  CAL.bells = {};
  saveCal();
};
export const hasSample = (n) => !!(CAL.bells[n] && CAL.bells[n].tpl);
export const templates = () =>
  Object.fromEntries(Object.entries(CAL.bells).filter(([, v]) => v && v.tpl).map(([k, v]) => [k, v.tpl]));
