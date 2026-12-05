// Setup screen: microphone check → players & bell assignment → baseline samples.
import { BELLS, bell, midiName, ftom } from '../bells.js';
import { featurize, dot, averageTemplate } from '../detect.js';
import { A, startMic, onStrike } from '../audio.js';
import { S, CAL, saveSettings, saveCal, clearCal, hasSample } from '../store.js';
import { MAX_PLAYERS, makePlayers, assignBell, ownerOf, assignedBells, validatePlayers } from '../players.js';
import { $, $$, esc, bbHTML, chip, drawMeter, measureNoise } from './common.js';

const NEED = 3; // strikes per bell
const cal = { active: false, queue: [], pos: 0, samples: [], freqs: [], rejects: 0 };
const calCur = () => (cal.active ? cal.queue[cal.pos] : 0);
let micChecked = false;
let nav = () => {};

export const sampledReady = () => {
  const held = assignedBells(S.players);
  return held.length > 0 && held.every(hasSample);
};

export function renderSetup() {
  // the mic step folds away once the mic is on; the later steps wait for it
  $('#step1').classList.toggle('collapsed', A.on);
  for (const id of ['#step2', '#step3']) {
    $(id).classList.toggle('collapsed', !A.on);
    $(id).classList.toggle('locked', !A.on);
  }
  $('#step1').classList.toggle('ok', A.on && micChecked);
  $('#s1Btn').textContent = A.on ? 'Re-measure room' : 'Enable microphone';
  renderPlayers();
  renderSamples();
  const errs = validatePlayers(S.players);
  const missing = assignedBells(S.players).filter((n) => !hasSample(n));
  $('#setupDone').disabled = errs.length > 0;
  $('#setupDoneNote').textContent = errs.length
    ? 'Fix the player setup above first.'
    : missing.length
      ? `Bells ${missing.join(', ')} have no sample yet — you can still play using note-name detection (C/1 and C/8 count as the same).`
      : '';
}

function renderPlayers() {
  const ps = S.players;
  $('#pCount').textContent = `${ps.length} player${ps.length > 1 ? 's' : ''}`;
  $('#pMinus').disabled = ps.length <= 1;
  $('#pPlus').disabled = ps.length >= MAX_PLAYERS;
  $$('#layoutSeg button').forEach((b) => b.classList.toggle('on', b.dataset.l === S.layout));
  $$('#othersSeg button').forEach((b) => b.classList.toggle('on', b.dataset.o === S.others));
  $('#styleBox').hidden = ps.length < 2;
  $$('#styleSeg button').forEach((b) => b.classList.toggle('on', b.dataset.s === S.style));
  const head = `<tr><th></th>${BELLS.map((b) => `<th class="b">${b.label}</th>`).join('')}</tr>`;
  const rows = ps.map((p) => `<tr>
      <td class="name"><i style="background:${p.color}"></i><input data-p="${p.id}" value="${esc(p.name)}" maxlength="16" aria-label="Player ${p.id} name"></td>
      ${BELLS.map((b) => {
        const on = p.bells.includes(b.n);
        return `<td><button class="cell ${on ? 'on' : ''}" data-p="${p.id}" data-b="${b.n}" style="--pc:${p.color};${on ? `background:${b.color}` : ''}"
          aria-label="${esc(p.name)} rings ${b.label}" aria-pressed="${on}">${on ? b.n : ''}</button></td>`;
      }).join('')}</tr>`).join('');
  const nobody = `<tr class="nobody"><td>Nobody</td>${BELLS.map((b) => {
    const free = !ownerOf(ps, b.n);
    return `<td><span class="cell ${free ? 'on' : ''}" style="--pc:#556;display:inline-flex;align-items:center;justify-content:center;${free ? `background:${b.color}55` : ''}">${free ? b.n : ''}</span></td>`;
  }).join('')}</tr>`;
  $('#assign').innerHTML = head + rows + nobody;
  $$('#assign button.cell').forEach((c) => (c.onclick = () => {
    stopSampling();
    const id = +c.dataset.p, n = +c.dataset.b;
    S.players = assignBell(S.players, n, ownerOf(S.players, n)?.id === id ? null : id);
    saveSettings();
    renderSetup();
  }));
  $$('#assign input').forEach((inp) => (inp.oninput = () => {
    const p = S.players.find((q) => q.id === +inp.dataset.p);
    p.name = inp.value;
    saveSettings();
    $('#assignErr').textContent = validatePlayers(S.players).join(' ');
    $('#setupDone').disabled = validatePlayers(S.players).length > 0;
  }));
  $('#assignErr').textContent = validatePlayers(ps).join(' ');
  $('#step2').classList.toggle('ok', !validatePlayers(ps).length);
}

function renderSamples() {
  const cur = calCur();
  const held = assignedBells(S.players);
  $('#calBells').innerHTML = held.length
    ? held.map((n) => {
      const b = bell(n), c = CAL.bells[n], isCur = cur === n, who = ownerOf(S.players, n);
      const pips = isCur ? cal.samples.length : c ? NEED : 0;
      const st = isCur ? `Ring it! (${cal.samples.length}/${NEED})` : c ? `✓ ${Math.round(c.freq)} Hz · ${midiName(c.midi)}` : 'No sample yet';
      return `<div class="bellc ${isCur ? 'cur' : ''} ${c && !isCur ? 'done' : ''}">
        ${bbHTML(n)}<div class="lbl">${b.label}</div>${S.players.length > 1 ? `<div class="who">${chip(who)}</div>` : ''}
        <div class="pips">${[0, 1, 2].map((k) => `<i class="${k < pips ? 'on' : ''}"></i>`).join('')}</div>
        <div class="st">${st}</div>
        <button class="btn small" data-n="${n}">${c ? 'Resample' : 'Sample'}</button></div>`;
    }).join('')
    : '<p class="note">Give at least one bell to a player first.</p>';
  $$('#calBells button').forEach((btn) => (btn.onclick = () => beginSampling([+btn.dataset.n])));
  const missing = held.filter((n) => !hasSample(n));
  $('#calStart').disabled = !held.length;
  $('#calStart').textContent = cal.active ? 'Stop' : missing.length ? (missing.length < held.length ? 'Sample remaining bells' : 'Start sampling') : 'Resample all';
  if (cal.active) {
    const who = ownerOf(S.players, cur);
    $('#calPrompt').innerHTML = `${S.players.length > 1 && who ? chip(who) + ',' : ''} ring ${bbHTML(cur)} <b>${bell(cur).label}</b> — strike ${cal.samples.length + 1} of ${NEED}`;
  } else {
    $('#calPrompt').innerHTML = held.length && sampledReady() ? `✅ All ${held.length} bells in play are sampled.` : '';
  }
  $('#step3').classList.toggle('ok', sampledReady());
  if (!cal.active) checkConfusion(held);
}

function checkConfusion(held) {
  if (!sampledReady()) return;
  const warn = [];
  for (let i = 0; i < held.length; i++) {
    for (let j = i + 1; j < held.length; j++) {
      const sim = dot(CAL.bells[held[i]].tpl, CAL.bells[held[j]].tpl);
      if (sim > 0.8) warn.push(`${bell(held[i]).label} & ${bell(held[j]).label} (${Math.round(sim * 100)}% alike)`);
    }
  }
  $('#calNote').className = warn.length ? 'note warn' : 'note';
  $('#calNote').textContent = warn.length
    ? `These bells sound very similar to the mic and may get mixed up: ${warn.join(', ')}. Try resampling them closer to the microphone.`
    : '';
}

async function beginSampling(queue) {
  if (!queue.length || !(await startMic())) return;
  Object.assign(cal, { active: true, queue, pos: 0, samples: [], freqs: [], rejects: 0 });
  $('#calNote').className = 'note';
  $('#calNote').textContent = 'Ring the highlighted bell, then let it ring out before the next strike.';
  renderSetup();
}
export function stopSampling() {
  if (!cal.active) return;
  cal.active = false;
  renderSetup();
}

function onSampleStrike(ev) {
  if (!cal.active || ev.mode === 'key' || ev.mode === 'none') return;
  const n = calCur();
  const f = featurize(ev.diff);
  if (cal.samples.length) {
    const sim = dot(f, averageTemplate(cal.samples));
    if (sim < 0.5) {
      $('#calNote').className = 'note warn';
      $('#calNote').textContent = `That strike didn’t sound like the earlier ones (${Math.round(sim * 100)}% match). Ring ${bell(n).label} again.`;
      if (++cal.rejects >= 2) {
        Object.assign(cal, { samples: [], freqs: [], rejects: 0 });
        $('#calNote').textContent += ' Starting this bell over.';
        renderSamples();
      }
      return;
    }
  }
  cal.rejects = 0;
  cal.samples.push(f);
  cal.freqs.push(ev.freq);
  $('#calNote').className = 'note';
  $('#calNote').textContent = `Got it — ${Math.round(ev.freq)} Hz (${midiName(Math.round(ftom(ev.freq)))}).`;
  if (cal.samples.length >= NEED) {
    const freq = [...cal.freqs].sort((a, b) => a - b)[1];
    CAL.bells[n] = { tpl: Array.from(averageTemplate(cal.samples)), freq, midi: Math.round(ftom(freq)) };
    saveCal();
    cal.samples = [];
    cal.freqs = [];
    if (++cal.pos >= cal.queue.length) cal.active = false;
  }
  renderSetup();
}

export function setupFrame(now) {
  drawMeter($('#setupMeter'), now);
}

export function initSetup({ go, isActive }) {
  nav = go;
  onStrike((ev) => isActive() && onSampleStrike(ev));
  $('#s1Again').onclick = () => $('#s1Btn').click();
  $('#s1Btn').onclick = async () => {
    if (!(await startMic())) return;
    const btn = $('#s1Btn');
    btn.disabled = true;
    $('#s1Status').textContent = 'Stay quiet for 2 seconds…';
    measureNoise((msg) => {
      micChecked = true;
      btn.disabled = false;
      $('#s1Status').textContent = '✓ ' + msg;
      renderSetup();
    });
  };
  const setCount = (k) => {
    stopSampling();
    S.players = makePlayers(k, S.players, S.layout);
    if (S.players.length < 2) S.style = 'coop';
    saveSettings();
    renderSetup();
  };
  $('#pMinus').onclick = () => setCount(S.players.length - 1);
  $('#pPlus').onclick = () => setCount(S.players.length + 1);
  $$('#layoutSeg button').forEach((b) => (b.onclick = () => {
    S.layout = b.dataset.l;
    setCount(S.players.length);
  }));
  $$('#styleSeg button').forEach((b) => (b.onclick = () => {
    S.style = b.dataset.s;
    saveSettings();
    renderSetup();
  }));
  $$('#othersSeg button').forEach((b) => (b.onclick = () => {
    S.others = b.dataset.o;
    saveSettings();
    renderSetup();
  }));
  $('#calStart').onclick = () => {
    if (cal.active) return stopSampling();
    const held = assignedBells(S.players);
    const missing = held.filter((n) => !hasSample(n));
    beginSampling(missing.length ? missing : held);
  };
  $('#calClear').onclick = () => {
    if (!confirm('Forget the samples for all bells?')) return;
    clearCal();
    stopSampling();
    renderSetup();
  };
  $('#setupDone').onclick = () => {
    S.setupDone = true;
    saveSettings();
    nav('play');
  };
}
