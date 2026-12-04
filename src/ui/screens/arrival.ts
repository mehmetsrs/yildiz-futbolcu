import { h } from '../dom';
import { app, show, autosave } from '../app';
import { userPlayer } from '../../engine/worldGen';
import { pendingMatch, pendingTeams } from '../../engine/pending';
import { clamp } from '../../core/util';
import { matchScreen } from './match';

/**
 * STADA GELİŞ
 * Takım otobüsü stada yanaşır, oyuncular iner. Bariyer arkasındaki taraftarlar defter / telefon uzatır:
 * dokunarak imza ver, selfie çekil. Dağıttığın imzalar taraftar sevgisine yazılır. İstersen geç.
 */
interface Fan { x: number; y: number; c: string; skin: string; ph: number; want: 0 | 1 | 2; wantT: number; happy: number }
interface Walker { x: number; y: number; tx: number; ty: number; c: string; skin: string; user: boolean; delay: number; gone: boolean }
interface Pop { x: number; y: number; t: number; text: string }

const SKINS = ['#f1c9a5', '#e0ac85', '#c68863', '#9a6542', '#6e4529'];
const LW = 100, LH = 60; // mantıksal sahne boyutu

export function arrivalScreen(): HTMLElement {
  const w = app.world!;
  const p = userPlayer(w);
  const pm = pendingMatch(w);
  if (!pm) { queueMicrotask(() => show(matchScreen)); return h('div'); }
  const [hn, an] = pendingTeams(w, pm);
  const myClub = p.club ? w.clubs[p.club] : null;
  const intl = pm.kind === 'intl';
  const col: [string, string] = intl ? ['#c8102e', '#ffffff'] : myClub ? (myClub.col as [string, string]) : ['#1f6feb', '#ffffff'];
  const busName = intl ? 'MİLLİ TAKIM' : (myClub ? (myClub.name.length <= 14 ? myClub.name : myClub.short) : 'TAKIM').toLocaleUpperCase('tr-TR');
  const homeVenue = pm.kind !== 'intl' ? w.clubs[pm.homeId] : null;
  const venue = homeVenue ? homeVenue.stadium : 'Milli Stadyum';
  const night = (w.week * 7 + w.season) % 3 === 0;
  const fame = w.user.fame;

  const canvas = h('canvas', { class: 'arrival-canvas' }) as HTMLCanvasElement;
  const info = h('div', { class: 'arrival-info' }, `🚌 ${hn} — ${an} · ${venue}`);
  const counter = h('div', { class: 'arrival-count' }, 'Otobüs stada yaklaşıyor…');
  const skipBtn = h('button', { class: 'btn' }, 'Geç ⏭');
  const goBtn = h('button', { class: 'btn primary', hidden: true }, 'Soyunma odasına geç →');
  const root = h('div', { class: 'arrival' }, info, h('div', { class: 'arrival-stage' }, canvas), counter, h('div', { class: 'row arrival-btns' }, skipBtn, goBtn));
  const ctx = canvas.getContext('2d')!;

  // taraftarlar: şöhret arttıkça kalabalık büyür
  const nFans = clamp(14 + Math.round(fame / 4), 14, 34);
  let seed = (w.season * 31 + w.week * 7) | 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed % 10000) / 10000; };
  const fans: Fan[] = [];
  for (let i = 0; i < nFans; i++) {
    const left = i % 2 === 0;
    const x = left ? 17 + rnd() * 21 : 62 + rnd() * 21;
    const y = 33 + rnd() * 5;
    fans.push({ x, y, c: rnd() < 0.7 ? col[0] : rnd() < 0.6 ? col[1] : '#d9d4c7', skin: SKINS[Math.floor(rnd() * SKINS.length)], ph: rnd() * 6.28, want: 0, wantT: 0, happy: 0 });
  }
  fans.sort((a, b) => a.y - b.y);
  // oyuncular otobüsten iner
  const walkers: Walker[] = [];
  for (let i = 0; i < 9; i++) walkers.push({ x: 0, y: 46, tx: 50, ty: 39, c: col[0], skin: SKINS[i % SKINS.length], user: i === 6, delay: 3.4 + i * 0.55, gone: false });
  const pops: Pop[] = [];

  let t = 0, last = performance.now(), raf = 0;
  let phase: 'bus' | 'sign' | 'done' = 'bus';
  let signT = 0, signed = 0, selfies = 0;
  const SIGN_TIME = 14;
  let scale = 1, ox = 0, oy = 0, dpr = 1;
  const X = (x: number) => ox + x * scale, Y = (y: number) => oy + y * scale;

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    // dar ekranda kenarlar kırpılır, ortadaki 70 birim her zaman görünür
    scale = Math.min(canvas.height / LH, canvas.width / (canvas.height > canvas.width * 0.8 ? 62 : 70));
    ox = (canvas.width - LW * scale) / 2;
    oy = (canvas.height - LH * scale) / 2;
  };

  const busX = () => (t < 3 ? -45 + (t / 3) * 63 - Math.pow(Math.max(0, t - 2.2) / 0.8, 2) * 0 : 18);

  const drawPerson = (x: number, y: number, c: string, skin: string, walk: number, sc = 1, arms = 0) => {
    const u = scale * sc;
    const lx = X(x), ly = Y(y);
    // bacaklar
    ctx.strokeStyle = '#1b1d22'; ctx.lineWidth = u * 0.45; ctx.lineCap = 'round';
    const sw = Math.sin(walk) * u * 0.6;
    ctx.beginPath(); ctx.moveTo(lx, ly - u * 1.4); ctx.lineTo(lx + sw, ly); ctx.moveTo(lx, ly - u * 1.4); ctx.lineTo(lx - sw, ly); ctx.stroke();
    // gövde
    ctx.fillStyle = c;
    ctx.fillRect(lx - u * 0.55, ly - u * 3, u * 1.1, u * 1.7);
    // kollar
    ctx.strokeStyle = c; ctx.lineWidth = u * 0.35;
    ctx.beginPath();
    if (arms > 0) { ctx.moveTo(lx - u * 0.5, ly - u * 2.8); ctx.lineTo(lx - u * 1.0, ly - u * 3.9 - arms * u * 0.3); ctx.moveTo(lx + u * 0.5, ly - u * 2.8); ctx.lineTo(lx + u * 1.0, ly - u * 3.9 - arms * u * 0.3); }
    else { ctx.moveTo(lx - u * 0.5, ly - u * 2.8); ctx.lineTo(lx - u * 0.6 - sw * 0.3, ly - u * 1.6); ctx.moveTo(lx + u * 0.5, ly - u * 2.8); ctx.lineTo(lx + u * 0.6 + sw * 0.3, ly - u * 1.6); }
    ctx.stroke();
    // kafa
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(lx, ly - u * 3.55, u * 0.55, 0, 7); ctx.fill();
  };

  const draw = () => {
    const W = canvas.width, H = canvas.height;
    // gökyüzü
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (night) { g.addColorStop(0, '#0b1230'); g.addColorStop(1, '#27304f'); } else { g.addColorStop(0, '#6fb6ff'); g.addColorStop(1, '#cfe8ff'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // stadyum cephesi
    ctx.fillStyle = night ? '#3a3f4f' : '#c9c3b6';
    ctx.beginPath();
    ctx.moveTo(X(-10), Y(36)); ctx.lineTo(X(-10), Y(14)); ctx.quadraticCurveTo(X(50), Y(2), X(110), Y(14)); ctx.lineTo(X(110), Y(36)); ctx.closePath(); ctx.fill();
    // kemerler
    ctx.fillStyle = night ? '#ffd98a' : '#5b6170';
    for (let i = 0; i < 12; i++) {
      const ax = -6 + i * 10;
      ctx.beginPath(); ctx.moveTo(X(ax), Y(34)); ctx.lineTo(X(ax), Y(24)); ctx.arc(X(ax + 3), Y(24), 3 * scale, Math.PI, 0); ctx.lineTo(X(ax + 6), Y(34)); ctx.closePath(); ctx.fill();
    }
    // tabela
    ctx.fillStyle = col[0];
    ctx.fillRect(X(30), Y(9), 40 * scale, 6 * scale);
    ctx.fillStyle = col[1];
    ctx.font = `900 ${3.2 * scale}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(venue.toLocaleUpperCase('tr-TR').slice(0, 26), X(50), Y(12.1));
    // ışık direkleri
    for (const lx of [4, 96]) {
      ctx.fillStyle = '#7d8290'; ctx.fillRect(X(lx), Y(0), 0.8 * scale, 34 * scale);
      ctx.fillStyle = night ? '#fff6c8' : '#e9ecf2'; ctx.fillRect(X(lx - 2.5), Y(0), 5.8 * scale, 2.6 * scale);
    }
    // giriş kapısı
    ctx.fillStyle = '#20232b'; ctx.fillRect(X(45), Y(27), 10 * scale, 9 * scale);
    // kaldırım + yol
    ctx.fillStyle = night ? '#4a4d57' : '#a7a49c'; ctx.fillRect(0, Y(36), W, 6 * scale);
    ctx.fillStyle = night ? '#24262c' : '#4b4d52'; ctx.fillRect(0, Y(42), W, H - Y(42));
    ctx.strokeStyle = '#e8e2c8'; ctx.lineWidth = 0.5 * scale; ctx.setLineDash([4 * scale, 3 * scale]);
    ctx.beginPath(); ctx.moveTo(0, Y(53)); ctx.lineTo(W, Y(53)); ctx.stroke(); ctx.setLineDash([]);
    // taraftarlar + bariyer
    for (const f of fans) {
      const cheer = f.happy > 0 ? 1 : phase === 'bus' && t > 2.5 ? 0.6 : 0;
      const jump = cheer ? Math.max(0, Math.sin(t * 9 + f.ph)) * 0.6 : 0;
      drawPerson(f.x, f.y - jump, f.c, f.skin, 0, 0.95, cheer ? 1 + Math.sin(t * 8 + f.ph) : 0);
      if (f.want && phase === 'sign') {
        // defter / telefon uzatıyor
        const bx = X(f.x), by = Y(f.y - 6.2);
        const pulse = 1 + Math.sin(t * 7) * 0.08;
        ctx.fillStyle = f.want === 1 ? '#ffffff' : '#ffd400';
        ctx.strokeStyle = '#ff3d7f'; ctx.lineWidth = 0.35 * scale;
        ctx.beginPath(); ctx.arc(bx, by, 2.1 * scale * pulse, 0, 7); ctx.fill(); ctx.stroke();
        ctx.font = `${2.4 * scale}px system-ui, sans-serif`;
        ctx.fillText(f.want === 1 ? '✍️' : '📸', bx, by + 0.1 * scale);
      }
    }
    ctx.fillStyle = '#d7dbe3';
    for (const [a, b] of [[15, 40], [60, 85]]) {
      ctx.fillRect(X(a), Y(37.2), (b - a) * scale, 0.6 * scale);
      ctx.fillRect(X(a), Y(38.6), (b - a) * scale, 0.4 * scale);
      for (let x = a; x <= b; x += 5) ctx.fillRect(X(x), Y(37.2), 0.4 * scale, 2.6 * scale);
    }
    // otobüs
    const bx = busX();
    const bw = 34, bh = 11, by = 37;
    ctx.fillStyle = col[0];
    ctx.beginPath(); ctx.roundRect(X(bx), Y(by), bw * scale, bh * scale, 1.5 * scale); ctx.fill();
    ctx.fillStyle = col[1]; ctx.fillRect(X(bx), Y(by + 7.2), bw * scale, 1.2 * scale);
    ctx.fillStyle = night ? '#ffe9a8' : '#1c2a3a';
    for (let i = 0; i < 7; i++) ctx.fillRect(X(bx + 2 + i * 4.3), Y(by + 1.5), 3.4 * scale, 3.6 * scale);
    // kapı (otobüs durunca açılır)
    const open = t > 3.2 && phase !== 'done';
    ctx.fillStyle = open ? '#111' : '#2b2f38';
    ctx.fillRect(X(bx + bw - 6), Y(by + 1.5), 3.6 * scale, (bh - 2.5) * scale);
    ctx.fillStyle = col[1];
    ctx.font = `900 ${Math.min(2.6, 26 / busName.length) * scale}px system-ui, sans-serif`;
    ctx.fillText(busName, X(bx + bw / 2 - 3), Y(by + 6.2));
    ctx.fillStyle = '#111';
    for (const wx of [bx + 6, bx + bw - 8]) { ctx.beginPath(); ctx.arc(X(wx), Y(by + bh), 2 * scale, 0, 7); ctx.fill(); ctx.fillStyle = '#888'; ctx.beginPath(); ctx.arc(X(wx), Y(by + bh), 0.8 * scale, 0, 7); ctx.fill(); ctx.fillStyle = '#111'; }
    // inen oyuncular (eşofman)
    for (const wk of walkers) {
      if (wk.gone || t < wk.delay) continue;
      drawPerson(wk.x, wk.y, wk.c, wk.skin, t * 9 + wk.delay * 3, 1.05);
      if (wk.user) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.font = `700 ${2.2 * scale}px system-ui, sans-serif`;
        const lw = ctx.measureText('SEN').width + 1.2 * scale;
        ctx.fillRect(X(wk.x) - lw / 2, Y(wk.y - 7.3), lw, 2.8 * scale);
        ctx.fillStyle = '#ffd400';
        ctx.fillText('SEN', X(wk.x), Y(wk.y - 5.9));
      }
    }
    // uçan "+1"
    for (const pp of pops) {
      ctx.globalAlpha = Math.max(0, 1 - pp.t);
      ctx.fillStyle = '#ffd400';
      ctx.font = `900 ${2.6 * scale}px system-ui, sans-serif`;
      ctx.fillText(pp.text, X(pp.x), Y(pp.y - pp.t * 4));
      ctx.globalAlpha = 1;
    }
    if (night) { ctx.fillStyle = 'rgba(10,15,40,0.18)'; ctx.fillRect(0, 0, W, H); }
  };

  const userWalker = walkers.find((x) => x.user)!;
  const update = (dt: number) => {
    t += dt;
    const bx = busX();
    for (const wk of walkers) {
      if (wk.gone || t < wk.delay) continue;
      if (wk.x === 0) { wk.x = bx + 29; wk.y = 46; }
      // kullanıcı imza fazında taraftarların önünde durur
      const tx = wk.user && phase !== 'done' ? 50 : 50, ty = wk.user && phase !== 'done' ? 40.5 : 36.5;
      const dx = tx - wk.x, dy = ty - wk.y, d = Math.hypot(dx, dy);
      const sp = 9 * dt;
      if (d > sp) { wk.x += (dx / d) * sp; wk.y += (dy / d) * sp; } else { wk.x = tx; wk.y = ty; if (!wk.user || phase === 'done') wk.gone = true; }
    }
    if (phase === 'bus' && Math.hypot(userWalker.x - 50, userWalker.y - 40.5) < 0.2 && t > userWalker.delay + 0.5) startSigning();
    if (phase === 'sign') {
      signT += dt;
      // rastgele taraftarlar defter/telefon uzatır
      const active = fans.filter((f) => f.want).length;
      if (active < 4 && Math.random() < dt * 2.2) {
        const idle = fans.filter((f) => !f.want);
        const f = idle[Math.floor(Math.random() * idle.length)];
        if (f) { f.want = Math.random() < 0.75 ? 1 : 2; f.wantT = 2.6 + Math.random() * 1.5; }
      }
      for (const f of fans) if (f.want) { f.wantT -= dt; if (f.wantT <= 0) f.want = 0; }
      counter.textContent = `✍️ ${signed} imza · 📸 ${selfies} selfie · ${Math.max(0, Math.ceil(SIGN_TIME - signT))} sn — defter ya da telefon uzatan taraftarlara dokun!`;
      if (signT >= SIGN_TIME) finish();
    }
    for (const f of fans) if (f.happy > 0) f.happy -= dt;
    for (const pp of pops) pp.t += dt * 0.9;
    while (pops.length && pops[0].t > 1.2) pops.shift();
  };

  function startSigning() {
    phase = 'sign';
    signT = 0;
    counter.textContent = 'Taraftarlar defter uzatıyor — dokunarak imza ver!';
  }
  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    phase = 'done';
    const gain = clamp(Math.floor(signed / 4) + Math.floor(selfies / 3), 0, 3);
    if (gain > 0) w.user.fans = clamp(w.user.fans + gain, 0, 100);
    if (signed + selfies >= 10) w.user.fame = clamp(w.user.fame + 1, 0, 100);
    counter.textContent = signed + selfies > 0
      ? `${signed} imza, ${selfies} selfie verdin. ${gain > 0 ? `Taraftar sevgisi +${gain}` : 'Taraftarlar memnun'}${signed + selfies >= 10 ? ' · Şöhret +1' : ''}.`
      : 'Kulaklığını takıp doğruca soyunma odasına yürüdün.';
    goBtn.hidden = false;
    skipBtn.hidden = true;
    void autosave();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (phase !== 'sign') return;
    const r = canvas.getBoundingClientRect();
    const cx = (e.clientX - r.left) * dpr, cy = (e.clientY - r.top) * dpr;
    const lx = (cx - ox) / scale, ly = (cy - oy) / scale;
    let best: Fan | null = null, bd = 6;
    for (const f of fans) {
      if (!f.want) continue;
      const d = Math.min(Math.hypot(f.x - lx, f.y - 6.2 - ly), Math.hypot(f.x - lx, f.y - 2 - ly));
      if (d < bd) { bd = d; best = f; }
    }
    if (!best) return;
    if (best.want === 1) { signed++; pops.push({ x: best.x, y: best.y - 7, t: 0, text: '✍️ +1' }); }
    else { selfies++; pops.push({ x: best.x, y: best.y - 7, t: 0, text: '📸 Çık!' }); }
    best.want = 0; best.happy = 1.6;
    try { navigator.vibrate?.(30); } catch { /* yok */ }
  });

  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    raf = requestAnimationFrame(loop);
  };
  const ro = new ResizeObserver(resize);
  requestAnimationFrame(() => { ro.observe(canvas); resize(); last = performance.now(); raf = requestAnimationFrame(loop); });
  skipBtn.addEventListener('click', () => { finish(); show(matchScreen); });
  goBtn.addEventListener('click', () => show(matchScreen));
  app.cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); };
  return root;
}
