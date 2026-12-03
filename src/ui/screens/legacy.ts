import { h, badge, toast, modal } from '../dom';
import { app, show, autosave } from '../app';
import { userPlayer } from '../../engine/worldGen';
import { seasonLabel, type World } from '../../core/types';
import { money } from '../../core/util';
import { netWorth, ensureLife } from '../../engine/life';
import { playWeek, isSeasonOver, endSeason } from '../../engine/season';
import {
  ensureLegacy, legendCard, clubLegends, leagueLegend, nationLegend, tierOf, canJubilee, jubileeClub, retireUser, postOffers, startPost,
  POST_TR, PHIL_TR, philosophiesFor, applyPhilosophy, careerFilm, shirtNumber, type Philosophy,
} from '../../engine/legacy';
import { ensureChronicle } from '../../engine/chronicle';
import { jubileeLines } from '../../engine/pending';
import { matchScreen } from './match';
import { menuScreen } from './menu';

/** Kariyer Efsane Kartı. */
export function legendCardView(w: World): HTMLElement {
  const p = userPlayer(w);
  const L = ensureLegacy(w);
  const card = w.user.retired && L.card ? L.card : legendCard(w);
  const c = Object.values(w.clubs).find((x) => x.name === card.club);
  return h('div', { class: 'legend-card', style: c ? `--c1:${c.col[0]};--c2:${c.col[1]}` : '' },
    h('div', { class: 'lc-tier' }, card.tier),
    h('div', { class: 'lc-num' }, String(L.retiredNumber ?? shirtNumber(w))),
    h('div', { class: 'lc-name' }, `${p.fn} ${p.ln}`),
    h('div', { class: 'lc-sub' }, `${card.club} · ${p.c.apps + p.s.apps} maç · ${p.c.goals + p.s.goals} gol · ${p.trophies.length} kupa`),
    h('div', { class: 'lc-scores' },
      h('div', null, h('b', null, card.clubScore), h('span', null, 'Kulüp')),
      h('div', null, h('b', null, card.leagueScore), h('span', null, 'Lig')),
      h('div', null, h('b', null, card.nationScore), h('span', null, 'Milli'))));
}

/** Efsane puanlarının ayrıntısı (kariyer sürerken de görülebilir). */
export function legendDetails(w: World): HTMLElement {
  const lg = leagueLegend(w);
  return h('div', null,
    h('table', null, h('tr', null, ['Kulüp', 'Sezon', 'Maç', 'Gol', 'Kupa', 'Sadakat', 'Puan'].map((t) => h('th', null, t))),
      clubLegends(w).map((c) => h('tr', null, h('td', null, c.club), h('td', { class: 'num' }, c.seasons), h('td', { class: 'num' }, c.apps), h('td', { class: 'num' }, c.goals), h('td', { class: 'num' }, c.trophies), h('td', { class: 'num' }, c.loyalty), h('td', { class: 'num' }, h('b', null, c.score), ' ', badge(tierOf(c.score), c.score >= 60 ? 'gold' : ''))))),
    h('p', { class: 'small muted' }, `Lig efsaneliği: ${lg.league} (${lg.score}) · Milli efsanelik: ${nationLegend(w)}. Sadakat (aynı kulüpte art arda sezonlar, düşmede bile kalmak), kulüp rekorları, kupalar, derbi/final anları ve taraftar bağı puanlanır.`));
}

/** Jübile maçını başlatır (sezon sonu ekranından). */
export function startJubilee(): void {
  const w = app.world!;
  const club = jubileeClub(w);
  if (!club) return toast('Jübile için bir kulüp bulunamadı.', 'bad');
  const p = userPlayer(w);
  p.inj = null; p.fit = 100; p.susp = 0;
  app.special = { kind: 'jubilee', title: `👋 Jübile: ${club.name} — Yıldızlar Karması`, homeId: club.id, awayId: 'yildizlar-karmasi' };
  show(matchScreen);
}

export function legacyScreen(): HTMLElement {
  const w = app.world!;
  const L = ensureLegacy(w);
  const p = userPlayer(w);
  const life = ensureLife(w);
  const box = h('div', { class: 'menu legacy' });
  const draw = () => {
    const post = L.post;
    const parts: HTMLElement[] = [
      h('div', { class: 'logo' }, h('h1', null, w.user.retired ? 'Futbol ' : 'Efsane ', h('span', null, w.user.retired ? 'Sonrası' : 'Statüsü'))),
      h('div', { class: 'grid2' },
        h('div', { class: 'card' }, legendCardView(w),
          h('div', { class: 'row', style: 'margin-top:10px;justify-content:center' }, h('button', { class: 'btn gold', onclick: () => film(w) }, '🎬 Kariyer Filmi'))),
        h('div', { class: 'card' }, h('h3', null, '🏛️ Onurlar'),
          L.honours.length ? h('ul', { class: 'news' }, L.honours.map((t) => h('li', null, t))) : h('p', { class: 'muted' }, 'Henüz bir onur yok. Bir kulüpte efsaneleşmek için sadakat, gol, kupa ve büyük anlar gerekir.'),
          L.jubilee ? h('p', null, badge(`Jübile: ${L.jubilee}`, 'gold')) : null,
          jubileeLines.length && L.jubilee ? h('p', { class: 'small' }, jubileeLines[0]) : null,
          h('p', null, h('b', null, `Net servet: ${money(netWorth(w))}`), h('span', { class: 'small muted' }, ` · ${life.investments.filter((i) => !i.failed).map((i) => i.name).join(', ') || 'yatırım yok'}`))),
        h('div', { class: 'card scroll-x', style: 'grid-column:1/-1' }, h('h3', null, '📊 Efsane Puanları'), legendDetails(w))),
    ];
    if (!w.user.retired) {
      parts.push(h('div', { class: 'card' }, h('h3', null, 'Veda'), h('p', { class: 'small muted' }, canJubilee(w) ? `Jübile maçına hazırsın: ${jubileeClub(w)?.name} tribünleri seni bekliyor.` : 'Jübile için 32+ yaş ve bir kulüpte en az "sevilen isim" seviyesine yakın efsane puanı gerekir.'),
        h('div', { class: 'row' }, canJubilee(w) ? h('button', { class: 'btn gold', onclick: startJubilee }, '👋 Jübile Maçını Oyna') : null,
          h('button', { class: 'btn danger', disabled: p.age < 33 && !L.jubilee, onclick: () => modal('Futbolu bırak', 'Kariyerini noktalamak istediğine emin misin?', [{ label: 'Vazgeç', onClick: () => {} }, { label: 'Emekli ol', kind: 'danger', onClick: () => { const l = retireUser(w); autosave(); l.forEach((t) => toast(t, 'good')); draw(); } }]) }, 'Futbolu Bırak'))));
    } else if (!post || (post.role !== 'emekli' && !post.club && (post.role === 'teknik' || post.role === 'sportif' || post.role === 'altyapi'))) {
      parts.push(h('div', { class: 'card' }, h('h3', null, post ? '📨 Yeni teklifler' : '📨 Futbol sonrası teklifler'),
        h('p', { class: 'small muted' }, 'Oyunculuk dönemindeki şöhretin, liderliğin, ilişkilerin ve kulüp bağlılığın teklifleri belirler.'),
        postOffers(w).map((o) => h('div', { class: 'card offer' }, h('b', null, `${POST_TR[o.role].icon} ${POST_TR[o.role].label}`), h('div', { class: 'small' }, o.text), h('div', { class: 'small muted' }, POST_TR[o.role].desc),
          h('button', { class: 'btn small primary', style: 'margin-top:6px', onclick: () => { toast(startPost(w, o), 'good'); autosave(); draw(); } }, 'Kabul et')))));
    } else if (post.role === 'emekli') {
      parts.push(h('div', { class: 'card' }, h('h3', null, '🌅 Sakin emeklilik'),
        h('p', null, `${p.fn} ${p.ln}, ${p.age} yaşında futbolun içinden çekildi. ${netWorth(w) > 5_000_000 ? 'Birikimleri sayesinde rahat bir hayat sürüyor.' : 'Mütevazı ama huzurlu bir hayat sürüyor.'}`),
        h('p', { class: 'small muted' }, `${Object.keys(ensureChronicle(w).badges).length} rozet · ${ensureChronicle(w).album.length} albüm kartı · ${L.honours.length} onur.`)));
    } else {
      const c = post.club ? w.clubs[post.club] : null;
      const phils = philosophiesFor(post.role);
      const sel = h('select', null, phils.map((ph) => h('option', { value: ph, selected: post.phil === ph }, PHIL_TR[ph]))) as HTMLSelectElement;
      const out = h('div', { class: 'small' });
      parts.push(h('div', { class: 'card' }, h('h3', null, `${POST_TR[post.role].icon} ${POST_TR[post.role].label}${c ? ` — ${c.name}` : ''}`),
        h('p', { class: 'small' }, `${seasonLabel(w.season)} · değerlendirme ${post.rating}/100${c?.goal ? ` · kulüp hedefi: ${c.goal.text}` : ''}`),
        phils.length ? h('label', null, 'Sezon felsefesi / önceliği', sel) : null,
        h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn primary', onclick: () => {
          const lines: string[] = [];
          if (phils.length) lines.push(applyPhilosophy(w, sel.value as Philosophy));
          let guard = 0;
          while (!isSeasonOver(w) && guard++ < 80) playWeek(w);
          const s = endSeason(w);
          lines.push(...(s.market ?? []).slice(0, 4), ...s.champions.slice(0, 3).map((x) => `${x.league}: ${x.club}`));
          autosave();
          out.replaceChildren(h('ul', { class: 'news' }, lines.filter(Boolean).map((t) => h('li', null, t))));
          setTimeout(draw, 1800);
        } }, '▶ Sezonu oyna'),
        h('button', { class: 'btn', onclick: () => { L.post = { ...post, club: null, role: 'emekli' }; autosave(); draw(); } }, 'Görevi bırak')),
        out,
        post.seasons.length ? h('div', null, h('b', { class: 'small' }, 'Geçmiş sezonlar'), h('ul', { class: 'news' }, post.seasons.slice().reverse().map((s) => h('li', { class: `small ${s.ok ? 'good' : 'bad'}` }, `${seasonLabel(s.season)}: ${s.text}`)))) : null));
    }
    parts.push(h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn', onclick: async () => { await autosave(); show(menuScreen); } }, '🏠 Ana Menü')));
    box.replaceChildren(...parts);
  };
  draw();
  return box;
}

/** "Kariyer Filmi": günlük, albüm, ilkler ve kupürlerden kronolojik sunum. */
function film(w: World): void {
  const slides = careerFilm(w);
  let i = 0;
  const stage = h('div', { class: 'film' });
  let timer = 0;
  const render = () => {
    const s = slides[i];
    stage.replaceChildren(h('div', { class: 'film-slide' }, h('div', { class: 'film-icon' }, s.icon), h('h2', null, s.title), h('div', { class: 'muted' }, s.sub), h('ul', null, s.lines.map((l) => h('li', null, l)))),
      h('div', { class: 'film-dots' }, slides.map((_, k) => h('span', { class: k === i ? 'on' : '' }))));
  };
  const next = () => { i = (i + 1) % slides.length; render(); };
  render();
  timer = window.setInterval(next, 4500);
  const close = modal('🎬 Kariyer Filmi', h('div', null, stage, h('div', { class: 'row', style: 'justify-content:center;margin-top:8px' },
    h('button', { class: 'btn small', onclick: () => { i = (i - 1 + slides.length) % slides.length; render(); } }, '◀'),
    h('button', { class: 'btn small', onclick: next }, '▶'))), [{ label: 'Kapat', onClick: () => clearInterval(timer) }]);
  void close;
}
