// Small DOM helpers shared by the screens.
import { bell, midiName, ftom } from '../bells.js';
import { A, dbfs, threshold } from '../audio.js';
import { S, saveSettings } from '../store.js';

export const $ = (s) => document.querySelector(s);
export const $$ = (s) => [...document.querySelectorAll(s)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Coloured numbered bell circle. */
export const bbHTML = (n, cls = '', ring = '') =>
  `<span class="bb ${cls}" style="background:${bell(n).color}${ring ? `;--pc:${ring}` : ''}">${n}</span>`;
export const chip = (p) => `<span class="chip" style="color:${p.color}"><i style="background:${p.color}"></i>${esc(p.name)}</span>`;

/** Match a canvas's backing store to its CSS size (height from data-h, else CSS). */
export function sizeCanvas(cv) {
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  const h = cv.dataset.h ? +cv.dataset.h : r.height;
  if (cv.dataset.h) cv.style.height = h + 'px';
  cv.width = Math.round(r.width * dpr);
  cv.height = Math.round(h * dpr);
  cv.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
}
export const sizeCanvases = () => $$('canvas').forEach(sizeCanvas);

/** Horizontal level meter with room-noise (grey) and threshold (yellow) markers. */
export function drawMeter(cv, now) {
  const ctx = cv.getContext('2d');
  const W = cv.clientWidth, H = cv.clientHeight;
  const pos = (db) => Math.max(0, Math.min(1, (db + 80) / 80)) * W;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff10';
  ctx.fillRect(0, 0, W, H);
  if (!A.on) {
    ctx.fillStyle = '#8d97b8';
    ctx.font = '13px system-ui';
    ctx.textBaseline = 'middle';
    ctx.fillText('Microphone off', 10, H / 2);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#34d399');
  g.addColorStop(0.75, '#facc15');
  g.addColorStop(1, '#f87171');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, pos(dbfs(A.rms)), H);
  ctx.fillStyle = '#9aa3c0';
  ctx.fillRect(pos(dbfs(S.noise)) - 1, 0, 2, H);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(pos(dbfs(threshold())) - 1.5, 0, 3, H);
  if (now - A.lastOnset < 150) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
  }
}

/** One-line description of a detected strike. */
export function describe(ev) {
  if (ev.mode === 'key') return `<b>${bell(ev.guess).label}</b> (keyboard)`;
  const hz = ev.freq ? ` · ${Math.round(ev.freq)} Hz ${midiName(Math.round(ftom(ev.freq)))}` : '';
  if (!ev.bells.length) {
    return ev.mode === 'cal' ? `unsure (closest ${bell(ev.guess).label}, ${Math.round(ev.conf * 100)}%)${hz}` : `not a bell in play${hz}`;
  }
  const names = ev.bells.map((n) => bell(n).label).join(' or ');
  return `<b>${names}</b>${ev.mode === 'cal' ? ` ${Math.round(ev.conf * 100)}%` : ''}${hz}`;
}

/** Sample room loudness for 2 s and set the noise floor (90th percentile). */
export function measureNoise(onDone) {
  const samples = [];
  const t0 = performance.now();
  const iv = setInterval(() => {
    samples.push(A.rms);
    if (performance.now() - t0 > 2000) {
      clearInterval(iv);
      samples.sort((a, b) => a - b);
      S.noise = Math.max(0.0003, samples[Math.floor(samples.length * 0.9)]);
      saveSettings();
      onDone(`Room noise ${Math.round(dbfs(S.noise))} dB · bells must be louder than ${Math.round(dbfs(threshold()))} dB`);
    }
  }, 30);
}
