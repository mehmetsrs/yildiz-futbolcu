import { h, badge, modal } from '../dom';
import { app, show, autosave } from '../app';
import { endSeason, type SeasonSummary } from '../../engine/season';
import { userPlayer } from '../../engine/worldGen';
import { seasonLabel } from '../../core/types';
import { hubScreen } from './hub';
import { menuScreen } from './menu';
import { netWorth, ensureLife } from '../../engine/life';
import { money } from '../../core/util';

export function seasonEndScreen(): HTMLElement {
  const w = app.world!;
  const label = seasonLabel(w.season);
  const box = h('div', { class: 'menu' });
  const run = () => {
    const s: SeasonSummary = endSeason(w);
    autosave();
    box.replaceChildren(summary(s));
  };
  box.append(
    h('div', { class: 'logo' }, h('h1', null, `${label} `, h('span', null, 'Sezon Sonu'))),
    h('div', { class: 'card' }, h('p', null, 'Play-off maçları oynanacak, şampiyonlar belirlenecek, terfi ve düşmeler uygulanacak. Ardından kullanıcı dahil TÜM futbolcular 1 yaş büyüyecek; gelişim/gerileme, emeklilik ve altyapı alımları gerçekleşecek.'),
      h('button', { class: 'btn gold', onclick: run }, '🏁 Sezonu Kapat')));
  return box;
}

function summary(s: SeasonSummary): HTMLElement {
  const w = app.world!;
  const p = userPlayer(w);
  const u = s.user;
  const canRetire = p.age >= 33;
  return h('div', null,
    h('div', { class: 'logo' }, h('h1', null, s.season, ' ', h('span', null, 'Özeti'))),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h3', null, 'Senin Sezonun'),
        h('p', null, `${u.club} (${u.league}) · ${u.apps} maç · ${u.goals} gol · ${u.assists} asist · ort. ${u.avg ? u.avg.toFixed(2) : '-'}`),
        h('p', null, `Yaş ${u.age} → ${p.age} · Genel güç ${u.ovrBefore} → `, h('b', null, u.ovrAfter)),
        u.trophies.map((t) => h('div', null, badge('🏆 ' + t, 'gold')))),
      s.ballon.length ? h('div', { class: 'card ballon' }, h('h3', null, '🥇 Altın Top ', s.season),
        h('table', null, s.ballon.map((b, i) => h('tr', { class: b.pid === p.id ? 'me' : '' }, h('td', null, i + 1), h('td', null, h('b', null, b.name)), h('td', { class: 'small muted' }, b.club), h('td', { class: 'num' }, b.score))))) : null,
      s.market?.length ? h('div', { class: 'card' }, h('h3', null, '🏢 Kulüp Dünyası'), h('ul', { class: 'news' }, s.market.map((t) => h('li', { class: 'small' }, t)))) : null,
      h('div', { class: 'card' }, h('h3', null, '🏆 Kupalar'), s.national ? h('p', null, badge(s.national, 'gold')) : null,
        h('ul', { class: 'news' }, s.cups.map((c) => h('li', null, `${c.icon} ${c.name}: `, h('b', null, c.champion))))),
      h('div', { class: 'card' }, h('h3', null, '🏅 Bireysel Ödüller'),
        h('table', null, s.awards.filter((a) => a.title !== 'Altın Top' && (a.pid === p.id || /Süper Lig|Premier|La Liga|Serie A|Bundesliga|Ligue 1/.test(a.league) || a.league === u.league)).map((a) => h('tr', { class: a.pid === p.id ? 'me' : '' }, h('td', { class: 'small' }, a.title), h('td', { class: 'small muted' }, a.league), h('td', null, a.name), h('td', { class: 'small' }, a.value))))),
      h('div', { class: 'card' }, h('h3', null, 'Şampiyonlar'), h('ul', { class: 'news' }, s.champions.map((c) => h('li', null, `${c.league}: `, h('b', null, c.club))))),
      h('div', { class: 'card' }, h('h3', null, '⬆️ Terfi edenler'), h('ul', { class: 'news' }, s.promoted.map((x) => h('li', { class: 'small' }, `${x.club}: ${x.from} → ${x.to} (${x.how})`)))),
      h('div', { class: 'card' }, h('h3', null, '⬇️ Düşenler'), h('ul', { class: 'news' }, s.relegated.map((x) => h('li', { class: 'small' }, `${x.club}: ${x.from} → ${x.to}`)))),
      h('div', { class: 'card' }, h('h3', null, '👟 Gol Kralları'), h('ul', { class: 'news' }, s.topScorers.map((t) => h('li', { class: 'small' }, `${t.league}: ${t.name} (${t.club}) — ${t.goals}`)))),
      h('div', { class: 'card' }, h('h3', null, '👋 Emekliye ayrılan yıldızlar'), s.retired.length ? h('ul', { class: 'news' }, s.retired.slice(0, 20).map((t) => h('li', { class: 'small' }, t))) : h('p', { class: 'muted' }, 'Kayda değer emeklilik yok.'),
        h('p', { class: 'small muted' }, `Altyapıdan ${s.youth} genç oyuncu profesyonel kadrolara katıldı.`)),
      h('div', { class: 'card' }, h('h3', null, '💸 Önemli transferler'), s.transfers.length ? h('ul', { class: 'news' }, s.transfers.map((t) => h('li', { class: 'small' }, t))) : h('p', { class: 'muted' }, '—'))),
    h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn primary', onclick: () => { app.tab = 'transfer'; show(hubScreen); } }, `▶ ${seasonLabel(w.season)} Sezonuna Başla`),
      canRetire ? h('button', { class: 'btn danger', onclick: () => modal('Futbolu bırak', 'Kariyerini noktalamak istediğine emin misin?', [
        { label: 'Vazgeç', onClick: () => {} },
        { label: 'Emekli ol', kind: 'danger', onClick: () => { w.user.retired = true; autosave(); show(() => careerEnd()); } }]) }, 'Futbolu Bırak') : null));
}

function careerEnd(): HTMLElement {
  const w = app.world!;
  const p = userPlayer(w);
  return h('div', { class: 'menu' }, h('div', { class: 'logo' }, h('h1', null, 'Bir Efsane ', h('span', null, 'Veda Ediyor'))),
    h('div', { class: 'card' }, h('h3', null, `${p.fn} ${p.ln} (${p.age})`),
      h('p', null, `${p.c.apps} maç · ${p.c.goals} gol · ${p.c.assists} asist · ort. ${p.c.apps ? (p.c.rSum / p.c.apps).toFixed(2) : '-'}`),
      h('ul', { class: 'news' }, p.trophies.map((t) => h('li', null, '🏆 ', t))),
      h('p', null, h('b', null, `Net servet: ${money(netWorth(w))}`), ` · ${ensureLife(w).investments.filter((i) => !i.failed).map((i) => i.name).join(', ') || 'yatırım yok'}`),
      h('p', { class: 'small muted' }, ensureLife(w).investments.some((i) => i.id.startsWith('is_okul')) ? 'Futbol okulun seni bekliyor: yeni nesiller senin adınla yetişecek.' : netWorth(w) > 5_000_000 ? 'Rahat bir emeklilik seni bekliyor.' : 'Futbol sonrası hayat için birikim yapmak gerekecek.'),
      h('table', null, w.user.history.map((r) => h('tr', null, [r.season, r.club, r.apps, r.goals, r.assists, r.avg.toFixed(2)].map((v) => h('td', null, v)))))),
    h('button', { class: 'btn', style: 'margin-top:12px', onclick: () => show(menuScreen) }, 'Ana Menü'));
}
