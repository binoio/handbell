// Mic test: level meter, live spectrum, last detected bell and detection settings.
import { BELLS } from '../bells.js';
import { M_LO, NV } from '../detect.js';
import { A, startMic, onStrike, dbfs } from '../audio.js';
import { S, CAL, DEFAULTS, saveSettings } from '../store.js';
import { ownerOf } from '../players.js';
import { $, bbHTML, chip, describe, drawMeter, measureNoise } from './common.js';

const log = [];

function drawSpec() {
  const cv = $('#spec'), ctx = cv.getContext('2d');
  const W = cv.clientWidth, H = cv.clientHeight, bw = W / NV, base = H - 18;
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < NV; i++) {
    const m = M_LO + i;
    const sampled = BELLS.find((b) => CAL.bells[b.n]?.midi === m);
    if (sampled) {
      ctx.fillStyle = sampled.color + '33';
      ctx.fillRect(i * bw, 0, bw, base);
    }
    if (m % 12 === 0) {
      ctx.fillStyle = '#8d97b8';
      ctx.font = '10px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('C' + (m / 12 - 1), i * bw + bw / 2, H - 6);
    }
  }
  if (!A.vec) return;
  for (let i = 0; i < NV; i++) {
    const h = Math.max(0, Math.min(1, (dbfs(A.vec[i]) + 100) / 80)) * base;
    const b = BELLS.find((x) => x.pc === (M_LO + i) % 12);
    ctx.fillStyle = b ? b.color : '#5b6380';
    ctx.fillRect(i * bw + 1, base - h, Math.max(1, bw - 2), h);
  }
}

function onMicStrike(ev) {
  const who = ev.bells.length === 1 && S.players.length > 1 ? ownerOf(S.players, ev.bells[0]) : null;
  $('#bigHeard').innerHTML = (ev.bells.length ? ev.bells.map((k) => bbHTML(k)).join('') : '<span class="bb" style="background:#3a4260;color:#aab">?</span>') +
    `<div><div style="font-size:20px">${describe(ev)}</div><div class="note">${who ? chip(who) + ' · ' : ''}${
      ev.mode === 'pc' ? 'Note-name detection (not every bell is sampled)' : ev.mode === 'cal' ? 'Matched against your samples' : ''}</div></div>`;
  log.unshift(`${new Date().toLocaleTimeString()} — ${describe(ev)} · level ${Math.round(dbfs(ev.rms || 0))} dB`);
  log.length = Math.min(log.length, 12);
  $('#micLog').innerHTML = log.map((l) => `<div>${l}</div>`).join('');
}

function bindSlider(id, key, fmt) {
  const el = $('#' + id), out = $('#' + id + 'Out');
  const show = () => (out.textContent = fmt(S[key]));
  el.value = S[key];
  show();
  el.oninput = () => {
    S[key] = +el.value;
    saveSettings();
    show();
  };
  return () => {
    el.value = S[key];
    show();
  };
}

export function micFrame(now) {
  drawMeter($('#meter'), now);
  drawSpec();
}

export function initMic({ isActive }) {
  onStrike((ev) => isActive() && onMicStrike(ev));
  $('#micBtn').onclick = startMic;
  $('#noiseBtn').onclick = async () => {
    if (!(await startMic())) return;
    const btn = $('#noiseBtn');
    btn.disabled = true;
    $('#noiseNote').textContent = 'Stay quiet for 2 seconds…';
    measureNoise((msg) => {
      $('#noiseNote').textContent = msg;
      btn.disabled = false;
    });
  };
  const sync = [
    bindSlider('sens', 'sens', (v) => `${v}×`),
    bindSlider('rise', 'rise', (v) => `${v.toFixed(1)}×`),
    bindSlider('match', 'minMatch', (v) => `${Math.round(v * 100)}%`),
    bindSlider('lat', 'latency', (v) => `${v} ms`),
  ];
  $('#resetSet').onclick = () => {
    for (const k of ['sens', 'rise', 'minMatch', 'latency']) S[k] = DEFAULTS[k];
    saveSettings();
    sync.forEach((f) => f());
  };
}
