// Canvas drawing for the falling-notes stage.
import { BELLS, bell } from '../bells.js';
import { LEAD, nextHumanNote } from '../engine.js';

const circle = (ctx, x, y, r) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
};

/**
 * @param view.flashes [{bell, kind, t}]   recent hits/misses to light up
 * @param view.multi    true when more than one player (shows owner colours)
 */
export function renderGame(cv, g, now, { flashes, multi }) {
  const ctx = cv.getContext('2d');
  const W = cv.clientWidth, H = cv.clientHeight;
  const lw = W / 8, hitY = H - (multi ? 84 : 70), pps = g.mode === 'follow' ? 150 : 190, r = Math.min(lw * 0.34, 28);
  const ownerOf = (n) => g.players.find((p) => p.bells.includes(n));
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // lanes, tinted by owner
  for (let i = 0; i < 8; i++) {
    const b = BELLS[i], o = ownerOf(b.n);
    ctx.fillStyle = multi && o ? o.color + (i % 2 ? '0c' : '14') : i % 2 ? '#ffffff05' : '#ffffff09';
    ctx.fillRect(i * lw, 0, lw, H);
    const fl = flashes.filter((f) => f.bell === b.n && now - f.t < 400).pop();
    if (fl) {
      const a = 1 - (now - fl.t) / 400;
      const col = fl.kind === 'wrong' || fl.kind === 'miss' ? '248,113,113' : '255,255,255';
      const gr = ctx.createLinearGradient(0, hitY, 0, hitY - 260);
      gr.addColorStop(0, `rgba(${col},${0.28 * a})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = gr;
      ctx.fillRect(i * lw, hitY - 260, lw, 260 + r);
    }
  }
  ctx.strokeStyle = '#ffffff40';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, hitY);
  ctx.lineTo(W, hitY);
  ctx.stroke();

  // targets
  const nx = nextHumanNote(g);
  for (let i = 0; i < 8; i++) {
    const b = BELLS[i], x = i * lw + lw / 2, o = ownerOf(b.n);
    const lit = flashes.some((f) => f.bell === b.n && now - f.t < 250 && (f.kind === 'perfect' || f.kind === 'good'));
    ctx.globalAlpha = o ? 1 : 0.3;
    circle(ctx, x, hitY, r + 4);
    ctx.fillStyle = lit ? b.color : '#140a2e';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = b.color;
    ctx.stroke();
    if (nx && nx.bell === b.n && g.mode === 'follow' && g.waiting) {
      const p = (Math.sin(now / 160) + 1) / 2;
      circle(ctx, x, hitY, r + 8 + p * 8);
      ctx.strokeStyle = `rgba(255,255,255,${0.35 + p * 0.4})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = lit ? '#111' : b.color;
    ctx.font = `800 ${Math.round(r * 0.62)}px system-ui`;
    ctx.fillText(b.label, x, hitY + 1);
    if (multi) {
      ctx.font = '700 11px system-ui';
      ctx.fillStyle = o ? o.color : '#8d97b8';
      const name = o ? o.name : '—';
      ctx.fillText(name.length > 10 ? name.slice(0, 9) + '…' : name, x, hitY + r + 20);
    }
    ctx.globalAlpha = 1;
  }

  // falling notes
  for (const n of g.notes) {
    const y = hitY - (n.t - g.clock) * pps;
    if (y < -r * 2) break;
    const x = (n.bell - 0.5) * lw, b = bell(n.bell), o = n.owner && g.players.find((p) => p.id === n.owner);
    if (n.state === 1 || n.state === 2) {
      const a = (now - n.hitAt) / 450;
      if (a > 1) continue;
      ctx.globalAlpha = (n.state === 2 ? 0.4 : 1) * (1 - a);
      circle(ctx, x, hitY, r + a * (n.state === 2 ? 20 : 30));
      ctx.strokeStyle = b.color;
      ctx.lineWidth = n.state === 2 ? 3 : 4;
      ctx.stroke();
      if (n.state === 1) {
        ctx.fillStyle = '#fff';
        ctx.font = '700 14px system-ui';
        ctx.fillText(n.grade === 'perfect' ? 'PERFECT' : 'GOOD', x, hitY - r - 18 - a * 20);
      }
      ctx.globalAlpha = 1;
      continue;
    }
    if (y > H + r) continue;
    if (n.auto) { // nobody's bell: small, hollow, faded
      ctx.globalAlpha = 0.45;
      circle(ctx, x, y, r * 0.7);
      ctx.lineWidth = 2;
      ctx.strokeStyle = b.color;
      ctx.stroke();
      ctx.fillStyle = b.color;
      ctx.font = `800 ${Math.round(r * 0.6)}px system-ui`;
      ctx.fillText(n.bell, x, y + 1);
      ctx.globalAlpha = 1;
      continue;
    }
    const tail = Math.max(0, n.dur * pps - r * 2.2);
    if (tail > 4) {
      ctx.fillStyle = b.color + '40';
      ctx.beginPath();
      ctx.roundRect(x - 6, y - tail - r * 0.4, 12, tail, 6);
      ctx.fill();
    }
    ctx.globalAlpha = n.state === -1 ? 0.3 : 1;
    circle(ctx, x, y, r);
    ctx.fillStyle = b.color;
    ctx.fill();
    ctx.lineWidth = multi ? 4 : 2;
    ctx.strokeStyle = multi && o ? o.color : '#ffffffaa';
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.font = `900 ${Math.round(r * 0.95)}px system-ui`;
    ctx.fillText(n.bell, x, y + 1);
    ctx.globalAlpha = 1;
  }

  // countdown / whose turn
  if (g.clock < LEAD - 0.2 && g.notes.length) {
    ctx.fillStyle = '#fff';
    ctx.font = '800 44px system-ui';
    ctx.fillText(Math.ceil(LEAD - g.clock), W / 2, H * 0.38);
  } else if (g.mode === 'follow' && g.waiting && nx) {
    const o = g.players.find((p) => p.id === nx.owner);
    ctx.font = '700 20px system-ui';
    ctx.fillStyle = multi && o ? o.color : '#ffffffcc';
    ctx.fillText(`${multi && o ? o.name + ': ' : ''}ring ${bell(nx.bell).label}`, W / 2, 28);
  }
}

export function renderPaused(cv) {
  const ctx = cv.getContext('2d');
  const W = cv.clientWidth, H = cv.clientHeight;
  ctx.fillStyle = '#0b0718aa';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  ctx.font = '800 32px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('Paused', W / 2, H / 2);
}
