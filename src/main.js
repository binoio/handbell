// App shell: splash screen, navigation and the per-frame loop.
import { A, analyzeFrame, fakeStrike } from './audio.js';
import { S, saveSettings } from './store.js';
import { theme, startTheme, stopTheme, themeLevels } from './theme.js';
import { $, $$, sizeCanvases } from './ui/common.js';
import { initSetup, renderSetup, setupFrame, stopSampling } from './ui/setup.js';
import { initPlay, renderLobby, playFrame, stopGame, gameRunning } from './ui/play.js';
import { initMic, micFrame } from './ui/mic.js';

let screen = 'splash';
const isActive = (name) => () => screen === name;

/* ---------------- splash ---------------- */
const SPEAKER = '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>';
const ICON_SOUND = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">${SPEAKER}<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const ICON_MUTED = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">${SPEAKER}<path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
function renderSplash() {
  const b = $('#musicBtn');
  b.innerHTML = S.music ? ICON_SOUND : ICON_MUTED;
  b.setAttribute('aria-pressed', String(!S.music));
  b.setAttribute('aria-label', S.music ? 'Mute music' : 'Unmute music');
  b.title = S.music ? 'Mute music' : 'Unmute music';
  $('#soundHint').hidden = !(S.music && theme.wanted && !theme.playing);
}
theme.onChange = renderSplash;
function splashFrame() {
  const { beat, level } = themeLevels();
  const el = $('#splash');
  el.classList.toggle('live', theme.playing);
  el.style.setProperty('--beat', beat.toFixed(3));
  el.style.setProperty('--level', level.toFixed(3));
}
function leaveSplash(to) {
  stopTheme();
  go(to);
}

/* ---------------- navigation ---------------- */
function go(name) {
  if (name !== 'play' && gameRunning()) stopGame();
  if (name !== 'setup') stopSampling();
  screen = name;
  const splash = name === 'splash';
  $('#splash').hidden = !splash;
  if (splash) {
    if (S.music) startTheme();
    renderSplash();
    $('#pressStart').focus();
    return;
  }
  $$('[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === name));
  $$('main > section').forEach((s) => s.classList.toggle('active', s.id === 'sec-' + name));
  if (name === 'setup') renderSetup();
  if (name === 'play') renderLobby();
  requestAnimationFrame(sizeCanvases);
}

/* ---------------- wiring ---------------- */
A.onStatus = (kind, text) => {
  $('#micPill').className = 'pill ' + (kind || '');
  $('#micText').textContent = text;
  $('#micBtn').textContent = A.on ? 'Microphone on' : 'Enable microphone';
  $('#micBtn').disabled = A.on;
  if (screen === 'setup') renderSetup();
};
initSetup({ go, isActive: isActive('setup') });
initPlay({ go, isActive: isActive('play') });
initMic({ isActive: isActive('mic') });

$$('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
$('#brand').onclick = () => go('splash');
$('#pressStart').onclick = () => leaveSplash('setup');
$('#musicBtn').onclick = () => {
  S.music = !S.music;
  saveSettings();
  if (S.music) startTheme();
  else stopTheme();
  renderSplash();
};
addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea')) return;
  if (screen === 'splash') {
    if (e.key === 'Enter') $('#pressStart').click();
    return;
  }
  const n = +e.key;
  if (n >= 1 && n <= 8) fakeStrike(n);
});
addEventListener('resize', sizeCanvases);

function loop(now) {
  analyzeFrame(now);
  if (screen === 'play') playFrame(now);
  else if (screen === 'mic') micFrame(now);
  else if (screen === 'setup') setupFrame(now);
  else if (screen === 'splash') splashFrame();
  requestAnimationFrame(loop);
}
A.onStatus('', 'Mic off');
go('splash');
requestAnimationFrame(loop);
