import { h, toast } from '../dom';
import { app, show, autosave } from '../app';
import { LEAGUE_SEEDS } from '../../data/leagues';
import { ARCHETYPES, SCENARIOS, generateWorld, type Archetype, type NewCareer } from '../../engine/worldGen';
import { slug } from '../../core/util';
import { POS_TR, type Pos, type Scenario } from '../../core/types';
import { hubScreen } from './hub';
import { menuScreen } from './menu';

const NATS: [string, string][] = [['TR', 'Türkiye'], ['DE', 'Almanya'], ['NL', 'Hollanda'], ['FR', 'Fransa'], ['EN', 'İngiltere'], ['ES', 'İspanya'], ['IT', 'İtalya'], ['PT', 'Portekiz'], ['BE', 'Belçika'], ['CZ', 'Çekya'], ['BR', 'Brezilya'], ['AR', 'Arjantin'], ['AF', 'Afrika']];

export function newCareerScreen(): HTMLElement {
  const fn = h('input', { placeholder: 'Ad', value: 'Kerem' }) as HTMLInputElement;
  const ln = h('input', { placeholder: 'Soyad', value: 'Yıldırım' }) as HTMLInputElement;
  const nat = h('select', null, NATS.map(([k, v]) => h('option', { value: k }, v))) as HTMLSelectElement;
  const pos = h('select', null, (['ST', 'W', 'AM', 'CM', 'DM', 'FB', 'CB'] as Pos[]).map((p) => h('option', { value: p }, POS_TR[p]))) as HTMLSelectElement;
  const arch = h('select', null, Object.entries(ARCHETYPES).map(([k, v]) => h('option', { value: k }, v.label))) as HTMLSelectElement;
  const diff = h('select', null, h('option', { value: 'kolay' }, 'Rahat (yüksek potansiyel)'), h('option', { value: 'normal', selected: true }, 'Gerçekçi'), h('option', { value: 'zor' }, 'Zorlu (düşük potansiyel)')) as HTMLSelectElement;
  const scen = h('select', null, (Object.keys(SCENARIOS) as Scenario[]).map((k) => h('option', { value: k }, SCENARIOS[k].label))) as HTMLSelectElement;
  const scenDesc = h('p', { class: 'small muted' }, SCENARIOS.genc.desc);
  const ocName = h('input', { placeholder: 'Kulüp adı', value: 'Yıldız Spor' }) as HTMLInputElement;
  const ocShort = h('input', { placeholder: 'Kısa ad (3-4 harf)', value: 'YLD', maxlength: '4' }) as HTMLInputElement;
  const ocC1 = h('input', { type: 'color', value: '#e30a17' }) as HTMLInputElement;
  const ocC2 = h('input', { type: 'color', value: '#ffffff' }) as HTMLInputElement;
  const ownBox = h('div', { class: 'card grid2', style: 'display:none;margin-top:10px' }, h('label', null, 'Kulübünün adı', ocName), h('label', null, 'Kısa ad', ocShort), h('label', null, 'Birinci renk', ocC1), h('label', null, 'İkinci renk', ocC2),
    h('p', { class: 'small muted', style: 'grid-column:1/-1' }, 'Seçtiğin ligin en zayıf kulübünün yerini alırsın (kadrosu ve stadı seninle gelir).'));
  scen.addEventListener('change', () => { scenDesc.textContent = SCENARIOS[scen.value as Scenario].desc; ownBox.style.display = scen.value === 'kendi' ? '' : 'none'; club.disabled = scen.value === 'kendi'; });
  const league = h('select', null, LEAGUE_SEEDS.map((l) => h('option', { value: l.id, selected: l.id === 'tr4a' }, `${l.flag} ${l.name}`))) as HTMLSelectElement;
  const club = h('select') as HTMLSelectElement;
  const fillClubs = () => {
    const l = LEAGUE_SEEDS.find((x) => x.id === league.value)!;
    club.replaceChildren(h('option', { value: '' }, '🎲 Rastgele kulüp'), ...l.clubs.map((c) => h('option', { value: c.name }, `${c.name} (itibar ${c.rep})`)));
  };
  league.addEventListener('change', fillClubs);
  fillClubs();
  const start = () => {
    if (!fn.value.trim() || !ln.value.trim()) return toast('Ad ve soyad gerekli.', 'bad');
    const l = LEAGUE_SEEDS.find((x) => x.id === league.value)!;
    const name = club.value || l.clubs[Math.floor(Math.random() * l.clubs.length)].name;
    // kulüp kimliği worldGen ile aynı kuralla (çakışmada lig son eki)
    const ids = new Set<string>();
    let clubId = '';
    for (const ls of LEAGUE_SEEDS) for (const c of ls.clubs) {
      let id = slug(c.name);
      if (ids.has(id)) id = `${id}-${ls.id}`;
      ids.add(id);
      if (ls.id === l.id && c.name === name) clubId = id;
    }
    const nc: NewCareer = { fn: fn.value.trim(), ln: ln.value.trim(), nat: nat.value, pos: pos.value as NewCareer['pos'], archetype: arch.value as Archetype, clubId, difficulty: diff.value as NewCareer['difficulty'], scenario: scen.value as Scenario };
    if (scen.value === 'kendi') {
      if (!ocName.value.trim()) return toast('Kulübüne bir ad ver.', 'bad');
      nc.ownClub = { name: ocName.value.trim(), short: ocShort.value.trim(), c1: ocC1.value, c2: ocC2.value, league: l.id };
    }
    btn.disabled = true;
    btn.textContent = 'Dünya oluşturuluyor…';
    setTimeout(async () => {
      app.world = generateWorld(nc);
      app.tab = 'home';
      await autosave();
      show(hubScreen);
    }, 30);
  };
  const btn = h('button', { class: 'btn primary', onclick: start }, `⚽ Kariyere Başla (Slot ${app.slot})`) as HTMLButtonElement;
  return h('div', { class: 'menu' },
    h('div', { class: 'logo' }, h('h1', null, 'Yeni ', h('span', null, 'Kariyer'))),
    h('div', { class: 'card grid2' },
      h('label', null, 'Ad', fn), h('label', null, 'Soyad', ln),
      h('label', null, 'Uyruk', nat), h('label', null, 'Mevki', pos),
      h('label', null, 'Senaryo', scen), h('label', null, 'Zorluk', diff), h('div', { style: 'grid-column:1/-1' }, scenDesc),
      h('label', null, 'Oyuncu profili', arch), h('span'),
      h('label', null, 'Başlangıç ligi (alt liglerden başlamak önerilir)', league), h('label', null, 'Kulüp', club)),
    ownBox,
    h('p', { class: 'small muted' }, '17 yaşında profesyonel sözleşme imzalarsın. Başlangıç gücün seçtiğin kulübün seviyesine göre belirlenir; alt liglerde düzenli forma, üst liglerde yedek kulübesi seni bekler.'),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => show(menuScreen) }, '← Geri'), btn));
}
