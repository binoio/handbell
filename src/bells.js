// Bell set definitions and pitch helpers. Pure: safe to import from Node tests.
export const BELLS = [
  { n: 1, note: 'C', pc: 0, midi: 72, color: '#ef4444' },
  { n: 2, note: 'D', pc: 2, midi: 74, color: '#fb923c' },
  { n: 3, note: 'E', pc: 4, midi: 76, color: '#facc15' },
  { n: 4, note: 'F', pc: 5, midi: 77, color: '#4ade80' },
  { n: 5, note: 'G', pc: 7, midi: 79, color: '#22d3ee' },
  { n: 6, note: 'A', pc: 9, midi: 81, color: '#60a5fa' },
  { n: 7, note: 'B', pc: 11, midi: 83, color: '#e040c8' },
  { n: 8, note: 'C', pc: 0, midi: 84, color: '#f8fafc' },
].map((b) => ({ ...b, label: `${b.note}/${b.n}` }));

export const BELL_NUMS = BELLS.map((b) => b.n);
export const bell = (n) => BELLS[n - 1];

/** Pitch class → bell numbers (C belongs to both 1 and 8). */
export const PC2BELLS = { 0: [1, 8], 2: [2], 4: [3], 5: [4], 7: [5], 9: [6], 11: [7] };

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const ftom = (f) => 69 + 12 * Math.log2(f / 440);
export const midiName = (m) => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
