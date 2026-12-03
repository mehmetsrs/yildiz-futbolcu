import { h, toast, modal } from '../dom';
import { app, show } from '../app';
import { readMeta, loadWorld, deleteSlot, parseImport, SLOT_COUNT } from '../../storage/saves';
import { newCareerScreen } from './newCareer';
import { hubScreen } from './hub';
import { matchScreen } from './match';
import { generateWorld } from '../../engine/worldGen';
import { pendingMatch } from '../../engine/pending';
import { LEAGUE_SEEDS } from '../../data/leagues';
import { slug } from '../../core/util';

/** Kaydedilmeyen hızlı mod: büyük bir kulüpte tecrübeli oyuncu olarak tek maçlık penaltı düellosu. */
function quickDuel(mode: 'penalti' | 'frikik'): void {
  const big = LEAGUE_SEEDS.filter((l) => l.tier === 1).flatMap((l) => l.clubs).filter((c) => c.rep >= 78).map((c) => slug(c.name));
  for (let i = 0; i < 12; i++) {
    const clubId = big[Math.floor(Math.random() * big.length)];
    const w = generateWorld({ fn: 'Kerem', ln: 'Yıldırım', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId, scenario: 'tecrubeli', difficulty: 'normal' });
    w.user.reports = [];
    if (!pendingMatch(w)) continue;
    app.world = w;
    app.quick = mode;
    show(matchScreen);
    return;
  }
  toast('Uygun maç bulunamadı, tekrar dene.', 'bad');
}

export function menuScreen(): HTMLElement {
  const meta = readMeta();
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' }) as HTMLInputElement;
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (!f) return;
    try {
      const w = parseImport(await f.text());
      const free = meta.findIndex((m) => !m);
      app.world = w;
      app.slot = free >= 0 ? free + 1 : 1;
      toast(`Kayıt içe aktarıldı → Slot ${app.slot}`, 'good');
      show(hubScreen);
    } catch (e) {
      toast((e as Error).message, 'bad');
    }
  });
  const load = async (slot: number, kind: 'main' | 'backup') => {
    const w = await loadWorld(slot, kind);
    if (!w) return toast('Kayıt okunamadı.', 'bad');
    app.world = w;
    app.slot = slot;
    app.tab = 'home';
    show(hubScreen);
  };
  return h('div', { class: 'menu' },
    h('div', { class: 'logo' },
      h('h1', null, 'YILDIZ ', h('span', null, 'FUTBOLCU'), ' 26/27'),
      h('p', { class: 'muted' }, 'Sokaktan yıldızlığa: Türkiye piramidi + Avrupa\'nın ilk 10 ligi. Tamamen çevrimdışı.')),
    h('div', { class: 'card' },
      h('h3', null, 'Kariyer Slotları'),
      Array.from({ length: SLOT_COUNT }, (_, i) => {
        const m = meta[i];
        const slot = i + 1;
        return h('div', { class: 'slot card', style: 'background:var(--panel2)' },
          h('div', null,
            h('b', null, `Slot ${slot}: `, m ? m.name : 'Boş'),
            m ? h('div', { class: 'small muted' }, `${m.club} · ${m.season} · Hafta ${m.week} · ${new Date(m.savedAt).toLocaleString('tr-TR')}`) : null),
          h('div', { class: 'row' },
            m ? h('button', { class: 'btn primary small', onclick: () => load(slot, 'main') }, 'Devam Et') : null,
            m?.backupAt ? h('button', { class: 'btn small', onclick: () => load(slot, 'backup') }, 'Yedeği Yükle') : null,
            h('button', { class: 'btn small', onclick: () => { app.slot = slot; show(newCareerScreen); } }, m ? 'Üzerine Yeni' : 'Yeni Kariyer'),
            m ? h('button', { class: 'btn danger small', onclick: () => modal('Slotu sil', `Slot ${slot} (${m.name}) kalıcı olarak silinsin mi?`, [
              { label: 'Vazgeç', onClick: () => {} },
              { label: 'Sil', kind: 'danger', onClick: async () => { await deleteSlot(slot); show(menuScreen); } },
            ]) }, 'Sil') : null));
      })),
    h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn', onclick: () => fileIn.click() }, '📂 Dosyadan Kayıt Yükle'), fileIn,
      h('button', { class: 'btn gold', onclick: () => quickDuel('penalti') }, '⚡ Hızlı Mod: Penaltı Düellosu'),
      h('button', { class: 'btn gold', onclick: () => quickDuel('frikik') }, '🎯 Hızlı Mod: Frikik Düellosu')),
    h('p', { class: 'small muted', style: 'margin-top:18px' },
      'Kontroller: Topa basılı tutup sürükle → şut (uzunluk = güç, kavisli çizim = falso). Takım arkadaşına dokun → pas. Boş sahaya dokun/sürükle → koş. ',
      'Klavye: ', h('span', { class: 'kbd' }, 'WASD'), ' koş · ', h('span', { class: 'kbd' }, 'Boşluk'), ' (basılı tut) fareye şut · ', h('span', { class: 'kbd' }, 'Q/E'), ' falso · ',
      h('span', { class: 'kbd' }, 'C'), ' aşırtma · ', h('span', { class: 'kbd' }, '1-4'), ' pas · ', h('span', { class: 'kbd' }, 'R'), ' pas iste.'));
}
