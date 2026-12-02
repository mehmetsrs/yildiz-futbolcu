import { h, bar, badge, toast, modal } from '../dom';
import { app, show, autosave } from '../app';
import { ATTRS, ATTR_TR, POS_TR, seasonLabel, type World } from '../../core/types';
import { money } from '../../core/util';
import { userPlayer, userClub } from '../../engine/worldGen';
import { ovr, clubTargetOvr } from '../../engine/ratings';
import { standings } from '../../engine/fixtures';
import { userFixture, playWeek, isSeasonOver } from '../../engine/season';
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
  const uf = userFixture(w);
  const over = isSeasonOver(w);
  const act = (fn: () => string) => () => { toast(fn(), 'info'); rerender(); };
  let matchCard: HTMLElement;
  if (over) {
    matchCard = h('div', { class: 'card' }, h('h3', null, 'Sezon tamamlandı'), h('p', null, 'Tüm maçlar oynandı. Sezon sonu: şampiyonlar, terfi/düşme, yaşlanma, emeklilikler ve altyapı.'),
      h('button', { class: 'btn gold', onclick: () => show(seasonEndScreen) }, '🏁 Sezon Sonu Raporu'));
  } else if (uf) {
    const home = w.clubs[uf.fx.h];
    const away = w.clubs[uf.fx.a];
    const imp = matchImportance(w, home, away);
    matchCard = h('div', { class: 'card' },
      h('h3', null, `Hafta ${w.week} · ${uf.league.name}`),
      h('div', { class: 'row', style: 'justify-content:center;font-size:20px;font-weight:900;margin:8px 0' },
        h('span', null, home.name), h('span', { class: 'muted' }, 'vs'), h('span', null, away.name)),
      h('div', { style: 'text-align:center' }, imp.tags.map((t) => badge(t, t === 'DERBİ' ? 'red' : 'gold')), badge(`🏟️ ${home.stadium} (${home.cap.toLocaleString('tr-TR')})`)),
      p.inj ? h('p', { class: 'muted' }, `Sakatsın: ${p.inj.name} — ${p.inj.weeks} hafta.`) : null,
      (p.susp ?? 0) > 0 ? h('p', null, badge(`🟥 Cezalısın: ${p.susp} maç`, 'red')) : (p.yc ?? 0) === 3 ? h('p', null, badge('🟨 3 sarı kartın var — bir sarı daha cezalı duruma düşürür', 'gold')) : null,
      h('div', { class: 'row', style: 'justify-content:center;margin-top:10px' },
        h('button', { class: 'btn primary', onclick: () => show(matchScreen) }, p.inj || (p.susp ?? 0) > 0 ? '📺 Maçı İzle' : '⚽ Maça Çık'),
        h('button', { class: 'btn', onclick: () => { playWeek(w); afterWeek(); } }, '⏩ Simüle Et')));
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
  return h('div', { class: 'grid2' }, matchCard, status, activity, clubCard, head ? paper(head) : null, news);
}

function afterWeek(): void {
  const w = app.world!;
  autosave();
  if (isSeasonOver(w)) show(seasonEndScreen);
  else rerender();
}

function paper(m: World['media'][number]): HTMLElement {
  return h('div', { class: `paper ${m.tone}` }, h('div', { class: 'mast' }, h('span', null, m.paper), h('span', null, `${seasonLabel(m.season)} · ${m.week}. hafta`)), h('h4', null, m.title), h('div', null, m.sub));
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
  const sel = h('select', null, w.leagues.map((l) => h('option', { value: l.id, selected: club ? l.id === club.league : l.id === 'tr1' }, `${l.flag} ${l.name}`))) as HTMLSelectElement;
  const box = h('div');
  const draw = () => {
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
