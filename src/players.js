// Players and bell assignment. Pure.
import { BELL_NUMS } from './bells.js';

export const MAX_PLAYERS = 8;
export const PLAYER_COLORS = ['#ff4fd8', '#3df5ff', '#ffe14d', '#7cff6b', '#ff8a3d', '#a78bfa', '#f43f5e', '#e2e8f0'];
export const defaultName = (i) => `Player ${i + 1}`;

/** Split the 8 bells into `count` contiguous groups (sizes differ by at most one). */
export function splitBells(count) {
  const groups = Array.from({ length: count }, () => []);
  const base = Math.floor(BELL_NUMS.length / count);
  const extra = BELL_NUMS.length % count;
  let k = 0;
  for (let p = 0; p < count; p++) {
    const size = base + (p < extra ? 1 : 0);
    for (let j = 0; j < size; j++) groups[p].push(BELL_NUMS[k++]);
  }
  return groups;
}

/** Deal the bells round-robin, so melody passes between players more often. */
export function alternateBells(count) {
  const groups = Array.from({ length: count }, () => []);
  BELL_NUMS.forEach((n, i) => groups[i % count].push(n));
  return groups;
}

/** Build `count` players, keeping existing names, with bells dealt by `layout`. */
export function makePlayers(count, prev = [], layout = 'split') {
  count = Math.max(1, Math.min(MAX_PLAYERS, count | 0));
  const groups = layout === 'alternate' ? alternateBells(count) : splitBells(count);
  return groups.map((bells, i) => ({
    id: i + 1,
    name: (prev[i] && prev[i].name) || defaultName(i),
    color: PLAYER_COLORS[i],
    bells,
  }));
}

/** Give `bellNum` to player `id` (or to nobody when id is null). Returns new players. */
export function assignBell(players, bellNum, id) {
  return players.map((p) => {
    const bells = p.bells.filter((b) => b !== bellNum);
    if (p.id === id) bells.push(bellNum);
    return { ...p, bells: bells.sort((a, b) => a - b) };
  });
}

export const ownerOf = (players, bellNum) => players.find((p) => p.bells.includes(bellNum)) || null;

/** Every bell someone is holding, ascending. */
export const assignedBells = (players) => players.flatMap((p) => p.bells).sort((a, b) => a - b);

/** Human-readable problems with a player setup; empty when ready to play. */
export function validatePlayers(players) {
  const errs = [];
  if (!players.length) errs.push('Add at least one player.');
  if (players.length > MAX_PLAYERS) errs.push(`At most ${MAX_PLAYERS} players.`);
  for (const p of players) {
    if (!p.name.trim()) errs.push(`Player ${p.id} needs a name.`);
    if (!p.bells.length) errs.push(`${p.name.trim() || `Player ${p.id}`} has no bells.`);
  }
  const seen = new Set();
  for (const b of assignedBells(players)) {
    if (seen.has(b)) errs.push(`Bell ${b} is assigned twice.`);
    seen.add(b);
  }
  return errs;
}
