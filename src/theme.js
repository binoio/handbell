// Splash-screen theme music. Plays assets/theme.mp3 when present; until then a
// synthesized placeholder loop. Browsers block audio before the first click or
// key press, so start() retries on the next user gesture.
import { bellTone, getCtx, A } from './audio.js';
import { mtof } from './bells.js';

const MP3 = 'assets/theme.mp3';
const BPM = 132;
const STEPS = 32; // eighth notes per loop (4 bars)
// bell melody (bell numbers by step; 0 = rest), bass roots (MIDI) per bar
const MELODY = [8, 0, 5, 0, 6, 0, 5, 0, 3, 0, 4, 0, 5, 0, 0, 0, 8, 0, 7, 0, 6, 0, 5, 0, 6, 5, 3, 0, 1, 0, 0, 0];
const BELL_MIDI = [0, 72, 74, 76, 77, 79, 81, 83, 84];
const BASS = [36, 36, 32, 34];

export const theme = {
  playing: false, wanted: false, el: null, useSynth: null, timer: null, bus: null, step: 0, nextAt: 0,
  onChange: () => {},
};

async function hasMp3() {
  if (theme.useSynth !== null) return !theme.useSynth;
  try {
    const r = await fetch(MP3, { method: 'HEAD', cache: 'no-store' });
    theme.useSynth = !(r.ok && (r.headers.get('content-type') || '').includes('audio'));
  } catch {
    theme.useSynth = true;
  }
  return !theme.useSynth;
}

function noise(ac, dur) {
  const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource();
  s.buffer = b;
  return s;
}
function hit(ac, t, { dur, gain, filter, freq }) {
  const s = noise(ac, dur);
  const f = ac.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(theme.bus);
  s.start(t);
}
function kick(ac, t) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
  g.gain.setValueAtTime(0.9, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  o.connect(g).connect(theme.bus);
  o.start(t);
  o.stop(t + 0.3);
}
function bass(ac, t, midi, dur) {
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 900;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  f.connect(g).connect(theme.bus);
  for (const m of [midi, midi + 7, midi + 12]) { // power chord
    const o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = mtof(m);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}
function scheduleStep(ac, i, t) {
  const e = 60 / BPM / 2;
  if (i % 8 === 0 || i % 8 === 5) kick(ac, t);
  if (i % 8 === 4) hit(ac, t, { dur: 0.18, gain: 0.5, filter: 'bandpass', freq: 1800 });
  hit(ac, t, { dur: 0.04, gain: 0.12, filter: 'highpass', freq: 7000 });
  bass(ac, t, BASS[Math.floor(i / 8)], e * 0.9);
  if (MELODY[i]) bellTone(mtof(BELL_MIDI[MELODY[i]]), t, 0.2, theme.bus);
}

async function startSynth() {
  const ac = getCtx();
  ac.resume().catch(() => {}); // stays suspended (never resolves) without a user gesture
  await new Promise((r) => setTimeout(r, 80));
  if (ac.state !== 'running') throw new Error('blocked');
  theme.bus = ac.createGain();
  theme.bus.gain.value = 0.55;
  theme.bus.connect(ac.destination);
  theme.step = 0;
  theme.nextAt = ac.currentTime + 0.1;
  const e = 60 / BPM / 2;
  theme.timer = setInterval(() => {
    while (theme.nextAt < ac.currentTime + 0.25) {
      scheduleStep(ac, theme.step, theme.nextAt);
      theme.step = (theme.step + 1) % STEPS;
      theme.nextAt += e;
    }
  }, 50);
}

let gestureHook = null;
function retryOnGesture() {
  if (gestureHook) return;
  gestureHook = () => {
    removeEventListener('pointerdown', gestureHook, true);
    removeEventListener('keydown', gestureHook, true);
    gestureHook = null;
    if (theme.wanted && !theme.playing) startTheme();
  };
  addEventListener('pointerdown', gestureHook, true);
  addEventListener('keydown', gestureHook, true);
}

export async function startTheme() {
  theme.wanted = true;
  if (theme.playing) return;
  try {
    if (await hasMp3()) {
      theme.el = theme.el || Object.assign(new Audio(MP3), { loop: true, volume: 0.7 });
      await theme.el.play();
    } else {
      await startSynth();
    }
    theme.playing = true;
    if (!theme.wanted) return stopTheme(); // left the splash while it was starting
  } catch {
    retryOnGesture(); // autoplay blocked until the visitor interacts
  }
  theme.onChange();
}

export function stopTheme() {
  theme.wanted = false;
  if (theme.el) theme.el.pause();
  if (theme.timer) clearInterval(theme.timer);
  theme.timer = null;
  if (theme.bus && A.ac) {
    const bus = theme.bus;
    bus.gain.setTargetAtTime(0, A.ac.currentTime, 0.08);
    setTimeout(() => bus.disconnect(), 500);
    theme.bus = null;
  }
  theme.playing = false;
  theme.onChange();
}
