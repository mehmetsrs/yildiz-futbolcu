import { A, type Scenario, type CareerUser, type Club, type League, type Player, type Pos, type World } from '../core/types';
import { Rng } from '../core/rng';
import { setupCups } from './cups';
import { setupNational, callUp, windowWeeks } from './national';
import { ensureLocker } from './locker';
import { ensureLife } from './life';
import { addSecondTiers, ensureMarket } from './market';
import { ensureChronicle } from './chronicle';
import { clamp, slug } from '../core/util';
import { LEAGUE_SEEDS } from '../data/leagues';
import { makePlayer, parseReal, SQUAD_TEMPLATE, nationalityFor, randomAge } from './playerGen';
import { clubTargetOvr, ovrFor, marketValue, weeklyWage } from './ratings';
import { newLeagueState } from './fixtures';
import { newStaff } from './drama';
import { makeReferees } from './referee';
import { assignSignatures, SIG_FOR_ARCHETYPE } from './identity';

export const SAVE_VERSION = 8;
export const START_SEASON = 2026;

export type Archetype = 'bitirici' | 'kanat' | 'oyunkurucu' | 'fizik' | 'savunmaci';
export const ARCHETYPES: Record<Archetype, { label: string; bonus: Partial<Record<keyof typeof A, number>> }> = {
  bitirici: { label: 'Bitirici (şut & soğukkanlılık)', bonus: { shooting: 6, composure: 5, heading: 2 } },
  kanat: { label: 'Hızlı Kanat (hız & çalım)', bonus: { pace: 7, dribbling: 6 } },
  oyunkurucu: { label: 'Oyun Kurucu (pas & teknik)', bonus: { passing: 7, technique: 6 } },
  fizik: { label: 'Fizik Canavarı (güç & kafa)', bonus: { strength: 7, heading: 6, stamina: 3 } },
  savunmaci: { label: 'Savunmacı (savunma & güç)', bonus: { defending: 8, strength: 4 } },
};

export interface NewCareer {
  fn: string;
  ln: string;
  nat: string;
  pos: Exclude<Pos, 'GK'>;
  archetype: Archetype;
  clubId: string;
  seed?: number;
  difficulty?: CareerUser['difficulty'];
  scenario?: Scenario;
  /** kendi kulübünü kur: seçilen ligin en zayıf kulübü senin kulübüne dönüşür */
  ownClub?: { name: string; short: string; c1: string; c2: string; league: string };
}

export const SCENARIOS: Record<Scenario, { label: string; desc: string }> = {
  genc: { label: '🌱 Genç yetenek', desc: '17 yaşında ilk profesyonel sözleşme. Klasik yükseliş hikâyesi.' },
  yetenek: { label: '💎 Harika çocuk', desc: '16 yaşında, çok yüksek potansiyel ve erken medya ilgisi; beklentiler de yüksek.' },
  tecrubeli: { label: '🧔 Tecrübeli isim', desc: '27 yaşında, kadronun güçlü oyuncusu; az zaman, büyük hedefler.' },
  kendi: { label: '🏗️ Kendi kulübünü kur', desc: 'Adını, rengini sen seç; seçtiğin ligin en zayıf takımının yerini al ve onu zirveye taşı.' },
};

export function makeClubs(rng: Rng): { clubs: Record<string, Club>; leagues: League[]; seeds: Map<string, string[]> } {
  const clubs: Record<string, Club> = {};
  const leagues: League[] = [];
  const seeds = new Map<string, string[]>();
  for (const ls of LEAGUE_SEEDS) {
    const { clubs: cs, ...league } = ls;
    leagues.push(league);
    for (const cs1 of cs) {
      let id = slug(cs1.name);
      if (clubs[id]) id = `${id}-${ls.id}`;
      clubs[id] = {
        id, name: cs1.name, short: cs1.short, league: ls.id, country: ls.country, rep: cs1.rep, col: cs1.col,
        stadium: cs1.stadium ?? `${cs1.name} Stadyumu`, cap: cs1.cap ?? Math.round(clamp(Math.pow(cs1.rep, 2.4) * 1.6 + rng.int(0, 1500), 800, 85000) / 100) * 100,
        budget: Math.round(Math.exp(cs1.rep / 9.5) * 2000 / 1000) * 1000 + rng.int(0, 50) * 10000, squad: [], staff: newStaff({ country: ls.country }, START_SEASON, rng), unpaid: 0, crisis: false,
      };
      if (cs1.players?.length) seeds.set(id, cs1.players);
    }
  }
  return { clubs, leagues, seeds };
}

/** Takımlara gerçek + prosedürel oyuncuları dağıtarak tüm dünyayı oluşturur. */
export function generateWorld(nc: NewCareer): World {
  const seed = nc.seed ?? (Date.now() & 0x7fffffff);
  const rng = new Rng(seed);
  const season = START_SEASON;
  const { clubs, leagues, seeds } = makeClubs(rng);
  const players: Record<number, Player> = {};
  let nextId = 1;
  for (const club of Object.values(clubs)) {
    const real = (seeds.get(club.id) ?? []).map((line) => parseReal(line, nextId++, club.id, season));
    const have: Partial<Record<Pos, number>> = {};
    for (const p of real) { players[p.id] = p; club.squad.push(p.id); have[p.pos] = (have[p.pos] ?? 0) + 1; }
    const target = clubTargetOvr(club.rep);
    const seen: Partial<Record<Pos, number>> = {};
    for (const pos of SQUAD_TEMPLATE) {
      seen[pos] = (seen[pos] ?? 0) + 1;
      if ((have[pos] ?? 0) > 0) { have[pos]!--; continue; }
      const depth = seen[pos]! > (pos === 'GK' ? 1 : 2);
      const age = randomAge(rng);
      const o = clamp(Math.round(target + (depth ? -rng.range(3, 9) : rng.normal(0, 3))), 30, 92);
      const p = makePlayer({ id: nextId++, pos, ovr: o, age, nat: nationalityFor(club.country, rng), season, club: club.id }, rng);
      players[p.id] = p;
      club.squad.push(p.id);
    }
  }
  // Avrupa ikinci ligleri (ayrı RNG: ana dünyanın dizisini bozmaz)
  { const core = { clubs, leagues, players, nextId, season }; addSecondTiers(core, new Rng(seed ^ 0x6a09)); nextId = core.nextId; }
  // Kullanıcı oyuncusu
  const sc: Scenario = nc.ownClub ? 'kendi' : nc.scenario ?? 'genc';
  if (nc.ownClub) {
    const weakest = Object.values(clubs).filter((c) => c.league === nc.ownClub!.league).sort((a, b) => a.rep - b.rep)[0];
    if (!weakest) throw new Error('Lig bulunamadı: ' + nc.ownClub.league);
    const o = nc.ownClub;
    weakest.name = o.name.trim() || 'Yıldız SK';
    weakest.short = (o.short.trim() || weakest.name.slice(0, 3)).toLocaleUpperCase('tr-TR').slice(0, 4);
    weakest.col = [o.c1, o.c2];
    weakest.stadium = `${weakest.name} Stadı`;
    weakest.staff.presidentSince = season;
    nc = { ...nc, clubId: weakest.id };
  }
  const club = clubs[nc.clubId];
  if (!club) throw new Error('Kulüp bulunamadı: ' + nc.clubId);
  const target = clubTargetOvr(club.rep);
  const age0 = sc === 'yetenek' ? 16 : sc === 'tecrubeli' ? 27 : 17;
  const startOvr = sc === 'tecrubeli' ? clamp(Math.round(target + 2), 48, 86) : sc === 'yetenek' ? clamp(Math.round(target - 8), 40, 64) : clamp(Math.round(target - 5), 42, 66);
  const up = makePlayer({ id: nextId++, pos: nc.pos, ovr: startOvr, age: age0, nat: nc.nat, season, club: club.id, pot: 0 }, rng, { fn: nc.fn, ln: nc.ln });
  const bonus = ARCHETYPES[nc.archetype].bonus;
  for (const k in bonus) up.a[A[k as keyof typeof A]] = clamp(up.a[A[k as keyof typeof A]] + bonus[k as keyof typeof bonus]!, 1, 99);
  up.user = true;
  up.sig = SIG_FOR_ARCHETYPE[nc.archetype];
  up.pot = { kolay: 96, normal: 92, zor: 88 }[nc.difficulty ?? "normal"];
  const uo = ovrFor(up.a, up.pos);
  if (sc === 'yetenek') up.pot = Math.min(98, up.pot + 4);
  if (sc === 'tecrubeli') up.pot = Math.min(99, uo + 2);
  up.value = marketValue(uo, age0, up.pot);
  up.wage = sc === 'tecrubeli' ? weeklyWage(uo, age0, up.pot) : Math.max(250, Math.round(weeklyWage(uo, 17, 70) / 2));
  up.contract = season + 2;
  up.form = 55; up.morale = 70;
  players[up.id] = up;
  club.squad.push(up.id);

  const ls: World['ls'] = {};
  for (const l of leagues) {
    const ids = Object.values(clubs).filter((c) => c.league === l.id).map((c) => c.id);
    ls[l.id] = newLeagueState(l.id, ids, rng);
  }
  const user: CareerUser = {
    playerId: up.id, money: 2500, fame: 3, fans: 40, managerRel: 50, teamRel: 50, lifestyle: [], sponsors: [], sponsorOffers: [],
    offers: [], history: [], lastReport: null, reports: [], trainedThisWeek: false, xp: up.a.map(() => 0),
    news: [{ week: 1, season, text: `${club.name} ile ilk profesyonel sözleşmeni imzaladın. Kariyerin başlıyor!` }],
    retired: false, loanFrom: null, unpaidOwed: 0, skipped: 0, difficulty: nc.difficulty ?? 'normal',
  };
  if (sc === 'yetenek') { user.fame = 12; user.news[0].text = `${club.name} ile 16 yaşında profesyonel oldun. Basın seni "yılın harika çocuğu" ilan etti!`; }
  if (sc === 'tecrubeli') { user.fame = 30; user.money = 150_000; user.managerRel = 62; user.teamRel = 60; user.news[0].text = `${club.name} ile 2 yıllık sözleşme: tecrübenle takımın lokomotifi olacaksın.`; }
  if (sc === 'kendi') { user.fans = 65; user.teamRel = 62; user.managerRel = 60; user.news[0].text = `${club.name} kuruldu! Kurucu oyuncu olarak bu kulübü zirveye taşıma hayalin başladı.`; }
  const maxWeek = Math.max(...Object.values(ls).map((s) => s.rounds));
  const world: World = {
    version: SAVE_VERSION, seed, rng: rng.s, season, week: 1, maxWeek, players, clubs, leagues, ls, nextId,
    freeAgents: [], archive: [], honours: [], media: [], refs: makeReferees(seed), user,
  };
  assignSignatures(world);
  const r2 = new Rng(seed ^ 0x2c1b);
  setupCups(world, r2, null);
  setupNational(world, r2);
  const t = world.national?.tournament;
  if (windowWeeks(world.maxWeek).includes(1) || t) callUp(world);
  ensureLocker(world);
  ensureLife(world);
  ensureMarket(world);
  ensureChronicle(world).scenario = sc;
  return world;
}

export const userPlayer = (w: World) => w.players[w.user.playerId];
export const userClub = (w: World) => {
  const c = userPlayer(w).club;
  return c ? w.clubs[c] : null;
};
export const leagueOf = (w: World, clubId: string) => w.leagues.find((l) => l.id === w.clubs[clubId].league)!;
