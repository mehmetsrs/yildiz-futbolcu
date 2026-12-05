import { h, bar, badge, toast, modal } from '../dom';
import { app, show, autosave } from '../app';
import { ATTRS, ATTR_TR, POS_TR, seasonLabel, type World, type Offer, type Club, type ClubFacilities, type AlbumCard } from '../../core/types';
import { money } from '../../core/util';
import { userPlayer, userClub } from '../../engine/worldGen';
import { ovr, clubTargetOvr } from '../../engine/ratings';
import { standings } from '../../engine/fixtures';
import { playWeek, isSeasonOver } from '../../engine/season';
import { pendingMatch, pendingTeams, simPending, matchKey } from '../../engine/pending';
import { ensureLocker, groupSupport, relList, relLabel, coachMeeting, meetingAvailable, coachTrust, MEETING_TR, transferCandidates, resolveEvent, preMatchInterview, givePreInterview, TONE_TR, GROUP_META, clubRun, type MeetingKind } from '../../engine/locker';
import type { Pos, TraitKey } from '../../core/types';
import { ensureLife, injuryMul, riskLabel, TRAITS, trainWeakness, rehabSession, weakest, setMentee, INVEST, invest, sellInvestment, deposit, withdraw, netWorth, OFF_TR, offCost, offSeasonPhase, offSeasonChoice, type OffKey } from '../../engine/life';
import { clubCupStatus, cupTable } from '../../engine/cups';
import { nationName, nationFlag, NATIONS, windowWeeks } from '../../engine/national';
import { TRAINING, LIFESTYLE, EVENTS, CAT_TR, lifestyleOf, attendEvent, type LifestyleCat, train, rest, pressActivity, teamBonding, buyLifestyle, sellLifestyle, acceptOffer, rejectOffer, acceptSponsor, rejectSponsor, terminateContract } from '../../engine/career';
import { skipTraining } from '../../engine/drama';
import { matchImportance } from '../../engine/atmosphere';
import { SIGS, userSetPieceRank, captainOf } from '../../engine/identity';
import { saveWorld, exportFile } from '../../storage/saves';
import { ensureChronicle, FIRSTS, CHALLENGES, timeline } from '../../engine/chronicle';
import { importRoster, IMPORT_SAMPLE } from '../../engine/importer';
import { SCENARIOS } from '../../engine/worldGen';
import { ensureMarket, contractLeft, bosmanWindow, negotiate, forceMove, proposeSwap, GOAL_TR, FAC_TR, goalProgress, trainFacMul, medInjuryMul, rankCountries, coefTotal, risingStars, richestClubs } from '../../engine/market';
import { Rng } from '../../core/rng';
import { matchScreen } from './match';
import { arrivalScreen } from './arrival';
import { seasonEndScreen } from './seasonEnd';
import { menuScreen } from './menu';
import { legacyScreen, legendCardView } from './legacy';

const TABS: [string, string][] = [['home', '🏠 Ana Sayfa'], ['player', '👤 Oyuncu'], ['league', '🏆 Lig'], ['club', '🏟️ Kulüp'], ['transfer', '✍️ Transfer'], ['locker', '🚪 Soyunma'], ['dev', '🩺 Gelişim'], ['life', '💎 Yaşam'], ['media', '📰 Medya'], ['story', '📖 Tarihçe'], ['save', '💾 Kayıt']];

export function hubScreen(): HTMLElement {
  const w = app.world!;
  if (w.user.retired) return legacyScreen();
  const p = userPlayer(w);
  const club = userClub(w);
  const content = h('div', { class: 'content' });
  const render = () => {
    content.replaceChildren(({ home, player, league, club: clubTab, transfer, locker, dev, life, media, story, save } as Record<string, (w: World) => HTMLElement>)[app.tab](w));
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
      pm.kind !== 'intl' ? runBadges(w, pm.homeId) : null,
      pressButton(w, pm, an === (club?.name ?? '') ? hn : an),
      p.inj ? h('p', { class: 'muted' }, `Sakatsın: ${p.inj.name} — ${p.inj.weeks} hafta.`) : null,
      !intl && (p.susp ?? 0) > 0 ? h('p', null, badge(`🟥 Cezalısın: ${p.susp} maç`, 'red')) : !intl && (p.yc ?? 0) === 3 ? h('p', null, badge('🟨 3 sarı kartın var — bir sarı daha cezalı duruma düşürür', 'gold')) : null,
      h('div', { class: 'row', style: 'justify-content:center;margin-top:10px' },
        h('button', { class: 'btn primary', onclick: () => show(!out && bigMatch(w) ? arrivalScreen : matchScreen) }, out ? '📺 Maçı İzle' : '⚽ Maça Çık'),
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
  const L = ensureLocker(w);
  const evCard = L.event ? h('div', { class: 'card event-card' }, h('h3', null, L.event.title), h('p', null, L.event.text),
    h('div', { class: 'btnrow' }, L.event.choices.map((c) => h('button', { class: 'btn small', title: c.hint, onclick: () => { toast(resolveEvent(w, c.key), 'info'); autosave(); rerender(); } }, c.label))),
    h('div', { class: 'small muted' }, L.event.choices.map((c) => `${c.label}: ${c.hint}`).join(' · '))) : null;
  const ph = offSeasonPhase(w);
  const offCard = ph ? offSeasonCard(w, ph) : null;
  return h('div', { class: 'grid2' }, offCard, evCard, matchCard, status, cupsCard(w), nationalCard(w), activity, clubCard, head ? paper(head) : null, news);
}

function afterWeek(): void {
  const w = app.world!;
  autosave();
  if (isSeasonOver(w) && !pendingMatch(w)) show(seasonEndScreen);
  else rerender();
}

function offSeasonCard(w: World, ph: 'yaz' | 'kis'): HTMLElement {
  const focus = h('select', null, h('option', { value: 'teknik' }, 'Teknik (top sürme, pas)'), h('option', { value: 'sut' }, 'Şut & bitiricilik'), h('option', { value: 'fizik' }, 'Fizik (hız, dayanıklılık)')) as HTMLSelectElement;
  return h('div', { class: 'card event-card' }, h('h3', null, ph === 'yaz' ? '☀️ Yaz Arası — Sezona nasıl hazırlanacaksın?' : '❄️ Kış Arası — İkinci yarıya hazırlık'),
    h('p', { class: 'small muted' }, 'Seçimin enerji, sakatlık direnci, stres ve sezona başlangıç formunu etkiler. Bir kez seçebilirsin.'),
    h('div', { class: 'offs' }, (Object.keys(OFF_TR) as OffKey[]).map((k) => {
      const o = OFF_TR[k];
      const cost = offCost(w, k, ph);
      return h('div', { class: 'off' }, h('b', null, `${o.icon} ${o.label}`), h('div', { class: 'small muted' }, o.desc), k === 'ozel' ? focus : null,
        h('button', { class: 'btn small primary', disabled: w.user.money < cost, onclick: () => { toast(offSeasonChoice(w, k, focus.value as 'sut' | 'fizik' | 'teknik'), 'good'); autosave(); rerender(); } }, cost ? `Seç (${money(cost)})` : 'Seç (ücretsiz)'));
    })));
}

function runBadges(w: World, homeId: string): HTMLElement | null {
  const r = clubRun(w, homeId);
  if (!r.fortress && !r.protest) return null;
  return h('div', { style: 'text-align:center;margin-top:6px' }, r.fortress ? badge(`🏰 KALE · iç sahada ${r.homeStreak} maç yenilgisiz`, 'green') : null, r.protest ? badge('📢 Taraftar protestosu', 'red') : null);
}

function pressButton(w: World, pm: NonNullable<ReturnType<typeof pendingMatch>>, opp: string): HTMLElement | null {
  const key = matchKey(w, pm);
  const L = ensureLocker(w);
  if (L.pre?.key === key) return h('p', { class: 'small', style: 'text-align:center' }, badge(`🎤 Basın toplantısı yapıldı: ${TONE_TR[L.pre.tone].label}`, 'gold'));
  const derby = pm.kind !== 'intl' && matchImportance(w, w.clubs[pm.homeId], w.clubs[pm.awayId]).derby;
  return h('div', { style: 'text-align:center;margin-top:8px' }, h('button', { class: 'btn small', onclick: () => {
    const iv = preMatchInterview(w, opp, derby);
    modal('🎤 Maç Önü Basın Toplantısı', h('div', null, h('p', null, h('b', null, 'Muhabir: '), `“${iv.question}”`),
      h('div', { class: 'press-answers' }, iv.answers.map((a) => h('button', { class: 'btn small', onclick: () => {
        const t = givePreInterview(w, key, a.tone);
        document.querySelectorAll('.modal-wrap').forEach((m) => m.remove());
        toast(t, 'info'); autosave(); rerender();
      } }, `${TONE_TR[a.tone].icon} ${TONE_TR[a.tone].label}: “${a.text}”`)))), [{ label: 'Konuşmadan geç', onClick: () => {} }]);
  } }, '🎤 Basın toplantısına çık'));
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

// ------------------------------------------------------------------ SOYUNMA ODASI
function locker(w: World): HTMLElement {
  const p = userPlayer(w);
  const club = userClub(w);
  if (!club) return h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Bir kulübün olmadan soyunma odası yok. Transfer tekliflerini değerlendir.'));
  const L = ensureLocker(w);
  const pct = (v: number) => Math.round((v + 100) / 2);
  const groups = h('div', { class: 'card', style: 'grid-column:1/-1' }, h('h3', null, '👥 Soyunma Odası Grupları'),
    h('div', { class: 'groups' }, L.groups.map((g) => {
      const leader = g.leader != null ? w.players[g.leader] : null;
      const sup = groupSupport(L, g);
      return h('div', { class: 'group' }, h('b', null, `${GROUP_META[g.key].icon} ${g.name}`), h('div', { class: 'small muted' }, `${g.members.length} oyuncu · Lider: ${leader ? `${leader.fn} ${leader.ln} (${leader.age})` : '—'}`),
        bar('Grup morali', g.mood), bar(`Sana desteği (${sup >= 25 ? 'arkanda' : sup <= -25 ? 'karşında' : 'tarafsız'})`, pct(sup)));
    })),
    h('p', { class: 'small muted' }, 'Grupların desteği takım uyumunu, hocanın sana güvenini ve kriz anlarında kimin yanında duracağını belirler. Moral çok düşerse liderler hocaya cephe alır.'));
  const rels = relList(w);
  const relRow = (x: { p: typeof p; rel: number }) => h('tr', null, h('td', null, `${x.p.fn} ${x.p.ln}`), h('td', { class: 'small muted' }, `${x.p.pos} · ${x.p.age}`), h('td', { class: 'small' }, relLabel(x.rel)), h('td', { class: 'num' }, Math.round(x.rel)));
  const relCard = h('div', { class: 'card' }, h('h3', null, '🤝 İlişki Ağı'),
    h('div', { class: 'small muted' }, 'Arkadaşlarınla birlikte gol/asist ürettikçe bağ güçlenir; yakın arkadaşların maç anlarında pas uyumu bonusu verir.'),
    h('table', null, rels.slice(0, 6).map(relRow)), h('h3', { style: 'margin-top:10px' }, 'Mesafeli olduğun'), h('table', null, rels.slice(-3).reverse().map(relRow)),
    L.formerMates.length ? h('p', { class: 'small' }, `Eski dostlar: ${L.formerMates.slice(0, 6).map((id) => L.names[id] ?? (w.players[id] ? `${w.players[id].fn} ${w.players[id].ln}` : '?')).join(', ')}`) : null);
  // görüşme
  const av = meetingAvailable(w);
  const posSel = h('select', null, (['ST', 'W', 'AM', 'CM', 'DM', 'FB', 'CB'] as Pos[]).filter((x) => x !== p.pos).map((x) => h('option', { value: x }, POS_TR[x]))) as HTMLSelectElement;
  const cands = transferCandidates(w);
  const candSel = h('select', null, cands.length ? cands.map((c) => h('option', { value: c.id }, `${c.fn} ${c.ln} (${POS_TR[c.pos]}, ${ovr(c)}) — ${c.club ? w.clubs[c.club].short : 'serbest'}${L.formerMates.includes(c.id) ? ' · eski dost' : ''}`)) : h('option', { value: '' }, 'Uygun aday yok')) as HTMLSelectElement;
  const meet = (k: MeetingKind, arg?: string | number) => () => { const r = coachMeeting(w, k, arg); toast(r.text, r.ok ? 'good' : 'info'); autosave(); rerender(); };
  const trust = coachTrust(w);
  const meetCard = h('div', { class: 'card' }, h('h3', null, `🗣️ Hocayla Özel Görüşme — ${club.staff.coach}`),
    h('div', { class: 'small muted' }, `Hocanın sana güveni: ${trust >= 60 ? 'yüksek' : trust >= 40 ? 'orta' : 'düşük'} · ${L.benchStreak ? `${L.benchStreak} maçtır forma giymedin` : 'forma süren düzenli'}`),
    av.ok ? null : h('p', null, badge(av.reason ?? '', '')),
    h('div', { class: 'btnrow' }, h('button', { class: 'btn small', disabled: !av.ok, onclick: meet('sure') }, MEETING_TR.sure)),
    h('div', { class: 'row' }, posSel, h('button', { class: 'btn small', disabled: !av.ok, onclick: () => meet('mevki', posSel.value)() }, MEETING_TR.mevki)),
    h('div', { class: 'row' }, candSel, h('button', { class: 'btn small', disabled: !av.ok || !cands.length, onclick: () => meet('transfer', Number(candSel.value))() }, MEETING_TR.transfer)),
    h('div', { class: 'btnrow' }, h('button', { class: 'btn small danger', disabled: !av.ok || L.listed, onclick: () => modal('Ayrılık talebi', 'Hocaya ve başkana ayrılmak istediğini söylemek üzeresin. Taraftar ve takım arkadaşların tepki gösterebilir.', [
      { label: 'Vazgeç', onClick: () => {} }, { label: 'Talep et', kind: 'danger', onClick: meet('ayrilik') }]) }, L.listed ? 'Transfer listesindesin' : MEETING_TR.ayrilik)),
    L.promises.length ? h('div', null, h('h3', { style: 'margin-top:10px' }, '📜 Sözler'), h('ul', { class: 'news' }, L.promises.map((pr) => h('li', { class: 'small' }, `${pr.status === 'open' ? '⏳' : pr.status === 'kept' ? '✅' : '❌'} ${pr.text}${pr.kind === 'sure' && pr.status === 'open' ? ` (${pr.progress}/${pr.target})` : ''}`)))) : null);
  const run = clubRun(w, club.id);
  const runCard = h('div', { class: 'card' }, h('h3', null, '📈 Takımın Gidişatı'),
    h('p', null, `Son maçlar: ${run.form || '—'} · İç sahada yenilmezlik: ${run.homeStreak} · Galibiyetsiz: ${run.winless}`),
    run.fortress ? badge('🏰 Stadyum kaleye döndü: iç sahada ekstra destek', 'green') : null,
    L.protest || run.protest ? badge('📢 Taraftar protestosu: iç saha maçlarında tribünler gergin', 'red') : null,
    h('h3', { style: 'margin-top:10px' }, '🗂️ Soyunma Odası Günlüğü'), L.log.length ? h('ul', { class: 'news' }, L.log.slice(0, 10).map((x) => h('li', { class: 'small' }, x))) : h('p', { class: 'muted small' }, 'Henüz kayda değer bir şey yok.'));
  return h('div', { class: 'grid2' }, groups, meetCard, relCard, runCard);
}

// ------------------------------------------------------------------ GELİŞİM & SAĞLIK
function dev(w: World): HTMLElement {
  const p = userPlayer(w);
  const L = ensureLife(w);
  const club = userClub(w);
  const mul = injuryMul(w);
  const done = w.user.trainedThisWeek;
  const health = h('div', { class: 'card' }, h('h3', null, '🩺 Sağlık ve Yük'),
    h('p', null, 'Sakatlık riski: ', badge(`${riskLabel(mul)} (×${mul.toFixed(2)})`, mul < 0.8 ? 'green' : mul < 1.15 ? '' : 'red')),
    bar('Fiziksel yük (sık maç, yorgunluk)', L.load), bar('Stres', L.stress), bar('Gece hayatı', L.nightlife), bar('Odak', L.focus),
    p.inj ? h('p', null, badge(`Sakat: ${p.inj.name} — ${p.inj.weeks} hafta`, 'red')) : null,
    L.rehab ? h('p', null, badge(`Rehabilitasyon: ${L.rehab.left} maç kademeli dönüş · korku %${Math.round(L.rehab.fear)}`, 'gold')) : null,
    L.chronic.length ? h('div', { class: 'small' }, '⚠️ Hassas bölgeler: ', L.chronic.map((c) => `${c.zone} (${'●'.repeat(Math.max(1, Math.round(c.level)))})`).join(', ')) : h('div', { class: 'small muted' }, 'Kronik hassas bölge yok.'),
    h('p', { class: 'small muted' }, 'Risk rastgele değil: yük, stres, gece hayatı, yaş ve eski sakatlık bölgeleri birikir. Dinlenme, fizyoterapi ve kişisel ekip (Yaşam) riski düşürür.'),
    h('div', { class: 'btnrow' },
      h('button', { class: 'btn small', disabled: done, onclick: () => { toast(rehabSession(w), 'info'); autosave(); rerender(); } }, '🧑‍⚕️ Fizyoterapi seansı'),
      h('button', { class: 'btn small primary', disabled: done || !!p.inj, onclick: () => { toast(trainWeakness(w), 'good'); autosave(); rerender(); } }, `🎯 Zayıf yön çalışması (${weakest(p).map((i) => ATTR_TR[ATTRS[i]]).join(', ')})`)));
  const traits = h('div', { class: 'card' }, h('h3', null, '⭐ Özel Yetenekler'),
    h('p', { class: 'small muted' }, 'Sahada yaptıklarınla açılır: plase goller, frikik golleri, kafa golleri, çalımlar, 90 dakikalık maçlar…'),
    h('div', { class: 'traits' }, (Object.keys(TRAITS) as TraitKey[]).map((k) => {
      const t = TRAITS[k];
      const has = L.traits.includes(k);
      const xp = Math.min(t.need, L.traitXp[k] ?? 0);
      return h('div', { class: `trait ${has ? 'on' : ''}` }, h('b', null, `${t.icon} ${t.label}`), h('div', { class: 'small muted' }, t.desc),
        has ? badge('Açıldı', 'green') : bar(`İlerleme ${Math.floor(xp)}/${t.need}${t.req && !t.req(p) ? ' · özellik şartı eksik' : ''}`, (xp / t.need) * 100));
    })));
  const mentor = L.mentor != null ? w.players[L.mentor] : null;
  const mentee = L.mentee != null ? w.players[L.mentee] : null;
  const youngs = club ? club.squad.map((id) => w.players[id]).filter((m) => m && !m.user && m.age <= 21) : [];
  const sel = h('select', null, youngs.map((m) => h('option', { value: m.id, selected: m.id === L.mentee }, `${m.fn} ${m.ln} (${m.age}, ${POS_TR[m.pos]})`))) as HTMLSelectElement;
  const mentorCard = h('div', { class: 'card' }, h('h3', null, '🧑‍🏫 Mentorluk'),
    h('p', { class: 'small' }, mentor ? `Ağabeyin ${mentor.fn} ${mentor.ln} her hafta soğukkanlılık ve liderlik gelişimine katkı sağlıyor.` : 'Bir ağabeyin yok. Soyunma odasındaki tecrübeliler teklif ederse kabul edebilirsin.'),
    p.age >= 28 ? h('div', null, h('p', { class: 'small' }, mentee ? `Öğrencin: ${mentee.fn} ${mentee.ln}` : 'Bir genci yanına alıp yetiştirebilirsin (liderlik + takım uyumu).'),
      youngs.length ? h('div', { class: 'row' }, sel, h('button', { class: 'btn small', onclick: () => { toast(setMentee(w, Number(sel.value)), 'good'); autosave(); rerender(); } }, 'Mentor ol')) : h('p', { class: 'muted small' }, 'Takımda 21 yaş altı oyuncu yok.'))
      : h('p', { class: 'small muted' }, '28 yaşından sonra gençlere mentorluk yapabilirsin.'));
  return h('div', { class: 'grid2' }, health, traits, mentorCard,
    L.friendlies.length ? h('div', { class: 'card' }, h('h3', null, '🤝 Hazırlık Maçları'), h('ul', { class: 'news' }, L.friendlies.map((f) => h('li', null, f)))) : null);
}

function finance(w: World): HTMLElement {
  const L = ensureLife(w);
  const amt = h('input', { type: 'number', value: '10000', min: '0', step: '1000' }) as HTMLInputElement;
  return h('div', { class: 'grid2' },
    h('div', { class: 'card' }, h('h3', null, '🏦 Banka'),
      h('p', null, `Nakit: ${money(w.user.money)} · Vadeli hesap: ${money(L.savings)} (yıllık ~%4)`),
      h('p', null, h('b', null, `Net servet: ${money(netWorth(w))}`), h('span', { class: 'small muted' }, ` · son hafta pasif gelir ${money(L.incomeLog)}`)),
      h('div', { class: 'row' }, amt, h('button', { class: 'btn small', onclick: () => { toast(deposit(w, Number(amt.value))); rerender(); } }, 'Yatır'), h('button', { class: 'btn small', onclick: () => { toast(withdraw(w, Number(amt.value))); rerender(); } }, 'Çek')),
      h('p', { class: 'small muted' }, 'Futbol kariyeri kısa: birikim ve yatırımlar emeklilik ekranında servetine yansır. Lüks harcamalar odağını dağıtır.')),
    h('div', { class: 'card' }, h('h3', null, '📈 Yatırımların'),
      L.investments.length ? h('table', null, L.investments.map((i) => h('tr', null, h('td', null, `${i.name}${i.failed ? ' (iflas)' : ''}`), h('td', { class: 'num' }, money(i.value)), h('td', { class: `num small ${i.value >= i.cost ? 'good' : 'bad'}` }, `${i.value >= i.cost ? '+' : ''}${Math.round((i.value / i.cost - 1) * 100)}%`),
        h('td', null, h('button', { class: 'btn small', onclick: () => { toast(sellInvestment(w, i.id)); rerender(); } }, 'Sat'))))) : h('p', { class: 'muted small' }, 'Henüz yatırımın yok.')),
    ...Object.entries(INVEST).map(([k, v]) => h('div', { class: 'card', style: 'background:var(--panel2)' }, h('b', null, v.name), h('div', { class: 'small muted' }, `${money(v.cost)} · ${v.desc}`),
      h('div', { class: 'small' }, [v.yieldW ? `getiri ~${money(Math.round(v.cost * v.yieldW))}/hf` : 'getiri: değer artışı', v.fail ? 'batma riski' : null].filter(Boolean).join(' · ')),
      h('button', { class: 'btn small primary', style: 'margin-top:6px', disabled: w.user.money < v.cost || (v.minFame ?? 0) > w.user.fame, onclick: () => { toast(invest(w, k), 'good'); rerender(); } }, (v.minFame ?? 0) > w.user.fame ? `🔒 Şöhret ${v.minFame}` : 'Yatırım yap'))));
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
  return h('div', null, h('div', { class: 'card', style: 'margin-bottom:12px' }, sel), box, worldHistory(w, sel));
}

function worldHistory(w: World, sel: HTMLSelectElement): HTMLElement {
  const M = ensureMarket(w);
  const lgName = () => w.leagues.find((l) => l.id === sel.value)?.name;
  const hist = h('div');
  const drawHist = () => {
    const name = lgName();
    const list = (name ? w.honours.filter((x) => x.league === name) : w.honours).slice().reverse();
    const counts = new Map<string, number>();
    for (const x of list) counts.set(x.club, (counts.get(x.club) ?? 0) + 1);
    const kings = (w.awards ?? []).flatMap((a) => a.list.filter((x) => x.title === 'Gol Kralı' && x.league === name).map((x) => ({ s: a.season, x }))).reverse();
    hist.replaceChildren(h('h3', null, `📜 Tarihçe${name ? ` — ${name}` : ''}`),
      list.length ? h('div', { class: 'grid2' },
        h('div', null, h('b', { class: 'small' }, 'Şampiyonlar'), h('ul', { class: 'news' }, list.slice(0, 12).map((x) => h('li', null, `${x.season}: `, h('b', null, x.club))))),
        h('div', null, h('b', { class: 'small' }, 'En çok şampiyonluk'), h('ul', { class: 'news' }, [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, n]) => h('li', null, `${c} — ${n}`))),
          kings.length ? [h('b', { class: 'small' }, 'Gol kralları'), h('ul', { class: 'news' }, kings.slice(0, 8).map((k) => h('li', null, `${k.s}: ${k.x.name} (${k.x.club}) ${k.x.value}`)))] : null))
        : h('p', { class: 'small muted' }, 'Tarih her sezon sonunda kendiliğinden yazılır: şampiyonlar, gol kralları ve kulüp sayıları burada birikir.'));
  };
  sel.addEventListener('change', drawHist);
  drawHist();
  const ranks = rankCountries(w);
  return h('div', { class: 'grid2', style: 'margin-top:12px' },
    h('div', { class: 'card', style: 'grid-column:1/-1' }, hist),
    h('div', { class: 'card scroll-x', style: 'grid-column:1/-1' }, h('h3', null, '🌍 UEFA Ülke Sıralaması'),
      h('table', null, h('tr', null, ['#', 'Ülke', 'Son 5 sezon', 'Toplam', 'Kontenjan'].map((t) => h('th', null, t))),
        ranks.map((k, i) => { const l = w.leagues.find((x) => x.tier === 1 && x.country === k)!; return h('tr', { class: k === 'TR' ? 'me' : '' }, h('td', null, i + 1), h('td', null, `${l.flag} ${l.name}`), h('td', { class: 'small' }, M.coef[k].map((v) => v.toFixed(1)).join(' · ')), h('td', { class: 'num' }, coefTotal(M.coef[k]).toFixed(1)), h('td', { class: 'num' }, l.europeSpots ?? '')); })),
      h('p', { class: 'small muted' }, 'Avrupa kupalarındaki galibiyetler ve tur atlamalar ülke puanı getirir; sıralama lig prestijini, piyasa değerlerini ve Avrupa kontenjanını belirler.')),
    h('div', { class: 'card' }, h('h3', null, '⭐ Yükselen Yıldızlar (U21)'),
      h('table', null, risingStars(w).map((p) => h('tr', { class: p.user ? 'me' : '' }, h('td', null, `${p.fn} ${p.ln}`), h('td', { class: 'small muted' }, `${p.age} · ${p.pos}`), h('td', { class: 'small' }, p.club ? w.clubs[p.club].short : ''), h('td', { class: 'num' }, ovr(p)), h('td', { class: 'num small muted' }, money(p.value))))),
    ),
    h('div', { class: 'card' }, h('h3', null, '💰 En Zengin Kulüpler'),
      h('table', null, richestClubs(w, 6).map((c) => h('tr', null, h('td', null, c.name), h('td', { class: 'num' }, money(c.budget)))))));
}

// ------------------------------------------------------------------ KULÜP
function clubWorldCard(w: World, c: Club): HTMLElement {
  ensureMarket(w);
  const g = goalProgress(w, c);
  const f = c.fac!;
  return h('div', { class: 'card' }, h('h3', null, '🎯 Sezon Hedefi ve Tesisler'),
    c.goal ? h('p', null, h('b', null, GOAL_TR[c.goal.kind]), g ? h('span', { class: 'small' }, ` · şu an ${g.pos}. sıra (hedef ${g.target}) `) : null, g ? badge(g.ok ? 'yolunda' : 'risk altında', g.ok ? 'green' : 'red') : null) : null,
    h('p', { class: 'small muted' }, 'Hedef tutmazsa hocanın koltuğu sallanır; tutarsa kulüp bütçesi ve itibarı artar.'),
    (Object.keys(FAC_TR) as (keyof ClubFacilities)[]).map((k) => h('div', { class: 'fac' }, h('span', null, `${FAC_TR[k].icon} ${FAC_TR[k].label}`), h('span', { class: 'stars', title: FAC_TR[k].effect }, '★'.repeat(f[k]) + '☆'.repeat(5 - f[k])))),
    h('p', { class: 'small muted' }, `Antrenman verimi ×${trainFacMul(w).toFixed(2)} · sakatlık riski ×${medInjuryMul(w).toFixed(2)} · kulüpler sezon sonunda gelirle tesis yatırımı yapar.`),
    ensureMarket(w).goalsLog.length ? h('ul', { class: 'news' }, ensureMarket(w).goalsLog.slice(0, 4).map((t) => h('li', { class: 'small' }, t))) : null);
}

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
    clubWorldCard(w, c),
    h('div', { class: 'card scroll-x', style: 'grid-column:1/-1' }, h('h3', null, `Kadro (${squad.length})`),
      h('table', null, h('tr', null, ['Oyuncu', 'Poz', 'Yaş', 'GEN', 'M', 'G', 'A', 'Değer', 'Durum'].map((t) => h('th', null, t))),
        squad.map((p) => h('tr', { class: p.user ? 'me' : '' }, h('td', null, `${p.fn} ${p.ln}`), h('td', null, p.pos), h('td', null, p.age), h('td', null, h('b', null, ovr(p))), h('td', null, p.s.apps), h('td', null, p.s.goals), h('td', null, p.s.assists), h('td', null, money(p.value)), h('td', null, p.inj ? badge('Sakat', 'red') : ''))))));
}

// ------------------------------------------------------------------ TRANSFER
function valueChart(w: World): HTMLElement {
  const hist = ensureMarket(w).valueHist.slice(-40);
  const box = h('div', { class: 'vchart' });
  if (hist.length < 2) { box.append(h('p', { class: 'small muted' }, 'Değer grafiği birkaç hafta sonra oluşur.')); return box; }
  const W = 320, H = 90, max = Math.max(...hist.map((x) => x.v)), min = Math.min(...hist.map((x) => x.v));
  const range = Math.max(max - min, max * 0.15, 1), lo = (max + min) / 2 - range / 2;
  const pts = hist.map((x, i) => `${Math.round((i / (hist.length - 1)) * W)},${Math.round(H - 6 - ((x.v - lo) / range) * (H - 12))}`).join(' ');
  const up = hist[hist.length - 1].v >= hist[0].v * 0.995;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Piyasa değeri grafiği"><polyline fill="none" stroke="${up ? 'var(--accent)' : 'var(--bad)'}" stroke-width="2.5" points="${pts}"/></svg>`;
  box.append(h('div', { class: 'small muted row', style: 'justify-content:space-between' }, h('span', null, `en düşük ${money(min)}`), h('span', null, `en yüksek ${money(max)}`)));
  return box;
}

function contractCard(w: World): HTMLElement {
  const p = userPlayer(w);
  const M = ensureMarket(w);
  const left = contractLeft(w, p);
  const c = userClub(w);
  return h('div', { class: 'card' }, h('h3', null, '💶 Piyasa Değerin'),
    h('div', { class: 'big-value' }, money(p.value)),
    valueChart(w),
    h('p', { class: 'small' }, c ? `${c.name} · haftalık ${money(p.wage)} · sözleşme ${p.contract + 1} yazına kadar (${left <= 0 ? 'son sezon' : `${left + 1} sezon`})` : 'Serbest oyuncusun.'),
    h('p', { class: 'small muted' }, `Primler: maç ${money(M.bonus.app)} · gol ${money(M.bonus.goal)} · serbest kalma bedeli ${M.release ? money(M.release) : 'yok'}`,
      M.sellOn ? ` · ${w.clubs[M.sellOn.club]?.name} sonraki satıştan %${M.sellOn.pct} alır` : '', M.buyOption ? ` · satın alma opsiyonu ${money(M.buyOption.fee)}` : ''),
    M.preAgreed ? h('div', { class: 'event-card card', style: 'margin-top:8px' }, h('b', null, `✍️ Ön anlaşma: ${w.clubs[M.preAgreed.club].name}`), h('div', { class: 'small' }, `Sezon sonunda bedelsiz · ${money(M.preAgreed.wage)}/hf · ${M.preAgreed.years} yıl · imza parası ${money(M.preAgreed.signOn)}`))
      : bosmanWindow(w) ? h('p', null, badge('Bosman penceresi açık', 'green'), h('span', { class: 'small' }, ' Sözleşmenin son 6 ayındasın: kulüpler bonservissiz ön anlaşma teklif edebilir.')) : null,
    w.locker?.listed ? h('p', null, badge('Transfer listesindesin', 'red')) : null);
}

function offerCard(w: World, o: Offer): HTMLElement {
  const c = w.clubs[o.club];
  const lg = w.leagues.find((l) => l.id === c.league)!;
  const title = o.bosman ? `Bonservissiz ön anlaşma — ${c.name}` : o.type === 'renew' ? `Sözleşme yenileme — ${c.name}` : o.type === 'loan' ? `Kiralık — ${c.name}` : c.name;
  const terms = [`maaş ${money(o.wage)}/hf`, `${o.years} yıl`, o.fee ? `bonservis ${money(o.fee)}` : '', o.signOn ? `imza parası ${money(o.signOn)}` : '', o.goalBonus ? `gol primi ${money(o.goalBonus)}` : '',
    o.appBonus ? `maç primi ${money(o.appBonus)}` : '', o.release ? `serbest kalma ${money(o.release)}` : '', o.buyOption ? `satın alma opsiyonu ${money(o.buyOption)}` : '', o.sellOn ? `eski kulübe %${o.sellOn} pay` : '',
    o.swap && w.players[o.swap] ? `takas: ${w.players[o.swap].fn} ${w.players[o.swap].ln}` : ''].filter(Boolean).join(' · ');
  const done = () => { autosave(); rerender(); };
  const wageIn = h('input', { type: 'number', value: String(Math.round(o.wage * 1.15 / 10) * 10), min: '0', step: '100', style: 'width:110px' }) as HTMLInputElement;
  const yearsSel = h('select', null, [1, 2, 3, 4, 5].map((y) => h('option', { value: String(y), selected: y === o.years }, `${y} yıl`))) as HTMLSelectElement;
  const relSel = h('select', null, h('option', { value: 'yuksek' }, 'Serbest kalma: kulüp belirlesin'), h('option', { value: 'dusuk' }, 'Düşük serbest kalma bedeli'), h('option', { value: 'yok' }, 'Serbest kalma maddesi olmasın')) as HTMLSelectElement;
  const canNegotiate = o.type !== 'loan' && o.status !== 'clubRejected';
  return h('div', { class: `card offer ${o.status === 'clubRejected' ? 'rejected' : ''}` },
    h('b', null, title), h('div', { class: 'small muted' }, `${lg.flag} ${lg.name} · itibar ${Math.round(c.rep)} · ${GOAL_TR[c.goal?.kind ?? 'ilkyari']} · son hafta ${o.expires}`),
    h('div', { class: 'small', style: 'margin-top:4px' }, terms),
    o.note ? h('div', { class: 'small', style: 'margin-top:4px;color:var(--accent)' }, o.note) : null,
    canNegotiate ? h('details', { class: 'nego' }, h('summary', null, `🤝 Pazarlık et${o.patience != null ? ` (sabır ${'●'.repeat(Math.max(0, o.patience))})` : ''}`),
      h('div', { class: 'row', style: 'margin-top:6px' }, h('label', { class: 'small' }, 'Maaş €/hf ', wageIn), yearsSel, relSel,
        h('button', { class: 'btn small', onclick: () => { const r = negotiate(w, o.id, { wage: Number(wageIn.value) || o.wage, years: Number(yearsSel.value), release: relSel.value as 'yok' | 'dusuk' | 'yuksek' }); toast(r.text, r.result === 'red' ? 'bad' : 'good'); done(); } }, 'Talep et'))) : null,
    h('div', { class: 'row', style: 'margin-top:8px' },
      o.status === 'clubRejected'
        ? [h('button', { class: 'btn small danger', onclick: () => { const r = forceMove(w, o.id); toast(r.text, r.ok ? 'good' : 'bad'); done(); } }, '😤 Transfer için bastır'),
          h('button', { class: 'btn small', disabled: !!o.swap, onclick: () => { const r = proposeSwap(w, o.id); toast(r.text, r.ok ? 'good' : 'bad'); done(); } }, '🔁 Takas öner')]
        : h('button', { class: 'btn primary small', onclick: () => { toast(acceptOffer(w, o.id), 'good'); done(); } }, o.bosman ? 'Ön anlaşma imzala' : 'Kabul Et'),
      h('button', { class: 'btn small', onclick: () => { rejectOffer(w, o.id); rerender(); } }, 'Reddet')));
}

function transfer(w: World): HTMLElement {
  const offers = w.user.offers;
  return h('div', { class: 'grid2' },
    contractCard(w),
    h('div', { class: 'card' }, h('h3', null, `Teklifler (${offers.length})`),
      offers.length ? offers.map((o) => offerCard(w, o)) : h('p', { class: 'muted' }, 'Şu an teklif yok. Transfer dönemleri: yaz (sezon sonu) ve devre arası; sözleşmenin son 6 ayında bonservissiz ön anlaşma teklifleri gelir. İyi performans + şöhret = daha çok ve daha iyi teklif.'),
      h('p', { class: 'small muted' }, 'İpucu: Kulübün bonservisi az bulursa bastırabilir (hoca/taraftar ilişkisi zarar görür) ya da alıcı kulüpten takas isteyebilirsin. Serbest kalma bedelini ödeyen kulübü kimse durduramaz.')),
    h('div', { class: 'card' }, h('h3', null, 'Sponsorluklar'),
      w.user.sponsors.map((s) => h('div', null, badge(s.brand, 'green'), ` ${money(s.weekly)}/hf · ${s.req}`)),
      w.user.sponsorOffers.map((s) => h('div', { class: 'card', style: 'background:var(--panel2);margin-top:8px' }, h('b', null, s.brand), h('div', { class: 'small muted' }, `${money(s.weekly)}/hafta · ${s.req}`),
        h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { class: 'btn primary small', onclick: () => { toast(acceptSponsor(w, s.id), 'good'); rerender(); } }, 'İmzala'), h('button', { class: 'btn small', onclick: () => { rejectSponsor(w, s.id); rerender(); } }, 'Reddet')))),
      !w.user.sponsors.length && !w.user.sponsorOffers.length ? h('p', { class: 'muted' }, 'Sponsorlar şöhreti yüksek oyuncuları arar.') : null));
}

// ------------------------------------------------------------------ YAŞAM
let lifeCat: LifestyleCat | 'etkinlik' | 'finans' = 'etkinlik';
function life(w: World): HTMLElement {
  const owned = lifestyleOf(w);
  const weekly = owned.reduce((s, l) => s + (l.income ?? 0) - l.upkeep, 0);
  const cats = h('div', { class: 'row', style: 'margin:10px 0' },
    h('button', { class: `btn small ${lifeCat === 'finans' ? 'on' : ''}`, onclick: () => { lifeCat = 'finans'; rerender(); } }, '💰 Finans'),
    h('button', { class: `btn small ${lifeCat === 'etkinlik' ? 'on' : ''}`, onclick: () => { lifeCat = 'etkinlik'; rerender(); } }, '🎤 Etkinlikler'),
    (Object.keys(CAT_TR) as LifestyleCat[]).map((c) => h('button', { class: `btn small ${lifeCat === c ? 'on' : ''}`, onclick: () => { lifeCat = c; rerender(); } }, CAT_TR[c])));
  let list: HTMLElement;
  if (lifeCat === 'finans') list = finance(w);
  else if (lifeCat === 'etkinlik') {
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
    social(w),
    h('div', { style: 'display:grid;gap:10px' }, h('h3', null, '📰 Gazete Manşetleri'), w.media.slice(0, 14).map(paper)));
}

function social(w: World): HTMLElement {
  const L = ensureLocker(w);
  const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} Mn` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} B` : String(n));
  return h('div', { class: 'card social' }, h('h3', null, '📱 Sosyal Medya'),
    h('div', { class: 'small muted' }, `${fmt(L.followers)} takipçi`),
    L.trends.length ? h('div', { class: 'trends' }, h('b', { class: 'small' }, 'Gündemde: '), L.trends.map((t) => h('span', { class: 'trend' }, t))) : null,
    L.social.length ? h('div', { class: 'posts' }, L.social.slice(0, 12).map((s) => h('div', { class: `post ${s.tone}` },
      h('div', { class: 'small' }, h('b', null, s.author), ' ', h('span', { class: 'muted' }, `${s.handle} · ${s.week}. hf`)), h('div', null, s.text), h('div', { class: 'small muted' }, `♥ ${fmt(s.likes)}`)))) : h('p', { class: 'muted small' }, 'Henüz hakkında konuşulmuyor. Sahada ses getir!'));
}

// ------------------------------------------------------------------ KAYIT
// ------------------------------------------------------------------ TARİHÇE (Aşama 7)
let storyView: 'album' | 'ilkler' | 'rozet' | 'gunluk' | 'tunel' = 'album';
function miniReplay(c: AlbumCard): HTMLElement {
  const box = h('div', { class: 'replay' });
  if (!c.timeline.length) return box;
  const max = Math.max(90, ...c.timeline.map((g) => g.m));
  const dots = c.timeline.map((g) => `<circle cx="${Math.round(6 + (g.m / max) * 288)}" cy="${g.mine ? 10 : 26}" r="${g.me ? 6 : 4}" fill="${g.me ? 'var(--accent2)' : g.mine ? 'var(--accent)' : 'var(--bad)'}"><title>${g.m}'</title></circle>`).join('');
  box.innerHTML = `<svg viewBox="0 0 300 36" role="img" aria-label="Maçın gol zaman çizelgesi"><line x1="6" y1="18" x2="294" y2="18" stroke="var(--line)" stroke-width="2"/><line x1="150" y1="12" x2="150" y2="24" stroke="var(--muted)"/>${dots}</svg>`;
  return box;
}
function formChart(w: World): HTMLElement {
  const pts = ensureChronicle(w).formLog.filter((f) => f.season === w.season);
  const box = h('div', { class: 'vchart' });
  if (pts.length < 2) { box.append(h('p', { class: 'small muted' }, 'Sezon form grafiği maç oynadıkça oluşur.')); return box; }
  const W = 320, H = 90;
  const xy = pts.map((f, i) => `${Math.round((i / (pts.length - 1)) * W)},${Math.round(H - ((clampN(f.r, 4, 10) - 4) / 6) * H)}`).join(' ');
  const y7 = Math.round(H - (3 / 6) * H);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Sezon form grafiği"><line x1="0" y1="${y7}" x2="${W}" y2="${y7}" stroke="var(--line)" stroke-dasharray="4 4"/><polyline fill="none" stroke="var(--accent2)" stroke-width="2.5" points="${xy}"/></svg>`;
  box.append(h('div', { class: 'small muted' }, `Maç puanları (kesikli çizgi = 7.0) · ${pts.length} maç`));
  return box;
}
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function story(w: World): HTMLElement {
  const C = ensureChronicle(w);
  const tabs = h('div', { class: 'row', style: 'margin-bottom:10px' }, ([['album', '📸 Albüm'], ['ilkler', '⭐ İlkler'], ['rozet', '🎖️ Rozetler'], ['gunluk', '📓 Günlük & Kupürler'], ['tunel', '🕰️ Zaman Tüneli & Rekorlar']] as const)
    .map(([k, l]) => h('button', { class: `btn small ${storyView === k ? 'on' : ''}`, onclick: () => { storyView = k; rerender(); } }, l)));
  let body: HTMLElement;
  if (storyView === 'album') {
    body = C.album.length ? h('div', { class: 'album' }, C.album.map((c) => h('div', { class: 'card album-card' }, h('div', { class: 'album-icon' }, c.icon), h('b', null, c.title),
      h('div', { class: 'small muted' }, `${seasonLabel(c.season)} · ${c.week}. hafta${c.opp ? ' · ' + c.opp : ''}`), c.score ? h('div', { class: 'small' }, c.score) : null, h('div', { class: 'small' }, c.text), miniReplay(c))))
      : h('p', { class: 'muted' }, 'Henüz albümde kart yok. İlk golün, derbi golleri, hat-trickler, son dakika golleri, VAR\'dan dönen kararlar, kupalar ve ödüller burada birer kart olarak saklanır.');
  } else if (storyView === 'ilkler') {
    body = h('table', null, Object.entries(FIRSTS).map(([k, label]) => { const f = C.firsts[k]; return h('tr', { class: f ? '' : 'muted' }, h('td', null, f ? '✅' : '⬜'), h('td', null, h('b', null, label)), h('td', { class: 'small' }, f ? `${seasonLabel(f.season)} · ${f.week}. hafta — ${f.text}` : 'henüz değil')); }));
  } else if (storyView === 'rozet') {
    body = h('div', { class: 'album' }, CHALLENGES.map((ch) => h('div', { class: `card badge-card ${C.badges[ch.id] ? 'won' : ''}` }, h('div', { class: 'album-icon' }, C.badges[ch.id] ? ch.icon : '🔒'), h('b', null, ch.title), h('div', { class: 'small' }, ch.desc),
      h('div', { class: 'small muted' }, C.badges[ch.id] ? `Kazanıldı: ${seasonLabel(Number(C.badges[ch.id]))}` : `Ödül: +${ch.fame} şöhret`))));
  } else if (storyView === 'gunluk') {
    body = h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h3', null, '📓 Kariyer Günlüğü'), C.diary.length ? C.diary.slice().reverse().map((d) => h('div', null, h('b', null, seasonLabel(d.season)), h('ul', { class: 'news' }, d.entries.slice().reverse().map((e) => h('li', { class: `small ${e.tone}` }, `${e.week}. hf · ${e.text}`))))) : h('p', { class: 'muted' }, 'Kırılma anları burada birikir.')),
      h('div', { class: 'card' }, h('h3', null, '🗞️ Gazete Kupürleri'), C.clippings.length ? C.clippings.slice(0, 40).map((m) => h('div', { class: `clip ${m.tone}` }, h('div', { class: 'small muted' }, `${m.paper} · ${seasonLabel(m.season)} ${m.week}. hafta`), h('b', null, m.title), h('div', { class: 'small' }, m.sub))) : h('p', { class: 'muted' }, 'Hakkındaki manşetler kesilip burada saklanır.')));
  } else {
    const r = C.records;
    const p = userPlayer(w);
    body = h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h3', null, '🏛️ Efsane Durumu'), legendCardView(w), h('button', { class: 'btn small', style: 'margin-top:8px', onclick: () => show(legacyScreen) }, 'Ayrıntılar, jübile ve veda')),
      h('div', { class: 'card' }, h('h3', null, '📈 Sezon Formu'), formChart(w)),
      h('div', { class: 'card scroll-x', style: 'grid-column:span 2' }, h('h3', null, '🏛️ Kişisel Müze & Rekorlar'),
        h('table', null, ([['Kariyer', `${p.c.apps + p.s.apps} maç · ${p.c.goals + p.s.goals} gol · ${p.c.assists + p.s.assists} asist`], ['Bir sezonda en çok gol', r.seasonGoals], ['Bir maçta en çok gol', r.matchGoals], ['En yüksek maç puanı', r.bestRating || '-'],
          ['En uzun gol serisi', `${r.scoringStreak} maç`], ['Derbi golleri', r.derbyGoals], ['Avrupa golleri', r.euroGoals], ['Oynanan final', r.finals], ['En yüksek piyasa değeri', money(r.maxValue)], ['En pahalı transferin', r.maxFee ? money(r.maxFee) : '-'],
          ['Kupalar', p.trophies.length], ['Rozetler', `${Object.keys(C.badges).length}/${CHALLENGES.length}`], ['Başlangıç', `${C.startClub} (${C.scenario ? SCENARIOS[C.scenario].label : ''})`]] as [string, string | number][])
          .map(([a, b]) => h('tr', null, h('td', { class: 'small' }, a), h('td', null, h('b', null, String(b))))))),
      h('div', { class: 'card', style: 'grid-column:1/-1' }, h('h3', null, '🕰️ Kariyer Zaman Tüneli'),
        h('div', { class: 'tl' }, timeline(w).map((t) => h('div', { class: 'tl-item' }, h('div', { class: 'tl-season' }, t.label), h('ul', { class: 'news' }, t.items.map((x) => h('li', { class: 'small' }, x))))))));
  }
  return h('div', null, tabs, body);
}

function save(w: World): HTMLElement {
  return h('div', { class: 'card' }, h('h3', null, `Kayıt Yönetimi — Slot ${app.slot}`),
    h('p', { class: 'small muted' }, 'Her hafta ve sezon sonunda otomatik kayıt yapılır (IndexedDB + localStorage yedek). İnternet gerekmez.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => autosave(false) }, '💾 Şimdi Kaydet'),
      h('button', { class: 'btn', onclick: async () => { await saveWorld(w, app.slot, 'backup'); toast('Yedek kopya oluşturuldu.', 'good'); } }, '🗂️ Yedek Kopya Al'),
      h('button', { class: 'btn', onclick: () => exportFile(w) }, '⬇️ Dosyaya Aktar'),
      h('button', { class: 'btn', onclick: async () => { await autosave(); show(menuScreen); } }, '🏠 Ana Menü')),
    importBox(w));
}

function importBox(w: World): HTMLElement {
  const ta = h('textarea', { rows: '7', style: 'width:100%;font-family:monospace', placeholder: IMPORT_SAMPLE }) as HTMLTextAreaElement;
  const out = h('div', { class: 'small' });
  const fileIn = h('input', { type: 'file', accept: '.csv,.json,.txt,text/csv,application/json', style: 'display:none' }) as HTMLInputElement;
  fileIn.addEventListener('change', async () => { const f = fileIn.files?.[0]; if (f) ta.value = await f.text(); });
  return h('div', { class: 'card', style: 'background:var(--panel2);margin-top:14px' }, h('h3', null, '📥 Kadro ve İsim Güncellemesi (JSON / CSV)'),
    h('p', { class: 'small muted' }, 'Transfer dönemlerinden sonra kadroları kendin güncelleyebilirsin. CSV: Kulüp;Ad Soyad;POZ;DoğumYılı;Ülke;OVR · kulüp adı değiştirmek için: #kulup;Eski Ad;Yeni Ad;KISA · JSON: { players: [...], clubs: [...] }. Var olan oyuncu güncellenir/transfer edilir, yoksa eklenir.'),
    ta, h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { class: 'btn small', onclick: () => fileIn.click() }, '📂 Dosya seç'), fileIn,
      h('button', { class: 'btn small', onclick: () => { ta.value = IMPORT_SAMPLE; } }, 'Örnek'),
      h('button', { class: 'btn primary small', onclick: () => {
        const r = importRoster(w, ta.value);
        out.replaceChildren(h('p', null, `✅ ${r.updated} güncellendi · ${r.added} eklendi · ${r.moved} transfer · ${r.renamed} kulüp adı`), r.errors.length ? h('ul', { class: 'news' }, r.errors.slice(0, 12).map((e) => h('li', { class: 'bad' }, e))) : '');
        if (r.updated + r.added + r.renamed) { autosave(); toast('Kadro güncellemesi uygulandı.', 'good'); }
      } }, 'Uygula')), out);
}

/** Stada geliş sahnesi yalnızca önemli maçlarda: kupa, milli maç, jübile ya da ligde o anki ilk 3 takımdan biriyle. */
function bigMatch(w: World): boolean {
  const pm = pendingMatch(w);
  if (!pm) return false;
  if (pm.kind !== 'league') return true;
  const lid = w.clubs[pm.homeId]?.league;
  const ls = lid ? w.ls[lid] : null;
  if (!ls) return false;
  const top = standings(ls).slice(0, 3).map((r) => r.club);
  return top.includes(pm.homeId) || top.includes(pm.awayId);
}
