import { FlowScene, pickScene } from '../../match/flowScene';
import { legacyScreen } from './legacy';
import { retireUser } from '../../engine/legacy';
import { menuScreen } from './menu';
import { h, bar, badge, modal } from '../dom';
import { app, show, autosave } from '../app';
import { LiveMatch, TACTIC_TR, ROLE_TR, type LiveEvent, type Tactic, type Role } from '../../match/liveMatch';
import { CrowdAudio } from '../../match/audio';
import { SIGS } from '../../engine/identity';
import { userDribble, setAerial, crossEta, solveAim } from '../../match/moment';
import { createMoment, step, userShoot, userPass, requestReturn, setMoveTarget, setHeaderAim, skillsOf, autoPlay, type MomentKind, type MomentState } from '../../match/moment';
import { Renderer } from '../../match/render';
import { stadiumFor } from '../../data/stadiums';
import { VAR_KIND_TR } from '../../engine/var';
import { playWeek, isSeasonOver } from '../../engine/season';
import { pendingMatch, createLiveMatch, completePending } from '../../engine/pending';
import { postMatchInterview, givePostInterview, TONE_TR } from '../../engine/locker';
import type { MatchReport } from '../../core/types';
import { hubScreen } from './hub';
import { seasonEndScreen } from './seasonEnd';

type Mode = 'flow' | 'moment' | 'var' | 'hold' | 'shootout' | 'ended';
// gerçek saniye / maç dakikası: 1x ≈ 80 sn'lik maç (+ pozisyonlar), 2x, 4x
const SPEEDS = [1.3, 0.6, 0.25];

export function matchScreen(): HTMLElement {
  const w = app.world!;
  const pm = app.special ?? pendingMatch(w)!;
  const lm: LiveMatch = createLiveMatch(w, pm);
  const home = lm.home, away = lm.away;
  const canvas = h('canvas') as HTMLCanvasElement;
  const ticker = h('div', { class: 'ticker' }, 'Hakem ilk düdüğü çalmak üzere…');
  const flash = h('div', { class: 'flash' });
  const overlay = h('div');
  // top sana geldiğinde: yanıp sönen ekran kenarı + "dokun ve başla" kartı
  const edge = h('div', { class: 'my-ball-edge', hidden: true });
  const readyCard = h('div', { class: 'ready-card', hidden: true });
  // vuruş noktası seçici: topun neresine vuracağın (alt/orta/üst, sağ/sol = falso)
  const kick = { lift: 0.1, spin: 0 };
  const kickDot = h('div', { class: 'kick-dot' });
  const kickBall = h('div', { class: 'kick-ball' }, kickDot);
  const kickLbl = h('div', { class: 'kick-lbl' });
  const kickWrap = h('div', { class: 'kick-wrap', hidden: true }, h('div', { class: 'kick-title' }, 'Topun neresine?'), kickBall, kickLbl);
  const frozenTag = h('div', { class: 'frozen-tag', hidden: true }, '⏸ Zaman durdu — koş, pas ver ya da topu sürükleyip şut çek');
  const hdrCard = h('div', { class: 'ready-card hdr-card', hidden: true });
  const pitchWrap = h('div', { class: 'pitch-wrap' }, canvas, edge, flash, overlay, readyCard, hdrCard, ticker, kickWrap, frozenTag);
  const renderKick = () => {
    kickDot.style.left = `${50 + kick.spin * 38}%`;
    kickDot.style.top = `${50 + kick.lift * 38}%`;
    const v = kick.lift < -0.4 ? 'Üstten: SERT ve alçak' : kick.lift > 0.75 ? 'En alttan: AŞIRTMA' : kick.lift > 0.3 ? 'Alttan: havalı' : 'Ortadan: düz';
    const f = Math.abs(kick.spin) > 0.25 ? (kick.spin > 0 ? ' · ↶ sola falso' : ' · ↷ sağa falso') : '';
    kickLbl.textContent = v + f;
  };
  const kickAt = (e: PointerEvent) => {
    const b = kickBall.getBoundingClientRect();
    let x = ((e.clientX - b.left) / b.width - 0.5) / 0.38, y = ((e.clientY - b.top) / b.height - 0.5) / 0.38;
    const L = Math.hypot(x, y);
    if (L > 1) { x /= L; y /= L; }
    kick.spin = Math.round(x * 20) / 20; kick.lift = Math.round(y * 20) / 20;
    chip = kick.lift > 0.78;
    renderKick();
  };
  kickBall.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); kickBall.setPointerCapture(e.pointerId); kickAt(e); });
  kickBall.addEventListener('pointermove', (e) => { if (kickBall.hasPointerCapture(e.pointerId)) kickAt(e); });
  renderKick();
  /** Basılı tut-bırak şutlarda hedef kaleye nişan: falso/vuruş noktası hesaba katılır, top çizgide gider. */
  const chargeAim = (s: MomentState, power: number) => {
    if (mouse.y < 3) { const d = solveAim(s, mouse.x, { power, curve: kCurve, chip, lift: kick.lift, spin: kick.spin }); return { x: s.ball.x + d.dirX, y: s.ball.y + d.dirY }; }
    return { x: mouse.x, y: mouse.y };
  };
  const score = h('span', { class: 'sb-score' }, '0 - 0');
  const minute = h('span', { class: 'sb-min' }, "0'");
  const crest = (c: typeof home) => h('span', { class: 'crest', style: `background:${c.col[0]};color:${c.col[1]};border-color:${c.col[1]};width:32px;height:32px` }, c.short);
  const scoreboard = h('div', { class: 'scoreboard' },
    h('span', { class: 'sb-team' }, crest(home), h('span', { class: 'hide-sm' }, home.name)), score, minute, h('span', { class: 'sb-team' }, h('span', { class: 'hide-sm' }, away.name), crest(away)),
    h('div', { class: 'sb-meta' }, `🏟️ ${home.stadium} · ${lm.atm.attendance.toLocaleString('tr-TR')} / ${home.cap.toLocaleString('tr-TR')} seyirci (%${Math.round(lm.atm.fill * 100)}) `, lm.imp.tags.map((t) => badge(t, t === 'DERBİ' ? 'red' : 'gold'))),
    h('div', { class: 'sb-meta' }, `${lm.cond.label} · 🟨 Hakem: ${lm.ref.name}`),
    pm.kind !== 'league' ? h('div', { class: 'sb-meta' }, badge(pm.title, 'gold'), lm.opts.knockout ? ' · eşitlikte uzatma + penaltılar' : '') : null);
  const xgLine = h('div', { class: 'small muted' }, 'xG 0.00 - 0.00');
  const touch = h('div', { class: 'card' });
  const feed = h('ul', { class: 'feed' });
  const userBox = h('div', { class: 'card' });
  const varBox = h('div', { class: 'card' }, h('h3', null, '🖥️ VAR'), h('div', { class: 'small muted' }, 'Henüz inceleme yok.'));
  const side = h('aside', { class: 'side' }, h('button', { class: 'btn small side-close', onclick: () => side.classList.remove('open') }, '✕ Kapat'), userBox, touch,
    h('div', { class: 'card' }, h('h3', null, '📣 Atmosfer'), h('div', { class: 'small' }, `Doluluk %${Math.round(lm.atm.fill * 100)} · Meşale yoğunluğu %${Math.round(lm.atm.flareIntensity * 100)}`), lm.atm.choreo.length ? h('div', { class: 'small' }, 'Koreografi: ', lm.atm.choreo.map((c) => `${c.team === 'home' ? home.short : away.short} ${c.kind}`).join(', ')) : null),
    varBox, h('div', { class: 'card' }, h('h3', null, 'Maç Akışı'), feed));
  const controls = h('div', { class: 'controls' });
  const root = h('div', { class: 'match' }, scoreboard, h('div', { class: 'match-body' }, pitchWrap, side), controls);

  const r = new Renderer(canvas, lm.atm, { home: home.col, away: away.col, homeShort: home.short, awayShort: away.short, userTeam: lm.userSide, stadium: stadiumFor(home.id, home.col, home.cap), stadiumName: home.stadium });
  if (import.meta.env.DEV) {
    // yalnızca geliştirme: ?wx=hava,zemin,saat (ör. ?wx=kar,karli,gece) görsel test için
    const q = new URLSearchParams(location.search).get('wx');
    if (q) { const [weather, pitch, kickoff] = q.split(','); Object.assign(lm.cond, { weather, pitch: pitch || lm.cond.pitch, kickoff: kickoff || lm.cond.kickoff }); }
    // ?so=1 → golsüz maç (uzatma + penaltı akışını test etmek için)
    if (new URLSearchParams(location.search).get('so')) { lm.lambdas = [0, 0]; lm.momentMinutes = []; }
  }
  if (app.quick) lm.quickShootout(app.quick === 'frikik');
  r.setConditions(lm.cond);
  r.armband = lm.captain;
  const audio = new CrowdAudio();
  let muted = false;
  try { muted = localStorage.getItem('yf-mute') === '1'; } catch { /* depolama yok */ }
  audio.muted = muted;
  const startAudio = () => { audio.start(); };
  window.addEventListener('pointerdown', startAudio, { once: true });
  window.addEventListener('keydown', startAudio, { once: true });
  const muteBtn = h('button', { class: 'btn small', onclick: () => { muted = !muted; audio.setMuted(muted); audio.start(); muteBtn.textContent = muted ? '🔇 Ses kapalı' : '🔊 Tribün sesi'; try { localStorage.setItem('yf-mute', muted ? '1' : '0'); } catch { /* yok */ } } }, muted ? '🔇 Ses kapalı' : '🔊 Tribün sesi');
  let mode: Mode = 'hold';
  let holdT = 2.2; // açılış: stadyum tanıtımı
  let speed = lm.status === 'out' ? 2 : 0;
  let acc = 0;
  let phase = 0;
  // maç akışı sahneleri (ara pas, kontra, orta, çalım, hızlı koşu, defansa yardım)
  const flow = new FlowScene({ team: lm.userSide, on: lm.userOn, pos: lm.user.pos, num: lm.user.id % 30 + 1 });
  const flowCols = { home: home.col as [string, string], away: away.col as [string, string] };
  let sceneT = 0;
  const playScene = (team: 'home' | 'away', goal = false) => {
    // süren bir hücum sahnesini (gol değilse) yarıda kesme
    if (!goal && flow.kind !== 'buildup' && flow.beats.length && sceneT < 3.5) return;
    const mineAtt = team === lm.userSide;
    if (!goal && !mineAtt && lm.userOn && (lm.role === 'derin' || Math.random() < 0.35)) flow.start('defend', team);
    else flow.start(pickScene(Math.random(), { userTeamAttacking: mineAtt, userOn: lm.userOn }), team, { goal });
    sceneT = 0;
  };
  const drawFlow = (dt: number) => {
    flow.setUser(lm.userOn);
    sceneT += dt;
    // uzun süre sadece pas yapılıyorsa ara sıra bir hücum sahnesi
    if (flow.kind === 'buildup' && sceneT > 7 && mode === 'flow') playScene(Math.random() < 0.55 ? lm.userSide : lm.userSide === 'home' ? 'away' : 'home');
    flow.update(dt * 0.8);
    flow.draw(r, flowCols);
  };
  let homeAtt = true;
  let st: MomentState | null = null;
  let stKind: MomentKind = 'open';
  let doneT = 0;
  let chip = false;
  let varEv: Extract<LiveEvent, { type: 'var' }> | null = null;
  let varT = 0;
  let varKey = '';
  let raf = 0;
  let last = performance.now();
  // penaltı atışları
  let soAi = false;
  let soAiT = 0;
  let soShot = false;
  if (lm.atm.flareIntensity > 0.55) r.flares('home', 10);

  // ---------------------------------------------------------------- UI yardımcıları
  const say = (t: string, imp = false) => {
    ticker.textContent = t;
    feed.prepend(h('li', { class: imp ? 'imp' : '' }, `${lm.minuteLabel()} ${t}`));
    while (feed.children.length > 40) feed.lastChild!.remove();
  };
  const bigFlash = (t: string) => { flash.replaceChildren(h('span', null, t)); setTimeout(() => flash.replaceChildren(), 1800); };
  const refreshUser = () => {
    userBox.replaceChildren(h('h3', null, `${lm.user.fn} ${lm.user.ln}`),
      h('div', { class: 'small muted' }, lm.status === 'out' ? 'Kadroda değil' : lm.userOn ? 'Sahada' : lm.status === 'sub' && !lm.userLeave ? `Yedek — giriş ~${lm.userEnter}'` : 'Oyun dışı'),
      bar('Kondisyon', lm.userFit),
      h('div', { class: 'flowbar' }, h('span', { class: 'small' }, `Akış: ${lm.flowLabel}`), h('div', { class: 'flowtrack' }, h('div', { class: 'flowfill', style: `left:${lm.flow < 0 ? 50 + lm.flow / 2 : 50}%;width:${Math.abs(lm.flow) / 2}%;background:${lm.flow >= 0 ? '#ffb000' : '#5aa0ff'}` }))),
      h('div', { class: 'small' }, `Puan ${lm.minutesPlayed || lm.userOn ? lm.userRating || '6.0' : '-'} · Gol ${lm.us.goals} · Asist ${lm.us.assists} · Şut ${lm.us.shots}/${lm.us.onTarget} · xG ${lm.userXg.toFixed(2)}`),
      lm.user.sig ? h('div', { class: 'small muted' }, `${SIGS[lm.user.sig].icon} İmza: ${SIGS[lm.user.sig].label}`) : '',
      lm.userCard ? h('div', { class: 'small' }, lm.userCard === 'Y' ? '🟨 Sarı kartın var — dikkat!' : '🟥 Oyundan atıldın') : '',
      xgLine);
    xgLine.textContent = `Takım xG: ${home.short} ${lm.xg[0].toFixed(2)} - ${lm.xg[1].toFixed(2)} ${away.short} · Şut ${lm.shots[0]}-${lm.shots[1]}`;
    r.tense = lm.flow <= -40 ? Math.min(1, (-lm.flow - 30) / 60) : 0;
    refreshTouch();
  };
  let touchKey = '';
  const refreshTouch = () => {
    const key = `${lm.userOn}|${lm.tactic[lm.userSide]}|${lm.role}|${lm.canDissent}|${lm.minute - lm.lastTalk < 8}`;
    if (key === touchKey) return;
    touchKey = key;
    const tacticBtns = (Object.keys(TACTIC_TR) as Tactic[]).map((t) => h('button', { class: `btn small ${lm.tactic[lm.userSide] === t ? 'on' : ''}`, disabled: !lm.userOn || lm.minute - lm.lastTalk < 8, onclick: () => { const res = lm.suggestTactic(t); say(res.text, true); pump(); } }, TACTIC_TR[t]));
    const roleBtns = (Object.keys(ROLE_TR) as Role[]).map((ro) => h('button', { class: `btn small ${lm.role === ro ? 'on' : ''}`, disabled: !lm.userOn, onclick: () => { lm.changeRole(ro); pump(); } }, ROLE_TR[ro]));
    touch.replaceChildren(h('h3', null, '📋 Saha Kenarı'),
      h('div', { class: 'small muted' }, `Takım taktiği: ${TACTIC_TR[lm.tactic[lm.userSide]]} · Rolün: ${ROLE_TR[lm.role]}`),
      h('div', { class: 'small' }, 'Hocaya öner:'), h('div', { class: 'btnrow' }, ...tacticBtns),
      h('div', { class: 'small' }, 'Rolünü değiştir:'), h('div', { class: 'btnrow' }, ...roleBtns),
      h('div', { class: 'btnrow' }, h('button', { class: `btn small ${lm.canDissent ? 'alert' : ''}`, disabled: !lm.canDissent, onclick: () => { const t = lm.doDissent(); if (/itiraz/i.test(t) || /hakem/i.test(t)) audio.whistles(); pump(); } }, lm.captain ? '🗣️ Kaptan olarak hakemle konuş' : '🗣️ Hakeme itiraz et'), muteBtn));
  };
  const refreshScore = () => { score.textContent = `${lm.hg} - ${lm.ag}`; minute.textContent = lm.minuteLabel(); };

  const flowControls = () => {
    kickWrap.hidden = true; frozenTag.hidden = true; hdrCard.hidden = true;
    controls.replaceChildren(
      ...['▶ 1x', '⏩ 2x', '⏭ 4x'].map((label, i) => h('button', { class: `btn small ${speed === i ? 'on' : ''}`, onclick: () => { speed = i; flowControls(); } }, label)),
      h('button', { class: 'btn small', onclick: skipToEnd }, '⏩ Sona atla (otomatik)'),
      h('button', { class: 'btn small side-toggle', onclick: () => side.classList.add('open') }, '📋 Saha kenarı'),
      h('div', { class: 'hint' }, lm.status === 'out' ? 'Bu maçta oynamıyorsun — izliyorsun.' : 'Top sana geldiğinde oyun duracak ve kontrol sende olacak.'));
  };
  const momentControls = () => {
    const s = st!;
    const btns: HTMLElement[] = [];
    if (stKind === 'open') {
      s.mates.forEach((m, i) => btns.push(h('button', { class: 'btn small', onclick: () => userPass(s, i) }, `${i + 1}: ${m.name}'e pas`)));
      btns.push(h('button', { class: 'btn small', onclick: () => requestReturn(s) }, '🙋 Pas iste'));
      btns.push(h('button', { class: 'btn skill-btn', onclick: () => { userDribble(s); r.hint = false; } }, '🌀 Çalım at'));
    }
    if (stKind === 'header') {
      const cur = s.aerial ?? 'header';
      const opt = (m: 'header' | 'bicycle' | 'dive', label: string) => h('button', { class: `btn skill-btn ${cur === m ? 'on' : ''}`, onclick: () => { setAerial(s, m); momentControls(); } }, label);
      btns.push(opt('header', '🗣️ Kafa'), opt('dive', '🐟 Balıklama'), opt('bicycle', '🤸 Rövaşata'));
    }
    if (stKind !== 'header') {
      // telefon için: basılı tut = güç topla, bırak = vur
      const shootBtn = (label: string, side: -1 | 1) => {
        const b = h('button', { class: 'btn shoot-btn' }, label);
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          if (!st || st.done) return;
          mouse = { x: 34 + side * 2.9, y: -0.2 };
          kCurve = stKind === 'freekick' ? -side * 0.5 : 0;
          charge = 0;
          r.hint = false;
          b.setPointerCapture(e.pointerId);
        });
        const release = () => {
          if (charge < 0 || !st) return;
          const pw = Math.min(1, Math.max(0.35, charge)), ta = chargeAim(st, pw);
          userShoot(st, { dirX: ta.x - st.ball.x, dirY: ta.y - st.ball.y, power: pw, curve: kCurve, chip, lift: kick.lift, spin: kick.spin });
          charge = -1; kCurve = 0; aim = null;
        };
        b.addEventListener('pointerup', release);
        b.addEventListener('pointercancel', release);
        return b;
      };
      btns.unshift(shootBtn('⚽ Sol köşeye ŞUT', -1), shootBtn('ŞUT sağ köşeye ⚽', 1));
    }
    if (stKind !== 'header') btns.push(h('button', { class: `btn small ${chip ? 'on' : ''}`, onclick: () => { chip = !chip; kick.lift = chip ? 0.9 : 0.1; renderKick(); momentControls(); } }, chip ? '⤴ Aşırtma AÇIK' : '⤴ Aşırtma'));
    const hints: Record<MomentKind, string> = {
      open: 'ŞUT: basılı tut-bırak. 🌀 Çalım: önündeki savunmacıyı geç (önün boşsa hızlanırsın). Arkadaşına dokun: pas. Boş alana dokun: koş.',
      freekick: 'ŞUT düğmesini basılı tut ve bırak (otomatik falso), ya da topu sürükleyip çizgiyi kavisli çiz.',
      penalty: 'Köşe düğmesini basılı tut ve bırak, ya da topu köşeye sürükle. Kaleci bir tarafa atlayacak…',
      header: 'Oyuncun pembe halkaya koşuyor. Vuruşu seç: Kafa (dengeli), Balıklama (alçak top, geniş erişim), Rövaşata (yüksek top, riskli ama sert). Kaleye dokun: hedef.',
    };
    controls.replaceChildren(...btns, h('div', { class: 'hint' }, hints[stKind]));
  };

  // ---------------------------------------------------------------- olay işleme
  /** Pozisyon başında oyun durur; oyuncu dokununca (veya bir tuşa basınca) devam eder. */
  let paused = false;
  let hdrFrozen = false, hdrDone = false;
  const showHdrCard = () => {
    const s = st!;
    const eta = crossEta(s);
    const z = eta ? Math.max(0, eta.z) : 1.8;
    const cur = s.aerial ?? 'header';
    const opt = (m: 'header' | 'bicycle' | 'dive', label: string, note: string) => h('button', { class: `btn skill-btn ${cur === m ? 'on' : ''}`, onclick: (e: Event) => { e.stopPropagation(); setAerial(s, m); showHdrCard(); momentControls(); } }, h('b', null, label), h('small', null, note));
    hdrCard.replaceChildren(
      h('b', null, '🗣️ VURUŞ ANI'),
      h('span', null, `Zaman durdu · top ~${z.toFixed(1)} m yükseklikte. Vuruşu seç, sonra kalede hedefe dokun.`),
      h('div', { class: 'btnrow' }, opt('header', '🗣️ Kafa', 'dengeli'), opt('dive', '🐟 Balıklama', 'alçak, uzun erişim'), opt('bicycle', '🤸 Rövaşata', 'yüksek, sert, zor')),
      h('button', { class: 'btn primary', onclick: (e: Event) => { e.stopPropagation(); resumeHeader(); } }, '▶ Vur (mevcut hedef)'));
    hdrCard.hidden = false;
  };
  const resumeHeader = () => { hdrFrozen = false; hdrDone = true; hdrCard.hidden = true; if (st) setAerial(st, st.aerial ?? 'header'); };
  const READY_TXT: Record<MomentKind, [string, string]> = {
    open: ['⚽ TOP SENDE!', 'Sarı halkalı oyuncu sensin. Başlamak için ekrana dokun.'],
    freekick: ['🎯 FRİKİK SENDE!', 'Barajın üstünden vur. Başlamak için ekrana dokun.'],
    penalty: ['⚽ PENALTI SENDE!', 'Köşeni seç. Başlamak için ekrana dokun.'],
    header: ['🗣️ ORTA GELİYOR!', 'Pembe halka topun düşeceği yer; oyuncun oraya kendisi koşar. Kaleye dokunup kafa hedefini seç.'],
  };
  const setPaused = (on: boolean, kind: MomentKind = 'open') => {
    paused = on;
    r.hint = !on && kind !== 'header' && mode === 'moment';
    readyCard.hidden = !on;
    if (on) {
      const [t, sub] = READY_TXT[kind];
      readyCard.replaceChildren(h('b', null, t), h('span', null, sub), h('button', { class: 'btn primary', onclick: (e: Event) => { e.stopPropagation(); setPaused(false); } }, '▶ Başla'));
    }
  };
  controls.addEventListener('pointerdown', () => { if (paused) setPaused(false); }, true);
  const startMoment = (kind: MomentKind) => {
    const cast = lm.momentCast();
    st = createMoment(kind, lm.momentPos, lm.momentSkills(kind), lm.user.id % 30 + 1, lm.user.ln, cast.mates, cast.defs, cast.gk, (w.rng ^ (lm.minute * 7919) ^ Math.floor(performance.now())) | 0, lm.momentCond);
    stKind = kind;
    chip = false;
    kick.lift = kind === 'freekick' ? 0.25 : 0.1; kick.spin = kind === 'freekick' ? 0.5 : 0; renderKick();
    hdrFrozen = false; hdrDone = false; hdrCard.hidden = true;
    doneT = 0;
    mode = 'moment';
    momentControls();
    edge.hidden = false;
    setPaused(true, kind);
    try { navigator.vibrate?.([120, 60, 120]); } catch { /* titreşim yok */ }
  };
  const handle = (ev: LiveEvent): boolean => {
    switch (ev.type) {
      case 'text': say(ev.text, ev.important); return false;
      case 'goal':
        refreshScore();
        if (ev.team === 'home' || ev.team === lm.userSide) audio.roar(); else audio.groan();
        bigFlash(ev.byUser ? 'GOOOL!' : 'GOL!');
        r.confetti(ev.team);
        if (ev.team === 'home' && lm.atm.flareIntensity > 0.3) r.flares('home', 8);
        if (ev.team === 'away' && lm.imp.derby) r.flares('away', 6);
        // senin attığın gol pozisyonda zaten oynandı; diğer goller sahnede canlandırılır
        if (!ev.byUser) { playScene(ev.team, true); mode = 'hold'; holdT = 4.6; }
        else { mode = 'hold'; holdT = 2.2; }
        return true;
      case 'flares': r.flares(ev.team); return false;
      case 'card':
        if (ev.user) bigFlash(ev.kind === 'Y' ? '🟨 SARI KART' : '🟥 KIRMIZI KART');
        audio.referee(1);
        if (ev.team !== lm.userSide || ev.user) audio.whistles();
        return ev.user;
      case 'chance': audio.groan(); r.excite = Math.min(1, r.excite + 0.3); playScene(ev.team); return false;
      case 'invader': r.startInvader(); mode = 'hold'; holdT = 6; return true;
      case 'et': audio.referee(2, true); bigFlash('UZATMALAR!'); mode = 'hold'; holdT = 2.5; homeAtt = !homeAtt; return true;
      case 'shootout': audio.referee(3, true); bigFlash(lm.fkDuel ? 'FRİKİK DÜELLOSU!' : 'PENALTILAR!'); mode = 'shootout'; setTimeout(startKick, 1600); shootoutControls(); renderTracker(); return true;
      case 'half': audio.referee(2, true); bigFlash(lm.half >= 4 ? 'UZATMA DEVRESİ' : 'DEVRE ARASI'); mode = 'hold'; holdT = 2.5; homeAtt = !homeAtt; return true;
      case 'full': audio.referee(3, true); endMatch(); return true;
      case 'moment': startMoment(ev.kind); return true;
      case 'var': if (ev.decision.overturned) audio.whistles(); varEv = ev; varT = 0; mode = 'var'; controls.replaceChildren(h('button', { class: 'btn small', onclick: () => { varT = 99; } }, 'İncelemeyi geç'), h('div', { class: 'hint' }, 'VAR inceleme yapıyor…')); return true;
    }
  };
  const pump = () => {
    while (lm.queue.length) {
      const ev = lm.queue.shift()!;
      if (handle(ev)) { refreshScore(); refreshUser(); return true; }
    }
    refreshScore();
    refreshUser();
    return false;
  };

  // ---------------------------------------------------------------- penaltı atışları
  function renderTracker() {
    const so = lm.shootout;
    if (!so) return;
    const row = (side: 'home' | 'away') => {
      const ks = so.kicks.filter((k) => k.side === side);
      const dots = ks.map((k) => h('span', { class: `so-dot ${k.scored ? 'in' : 'out'}`, title: k.name }, k.scored ? '✓' : '✗'));
      for (let i = ks.length; i < 5; i++) dots.push(h('span', { class: 'so-dot' }, ''));
      const c = side === 'home' ? home : away;
      return h('div', { class: 'so-row' }, h('b', null, c.short), ...dots, h('b', { class: 'so-score' }, String(so.score[side === 'home' ? 0 : 1])));
    };
    const k = lm.nextKicker();
    overlay.replaceChildren(h('div', { class: 'so-ui' }, h('div', { class: 'so-head' }, lm.fkDuel ? '🎯 FRİKİK DÜELLOSU' : '⚽ PENALTI ATIŞLARI'), row('home'), row('away'),
      k ? h('div', { class: 'so-next' }, k.isUser ? (lm.fkDuel ? '👉 Sıra sende! Barajın üstünden kavisli çiz.' : '👉 Sıra sende! Köşeyi seç, sürükle ve bırak.') : `Sıradaki: ${k.taker?.ln ?? '?'} (${(k.side === 'home' ? home : away).short})`) : null));
  }
  function shootoutControls() {
    controls.replaceChildren(h('button', { class: 'btn small', onclick: () => { st = null; lm.simulateShootout(lm.fkDuel ? skillsOf(lm.user).shooting / 300 + 0.05 : skillsOf(lm.user).shooting / 120 + 0.05); r.col.userTeam = lm.userSide; renderTracker(); endMatch(); } }, '⏩ Atışları simüle et'),
      h('div', { class: 'hint' }, 'Takım arkadaşların ve rakipler sırayla atıyor. Sıra sana gelince kontrol sende.'));
  }
  function startKick() {
    if (mode !== 'shootout') return;
    const k = lm.nextKicker();
    renderTracker();
    if (!k || !k.taker) { r.col.userTeam = lm.userSide; endMatch(); return; }
    r.col.userTeam = k.side;
    const t = k.taker;
    r.takerLabel = k.isUser ? null : t.ln;
    const kk: MomentKind = lm.fkDuel ? 'freekick' : 'penalty';
    st = createMoment(kk, 'ST', k.isUser ? lm.momentSkills(kk) : { ...skillsOf(t), fit: 100, flow: 0 }, (Math.abs(t.id) % 30) + 1, t.ln, [], lm.fkDuel ? lm.shootoutWall(k.side) : [], lm.shootoutKeeper(k.side), (w.rng ^ (lm.shootout!.kicks.length * 977) ^ Math.floor(performance.now())) | 0, lm.momentCond);
    stKind = kk;
    doneT = 0;
    soAi = !k.isUser;
    soShot = false;
    soAiT = 1.1;
    if (k.isUser) { chip = false; momentControls(); bigFlash('SIRA SENDE!'); } else shootoutControls();
  }
  const aiShoot = () => {
    if (!st) return;
    if (lm.fkDuel) {
      // YZ frikiği: kalecinin uzak köşesine, barajın üstünden falsolu
      const corner = st.ball.x < 34 ? 1 : -1;
      const side = Math.random() < 0.7 ? corner : -corner;
      const tx = 34 + side * (2.6 + Math.random() * 0.9);
      userShoot(st, { dirX: tx - st.ball.x, dirY: -0.2 - st.ball.y, power: 0.6 + Math.random() * 0.3, curve: -side * (0.25 + Math.random() * 0.45), chip: false });
      soShot = true;
      return;
    }
    const side = Math.random() < 0.5 ? -1 : 1;
    const tx = 34 + side * (1.2 + Math.random() * 2.3) * (Math.random() < 0.15 ? 0.1 : 1);
    const ty = -0.2;
    userShoot(st, { dirX: tx - st.ball.x, dirY: ty - st.ball.y, power: 0.62 + Math.random() * 0.3, curve: (Math.random() - 0.5) * 0.4, chip: Math.random() < 0.04 });
    soShot = true;
  };
  const kickDone = () => {
    const res = st!.done!;
    const scored = res.outcome === 'goal';
    const k = lm.recordKick(scored);
    st = null;
    r.takerLabel = null;
    if (k) {
      if (scored) { if (k.side === lm.userSide) audio.roar(); else audio.groan(); } else if (k.side === lm.userSide) audio.groan(); else audio.roar();
      bigFlash(scored ? 'GOL!' : k.user ? 'KAÇTI…' : lm.fkDuel ? 'BARAJ / KURTARIŞ!' : 'KURTARDI / KAÇTI!');
    }
    renderTracker();
    if (lm.shootout?.done) {
      r.col.userTeam = lm.userSide;
      const won = (lm.shootout.score[0] > lm.shootout.score[1]) === (lm.userSide === 'home');
      if (won) r.confetti(lm.userSide);
      setTimeout(endMatch, 1400);
      mode = 'hold'; holdT = 99;
      return;
    }
    setTimeout(startKick, 900);
  };

  function skipToEnd() {
    let guard = 0;
    while (!lm.finished && guard++ < 500) {
      if (lm.shootout) { if (!lm.shootout.done) lm.simulateShootout(lm.fkDuel ? skillsOf(lm.user).shooting / 300 + 0.05 : skillsOf(lm.user).shooting / 120 + 0.05); r.col.userTeam = lm.userSide; break; }
      lm.tick();
      while (lm.queue.length) {
        const ev = lm.queue.shift()!;
        if (ev.type === 'moment') {
          const cast = lm.momentCast();
          const s = createMoment(ev.kind, lm.momentPos, lm.momentSkills(ev.kind), 9, lm.user.ln, cast.mates, cast.defs, cast.gk, guard * 131 + 7, lm.momentCond);
          lm.applyMoment(ev.kind, autoPlay(s));
        } else if (ev.type === 'text' && ev.important) say(ev.text, true);
      }
    }
    refreshScore();
    endMatch();
  }

  function endMatch() {
    if (mode === 'ended') return;
    mode = 'ended';
    const rep = lm.finished && w.user.lastReport && w.user.lastReport.week === w.week && w.user.lastReport.season === w.season ? w.user.lastReport : lm.finish();
    refreshScore();
    bigFlash('MAÇ SONU');
    controls.replaceChildren(h('button', { class: 'btn primary', onclick: finishAndLeave }, 'Devam →'));
    setTimeout(() => modal(`${rep.home} ${rep.hg} - ${rep.ag} ${rep.away}`, h('div', null,
      h('p', null, rep.minutes ? `Puanın: ${rep.userRating} · ${rep.userGoals} gol · ${rep.userAssists} asist · ${rep.minutes} dakika` : 'Bu maçta süre almadın.'),
      rep.pens ? h('p', null, badge(`Penaltılar ${rep.pens[0]}-${rep.pens[1]}`, 'gold'), ' ', lm.shootout?.kicks.map((k) => `${k.name} ${k.scored ? '✓' : '✗'}`).join(' · ') ?? '') : rep.et ? h('p', null, badge('Uzatmalarda bitti', 'gold')) : null,
      h('p', { class: 'small muted' }, `Goller: ${rep.scorers.map((s) => `${s.name} ${s.minute}'`).join(', ') || '—'}`),
      h('p', { class: 'small' }, `xG ${rep.xg?.[0] ?? 0} - ${rep.xg?.[1] ?? 0} · Şut ${rep.shots?.[0] ?? 0}-${rep.shots?.[1] ?? 0}${rep.minutes ? ` · Senin xG'n ${rep.userXg ?? 0}` : ''}${rep.sigGoals ? ` · ✨ ${rep.sigGoals} imza golü` : ''}${rep.userCard ? (rep.userCard === 'Y' ? ' · 🟨' : ' · 🟥') : ''}`),
      h('p', { class: 'small muted' }, `${rep.conditions ?? ''} · Hakem: ${rep.referee ?? ''}`),
      rep.varLog.length ? h('div', null, h('b', null, 'VAR kararları'), h('ul', { class: 'news' }, rep.varLog.map((v) => h('li', null, `${v.minute}' ${v.onField} → ${v.final}${v.ofr ? ' (monitör)' : ''}`)))) : null,
      h('b', null, '📺 Yorumcular'), rep.pundits.slice(0, 3).map((p) => h('p', { class: 'small' }, h('b', null, p.name), `: “${p.text}”`)),
      postInterview(rep)),
    [{ label: 'Devam', kind: 'primary', onClick: finishAndLeave }]), 900);
  }
  function postInterview(rep: MatchReport): HTMLElement | null {
    if (pm.kind === 'intl' || !w.locker || w.locker.postDone === lm.key) return null;
    const iv = postMatchInterview(w, rep);
    const box = h('div', { class: 'press-box' });
    box.append(h('b', null, '🎤 Karma bölge — muhabir soruyor:'), h('p', { class: 'small' }, `“${iv.question}”`),
      h('div', { class: 'press-answers' }, iv.answers.map((a) => h('button', { class: 'btn small', onclick: () => { const t = givePostInterview(w, rep, lm.key, a.tone); box.replaceChildren(h('p', { class: 'small' }, `${TONE_TR[a.tone].icon} “${a.text}”`), h('p', { class: 'small muted' }, t)); } }, `${TONE_TR[a.tone].icon} ${a.text}`))));
    return box;
  }
  let left = false;
  function finishAndLeave() {
    if (left) return;
    left = true;
    if (app.quick) { app.quick = null; app.world = null; document.querySelectorAll('.modal-wrap').forEach((m) => m.remove()); show(menuScreen); return; }
    if (pm.kind === 'jubilee') {
      completePending(w, pm, lm);
      app.special = null;
      retireUser(w);
      autosave();
      document.querySelectorAll('.modal-wrap').forEach((m) => m.remove());
      show(legacyScreen);
      return;
    }
    if (pm.kind === 'league') playWeek(w, { userMatchPlayed: true });
    else completePending(w, pm, lm);
    autosave();
    document.querySelectorAll('.modal-wrap').forEach((m) => m.remove());
    show(isSeasonOver(w) && !pendingMatch(w) && pm.kind === 'league' ? seasonEndScreen : hubScreen);
  }

  // ---------------------------------------------------------------- VAR çizimi
  const drawVarOverlay = (dt: number) => {
    const ev = varEv!;
    varT += dt;
    const d = ev.decision;
    const t1 = 1.4, t2 = 4.2, t3 = d.ofr ? 5.8 : t2, t4 = t3 + 2.2;
    if (varT < t2 && ev.incident.scene) r.drawVar(ev.incident.scene, Math.max(0, (varT - t1) / (t2 - t1)), ev.incident.team);
    else if (ev.incident.scene) r.drawVar(ev.incident.scene, 1, ev.incident.team);
    const key = `${varT < t1 ? 0 : varT < t2 ? 1 : varT < t3 ? 2 : 3}`;
    if (key !== varKey) {
    varKey = key;
    const head = h('div', { class: 'var-head' }, '▣ VAR KONTROLÜ', h('small', null, `${VAR_KIND_TR[ev.incident.kind]} · ${varT < t1 ? 'AVAR görüntüleri inceliyor…' : d.camera}`));
    let foot: HTMLElement | null = null;
    if (varT >= t2 && varT < t3) foot = h('div', { class: 'var-foot' }, h('div', { class: 'monitor' }, '🖥️ Hakem saha kenarındaki monitöre gidiyor (OFR)…'));
    else if (varT >= t3) foot = h('div', { class: 'var-foot' }, h('div', { class: `var-decision ${d.overturned && /İPTAL|KIRMIZI/.test(d.title) ? 'no' : ''}` }, d.title), h('div', { class: 'var-sub' }, d.detail));
    else if (varT >= t1 && ev.incident.kind === 'offside' && ev.incident.marginCm != null) foot = h('div', { class: 'var-foot' }, h('div', { class: 'var-sub' }, 'Kalibre ofsayt çizgileri çekiliyor…'));
    overlay.replaceChildren(h('div', { class: 'var-ui' }, head, h('div'), foot));
    }
    if (varT >= t4) {
      overlay.replaceChildren();
      varBox.replaceChildren(h('h3', null, '🖥️ VAR'), h('table', null, lm.varLog.map((v) => h('tr', null, h('td', null, `${v.minute}'`), h('td', { class: 'small' }, v.final)))));
      say(`VAR kararı: ${d.title}`, true);
      if (d.outcome === 'redCard' || d.outcome === 'redStands') bigFlash('KIRMIZI KART');
      varEv = null;
      varKey = '';
      mode = 'flow';
      flowControls();
      pump();
    }
  };

  // ---------------------------------------------------------------- girdi
  let drag: null | { mode: 'aim' | 'move' | 'head'; sx: number; sy: number; pts: { x: number; y: number }[]; wx: number; wy: number } = null;
  let aim: { active: boolean; x: number; y: number; power: number; curve: number; chip: boolean; lift?: number; spin?: number } | null = null;
  const local = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(); return { cx: e.clientX - b.left, cy: e.clientY - b.top }; };
  const computeAim = () => {
    if (!drag || drag.pts.length < 2 || !st) return;
    const a = drag.pts[0], b = drag.pts[drag.pts.length - 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const L = Math.hypot(dx, dy);
    const size = Math.min(canvas.clientWidth, canvas.clientHeight);
    const power = Math.min(1, L / (size * 0.42));
    let dev = 0;
    for (const p of drag.pts) {
      const c = ((p.x - a.x) * dy - (p.y - a.y) * dx) / (L || 1);
      if (Math.abs(c) > Math.abs(dev)) dev = c;
    }
    const curve = Math.max(-1, Math.min(1, (-dev / (L || 1)) * 2.6));
    const wa = r.toWorld(a.x, a.y), wb = r.toWorld(b.x, b.y);
    aim = { active: L > 6, x: st.ball.x + (wb.x - wa.x), y: st.ball.y + (wb.y - wa.y), power, curve, chip, lift: kick.lift, spin: kick.spin };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (paused) { setPaused(false); return; }
    if (!controlling() || !st || st.done) return;
    canvas.setPointerCapture(e.pointerId);
    const { cx, cy } = local(e);
    const wp = r.toWorld(cx, cy);
    if (stKind === 'header') {
      if (hdrFrozen) { if (wp.y < 4) { setHeaderAim(st, wp.x, wp.y < -0.6 ? 2 : 0.6); resumeHeader(); } return; }
      if (wp.y < 2.5) { setHeaderAim(st, wp.x, wp.y < -0.6 ? 2 : 0.6); drag = { mode: 'head', sx: cx, sy: cy, pts: [], wx: wp.x, wy: wp.y }; }
      else { setMoveTarget(st, wp.x, wp.y); drag = { mode: 'move', sx: cx, sy: cy, pts: [], wx: wp.x, wy: wp.y }; }
      return;
    }
    const ballOwnedOrSet = st.ball.owner === st.user || stKind !== 'open';
    const near = Math.max(4, (44 * r.dpr) / r.s); // parmak için en az ~44 CSS px
    if (ballOwnedOrSet && (Math.hypot(wp.x - st.ball.x, wp.y - st.ball.y) < near || Math.hypot(wp.x - st.user.x, wp.y - st.user.y) < near * 0.8)) {
      r.hint = false; drag = { mode: 'aim', sx: cx, sy: cy, pts: [{ x: cx, y: cy }], wx: wp.x, wy: wp.y }; return; }
    const mi = st.mates.findIndex((m) => Math.hypot(m.x - wp.x, m.y - wp.y) < Math.max(2.4, near * 0.8));
    if (mi >= 0 && st.ball.owner === st.user) { userPass(st, mi); return; }
    if (mi >= 0 && st.ball.owner === st.mates[mi]) { requestReturn(st); return; }
    setMoveTarget(st, wp.x, wp.y);
    drag = { mode: 'move', sx: cx, sy: cy, pts: [], wx: wp.x, wy: wp.y };
  });
  canvas.addEventListener('pointermove', (e) => {
    const { cx, cy } = local(e);
    mouse = r.toWorld(cx, cy);
    if (!drag || !st) return;
    if (drag.mode === 'aim') { drag.pts.push({ x: cx, y: cy }); computeAim(); }
    else if (drag.mode === 'move') { const wp = r.toWorld(cx, cy); setMoveTarget(st, wp.x, wp.y); }
    else if (drag.mode === 'head') { const wp = r.toWorld(cx, cy); setHeaderAim(st, wp.x, wp.y < -0.6 ? 2 : 0.6); }
  });
  const up = () => {
    if (drag?.mode === 'aim' && st && aim && aim.active) userShoot(st, { dirX: aim.x - st.ball.x, dirY: aim.y - st.ball.y, power: aim.power, curve: aim.curve, chip: aim.chip, lift: aim.lift, spin: aim.spin });
    drag = null; aim = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', () => { drag = null; aim = null; });

  function controlling() { return mode === 'moment' || (mode === 'shootout' && !soAi && !!st); }
  // klavye
  let mouse = { x: 34, y: 5 };
  const keys = new Set<string>();
  let charge = -1;
  let kCurve = 0;
  const onKey = (e: KeyboardEvent, down: boolean) => {
    const k = e.key.toLowerCase();
    if (down) keys.add(k); else keys.delete(k);
    if (paused && down) { setPaused(false); return; }
    if (!controlling() || !st) return;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (down && k === 'c') { chip = !chip; kick.lift = chip ? 0.9 : 0.1; renderKick(); momentControls(); }
    if (down && k === 'z') { kick.lift = Math.max(-1, kick.lift - 0.25); chip = kick.lift > 0.78; renderKick(); }
    if (down && k === 'x') { kick.lift = Math.min(1, kick.lift + 0.25); chip = kick.lift > 0.78; renderKick(); }
    if (down && k === 'q') kCurve = Math.max(-1, kCurve - 0.35);
    if (down && k === 'e') kCurve = Math.min(1, kCurve + 0.35);
    if (down && k === 'r') requestReturn(st);
    if (down && k === 'f') userDribble(st);
    if (down && /^[1-4]$/.test(k)) userPass(st, Number(k) - 1);
    if (k === ' ') {
      if (down && charge < 0) charge = 0;
      if (!down && charge >= 0) {
        const pw = Math.min(1, charge), ta = chargeAim(st, pw);
        userShoot(st, { dirX: ta.x - st.ball.x, dirY: ta.y - st.ball.y, power: pw, curve: kCurve, chip, lift: kick.lift, spin: kick.spin });
        charge = -1; kCurve = 0; aim = null;
      }
    }
  };
  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);

  // ---------------------------------------------------------------- döngü
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    r.update(dt);
    audio.update(dt, mode === 'moment' ? Math.min(1, lm.tension + 0.15) : lm.tension, lm.atm.fill > 0.5 && mode !== 'ended');
    phase += dt;
    if (mode === 'hold') {
      holdT -= dt;
      drawFlow(dt);
      if (holdT <= 0) { mode = 'flow'; flowControls(); if (pump()) { /* engelleyici olay */ } }
    } else if (mode === 'flow') {
      acc += side.classList.contains('open') ? 0 : dt; // telefonda saha kenarı açıkken maç duraklar
      drawFlow(dt);
      // yedekteyken (henüz oyuna girmeden) 1x seçiliyse maç hızlı akar; girince normale döner
      const effSpeed = speed === 0 && lm.status === 'sub' && !lm.userOn ? 2 : speed;
      if (acc >= SPEEDS[effSpeed]) {
        acc = 0;
        if (Math.random() < 0.08) homeAtt = !homeAtt;
        lm.tick();
        pump();
      }
    } else if (mode === 'moment' && st) {
      const s = st;
      s.keyVel.x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      s.keyVel.y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      if (charge >= 0) { charge += dt * 0.9; const pw = Math.min(1, Math.max(0.35, charge)), ta = chargeAim(s, pw); aim = { active: true, x: ta.x, y: ta.y, power: pw, curve: kCurve, chip, lift: kick.lift, spin: kick.spin }; }
      const sub = 3;
      // ağır çekim: açık oyunda ve ortada zaman %60 hızda akar (topa vurunca normale döner)
      const flying = s.ball.kind === 'shot' || s.ball.kind === 'header';
      // kaleye yaklaşan şut/kafa ve gol anı sinematik ağır çekimde
      const slow = s.net ? (s.net.t < 1.1 ? 0.35 : 0.8)
        : flying && !s.done && s.ball.vy < 0 && s.ball.y < 7 ? 0.45
        : (stKind === 'open' || stKind === 'header') && !flying ? 0.6 : 1;
      // NSS gibi: top sendeyken (hareket etmiyorsan) zaman tamamen durur
      const hold = !s.done && !s.ball.kind && (s.ball.owner === s.user || stKind === 'freekick' || stKind === 'penalty') && !s.moveTarget && !s.keyVel.x && !s.keyVel.y;
      if (stKind === 'header' && !hdrDone && !hdrFrozen && !paused) { const eta = crossEta(s); if (eta && eta.t < 0.95) { hdrFrozen = true; showHdrCard(); } }
      const frozen = hold || hdrFrozen;
      const showFrozen = hold && stKind === 'open' && !paused;
      if (frozenTag.hidden === showFrozen) frozenTag.hidden = !showFrozen;
      const showKick = !paused && !s.done && stKind !== 'header' && (s.ball.owner === s.user || (stKind !== 'open' && !s.ball.kind));
      if (kickWrap.hidden === showKick) kickWrap.hidden = !showKick;
      if (!paused && !frozen) for (let i = 0; i < sub; i++) step(s, (dt * slow) / sub);
      else if (frozen) { r.update(0); }
      r.drawMoment(s, aim);
      if (s.messageT > 0) ticker.textContent = s.message;
      if (s.done) {
        if (doneT === 0 && s.done.outcome === 'goal' && s.done.scorer === 'user') { r.confetti(lm.userSide); try { navigator.vibrate?.([60, 40, 120]); } catch { /* yok */ } }
        doneT += dt;
        if (doneT > (s.done.outcome === 'goal' ? 3.2 : 1.7)) {
          const res = s.done;
          st = null;
          edge.hidden = true;
          lm.applyMoment(stKind, res);
          mode = 'flow';
          flowControls();
          pump();
        }
      }
    } else if (mode === 'shootout') {
      if (st) {
        const s = st;
        if (soAi && !soShot) { soAiT -= dt; if (soAiT <= 0) aiShoot(); }
        if (!soAi) {
          s.keyVel.x = 0; s.keyVel.y = 0;
          if (charge >= 0) { charge += dt * 0.9; const pw = Math.min(1, Math.max(0.35, charge)), ta = chargeAim(s, pw); aim = { active: true, x: ta.x, y: ta.y, power: pw, curve: kCurve, chip, lift: kick.lift, spin: kick.spin }; }
        }
        for (let i = 0; i < 3; i++) step(s, dt / 3);
        r.drawMoment(s, soAi ? null : aim);
        if (s.done) { doneT += dt; if (doneT > 1.3) kickDone(); }
      } else r.drawOverview(phase * 0.2, homeAtt);
    } else if (mode === 'var' && varEv) {
      drawVarOverlay(dt);
    } else if (mode === 'ended') {
      drawFlow(dt * 0.4);
    }
    raf = requestAnimationFrame(loop);
  };

  const ro = new ResizeObserver(() => r.resize());
  requestAnimationFrame(() => {
    ro.observe(pitchWrap);
    r.resize();
    refreshUser();
    flowControls();
    controls.prepend(h('span', { class: 'small muted' }, `${home.stadium} — `));
    raf = requestAnimationFrame(loop);
  });
  app.cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('pointerdown', startAudio); window.removeEventListener('keydown', startAudio); audio.stop(); };
  return root;
}
