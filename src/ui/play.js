// Play screen: lobby (song, mode, co-op/versus), the stage, and results.
import { bell } from '../bells.js';
import { SONGS, songById, secPerBeat } from '../songs.js';
import { createGame, step, strike, results, nextHumanNote, PENALTY } from '../engine.js';
import { A, startMic, ensureCtx, onStrike, bellTone, bellFreq, ringOut, hushMaster, fakeStrike } from '../audio.js';
import { S, saveSettings } from '../store.js';
import { assignedBells, ownerOf, validatePlayers } from '../players.js';
import { $, $$, esc, bbHTML, chip, describe, sizeCanvases } from './common.js';
import { renderGame, renderPaused } from './render.js';
import { sampledReady } from './setup.js';

let G = null;
let last = 0;
let paused = false;
let stripKey = '';
const flashes = [];
let previewTimer = null;
let nav = () => {};
const multi = () => S.players.length > 1;
const flash = (n, kind) => n && flashes.push({ bell: n, kind, t: performance.now() });

/* ---------------- lobby ---------------- */
export function renderLobby() {
  const song = songById(S.song);
  $('#songList').innerHTML = SONGS.map((s) => `<button class="song ${s.id === song.id ? 'sel' : ''}" data-id="${s.id}">
    <div class="ic">${s.icon}</div><div><div class="t">${esc(s.title)}</div><div class="s">${esc(s.sub)} · ${s.notes.length} notes</div></div></button>`).join('');
  $$('.song').forEach((b) => (b.onclick = () => {
    S.song = b.dataset.id;
    saveSettings();
    renderLobby();
  }));

  const count = (p) => song.notes.filter(([n]) => p.bells.includes(n)).length;
  $('#bandList').innerHTML = S.players.map((p) => `<div class="bp">${chip(p)} ${p.bells.map((n) => bbHTML(n)).join('')}
    <span class="note">${count(p)} notes</span></div>`).join('');

  if (!multi()) S.style = 'coop';
  $('#bandStyle').textContent = multi() ? (S.style === 'pvp' ? 'Versus' : 'Co-op') : '';
  $('#bandStyle').hidden = !multi();
  $('#waitToggle').checked = S.mode === 'follow';
  $('#modeNote').textContent = S.mode === 'follow'
    ? 'The song stops at each note until its player rings it. Wrong bells still cost points.'
    : `The song keeps going. Ring on time for Perfect or Good; a missed note costs ${PENALTY.miss} points and a wrong bell ${PENALTY.wrong}.`;
  $('#tempo').value = S.tempo;
  $('#tempoOut').textContent = `${S.tempo}% · ${Math.round((song.bpm * S.tempo) / 100)} BPM`;

  const used = [...new Set(song.notes.map(([n]) => n))];
  const nobody = used.filter((n) => !ownerOf(S.players, n));
  const playable = song.notes.filter(([n]) => ownerOf(S.players, n)).length;
  const parts = [];
  if (nobody.length) parts.push(`Bells ${nobody.join(', ')} ${S.others === 'computer' ? 'are rung by the computer' : 'are skipped'}.`);
  parts.push(sampledReady()
    ? '✅ Every bell in play is sampled — exact matching is on.'
    : 'Some bells have no sample yet, so detection goes by note name (C/1 and C/8 count as the same).');
  $('#detNote').className = sampledReady() ? 'note' : 'note warn';
  $('#detNote').innerHTML = parts.join(' ');
  const errs = validatePlayers(S.players);
  $('#startBtn').disabled = !playable || errs.length > 0;
  $('#startBtn').title = errs.join(' ') || (!playable ? 'Nobody holds a bell this song uses' : '');
}

async function preview() {
  if (previewTimer) return stopPreview();
  const ac = await ensureCtx();
  const song = songById(S.song), spb = secPerBeat(song, S.tempo);
  let t = ac.currentTime + 0.15;
  for (const [n, beats] of song.notes) {
    bellTone(bellFreq(n), t);
    t += beats * spb;
  }
  const ms = (t - ac.currentTime + 1.8) * 1000;
  A.muteUntil = performance.now() + ms; // the mic must not hear the speakers
  $('#listenBtn').textContent = '■ Stop';
  previewTimer = setTimeout(stopPreview, ms);
}
function stopPreview() {
  clearTimeout(previewTimer);
  previewTimer = null;
  hushMaster();
  A.muteUntil = performance.now() + 500;
  $('#listenBtn').textContent = '♪ Hear it';
}

/* ---------------- game ---------------- */
async function startGame() {
  if (previewTimer) stopPreview();
  if (!(await startMic())) return;
  G = createGame({ song: songById(S.song), tempo: S.tempo, mode: S.mode, style: multi() ? S.style : 'coop', players: S.players });
  last = performance.now();
  paused = false;
  stripKey = '';
  flashes.length = 0;
  $('#lobby').hidden = true;
  $('#stage').hidden = false;
  $('#results').hidden = true;
  $('#pauseBtn').textContent = 'Pause';
  $('#hHeard').innerHTML = 'Listening…';
  sizeCanvases();
  hud();
}
export function stopGame() {
  G = null;
  $('#stage').hidden = true;
  $('#lobby').hidden = false;
  renderLobby();
}
export const gameRunning = () => !!(G && !G.done);
function togglePause() {
  if (!gameRunning()) return;
  paused = !paused;
  $('#pauseBtn').textContent = paused ? 'Resume' : 'Pause';
  last = performance.now();
}

function onGameStrike(ev) {
  if (!G || G.done || paused) return;
  $('#hHeard').innerHTML = 'Heard: ' + describe(ev);
  const r = strike(G, ev, performance.now(), S.latency);
  if (r.kind === 'hit') flash(r.note.bell, r.grade);
  else if (r.kind === 'wrong') flash(r.bell, 'wrong');
}

const stat = (k, v, s = '', color = '', up = false) =>
  `<div class="stat ${up ? 'up' : ''}" style="${color ? `--pc:${color}` : ''}"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;

function hud() {
  const nx = nextHumanNote(G);
  const hits = (s) => s.perfect + s.good;
  if (G.style === 'pvp') {
    $('#board').innerHTML = G.players.map((p) => {
      const s = G.stats[p.id];
      return stat(esc(p.name), s.score.toLocaleString(), `🔥${s.streak} · ${hits(s)}/${s.total}`, p.color, nx && nx.owner === p.id);
    }).join('');
  } else {
    const t = G.team, total = G.notes.filter((n) => !n.auto).length;
    $('#board').innerHTML = stat(multi() ? 'Team score' : 'Score', t.score.toLocaleString()) + stat('Streak', t.streak) + stat('Hits', `${hits(t)}/${total}`);
  }
  $('#hProg').style.width = (100 * G.notes.filter((n) => n.state).length) / G.notes.length + '%';
  const key = G.next + ':' + (nx ? nx.i : -1);
  if (key !== stripKey) {
    stripKey = key;
    $('#strip').innerHTML = G.notes.slice(G.next, G.next + 16).map((n) => {
      const o = n.owner && G.players.find((p) => p.id === n.owner);
      return `<span class="bb ${n === nx ? 'cur' : n.auto ? 'oth' : ''}" style="background:${bell(n.bell).color};${multi() && o ? `--pc:${o.color}` : ''}">${n.bell}<small>${bell(n.bell).note}</small></span>`;
    }).join('');
  }
}

function showResults() {
  const R = results(G);
  const starRow = (k) => [0, 1, 2].map((i) => `<span class="${i < k ? '' : 'off'}">★</span>`).join('');
  const line = (s) => `${s.perfect} perfect · ${s.good} good · ${s.miss} missed · ${s.wrong} wrong bell · best streak ${s.maxStreak}`;
  const pct = (x) => Math.round(x * 100) + '%';
  if (R.style === 'pvp') {
    const names = R.winners.map((p) => esc(p.name));
    $('#rStars').textContent = '🏆';
    $('#rTitle').innerHTML = names.length > 1 ? `Tie: ${names.join(' & ')}!` : `${names[0]} wins!`;
    $('#rDetail').textContent = `${G.song.title} · Versus`;
    $('#rTable').innerHTML = `<tr><th>#</th><th>Player</th><th>Score</th><th>Hits</th><th>Accuracy</th><th>Wrong</th><th>Streak</th></tr>` +
      R.players.map((p, i) => `<tr class="${R.winners.includes(p) ? 'win' : ''}"><td>${i + 1}</td><td>${chip(p)}</td><td>${p.score.toLocaleString()}</td>
        <td>${p.perfect + p.good}/${p.total}</td><td>${pct(p.acc)}</td><td>${p.wrong}</td><td>${p.maxStreak}</td></tr>`).join('');
  } else {
    const t = R.team;
    $('#rStars').innerHTML = starRow(t.stars);
    $('#rTitle').textContent = ['Keep practising!', 'Nice ringing!', 'Great job!', 'Bell-issimo! 🎄'][t.stars];
    $('#rDetail').innerHTML = `${esc(G.song.title)} · ${t.score.toLocaleString()} points<br>${line(t)}`;
    $('#rTable').innerHTML = multi()
      ? `<tr><th></th><th>Player</th><th>Points</th><th>Hits</th><th>Accuracy</th><th>Wrong</th></tr>` +
        R.players.map((p) => `<tr><td></td><td>${chip(p)}</td><td>${p.score.toLocaleString()}</td><td>${p.perfect + p.good}/${p.total}</td><td>${pct(p.acc)}</td><td>${p.wrong}</td></tr>`).join('')
      : '';
  }
  $('#results').hidden = false;
}

export function playFrame(now) {
  if (!G) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused && !G.done) {
    for (const e of step(G, dt, now)) {
      if (e.type === 'auto' && S.others === 'computer') ringOut(e.note.bell);
      else if (e.type === 'miss') flash(e.note.bell, 'miss');
      else if (e.type === 'end') showResults();
    }
    hud();
  }
  const cv = $('#game');
  renderGame(cv, G, now, { flashes, multi: multi() });
  if (paused) renderPaused(cv);
  while (flashes.length && now - flashes[0].t > 600) flashes.shift();
}

export function initPlay({ go, isActive }) {
  nav = go;
  A.allowed = () => assignedBells(S.players);
  onStrike((ev) => isActive() && onGameStrike(ev));
  $('#waitToggle').onchange = (e) => { S.mode = e.target.checked ? 'follow' : 'tempo'; saveSettings(); renderLobby(); };
  $('#tempo').oninput = (e) => { S.tempo = +e.target.value; saveSettings(); renderLobby(); };
  $('#listenBtn').onclick = preview;
  $('#startBtn').onclick = startGame;
  $('#againBtn').onclick = startGame;
  $('#stopBtn').onclick = stopGame;
  $('#backBtn').onclick = stopGame;
  $('#pauseBtn').onclick = togglePause;
  $('#editBand').onclick = (e) => { e.preventDefault(); nav('setup'); };
  $('#game').addEventListener('pointerdown', (e) => {
    if (!gameRunning()) return;
    const r = e.currentTarget.getBoundingClientRect();
    fakeStrike(1 + Math.floor((e.clientX - r.left) / (r.width / 8)));
  });
  addEventListener('keydown', (e) => {
    if (e.key === ' ' && isActive() && gameRunning() && !e.target.matches('input')) {
      e.preventDefault();
      togglePause();
    }
  });
}
