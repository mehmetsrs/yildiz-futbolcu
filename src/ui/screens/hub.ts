import { h, bar, badge, toast, modal } from '../dom';
import { app, show, autosave } from '../app';
import { ATTRS, ATTR_TR, POS_TR, seasonLabel, type World } from '../../core/types';
import { money } from '../../core/util';
import { userPlayer, userClub } from '../../engine/worldGen';
import { ovr, clubTargetOvr } from '../../engine/ratings';
import { standings } from '../../engine/fixtures';
import { playWeek, isSeasonOver } from '../../engine/season';
import { pendingMatch, pendingTeams, simPending } from '../../engine/pending';
import { clubCupStatus, cupTable } from '../../engine/cups';
import { nationName, nationFlag, NATIONS, windowWeeks } from '../../engine/national';
import { TRAINING, LIFESTYLE, EVENTS, CAT_TR, lifestyleOf, attendEvent, type LifestyleCat, train, rest, pressActivity, teamBonding, buyLifestyle, sellLifestyle, acceptOffer, rejectOffer, acceptSponsor, rejectSponsor, terminateContract } from '../../engine/career';
import { skipTraining } from '../../engine/drama';
import { matchImportance } from '../../engine/atmosphere';
import { SIGS, userSetPieceRank, captainOf } from '../../engine/identity';
import { saveWorld, exportFile } from '../../storage/saves';
import { Rng } from '../../core/rng';
import { matchScreen } from './match';
import { seasonEndScreen } from './seasonEnd';
import { menuScreen } from './menu';

const TABS: [string, string][] = [['home', '🏠 Ana Sayfa'], ['player', '👤 Oyuncu'], ['league', '🏆 Lig'], ['club', '🏟️ Kulüp'], ['transfer', '✍️ Transfer'], ['life', '💎 Yaşam'], ['media', '📰 Medya'], ['save', '💾 Kayıt']];

export function hubScreen(): HTMLElement {
  const w = app.world!;
  const p = userPlayer(w);
  const club = userClub(w);
  const content = h('div', { class: 'content' });
  const render = () => {
    content.replaceChildren(({ home, player, league, club: clubTab, transfer, life, media, save } as Record<string, (w: World) => HTMLElement>)[app.tab](w));
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', (t as HTMLElement).dataset.k === app.tab));
  };
  const tabs = h('nav', { class: 'tabs' }, TABS.map(([k, label]) => h('button', { class: 'tab', 'data-k': k, onclick: () => { app.tab = k; render(); } }, label)));
  const top = h('header', { class: 'topbar' },
    club ? h('div', { class: 'crest', style: `background:${club.col[0]};color:${club.col[1]};border-color:${club.col[1]}` }, club.short) : h('div', { class: 'crest' }, '—'),
    h('div', { class: 'who' }, h('b', null, `${p.fn} ${p.ln}`), h('span', { class: 'small muted' }, `${club ? club.name : 'Serbest oyuncu'} · ${POS_TR[p.pos]} · ${p.age} yaş`)),
    h('div', { class: 'stats-mini' },
      h('span', null, 'GEN ', h('b', null, ovr(p))), h('span', null, 'Para ', h('b', null, money(w.user.money))),
      h('span', null, seasonLabel(w.season), ' · H', h('b', null, Math.min(w.week, w.maxWeek)))));
  const root = h('div', { class: 'hub' }, top, tabs, content);
  render();
  return root;
}

const rerender = () => show(hubScreen);

// ------------------------------------------------------------------ ANA SAYFA
function home(w: World): HTMLElement {
  const p = userPlayer(w);
  const club = userClub(w);
  const pm = pendingMatch(w);
  const over = isSeasonOver(w);
  const act = (fn: () => string) => () => { toast(fn(), 'info'); rerender(); };
  let matchCard: HTMLElement;
  if (pm) {
    const [hn, an] = pendingTeams(w, pm);
    let tags: string[];
    let venue: string;
    const intl = pm.kind === 'intl';
    if (pm.kind === 'intl') {
      const nat = w.national!.nat;
      const homeNat = pm.tournament ? null : pm.fx.home ? nat : pm.fx.opp;
      tags = ['MİLLİ MAÇ', pm.fx.comp];
      venue = pm.tournament ? `${w.national!.tournament!.host}` : `${NATIONS[homeNat!]?.stadium ?? ''}`;
    } else {
      const home = w.clubs[pm.homeId], away = w.clubs[pm.awayId];
      tags = matchImportance(w, home, away, pm.kind === 'cup' ? (pm.cup.kind === 'domestic' ? 'cup' : 'euro') : 'league').tags;
      venue = pm.kind === 'cup' && pm.tie.neutral ? 'Tarafsız saha (final)' : `${home.stadium} (${home.cap.toLocaleString('tr-TR')})`;
    }
    const out = p.inj || (!intl && (p.susp ?? 0) > 0);
    matchCard = h('div', { class: `card ${pm.kind !== 'league' ? 'cup-card' : ''}` },
      h('h3', null, over ? `Yaz · ${pm.title}` : `Hafta ${w.week} · ${pm.title}`),
      h('div', { class: 'row', style: 'justify-content:center;font-size:20px;font-weight:900;margin:8px 0;text-align:center' },
        h('span', null, hn), h('span', { class: 'muted' }, 'vs'), h('span', null, an)),
      h('div', { style: 'text-align:center' }, tags.map((t) => badge(t, t === 'DERBİ' ? 'red' : 'gold')), badge(`🏟️ ${venue}`)),
      pm.kind === 'cup' && pm.round.phase === 'ko' ? h('p', { class: 'small muted', style: 'text-align:center' }, 'Tek maç eleme: berabere biterse uzatma, sonra penaltılar.') : null,
      p.inj ? h('p', { class: 'muted' }, `Sakatsın: ${p.inj.name} — ${p.inj.weeks} hafta.`) : null,
      !intl && (p.susp ?? 0) > 0 ? h('p', null, badge(`🟥 Cezalısın: ${p.susp} maç`, 'red')) : !intl && (p.yc ?? 0) === 3 ? h('p', null, badge('🟨 3 sarı kartın var — bir sarı daha cezalı duruma düşürür', 'gold')) : null,
      h('div', { class: 'row', style: 'justify-content:center;margin-top:10px' },
        h('button', { class: 'btn primary', onclick: () => show(matchScreen) }, out ? '📺 Maçı İzle' : '⚽ Maça Çık'),
        h('button', { class: 'btn', onclick: () => { if (pm.kind === 'league') playWeek(w); else simPending(w, pm); afterWeek(); } }, '⏩ Simüle Et')),
      pm.kind !== 'league' && !over ? h('p', { class: 'small muted', style: 'text-align:center' }, 'Bu haftanın lig maçı bu maçtan sonra oynanacak.') : null);
  } else if (over) {
    const t = w.national?.tournament;
    matchCard = h('div', { class: 'card' }, h('h3', null, 'Sezon tamamlandı'), h('p', null, 'Tüm maçlar oynandı. Sezon sonu: şampiyonlar, kupalar, bireysel ödüller, terfi/düşme, yaşlanma, emeklilikler ve altyapı.'),
      t && t.year === w.season + 1 ? h('p', null, badge(`${t.name}: ${t.stage === 'done' ? t.result ?? '' : w.national!.called ? 'devam ediyor' : 'kadroda değilsin — turnuva simüle edilecek'}`, t.champion ? 'gold' : '')) : null,
      h('button', { class: 'btn gold', onclick: () => show(seasonEndScreen) }, '🏁 Sezon Sonu Raporu'));
  } else {
    matchCard = h('div', { class: 'card' }, h('h3', null, `Hafta ${w.week}`), h('p', { class: 'muted' }, club ? 'Bu hafta takımının maçı yok.' : 'Kulübün yok. Transfer sekmesindeki teklifleri değerlendir.'),
      h('button', { class: 'btn primary', onclick: () => { playWeek(w); afterWeek(); } }, '⏩ Haftayı Geç'));
  }
  const focus = h('select', null, Object.entries(TRAINING).map(([k, v]) => h('option', { value: k }, v.label))) as HTMLSelectElement;
  const done = w.user.trainedThisWeek;
  const activity = h('div', { class: 'card' },
    h('h3', null, 'Haftalık Aktivite ', done ? badge('Yapıldı', 'green') : badge('1 hak', 'gold')),
    h('label', null, 'Antrenman odağı', focus),
    h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn primary', disabled: done, onclick: () => { toast(train(w, focus.value as keyof typeof TRAINING), 'good'); rerender(); } }, '🏋️ Antrenman'),
      h('button', { class: 'btn', disabled: done, onclick: act(() => rest(w)) }, '😴 Dinlen'),
      h('button', { class: 'btn', disabled: done, onclick: act(() => pressActivity(w)) }, '📣 Taraftar/Medya'),
      h('button', { class: 'btn', disabled: done, onclick: act(() => teamBonding(w)) }, '🍽️ Takım Yemeği'),
      h('button', { class: 'btn danger', disabled: done || !club, onclick: act(() => skipTraining(w, new Rng(w.rng ^ Date.now()))) }, '🎉 Antrenmanı As')));
  const status = h('div', { class: 'card' }, h('h3', null, 'Durum'),
    bar('Kondisyon', p.fit), bar('Form', p.form), bar('Moral', p.morale), bar('Teknik direktör güveni', w.user.managerRel), bar('Takım uyumu', w.user.teamRel), bar('Taraftar sevgisi', w.user.fans), bar('Şöhret', w.user.fame));
  const clubCard = club ? h('div', { class: 'card' }, h('h3', null, 'Kulüp Gündemi'),
    h('div', { class: 'small' }, `Başkan: ${club.staff.president} · Teknik direktör: ${club.staff.coach}`),
    bar('Hocanın koltuğu (güven)', club.staff.security),
    club.crisis ? h('div', null, badge(`MALİ KRİZ · ${club.unpaid} hafta maaş ödenmedi`, 'red'), w.user.unpaidOwed ? h('div', { class: 'small' }, `Alacağın: ${money(w.user.unpaidOwed)}`) : null,
      club.unpaid >= 3 ? h('button', { class: 'btn danger small', style: 'margin-top:8px', onclick: () => modal('Sözleşmeyi feshet', '3+ hafta ödenmeyen maaş nedeniyle sözleşmeni haklı nedenle feshedip serbest kalabilirsin. Taraftar bunu sevmeyebilir.', [
        { label: 'Vazgeç', onClick: () => {} }, { label: 'Feshet', kind: 'danger', onClick: () => { toast(terminateContract(w), 'info'); rerender(); } }]) }, 'Noter ihtarı çek & feshet') : null) : badge('Maaşlar düzenli', 'green')) : null;
  const news = h('div', { class: 'card' }, h('h3', null, 'Haberler'), h('ul', { class: 'news' }, w.user.news.slice(0, 10).map((n) => h('li', null, h('span', { class: 'muted small' }, `${seasonLabel(n.season)} H${n.week} · `), n.text))));
  const head = w.media[0];
  return h('div', { class: 'grid2' }, matchCard, status, cupsCard(w), nationalCard(w), activity, clubCard, head ? paper(head) : null, news);
}

function afterWeek(): void {
  const w = app.world!;
  autosave();
  if (isSeasonOver(w) && !pendingMatch(w)) show(seasonEndScreen);
  else rerender();
}

function cupsCard(w: World): HTMLElement | null {
  const club = userClub(w);
  if (!club) return null;
  const st = clubCupStatus(w, club.id);
  if (!st.length) return null;
  return h('div', { class: 'card' }, h('h3', null, '🏆 Kupalar'),
    h('table', null, st.map(({ cup, status }) => {
      const next = cup.rounds.find((r) => r.week >= w.week && r.ties.some((t) => !t.played && (t.h === club.id || t.a === club.id)));
      const tie = next?.ties.find((t) => t.h === club.id || t.a === club.id);
      return h('tr', null, h('td', null, `${cup.icon} ${cup.name}`), h('td', { class: 'small' }, status),
        h('td', { class: 'small muted' }, tie ? `${next!.week}. hf: ${tie.h === club.id ? 'vs' : '@'} ${w.clubs[tie.h === club.id ? tie.a : tie.h].short}` : ''));
    })));
}

function nationalCard(w: World): HTMLElement | null {
  const ns = w.national;
  if (!ns) return null;
  const nm = `${nationFlag(ns.nat)} ${nationName(ns.nat)}`;
  const nextWin = windowWeeks(w.maxWeek).find((x) => x >= w.week);
  const t = ns.tournament;
  return h('div', { class: 'card' }, h('h3', null, `${nm} Milli Takımı`),
    h('div', { class: 'small' }, ns.called ? badge('Kadrodasın', 'green') : badge('Kadroda değilsin', ''), ` · ${ns.caps} maç · ${ns.goals} gol · ${ns.assists} asist`),
    h('div', { class: 'small muted' }, `Teknik direktör: ${ns.coach}${nextWin ? ` · Sonraki milli ara: ${nextWin}. hafta` : ''}`),
    ns.qualPlayed ? h('div', { class: 'small' }, `Eleme puanı: ${ns.qualPts} (${ns.qualPlayed} maç)`) : null,
    t ? h('div', { class: 'small' }, badge(`${t.name} (${t.host})`, 'gold'), t.result ? ` ${t.result}` : ' — vize alındı!') : null,
    ns.log.length ? h('ul', { class: 'news' }, ns.log.slice(0, 4).map((x) => h('li', { class: 'small' }, x))) : null);
}

function paper(m: World['media'][number]): HTMLElement {
  return h('div', { class: `paper ${m.tone}` }, h('div', { class: 'mast' }, h('span', null, m.paper), h('span', null, `${seasonLabel(m.season)} · ${m.week}. hafta`)), h('h4', null, m.title), h('div', null, m.sub));
}

function cupView(w: World, id: string): HTMLElement {
  const cup = (w.cups ?? []).find((c) => c.id === id)!;
  const me = userClub(w)?.id;
  const nm = (cid: string) => w.clubs[cid]?.name ?? cid;
  const tieRow = (t: { h: string; a: string; hg: number; ag: number; played: boolean; et?: boolean; pens?: [number, number]; winner?: string }) =>
    h('tr', { class: t.h === me || t.a === me ? 'me' : '' },
      h('td', { class: t.winner === t.h ? 'win' : '' }, nm(t.h)),
      h('td', { class: 'num' }, t.played ? `${t.hg} - ${t.ag}${t.pens ? ` (P ${t.pens[0]}-${t.pens[1]})` : t.et ? ' (uz.)' : ''}` : '-'),
      h('td', { class: t.winner === t.a ? 'win' : '' }, nm(t.a)));
  const ko = cup.rounds.filter((r) => r.phase === 'ko').slice().reverse();
  const league = cup.rounds.filter((r) => r.phase === 'league');
  const lastPlayed = [...league].reverse().find((r) => r.ties.some((t) => t.played));
  const table = cup.table ? cupTable(cup) : [];
  return h('div', { class: 'grid2' },
    h('div', { class: 'card', style: 'grid-column:1/-1' }, h('h3', null, `${cup.icon} ${cup.name} ${seasonLabel(cup.season)}`),
      cup.champion ? h('p', null, badge(`🏆 Şampiyon: ${nm(cup.champion)}`, 'gold')) : h('p', { class: 'small muted' }, `Kalan turlar: ${cup.plan.map((x) => `${x.name} (${x.week}. hf)`).join(' · ') || '—'}${cup.byes.length && cup.kind === 'domestic' ? ` · ${cup.byes.length} takım sonraki turdan katılacak` : ''}`)),
    ...ko.map((r) => h('div', { class: 'card scroll-x', style: 'grid-column:1/-1' }, h('h3', null, `${r.name} · ${r.week}. hafta`), h('table', { class: 'ties' }, r.ties.slice(0, 64).map(tieRow)), r.ties.length > 64 ? h('p', { class: 'small muted' }, `+${r.ties.length - 64} maç daha`) : null)),
    table.length ? h('div', { class: 'card scroll-x', style: 'grid-column:1/-1' }, h('h3', null, 'Lig Aşaması'),
      h('table', null, h('tr', null, ['#', 'Kulüp', 'O', 'G', 'B', 'M', 'Av', 'P'].map((x) => h('th', null, x))),
        table.map((r, i) => h('tr', { class: [r.club === me ? 'me' : '', i < 8 ? 'promo' : i < 24 ? 'playoff' : 'releg'].join(' ') }, h('td', null, i + 1), h('td', null, nm(r.club)), ...[r.p, r.w, r.d, r.l, `${r.gf}:${r.ga}`, r.pts].map((v) => h('td', { class: 'num' }, v))))),
      h('p', { class: 'small muted' }, 'Yeşil: Son 16 · Mavi: play-off turu · Kırmızı: elenir')) : null,
    lastPlayed ? h('div', { class: 'card' }, h('h3', null, lastPlayed.name), h('table', null, lastPlayed.ties.map(tieRow))) : null);
}

// ------------------------------------------------------------------ OYUNCU
function player(w: World): HTMLElement {
  const p = userPlayer(w);
  const avg = p.s.apps ? (p.s.rSum / p.s.apps).toFixed(2) : '-';
  return h('div', { class: 'grid2' },
    h('div', { class: 'card' }, h('h3', null, `${p.fn} ${p.ln} — GEN ${ovr(p)} / POT ~${p.pot}`),
      h('div', { class: 'small muted' }, `${POS_TR[p.pos]} · ${p.age} yaş · ${p.nat} · Değer ${money(p.value)} · Maaş ${money(p.wage)}/hafta · Sözleşme ${p.contract}`),
      p.inj ? h('p', null, badge(`Sakat: ${p.inj.name} (${p.inj.weeks} hf)`, 'red')) : null,
      h('div', { class: 'attr-grid' }, ATTRS.map((k, i) => (p.pos !== 'GK' && k === 'goalkeeping' ? null : bar(`${ATTR_TR[k]} ${w.user.xp[i] > 0.05 ? `(+${Math.round(w.user.xp[i] * 100)}%)` : ''}`, p.a[i], 99))))),
    identity(w),
    showcase(w),
    h('div', { class: 'card' }, h('h3', null, 'Bu sezon'),
      h('table', null, h('tr', null, ['Maç', 'Gol', 'Asist', 'Ort.', 'Sarı', 'Kırmızı'].map((t) => h('th', null, t))),
        h('tr', null, [p.s.apps, p.s.goals, p.s.assists, avg, p.s.yel, p.s.red].map((v) => h('td', null, v)))),
      h('h3', { style: 'margin-top:14px' }, 'Kariyer'),
      h('table', null, h('tr', null, ['Maç', 'Gol', 'Asist', 'Ort.'].map((t) => h('th', null, t))),
        h('tr', null, [p.c.apps, p.c.goals, p.c.assists, p.c.apps ? (p.c.rSum / p.c.apps).toFixed(2) : '-'].map((v) => h('td', null, v)))),
      h('h3', { style: 'margin-top:14px' }, 'Kupalar'), p.trophies.length ? h('ul', { class: 'news' }, p.trophies.map((t) => h('li', null, '🏆 ', t))) : h('p', { class: 'muted' }, 'Henüz kupa yok.')),
    h('div', { class: 'card scroll-x' }, h('h3', null, 'Sezon Geçmişi'),
      h('table', null, h('tr', null, ['Sezon', 'Kulüp', 'Lig', 'M', 'G', 'A', 'Ort', 'GEN'].map((t) => h('th', null, t))),
        w.user.history.map((r) => h('tr', null, [r.season, r.club, r.league, r.apps, r.goals, r.assists, r.avg.toFixed(2), r.ovr].map((v) => h('td', null, v)))))));
}

function showcase(w: World): HTMLElement {
  const p = userPlayer(w);
  const ns = w.national;
  const medals = p.trophies.filter((t) => t.startsWith('🏅'));
  const lastBallon = w.awards?.[0];
  const myRank = lastBallon ? lastBallon.ballon.findIndex((b) => b.pid === p.id) : -1;
  return h('div', { class: 'card' }, h('h3', null, '🌍 Milli Takım & Ödüller'),
    ns ? h('table', null,
      h('tr', null, h('td', null, `${nationFlag(ns.nat)} ${nationName(ns.nat)}`), h('td', null, ns.called ? badge('Kadroda', 'green') : 'Kadro dışı')),
      h('tr', null, h('td', null, 'Milli maç / gol / asist'), h('td', null, `${ns.caps} / ${ns.goals} / ${ns.assists}`)),
      ns.firstCall ? h('tr', null, h('td', null, 'İlk davet'), h('td', null, ns.firstCall.replace('-', ' sezonu, hafta '))) : null) : null,
    h('h3', { style: 'margin-top:12px' }, 'Bireysel ödüller'),
    medals.length ? h('ul', { class: 'news' }, medals.map((t) => h('li', null, t))) : h('p', { class: 'muted small' }, 'Henüz bireysel ödül yok. Gol krallığı, yılın oyuncusu ve Altın Top seni bekliyor.'),
    lastBallon ? h('p', { class: 'small' }, `Son Altın Top (${lastBallon.season}): `, h('b', null, lastBallon.ballon[0]?.name ?? '—'), myRank >= 0 ? ` · Sen ${myRank + 1}. oldun` : '') : null);
}

function identity(w: World): HTMLElement {
  const p = userPlayer(w);
  const club = userClub(w);
  const sig = p.sig ? SIGS[p.sig] : null;
  const cap = club ? captainOf(w, club) : null;
  const rank = (k: 'pen' | 'fk' | 'corner') => { const r = userSetPieceRank(w, k); return r ? `${r}. sırada` : '—'; };
  return h('div', { class: 'card' }, h('h3', null, 'Oyuncu Kimliği'),
    sig ? h('div', { class: 'sig-card' }, h('span', { class: 'ico' }, sig.icon), h('div', null, h('b', null, `İmza hareketi: ${sig.label}`), h('div', { class: 'small muted' }, sig.desc), h('div', { class: 'small' }, `İmza golleri: ${w.user.sigGoals ?? 0}`))) : null,
    h('table', { style: 'margin-top:10px' },
      h('tr', null, h('td', null, '© Kaptanlık'), h('td', null, w.user.captain ? badge('Takım kaptanısın', 'gold') : `Kaptan: ${cap ? `${cap.fn} ${cap.ln}` : '—'}`)),
      h('tr', null, h('td', null, '🎯 Penaltı'), h('td', null, rank('pen'))),
      h('tr', null, h('td', null, '🌀 Serbest vuruş'), h('td', null, rank('fk'))),
      h('tr', null, h('td', null, '🚩 Korner'), h('td', null, rank('corner'))),
      h('tr', null, h('td', null, '🟨 Ceza sayacı'), h('td', null, `${p.yc ?? 0}/4 sarı${(p.susp ?? 0) > 0 ? ` · ${p.susp} maç ceza` : ''}`))),
    h('p', { class: 'small muted' }, 'Duran top sırası hocanın güveni, özelliklerin, imza hareketin ve kaptanlıkla belirlenir. Kaptan, hakemle konuşurken daha az kart riski taşır.'));
}

// ------------------------------------------------------------------ LİG
function league(w: World): HTMLElement {
  const club = userClub(w);
  const sel = h('select', null, w.leagues.map((l) => h('option', { value: l.id, selected: club ? l.id === club.league : l.id === 'tr1' }, `${l.flag} ${l.name}`)),
    h('optgroup', { label: 'Kupalar' }, (w.cups ?? []).map((c) => h('option', { value: `cup:${c.id}` }, `${c.icon} ${c.name}`)))) as HTMLSelectElement;
  const box = h('div');
  const draw = () => {
    if (sel.value.startsWith('cup:')) { box.replaceChildren(cupView(w, sel.value.slice(4))); return; }
    const l = w.leagues.find((x) => x.id === sel.value)!;
    const ls = w.ls[l.id];
    const t = standings(ls);
    const n = t.length;
    const rows = t.map((r, i) => {
      const c = w.clubs[r.club];
      const cls = [club && c.id === club.id ? 'me' : '', i < l.promote || (l.tier === 1 && i < (l.europeSpots ?? 0)) ? 'promo' : '', l.playoff && i + 1 >= l.playoff[0] && i + 1 <= l.playoff[1] ? 'playoff' : '', i >= n - l.relegate ? 'releg' : ''].join(' ');
      return h('tr', { class: cls }, h('td', null, i + 1), h('td', null, c.name), ...[r.p, r.w, r.d, r.l, `${r.gf}:${r.ga}`, r.pts].map((v) => h('td', { class: 'num' }, v)), h('td', { class: 'hide-sm small' }, r.form));
    });
    const wk = Math.min(w.week - 1, ls.rounds) || 1;
    const res = ls.fixtures.filter((f) => f.w === wk);
    const scorers = Object.values(w.clubs).filter((c) => c.league === l.id).flatMap((c) => c.squad.map((id) => w.players[id])).sort((a, b) => b.s.goals - a.s.goals).slice(0, 10);
    box.replaceChildren(h('div', { class: 'grid2' },
      h('div', { class: 'card scroll-x', style: 'grid-column:1/-1' }, h('h3', null, l.name),
        h('table', null, h('tr', null, ['#', 'Kulüp', 'O', 'G', 'B', 'M', 'Av', 'P', ''].map((x, i) => h('th', { class: i > 1 && i < 8 ? 'num' : '' }, x))), rows),
        h('p', { class: 'small muted' }, l.tier === 1 && l.europeSpots ? `Yeşil: Avrupa kupaları (${l.europeSpots})` : l.promote ? `Yeşil: direkt çıkış (${l.promote})` : '', l.playoff ? ` · Mavi: play-off (${l.playoff[0]}-${l.playoff[1]})` : '', l.relegate ? ` · Kırmızı: düşme (${l.relegate})` : '')),
      h('div', { class: 'card' }, h('h3', null, `${wk}. hafta sonuçları`), h('table', null, res.map((f) => h('tr', null, h('td', null, w.clubs[f.h].name), h('td', { class: 'num' }, f.played ? `${f.hg} - ${f.ag}` : '-'), h('td', null, w.clubs[f.a].name))))),
      h('div', { class: 'card' }, h('h3', null, 'Gol Krallığı'), h('table', null, scorers.map((p, i) => h('tr', { class: p.user ? 'me' : '' }, h('td', null, i + 1), h('td', null, `${p.fn} ${p.ln}`), h('td', { class: 'small muted' }, p.club ? w.clubs[p.club].short : ''), h('td', { class: 'num' }, p.s.goals)))))));
  };
  sel.addEventListener('change', draw);
  draw();
  const honours = w.honours.slice(-12).reverse();
  return h('div', null, h('div', { class: 'card', style: 'margin-bottom:12px' }, sel), box,
    honours.length ? h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', null, 'Şampiyonlar Arşivi'), h('ul', { class: 'news' }, honours.map((x) => h('li', null, `${x.season} · ${x.league}: `, h('b', null, x.club))))) : null);
}

// ------------------------------------------------------------------ KULÜP
function clubTab(w: World): HTMLElement {
  const c = userClub(w);
  if (!c) return h('div', { class: 'card' }, 'Kulübün yok.');
  const squad = c.squad.map((id) => w.players[id]).sort((a, b) => ovr(b) - ovr(a));
  return h('div', { class: 'grid2' },
    h('div', { class: 'card' }, h('h3', null, c.name),
      h('p', null, `🏟️ ${c.stadium} — ${c.cap.toLocaleString('tr-TR')} kişilik`),
      h('p', { class: 'small' }, `Başkan: ${c.staff.president} (${c.staff.presidentSince}'den beri)`, h('br'), `Teknik direktör: ${c.staff.coach} (${c.staff.coachSince}'den beri)`),
      h('p', { class: 'small' }, `İtibar ${Math.round(c.rep)} · Hedef kadro gücü ~${Math.round(clubTargetOvr(c.rep))} · Bütçe ${money(c.budget)}`),
      c.crisis ? badge(`Mali kriz: ${c.unpaid} hafta ödeme yok`, 'red') : badge('Mali durum stabil', 'green')),
    h('div', { class: 'card scroll-x', style: 'grid-column:1/-1' }, h('h3', null, `Kadro (${squad.length})`),
      h('table', null, h('tr', null, ['Oyuncu', 'Poz', 'Yaş', 'GEN', 'M', 'G', 'A', 'Değer', 'Durum'].map((t) => h('th', null, t))),
        squad.map((p) => h('tr', { class: p.user ? 'me' : '' }, h('td', null, `${p.fn} ${p.ln}`), h('td', null, p.pos), h('td', null, p.age), h('td', null, h('b', null, ovr(p))), h('td', null, p.s.apps), h('td', null, p.s.goals), h('td', null, p.s.assists), h('td', null, money(p.value)), h('td', null, p.inj ? badge('Sakat', 'red') : ''))))));
}

// ------------------------------------------------------------------ TRANSFER
function transfer(w: World): HTMLElement {
  const offers = w.user.offers;
  return h('div', { class: 'grid2' },
    h('div', { class: 'card' }, h('h3', null, 'Teklifler'),
      offers.length ? offers.map((o) => {
        const c = w.clubs[o.club];
        const lg = w.leagues.find((l) => l.id === c.league)!;
        return h('div', { class: 'card', style: 'background:var(--panel2);margin-bottom:8px' },
          h('b', null, o.type === 'renew' ? `Sözleşme yenileme — ${c.name}` : o.type === 'loan' ? `Kiralık — ${c.name}` : c.name),
          h('div', { class: 'small muted' }, `${lg.flag} ${lg.name} · itibar ${Math.round(c.rep)} · maaş ${money(o.wage)}/hf · ${o.years} yıl${o.fee ? ` · bonservis ${money(o.fee)}` : ''} · son hafta ${o.expires}`),
          h('div', { class: 'row', style: 'margin-top:8px' },
            h('button', { class: 'btn primary small', onclick: () => { toast(acceptOffer(w, o.id), 'good'); autosave(); rerender(); } }, 'Kabul Et'),
            h('button', { class: 'btn small', onclick: () => { rejectOffer(w, o.id); rerender(); } }, 'Reddet')));
      }) : h('p', { class: 'muted' }, 'Şu an teklif yok. Transfer dönemleri: yaz (sezon sonu) ve devre arası. İyi performans + şöhret = daha çok teklif.')),
    h('div', { class: 'card' }, h('h3', null, 'Sponsorluklar'),
      w.user.sponsors.map((s) => h('div', null, badge(s.brand, 'green'), ` ${money(s.weekly)}/hf · ${s.req}`)),
      w.user.sponsorOffers.map((s) => h('div', { class: 'card', style: 'background:var(--panel2);margin-top:8px' }, h('b', null, s.brand), h('div', { class: 'small muted' }, `${money(s.weekly)}/hafta · ${s.req}`),
        h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { class: 'btn primary small', onclick: () => { toast(acceptSponsor(w, s.id), 'good'); rerender(); } }, 'İmzala'), h('button', { class: 'btn small', onclick: () => { rejectSponsor(w, s.id); rerender(); } }, 'Reddet')))),
      !w.user.sponsors.length && !w.user.sponsorOffers.length ? h('p', { class: 'muted' }, 'Sponsorlar şöhreti yüksek oyuncuları arar.') : null));
}

// ------------------------------------------------------------------ YAŞAM
let lifeCat: LifestyleCat | 'etkinlik' = 'etkinlik';
function life(w: World): HTMLElement {
  const owned = lifestyleOf(w);
  const weekly = owned.reduce((s, l) => s + (l.income ?? 0) - l.upkeep, 0);
  const cats = h('div', { class: 'row', style: 'margin:10px 0' },
    h('button', { class: `btn small ${lifeCat === 'etkinlik' ? 'on' : ''}`, onclick: () => { lifeCat = 'etkinlik'; rerender(); } }, '🎤 Etkinlikler'),
    (Object.keys(CAT_TR) as LifestyleCat[]).map((c) => h('button', { class: `btn small ${lifeCat === c ? 'on' : ''}`, onclick: () => { lifeCat = c; rerender(); } }, CAT_TR[c])));
  let list: HTMLElement;
  if (lifeCat === 'etkinlik') {
    const done = w.user.trainedThisWeek;
    list = h('div', { class: 'grid2' }, EVENTS.map((e) => {
      const locked = (e.minFame ?? 0) > w.user.fame;
      return h('div', { class: 'card', style: 'background:var(--panel2)' }, h('b', null, e.name),
        h('div', { class: 'small muted' }, `${e.cost ? money(e.cost) : 'Ücretsiz'} · şöhret +${e.fame} · taraftar ${e.fans >= 0 ? '+' : ''}${e.fans} · sponsor şansı %${Math.round(e.sponsorBoost * 100)}+`),
        e.risk ? h('div', { class: 'small', style: 'color:#ffb3b5' }, '⚠ ', e.risk) : null,
        h('button', { class: 'btn primary small', style: 'margin-top:8px', disabled: done || locked || w.user.money < e.cost, onclick: () => { toast(attendEvent(w, e.id), 'good'); rerender(); } }, locked ? `🔒 Şöhret ${e.minFame} gerekli` : done ? 'Bu hafta aktivite yapıldı' : 'Katıl'));
    }));
  } else {
    list = h('div', { class: 'grid2' }, LIFESTYLE.filter((l) => l.cat === lifeCat).map((l) => {
      const own = w.user.lifestyle.includes(l.id);
      const locked = (l.minFame ?? 0) > w.user.fame;
      return h('div', { class: 'card', style: `background:var(--panel2);${own ? 'border-color:var(--accent)' : ''}` }, h('b', null, own ? '✅ ' : '', l.name), h('div', { class: 'small muted' }, `Fiyat ${money(l.price)} · gider ${money(l.upkeep)}/hf${l.income ? ` · gelir ${money(l.income)}/hf` : ''}`),
        h('div', { class: 'small' }, [l.morale && `Moral +${l.morale}`, l.fame && `Şöhret +${l.fame}`, l.train && `Antrenman +%${Math.round(l.train * 100)}`, l.recovery && `Toparlanma +${l.recovery}/hf`].filter(Boolean).join(' · ')),
        own ? h('button', { class: 'btn small', style: 'margin-top:8px', onclick: () => { toast(sellLifestyle(w, l.id)); rerender(); } }, 'Sat (%50)')
          : h('button', { class: 'btn primary small', style: 'margin-top:8px', disabled: w.user.money < l.price || locked, onclick: () => { toast(buyLifestyle(w, l.id), 'good'); rerender(); } }, locked ? `🔒 Şöhret ${l.minFame} gerekli` : 'Satın Al'));
    }));
  }
  return h('div', { class: 'card' }, h('h3', null, `Yaşam Tarzı — Bakiye ${money(w.user.money)} · Şöhret ${Math.round(w.user.fame)}`),
    h('p', { class: 'small muted' }, `Sahip olduğun ${owned.length} varlık · haftalık net ${weekly >= 0 ? '+' : ''}${money(weekly)}. Lüks moral ve şöhret verir ama gideri var; mülkler kira getirebilir. Borca girersen eşyaların haczedilir! Etkinlikler haftalık aktivite hakkını kullanır.`),
    cats, list);
}

// ------------------------------------------------------------------ MEDYA
function media(w: World): HTMLElement {
  const r = w.user.lastReport;
  return h('div', { class: 'grid2' },
    r ? h('div', { class: 'card' }, h('h3', null, `Son Maç: ${r.home} ${r.hg}-${r.ag} ${r.away}`),
      h('div', { class: 'small muted' }, `${r.attendance.toLocaleString('tr-TR')} seyirci · ${r.tags.join(' · ')}`),
      h('p', null, r.minutes ? `Puanın ${r.userRating} · ${r.userGoals} gol · ${r.userAssists} asist · ${r.userShots} şut (${r.userOnTarget} isabet) · ${r.minutes} dk` : 'Bu maçta forma giymedin.'),
      r.xg ? h('table', null,
        h('tr', null, h('th', null, ''), h('th', null, r.home), h('th', null, r.away)),
        h('tr', null, h('td', null, 'xG'), h('td', null, r.xg[0].toFixed(2)), h('td', null, r.xg[1].toFixed(2))),
        h('tr', null, h('td', null, 'Şut'), h('td', null, r.shots?.[0] ?? 0), h('td', null, r.shots?.[1] ?? 0))) : null,
      r.minutes && r.userXg != null ? h('div', { class: 'small' }, `Senin xG'n: ${r.userXg} · Gol: ${r.userGoals}${r.userGoals > r.userXg + 0.5 ? ' (beklentinin üstünde bitiricilik!)' : r.userXg > r.userGoals + 0.6 ? ' (fırsatları değerlendiremedin)' : ''}${r.flowPeak && r.flowPeak >= 50 ? ' · 🔥 Akışa girdin' : ''}${r.sigGoals ? ` · ✨ ${r.sigGoals} imza golü` : ''}`) : null,
      r.conditions ? h('div', { class: 'small muted' }, `${r.conditions} · Hakem: ${r.referee}`) : null,
      r.tactics?.length ? h('div', { class: 'small muted' }, `Saha kenarı: ${r.tactics.join(' · ')}`) : null,
      h('h3', null, '📺 Stüdyo Yorumları'), r.pundits.map((pd) => h('div', { class: 'pundit' }, h('div', { class: 'av' }, pd.name.split(' ').map((x) => x[0]).join('')), h('div', null, h('b', null, pd.name), h('div', { class: 'small muted' }, pd.role), h('div', null, `“${pd.text}”`)))),
      r.varLog.length ? h('div', null, h('h3', { style: 'margin-top:12px' }, '🖥️ VAR Özeti'), h('table', null, r.varLog.map((v) => h('tr', null, h('td', null, `${v.minute}'`), h('td', null, v.onField, ' → ', h('b', null, v.final)), h('td', null, v.ofr ? badge('Monitör', 'gold') : badge('AVAR')))))) : null) : null,
    h('div', { style: 'display:grid;gap:10px' }, h('h3', null, '📰 Gazete Manşetleri'), w.media.slice(0, 14).map(paper)));
}

// ------------------------------------------------------------------ KAYIT
function save(w: World): HTMLElement {
  return h('div', { class: 'card' }, h('h3', null, `Kayıt Yönetimi — Slot ${app.slot}`),
    h('p', { class: 'small muted' }, 'Her hafta ve sezon sonunda otomatik kayıt yapılır (IndexedDB + localStorage yedek). İnternet gerekmez.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => autosave(false) }, '💾 Şimdi Kaydet'),
      h('button', { class: 'btn', onclick: async () => { await saveWorld(w, app.slot, 'backup'); toast('Yedek kopya oluşturuldu.', 'good'); } }, '🗂️ Yedek Kopya Al'),
      h('button', { class: 'btn', onclick: () => exportFile(w) }, '⬇️ Dosyaya Aktar'),
      h('button', { class: 'btn', onclick: async () => { await autosave(); show(menuScreen); } }, '🏠 Ana Menü')));
}
