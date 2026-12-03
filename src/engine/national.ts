import { type Club, type IntlFixture, type Player, type Pos, type TableRow, type Tournament, type World } from '../core/types';
import { Rng, hashStr } from '../core/rng';
import { clamp } from '../core/util';
import { makePlayer } from './playerGen';
import { ovr, effective } from './ratings';
import { lineupFromPool, expectedGoals, pickScorer, pickAssister, type Lineup } from './quickSim';
import { simShootout, euroWeeks, domesticWeeks } from './cups';
import { personName, headline, up } from './drama';
import { addNews } from './career';

/**
 * MİLLİ TAKIM
 *  - Uluslararası aralar (Eylül, Ekim, Kasım, Mart): 2'şer maç
 *  - Çift yılla başlayan sezon sonbaharı: Uluslar Ligi; ardından turnuva elemeleri
 *  - Turnuvalar: EURO (2028, 2032 — Türkiye & İtalya ev sahibi), Dünya Kupası (2030 — İspanya, Portekiz, Fas)
 *  - Davet: ülkenin en iyi 26 oyuncusu (form + güç); kullanıcının şöhreti ve hocanın güveni küçük katkı sağlar
 *  - Kadro: dünyadaki o uyruktaki oyuncular + gerekirse ülkenin gücüne göre tamamlayıcı (kurgusal) oyuncular
 */
export interface Nation { name: string; flag: string; rating: number; col: [string, string]; uefa: boolean; stadium: string; cap: number }
export const NATIONS: Record<string, Nation> = {
  TR: { name: 'Türkiye', flag: '🇹🇷', rating: 78, col: ['#e30a17', '#ffffff'], uefa: true, stadium: 'Atatürk Olimpiyat Stadı', cap: 74753 },
  EN: { name: 'İngiltere', flag: '🏴', rating: 86, col: ['#ffffff', '#1d2a5b'], uefa: true, stadium: 'Wembley', cap: 90000 },
  ES: { name: 'İspanya', flag: '🇪🇸', rating: 87, col: ['#c60b1e', '#ffc400'], uefa: true, stadium: 'Metropolitano', cap: 70460 },
  FR: { name: 'Fransa', flag: '🇫🇷', rating: 87, col: ['#1d3a8a', '#ffffff'], uefa: true, stadium: 'Stade de France', cap: 80698 },
  DE: { name: 'Almanya', flag: '🇩🇪', rating: 84, col: ['#ffffff', '#111111'], uefa: true, stadium: 'Allianz Arena', cap: 75024 },
  IT: { name: 'İtalya', flag: '🇮🇹', rating: 82, col: ['#1f5fbf', '#ffffff'], uefa: true, stadium: 'Stadio Olimpico', cap: 70634 },
  PT: { name: 'Portekiz', flag: '🇵🇹', rating: 85, col: ['#b0122b', '#0a6b3a'], uefa: true, stadium: 'Estádio da Luz', cap: 64642 },
  NL: { name: 'Hollanda', flag: '🇳🇱', rating: 83, col: ['#ff6a00', '#ffffff'], uefa: true, stadium: 'Johan Cruijff ArenA', cap: 55865 },
  BE: { name: 'Belçika', flag: '🇧🇪', rating: 80, col: ['#d1102e', '#ffd90c'], uefa: true, stadium: 'Koning Boudewijnstadion', cap: 50093 },
  CZ: { name: 'Çekya', flag: '🇨🇿', rating: 75, col: ['#d7141a', '#ffffff'], uefa: true, stadium: 'Fortuna Arena', cap: 19370 },
  HR: { name: 'Hırvatistan', flag: '🇭🇷', rating: 81, col: ['#ffffff', '#d10f1f'], uefa: true, stadium: 'Maksimir', cap: 25000 },
  CH: { name: 'İsviçre', flag: '🇨🇭', rating: 79, col: ['#d52b1e', '#ffffff'], uefa: true, stadium: 'Wankdorf', cap: 31500 },
  DK: { name: 'Danimarka', flag: '🇩🇰', rating: 79, col: ['#c8102e', '#ffffff'], uefa: true, stadium: 'Parken', cap: 38065 },
  NO: { name: 'Norveç', flag: '🇳🇴', rating: 79, col: ['#ba0c2f', '#00205b'], uefa: true, stadium: 'Ullevaal', cap: 27182 },
  AT: { name: 'Avusturya', flag: '🇦🇹', rating: 78, col: ['#ed2939', '#ffffff'], uefa: true, stadium: 'Ernst-Happel', cap: 50865 },
  PL: { name: 'Polonya', flag: '🇵🇱', rating: 76, col: ['#ffffff', '#dc143c'], uefa: true, stadium: 'Stadion Narodowy', cap: 58580 },
  UA: { name: 'Ukrayna', flag: '🇺🇦', rating: 76, col: ['#ffd500', '#005bbb'], uefa: true, stadium: 'Tarafsız saha', cap: 30000 },
  RS: { name: 'Sırbistan', flag: '🇷🇸', rating: 76, col: ['#c6363c', '#ffffff'], uefa: true, stadium: 'Rajko Mitić', cap: 51755 },
  SE: { name: 'İsveç', flag: '🇸🇪', rating: 76, col: ['#fecc02', '#006aa7'], uefa: true, stadium: 'Strawberry Arena', cap: 50000 },
  SC: { name: 'İskoçya', flag: '🏴', rating: 75, col: ['#0b2a5b', '#ffffff'], uefa: true, stadium: 'Hampden Park', cap: 51866 },
  GR: { name: 'Yunanistan', flag: '🇬🇷', rating: 75, col: ['#0d5eaf', '#ffffff'], uefa: true, stadium: 'OPAP Arena', cap: 32500 },
  HU: { name: 'Macaristan', flag: '🇭🇺', rating: 75, col: ['#cd2a3e', '#ffffff'], uefa: true, stadium: 'Puskás Aréna', cap: 67215 },
  GE: { name: 'Gürcistan', flag: '🇬🇪', rating: 73, col: ['#ffffff', '#e8112d'], uefa: true, stadium: 'Boris Paichadze', cap: 54549 },
  SK: { name: 'Slovakya', flag: '🇸🇰', rating: 74, col: ['#ffffff', '#0b4ea2'], uefa: true, stadium: 'Tehelné pole', cap: 22500 },
  RO: { name: 'Romanya', flag: '🇷🇴', rating: 74, col: ['#fcd116', '#002b7f'], uefa: true, stadium: 'Arena Națională', cap: 55634 },
  SI: { name: 'Slovenya', flag: '🇸🇮', rating: 72, col: ['#ffffff', '#005ce5'], uefa: true, stadium: 'Stožice', cap: 16038 },
  AL: { name: 'Arnavutluk', flag: '🇦🇱', rating: 72, col: ['#e41e20', '#000000'], uefa: true, stadium: 'Air Albania', cap: 22500 },
  WA: { name: 'Galler', flag: '🏴', rating: 73, col: ['#c8102e', '#ffffff'], uefa: true, stadium: 'Cardiff City Stadium', cap: 33280 },
  IE: { name: 'İrlanda', flag: '🇮🇪', rating: 72, col: ['#169b62', '#ffffff'], uefa: true, stadium: 'Aviva Stadium', cap: 51700 },
  IS: { name: 'İzlanda', flag: '🇮🇸', rating: 70, col: ['#02529c', '#ffffff'], uefa: true, stadium: 'Laugardalsvöllur', cap: 9800 },
  BA: { name: 'Bosna-Hersek', flag: '🇧🇦', rating: 72, col: ['#002395', '#fecb00'], uefa: true, stadium: 'Bilino Polje', cap: 9000 },
  BR: { name: 'Brezilya', flag: '🇧🇷', rating: 85, col: ['#ffdf00', '#009c3b'], uefa: false, stadium: 'Maracanã', cap: 78838 },
  AR: { name: 'Arjantin', flag: '🇦🇷', rating: 87, col: ['#75aadb', '#ffffff'], uefa: false, stadium: 'Monumental', cap: 85018 },
  UY: { name: 'Uruguay', flag: '🇺🇾', rating: 81, col: ['#5cbfeb', '#000000'], uefa: false, stadium: 'Centenario', cap: 60235 },
  CO: { name: 'Kolombiya', flag: '🇨🇴', rating: 80, col: ['#fcd116', '#003893'], uefa: false, stadium: 'Metropolitano Roberto Meléndez', cap: 46000 },
  MA: { name: 'Fas', flag: '🇲🇦', rating: 81, col: ['#c1272d', '#006233'], uefa: false, stadium: 'Prens Moulay Abdellah', cap: 68700 },
  SN: { name: 'Senegal', flag: '🇸🇳', rating: 78, col: ['#00853f', '#fdef42'], uefa: false, stadium: 'Abdoulaye Wade', cap: 50000 },
  JP: { name: 'Japonya', flag: '🇯🇵', rating: 79, col: ['#0b2a8a', '#ffffff'], uefa: false, stadium: 'Saitama Stadium', cap: 63700 },
  US: { name: 'ABD', flag: '🇺🇸', rating: 78, col: ['#ffffff', '#0a3161'], uefa: false, stadium: 'SoFi Stadium', cap: 70000 },
  MX: { name: 'Meksika', flag: '🇲🇽', rating: 77, col: ['#006847', '#ffffff'], uefa: false, stadium: 'Estadio Azteca', cap: 83000 },
  KR: { name: 'Güney Kore', flag: '🇰🇷', rating: 76, col: ['#cd2e3a', '#0047a0'], uefa: false, stadium: 'Seoul World Cup Stadium', cap: 66704 },
  AF: { name: 'Milli Takım (Afrika)', flag: '🌍', rating: 77, col: ['#009739', '#fedd00'], uefa: false, stadium: 'Ulusal Stadyum', cap: 45000 },
};

/** Turnuva takvimi: sezon y'nin yazında (y+1) turnuva var mı? */
export function tournamentFor(nat: string, year: number): { name: string; host: string; hosts: string[] } | null {
  const uefa = NATIONS[nat]?.uefa ?? false;
  if (year % 4 === 2) return { name: `Dünya Kupası ${year}`, host: year === 2030 ? 'İspanya, Portekiz & Fas' : 'Ev sahibi ülkeler', hosts: year === 2030 ? ['ES', 'PT', 'MA'] : [] };
  if (year % 4 === 0) {
    if (uefa) return { name: `EURO ${year}`, host: year === 2028 ? 'Birleşik Krallık & İrlanda' : year === 2032 ? 'Türkiye & İtalya' : 'Avrupa', hosts: year === 2032 ? ['TR', 'IT'] : year === 2028 ? ['EN', 'SC', 'WA', 'IE'] : [] };
    return { name: nat === 'AR' || nat === 'BR' || nat === 'UY' || nat === 'CO' ? `Copa América ${year}` : `Kıta Şampiyonası ${year}`, host: 'Kıta', hosts: [] };
  }
  return null;
}

/** Uluslararası ara haftaları (kupa haftalarıyla çakışmaz). */
export function windowWeeks(maxWeek: number): number[] {
  const busy = new Set([...euroWeeks(maxWeek), ...domesticWeeks(maxWeek, 8)]);
  const out: number[] = [];
  for (const f of [0.11, 0.24, 0.35, 0.71]) {
    let x = clamp(Math.round(f * maxWeek), 2, maxWeek - 1);
    while (busy.has(x) || out.includes(x)) x++;
    out.push(x);
  }
  return out;
}

// ---------------------------------------------------------------- KADROLAR
const POSES: Pos[] = ['GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'FB', 'FB', 'FB', 'FB', 'DM', 'DM', 'CM', 'CM', 'CM', 'AM', 'AM', 'W', 'W', 'W', 'W', 'ST', 'ST', 'ST', 'CM'];

/** Ülkenin aday havuzu: dünyadaki oyuncular + güce göre kurgusal tamamlayıcılar. */
export function nationPool(w: World, code: string): Player[] {
  const n = NATIONS[code];
  const target = n?.rating ?? 72;
  const real = Object.values(w.players).filter((p) => p.nat === code && p.club !== undefined && p.age >= 17 && !(p.user && w.user.retired));
  const good = real.filter((p) => ovr(p) >= target - 12 || p.user).sort((a, b) => ovr(b) - ovr(a)).slice(0, 40);
  const rng = new Rng(hashStr(`${code}-${w.season}`));
  const virt: Player[] = [];
  const need: Record<string, number> = {};
  for (const pos of POSES) need[pos] = (need[pos] ?? 0) + 1;
  for (const p of good) if (need[p.pos]) need[p.pos]--;
  let i = 0;
  const base = -1_000_000 - (Math.abs(hashStr(code)) % 1000) * 100;
  for (const [pos, k] of Object.entries(need)) for (let j = 0; j < k; j++) {
    const v = makePlayer({ id: base - i++, pos: pos as Pos, ovr: Math.round(target - 2 + rng.normal(0, 2.5)), age: rng.int(21, 32), nat: code === 'AF' ? 'AF' : code in { TR: 1, EN: 1, ES: 1, IT: 1, DE: 1, FR: 1, NL: 1, PT: 1, BE: 1, CZ: 1, BR: 1, AR: 1 } ? code : 'EN', season: w.season, club: null }, rng);
    v.form = 60; v.fit = 100;
    virt.push(v);
  }
  return [...good, ...virt];
}

const callScore = (w: World, p: Player) => ovr(p) * 0.85 + p.form * 0.1 + (p.user ? w.user.fame * 0.06 + (w.user.difficulty === 'kolay' ? 2 : 0) : 0) + (p.real ? 1 : 0);

/** Davet listesi (26 kişi, en az 3 kaleci). */
export function callUp(w: World): { squad: Player[]; userIn: boolean } {
  const ns = w.national!;
  const pool = nationPool(w, ns.nat).filter((p) => !p.inj);
  const gks = pool.filter((p) => p.pos === 'GK').sort((a, b) => callScore(w, b) - callScore(w, a)).slice(0, 3);
  const rest = pool.filter((p) => p.pos !== 'GK').sort((a, b) => callScore(w, b) - callScore(w, a)).slice(0, 23);
  const squad = [...gks, ...rest];
  const userIn = squad.some((p) => p.user);
  const was = ns.called;
  ns.called = userIn;
  ns.squad = squad.filter((p) => p.id > 0).map((p) => p.id);
  const nm = NATIONS[ns.nat]?.name ?? 'Milli takım';
  if (userIn && !ns.firstCall) {
    ns.firstCall = `${w.season}-${w.week}`;
    addNews(w, `🇺🇳 TARİHİ AN: ${nm} milli takımına ilk kez davet edildin!`);
    headline(w, `${up(nm)} MİLLİ TAKIMINA YENİ YÜZ!`, `Teknik direktör ${ns.coach}, genç yıldızı ilk kez kadroya çağırdı.`, 'good', new Rng(w.rng ^ 77), true);
  } else if (userIn && !was) addNews(w, `${nm} milli takımına davet edildin.`);
  else if (!userIn && was) addNews(w, `${nm} kadrosunda bu kez yer almadın. Formunu yükselt!`);
  return { squad, userIn };
}

/** Maç için kadro ve ilk 11. Kullanıcı kadrodaysa her zaman aday. */
export function nationLineup(w: World, code: string): Lineup {
  const own = w.national?.nat === code;
  let pool: Player[];
  if (own) {
    const ids = new Set(w.national!.squad);
    const virt = nationPool(w, code).filter((p) => p.id < 0);
    pool = [...[...ids].map((id) => w.players[id]).filter((p) => p && !p.inj), ...virt];
    // kadro dışı kalan kullanıcı oynamaz
    if (!w.national!.called) pool = pool.filter((p) => !p.user);
    pool = pool.sort((a, b) => callScore(w, b) - callScore(w, a)).slice(0, 26);
  } else pool = nationPool(w, code).sort((a, b) => ovr(b) - ovr(a)).slice(0, 26);
  return lineupFromPool(pool, (p) => effective(p) + (p.user ? 2 + (w.user.managerRel - 50) * 0.05 : 0));
}

export function nationClub(code: string, w: World): Club {
  const n = NATIONS[code] ?? NATIONS.AF;
  const short = n.name.slice(0, 3).toLocaleUpperCase('tr-TR');
  return {
    id: `nt-${code}`, name: n.name, short, league: 'intl', country: code, rep: Math.min(97, n.rating + 8), col: n.col, budget: 0, squad: [],
    stadium: n.stadium, cap: n.cap, staff: { president: 'Federasyon', coach: code === w.national?.nat ? w.national.coach : 'Milli takım hocası', coachSince: w.season, security: 70, presidentSince: w.season }, unpaid: 0, crisis: false,
  };
}

// ---------------------------------------------------------------- SEZON KURULUMU
function pickOpp(nat: string, rng: Rng, strength: 'any' | 'similar' | 'strong' | 'weak', avoid: string[] = []): string {
  const me = NATIONS[nat]?.rating ?? 75;
  const uefa = NATIONS[nat]?.uefa ?? false;
  const pool = Object.entries(NATIONS).filter(([k, v]) => k !== nat && k !== 'AF' && !avoid.includes(k) && (uefa ? v.uefa : true));
  const f = pool.filter(([, v]) => strength === 'similar' ? Math.abs(v.rating - me) <= 4 : strength === 'strong' ? v.rating >= me + 2 : strength === 'weak' ? v.rating <= me - 2 : true);
  return rng.pick((f.length ? f : pool).map(([k]) => k));
}

export function setupNational(w: World, rng: Rng): void {
  const user = w.players[w.user.playerId];
  if (!w.national) {
    w.national = { nat: user.nat, coach: personName(user.nat === 'AF' ? 'AF' : user.nat in { TR: 1, EN: 1, ES: 1, IT: 1, DE: 1, FR: 1, NL: 1, PT: 1, BE: 1, CZ: 1, BR: 1, AR: 1 } ? user.nat : 'EN', rng), caps: 0, goals: 0, assists: 0, called: false, squad: [], qualPts: 0, qualPlayed: 0, fixtures: [], tournament: null, log: [] };
  }
  const ns = w.national;
  const y = w.season;
  const weeks = windowWeeks(w.maxWeek);
  const nextT = tournamentFor(ns.nat, y % 2 === 1 ? y + 1 : y + 2);
  const qualName = nextT ? `${nextT.name} Elemeleri` : 'Eleme Maçları';
  const host = nextT?.hosts.includes(ns.nat) ?? false;
  const fallComp = y % 2 === 0 ? (NATIONS[ns.nat]?.uefa ? 'Uluslar Ligi' : 'Hazırlık Maçı') : host ? 'Hazırlık Maçı' : qualName;
  const springComp = y % 2 === 0 ? (host ? 'Hazırlık Maçı' : qualName) : 'Hazırlık Maçı';
  const fx: IntlFixture[] = [];
  const nlGroup = [pickOpp(ns.nat, rng, 'similar'), pickOpp(ns.nat, rng, 'any')];
  const qGroup = [pickOpp(ns.nat, rng, 'strong'), pickOpp(ns.nat, rng, 'similar'), pickOpp(ns.nat, rng, 'weak'), pickOpp(ns.nat, rng, 'weak')];
  weeks.forEach((week, wi) => {
    const comp = wi < 3 ? fallComp : springComp;
    for (let k = 0; k < 2; k++) {
      const opp = comp === 'Uluslar Ligi' ? nlGroup[(wi + k) % 2] : comp.endsWith('Elemeleri') ? qGroup[(wi * 2 + k) % 4] : pickOpp(ns.nat, rng, 'any');
      fx.push({ week, opp, comp, home: (wi + k) % 2 === 0, played: false, gf: 0, ga: 0 });
    }
  });
  // yeni eleme döngüsü başlıyorsa puanları sıfırla
  if (y % 2 === 0) { ns.qualPts = 0; ns.qualPlayed = 0; }
  ns.fixtures = fx;
}

// ---------------------------------------------------------------- MAÇLAR
export const userIntlFixture = (w: World): IntlFixture | null =>
  w.national && w.national.called ? w.national.fixtures.find((f) => f.week === w.week && !f.played) ?? null : null;

/** Milli maç sonucu işlenir (canlı ya da sim). */
export function completeIntl(w: World, fx: IntlFixture, gf: number, ga: number, user: { played: boolean; goals: number; assists: number; rating?: number }, rng: Rng): void {
  const ns = w.national!;
  fx.played = true; fx.gf = gf; fx.ga = ga;
  fx.userPlayed = user.played; fx.userGoals = user.goals;
  if (fx.comp.endsWith('Elemeleri')) { ns.qualPlayed++; ns.qualPts += gf > ga ? 3 : gf === ga ? 1 : 0; }
  const nm = NATIONS[ns.nat]?.name ?? '';
  const opp = NATIONS[fx.opp]?.name ?? fx.opp;
  if (user.played) {
    ns.caps++; ns.goals += user.goals; ns.assists += user.assists;
    const p = w.players[w.user.playerId];
    w.user.fame = clamp(w.user.fame + 0.6 + user.goals * 1.5, 0, 100);
    w.user.fans = clamp(w.user.fans + user.goals, 0, 100);
    p.fit = clamp(p.fit - 18, 20, 100);
    if (ns.caps === 1) addNews(w, `${nm} formasıyla ilk maçına çıktın! (${opp})`);
    if (user.goals && ns.goals === user.goals) {
      addNews(w, `⚽ İLK MİLLİ GOLÜN! ${nm} ${gf}-${ga} ${opp}`);
      headline(w, `${up(p.ln)}'DAN İLK MİLLİ GOL!`, `${nm}, ${fx.comp} maçında ${opp} karşısında ${gf}-${ga}.`, 'good', rng, true);
    }
  }
  ns.log.unshift(`${fx.stage ?? fx.comp}: ${nm} ${gf}-${ga} ${opp}${user.played ? ` · ${user.goals ? `${user.goals} gol` : 'oynadın'}` : ''}`);
  if (ns.log.length > 40) ns.log.length = 40;
}

/** Hızlı simülasyon: kullanıcı kadrodaysa ve ilk 11'deyse katkısı da hesaplanır. */
export function simIntl(w: World, fx: IntlFixture, rng: Rng, knockout = false, neutral = false): void {
  const ns = w.national!;
  const me = nationLineup(w, ns.nat);
  const op = nationLineup(w, fx.opp);
  const [lh, la] = fx.home ? expectedGoals(me, op, neutral) : expectedGoals(op, me, neutral);
  const [l1, l2] = fx.home ? [lh, la] : [la, lh];
  let gf = rng.poisson(l1), ga = rng.poisson(l2);
  if (knockout && gf === ga) { gf += rng.poisson(l1 * 0.3); ga += rng.poisson(l2 * 0.3); if (gf === ga) fx.pens = simShootout(me, op, rng); }
  const u = me.xi.find((p) => p.user) ?? null;
  let goals = 0, assists = 0;
  if (u) for (let i = 0; i < gf; i++) {
    const s = pickScorer(me, rng);
    if (s.user) goals++;
    else if (pickAssister(me, s.id, rng)?.user) assists++;
  }
  completeIntl(w, fx, gf, ga, { played: !!u, goals, assists }, rng);
}

/** Hafta sonunda oynanmamış milli maçları simüle eder; elemeler bitince turnuva vizesi belirlenir. */
export function nationalWeek(w: World, rng: Rng): void {
  const ns = w.national;
  if (!ns) return;
  for (const fx of ns.fixtures) if (fx.week === w.week && !fx.played) simIntl(w, fx, rng);
  const weeks = windowWeeks(w.maxWeek);
  // sonbahar elemeleri bitti (tek yılla başlayan sezon) → vize kararı
  if (w.season % 2 === 1 && w.week === weeks[2]) decideQualification(w, rng);
}

export function decideQualification(w: World, rng: Rng): void {
  const ns = w.national!;
  const t = tournamentFor(ns.nat, w.season + 1);
  if (!t || ns.tournament) return;
  const nm = NATIONS[ns.nat]?.name ?? '';
  const ppg = ns.qualPlayed ? ns.qualPts / ns.qualPlayed : 0;
  const host = t.hosts.includes(ns.nat);
  let ok = host || ppg >= 1.75;
  let how = host ? 'ev sahibi olarak' : 'grubu ilk iki sırada bitirerek';
  if (!ok && ppg >= 1.0) { ok = rng.chance(0.35 + ((NATIONS[ns.nat]?.rating ?? 75) - 74) / 40); how = 'play-off\'u kazanarak'; if (!ok) how = 'play-off\'ta kaybederek'; }
  if (ok) {
    ns.tournament = makeTournament(ns.nat, t.name, w.season + 1, t.host, rng);
    addNews(w, `🎉 ${nm} ${t.name} vizesini ${how} aldı!`);
    headline(w, `${up(nm)} ${up(t.name)}'DA!`, `Milli takım ${how} turnuvaya katılma hakkı kazandı.`, 'good', rng);
  } else {
    addNews(w, `${nm} ${t.name} vizesini alamadı (${how}).`);
    headline(w, `${up(nm)} ${up(t.name)} DIŞINDA KALDI`, `Eleme maçlarında ${ns.qualPts} puan toplandı; hayal kırıklığı büyük.`, 'bad', rng);
  }
}

function makeTournament(nat: string, name: string, year: number, host: string, rng: Rng): Tournament {
  const group = [nat, pickOpp(nat, rng, 'strong'), pickOpp(nat, rng, 'similar'), pickOpp(nat, rng, 'weak')];
  for (let i = 1; i < 4; i++) while (group.indexOf(group[i]) !== i) group[i] = pickOpp(nat, rng, 'any', group);
  const fixtures: IntlFixture[] = group.slice(1).map((opp, i) => ({ week: 0, opp, comp: name, home: false, played: false, gf: 0, ga: 0, stage: `Grup ${i + 1}. maç` }));
  return { name, year, host, stage: 'group', group, groupTable: group.map((c) => ({ club: c, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: '' })), fixtures };
}

const KO = ['Son 16', 'Çeyrek Final', 'Yarı Final', 'Final'];
export const nextTournamentFixture = (w: World): IntlFixture | null => w.national?.tournament?.fixtures.find((f) => !f.played) ?? null;

/** Turnuva maçı oynandıktan sonra: grup tablosu, diğer grup maçları, eleme turu. */
export function advanceTournament(w: World, rng: Rng): void {
  const ns = w.national!;
  const t = ns.tournament;
  if (!t || t.stage === 'done') return;
  const nm = NATIONS[ns.nat]?.name ?? '';
  const last = [...t.fixtures].reverse().find((f) => f.played);
  if (t.stage === 'group' && last) {
    const row = (c: string) => t.groupTable.find((r) => r.club === c)!;
    const apply = (a: string, b: string, ga: number, gb: number) => {
      for (const [r, f, x] of [[row(a), ga, gb], [row(b), gb, ga]] as [TableRow, number, number][]) { r.p++; r.gf += f; r.ga += x; if (f > x) { r.w++; r.pts += 3; } else if (f === x) { r.d++; r.pts++; } else r.l++; }
    };
    const groupFx = t.fixtures.filter((f) => f.stage?.startsWith('Grup'));
    const applied = row(ns.nat).p;
    groupFx.forEach((f, k) => {
      if (!f.played || k < applied) return;
      apply(ns.nat, f.opp, f.gf, f.ga);
      // aynı maç gününde gruptaki diğer maç: 1.gün g2-g3, 2.gün g1-g3, 3.gün g1-g2
      const [a, b] = [[2, 3], [1, 3], [1, 2]][k].map((i) => t.group[i]);
      const ra = NATIONS[a]?.rating ?? 75, rb = NATIONS[b]?.rating ?? 75;
      apply(a, b, rng.poisson(1.25 * Math.exp((ra - rb) * 0.04)), rng.poisson(1.25 * Math.exp((rb - ra) * 0.04)));
    });
    const played = groupFx.filter((f) => f.played).length;
    if (played === 3) {
      const tab = t.groupTable.slice().sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
      const pos = tab.findIndex((r) => r.club === ns.nat) + 1;
      const me = tab[pos - 1];
      const through = pos <= 2 || (pos === 3 && (me.pts >= 4 || (me.pts === 3 && me.gf - me.ga >= 0)));
      if (!through) { t.stage = 'done'; t.result = 'Grup aşamasında elendi'; addNews(w, `${nm}, ${t.name} grup aşamasında elendi.`); return; }
      t.stage = 'ko';
      addNews(w, `${nm} grubu ${pos}. bitirdi ve son 16'ya kaldı!`);
      t.fixtures.push({ week: 0, opp: pickOpp(ns.nat, rng, pos === 1 ? 'similar' : 'strong', t.group), comp: t.name, home: false, played: false, gf: 0, ga: 0, stage: KO[0] });
    }
    return;
  }
  if (t.stage === 'ko' && last) {
    const won = last.pens ? last.pens[0] > last.pens[1] : last.gf > last.ga;
    const k = KO.indexOf(last.stage ?? '');
    if (!won) { t.stage = 'done'; t.result = `${last.stage} turunda elendi`; addNews(w, `${nm}, ${t.name} ${last.stage} turunda veda etti.`); return; }
    if (k === KO.length - 1) {
      t.stage = 'done'; t.result = 'ŞAMPİYON'; t.champion = ns.nat;
      const p = w.players[w.user.playerId];
      if (ns.called) { p.trophies.push(`${t.name} Şampiyonu`); w.user.fame = clamp(w.user.fame + 15, 0, 100); }
      headline(w, `${up(nm)} ${up(t.name)} ŞAMPİYONU!`, 'Tarihi zafer! Milli takım kupayı kaldırdı.', 'good', rng, ns.called);
      addNews(w, `🏆 ${nm} ${t.name} ŞAMPİYONU!`);
      return;
    }
    const used = t.fixtures.map((f) => f.opp);
    t.fixtures.push({ week: 0, opp: pickOpp(ns.nat, rng, 'strong', used), comp: t.name, home: false, played: false, gf: 0, ga: 0, stage: KO[k + 1] });
  }
}

/** Kullanıcı kadroda değilse veya sezon kapanırken turnuvayı sonuna kadar simüle eder. */
export function finishTournament(w: World, rng: Rng): void {
  const t = w.national?.tournament;
  if (!t) return;
  let guard = 0;
  while (t.stage !== 'done' && guard++ < 12) {
    const fx = nextTournamentFixture(w);
    if (!fx) break;
    simIntl(w, fx, rng, t.stage === 'ko', true);
    advanceTournament(w, rng);
  }
}

export const nationName = (code: string) => NATIONS[code]?.name ?? code;
export const nationFlag = (code: string) => NATIONS[code]?.flag ?? '🏳️';
