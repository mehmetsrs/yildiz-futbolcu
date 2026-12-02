import type { Club, Cup, CupKind, CupRound, CupTie, Player, TableRow, World } from '../core/types';
import { seasonLabel } from '../core/types';
import type { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { quickSim, selectLineup, expectedGoals, type Lineup } from './quickSim';
import { headline, up } from './drama';
import { addNews } from './career';
import { A } from '../core/types';

/**
 * KUPALAR
 *  - Türkiye Kupası: Süper Lig'den 3. Lig'e tüm profesyonel kulüpler; alt ligler ilk turlarda başlar, üst ligler bay geçer.
 *    Tek maç eleme, alt lig takımı ev sahibi (dev avcılığı atmosferi), uzatma + penaltılar, final tarafsız sahada.
 *  - Diğer ülkeler: üst lig kulüpleriyle ulusal kupa.
 *  - Avrupa: Şampiyonlar Ligi / Avrupa Ligi / Konferans Ligi — 36 takımlı lig aşaması (8 maç), 9–24 arası play-off,
 *    ilk 8 doğrudan son 16; eleme turları tek maç (sadeleştirme), final tarafsız sahada.
 *  - Katılım: önceki sezonun lig sıralaması + kupa galibi (ilk sezon: kulüp itibarı).
 */
export const CUP_META: Record<CupKind, { name: string; short: string; icon: string; prize: number }> = {
  domestic: { name: 'Kupa', short: 'KUPA', icon: '🏆', prize: 250_000 },
  ucl: { name: 'Şampiyonlar Ligi', short: 'ŞL', icon: '⭐', prize: 2_100_000 },
  uel: { name: 'Avrupa Ligi', short: 'AL', icon: '🟠', prize: 450_000 },
  uecl: { name: 'Konferans Ligi', short: 'KL', icon: '🟢', prize: 400_000 },
};
const DOMESTIC_NAME: Record<string, string> = {
  TR: 'Türkiye Kupası', EN: 'FA Cup', ES: 'Copa del Rey', IT: 'Coppa Italia', DE: 'DFB-Pokal', FR: 'Coupe de France',
  NL: 'KNVB Beker', PT: 'Taça de Portugal', BE: 'Belçika Kupası', CZ: 'Çek Kupası',
};
/** UEFA sıralamasına göre [ŞL, AL, KL] kontenjanı (sadeleştirilmiş). */
const SPOTS = (rank: number): [number, number, number] => (rank <= 4 ? [4, 2, 1] : rank === 5 ? [3, 2, 1] : rank <= 7 ? [2, 2, 1] : [1, 2, 1]);
/** Sezon içi hafta oranları (maxWeek'e ölçeklenir). */
const EURO_FR = [0.08, 0.13, 0.18, 0.26, 0.31, 0.39, 0.45, 0.5, 0.58, 0.66, 0.76, 0.86, 0.97];
const DOMESTIC_FR = [0.1, 0.21, 0.29, 0.42, 0.55, 0.7, 0.84, 0.95];

const wk = (f: number, maxWeek: number) => clamp(Math.round(f * maxWeek), 1, maxWeek);
export function euroWeeks(maxWeek: number): number[] { return EURO_FR.map((f) => wk(f, maxWeek)); }
export function domesticWeeks(maxWeek: number, rounds: number): number[] {
  const euro = new Set(euroWeeks(maxWeek));
  const fr = DOMESTIC_FR.slice(DOMESTIC_FR.length - rounds);
  const out: number[] = [];
  for (const f of fr) {
    let x = wk(f, maxWeek);
    while (euro.has(x) || out.includes(x)) x = x < maxWeek ? x + 1 : x - 1;
    out.push(x);
  }
  return out.sort((a, b) => a - b);
}

export const roundName = (teams: number) => (teams === 2 ? 'Final' : teams === 4 ? 'Yarı Final' : teams === 8 ? 'Çeyrek Final' : `Son ${teams}`);
const tierOf = (w: World, c: Club) => w.leagues.find((l) => l.id === c.league)?.tier ?? 9;
const emptyRow = (club: string): TableRow => ({ club, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: '' });

// ---------------------------------------------------------------- KURULUM
export function setupCups(w: World, rng: Rng, finalTables: Record<string, string[]> | null, domesticWinners: Record<string, string> = {}): void {
  const cups: Cup[] = [];
  const countries = [...new Set(w.leagues.map((l) => l.country))];
  for (const country of countries) {
    const ls = w.leagues.filter((l) => l.country === country);
    const maxTier = country === 'TR' ? 4 : 1;
    const entrants = Object.values(w.clubs).filter((c) => ls.some((l) => l.id === c.league && l.tier <= maxTier));
    entrants.sort((a, b) => tierOf(w, a) - tierOf(w, b) || b.rep - a.rep);
    const ids = entrants.map((c) => c.id);
    const size = 2 ** Math.ceil(Math.log2(ids.length));
    const byeN = size - ids.length;
    const rounds = Math.log2(size);
    const weeks = domesticWeeks(w.maxWeek, rounds);
    const cup: Cup = {
      id: `cup-${country}`, name: DOMESTIC_NAME[country] ?? 'Ulusal Kupa', short: country === 'TR' ? 'ZTK' : 'KUPA', kind: 'domestic', country, icon: '🏆',
      season: w.season, rounds: [], plan: [], byes: ids.slice(0, byeN), prize: country === 'TR' ? 150_000 : 300_000,
    };
    let teams = size;
    for (let i = 0; i < rounds; i++) { cup.plan.push({ name: i === 0 && byeN ? '1. Tur' : roundName(teams), week: weeks[i] }); teams /= 2; }
    const first = cup.plan.shift()!;
    cup.rounds.push({ name: first.name, week: first.week, phase: 'ko', ties: drawDomestic(w, ids.slice(byeN), rng, first.name === 'Final') });
    cups.push(cup);
  }
  // Avrupa
  const q = qualifyEurope(w, finalTables, domesticWinners);
  const weeks = euroWeeks(w.maxWeek);
  for (const kind of ['ucl', 'uel', 'uecl'] as const) {
    const m = CUP_META[kind];
    const entrants = q[kind];
    const cup: Cup = { id: kind, name: m.name, short: m.short, kind, icon: m.icon, season: w.season, rounds: [], plan: [], byes: [], table: entrants.map(emptyRow), prize: m.prize };
    const sched = leaguePhaseSchedule(w, entrants, rng);
    sched.forEach((ties, i) => cup.rounds.push({ name: `Lig Aşaması ${i + 1}. Maç`, week: weeks[i], phase: 'league', ties }));
    cup.plan = [
      { name: 'Play-off Turu', week: weeks[8] }, { name: 'Son 16', week: weeks[9] }, { name: 'Çeyrek Final', week: weeks[10] },
      { name: 'Yarı Final', week: weeks[11] }, { name: 'Final', week: weeks[12] },
    ];
    cups.push(cup);
  }
  w.cups = cups;
}

/** Avrupa kupası katılımcıları: ülke kontenjanı + kupa galibi + kalan yerler itibara göre. */
export function qualifyEurope(w: World, finalTables: Record<string, string[]> | null, domesticWinners: Record<string, string>): Record<'ucl' | 'uel' | 'uecl', string[]> {
  const out = { ucl: [] as string[], uel: [] as string[], uecl: [] as string[] };
  const used = new Set<string>();
  const tops = w.leagues.filter((l) => l.tier === 1 && l.coefRank);
  const reserve: Record<'ucl' | 'uel' | 'uecl', string[]> = { ucl: [], uel: [], uecl: [] };
  for (const l of tops) {
    const order = finalTables?.[l.id] ?? Object.values(w.clubs).filter((c) => c.league === l.id).sort((a, b) => b.rep - a.rep).map((c) => c.id);
    const [a, b, c] = SPOTS(l.coefRank!);
    let i = 0;
    const take = (n: number, k: 'ucl' | 'uel' | 'uecl') => { for (let j = 0; j < n && i < order.length; i++) { if (!w.clubs[order[i]] || used.has(order[i])) continue; out[k].push(order[i]); used.add(order[i]); j++; } };
    take(a, 'ucl');
    const cupWin = domesticWinners[l.country];
    if (cupWin && w.clubs[cupWin] && !used.has(cupWin)) { out.uel.push(cupWin); used.add(cupWin); take(b - 1, 'uel'); } else take(b, 'uel');
    take(c, 'uecl');
    // eleme turlarından gelebilecek adaylar
    for (const k of ['ucl', 'uel', 'uecl'] as const) for (let j = i; j < Math.min(order.length, i + 3); j++) reserve[k].push(order[j]);
  }
  const fill = (k: 'ucl' | 'uel' | 'uecl') => {
    const pool = [...reserve[k], ...Object.values(w.clubs).filter((c) => tops.some((l) => l.id === c.league)).map((c) => c.id)]
      .filter((id, i, arr) => arr.indexOf(id) === i && !used.has(id) && w.clubs[id])
      .sort((x, y) => w.clubs[y].rep - w.clubs[x].rep);
    while (out[k].length < 36 && pool.length) { const id = pool.shift()!; out[k].push(id); used.add(id); }
  };
  fill('ucl'); fill('uel'); fill('uecl');
  return out;
}

/** 36 takım, 8 maç: farklı rakip, mümkünse aynı ülkeden değil; iç saha/deplasman dengeli. */
function leaguePhaseSchedule(w: World, ids: string[], rng: Rng): CupTie[][] {
  const met = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  const homes = new Map<string, number>(ids.map((id) => [id, 0]));
  const days: CupTie[][] = [];
  for (let d = 0; d < 8; d++) {
    let ties: CupTie[] = [];
    for (let attempt = 0; attempt < 300; attempt++) {
      ties = [];
      const pool = rng.shuffle([...ids]);
      let ok = true;
      while (pool.length) {
        const a = pool.shift()!;
        let idx = pool.findIndex((b) => !met.get(a)!.has(b) && (attempt > 200 || w.clubs[b].country !== w.clubs[a].country));
        if (idx < 0) idx = pool.findIndex((b) => !met.get(a)!.has(b));
        if (idx < 0) { ok = false; break; }
        const b = pool.splice(idx, 1)[0];
        const aHome = homes.get(a)! <= homes.get(b)!;
        ties.push({ h: aHome ? a : b, a: aHome ? b : a, hg: 0, ag: 0, played: false });
      }
      if (ok) break;
    }
    for (const t of ties) { met.get(t.h)!.add(t.a); met.get(t.a)!.add(t.h); homes.set(t.h, homes.get(t.h)! + 1); }
    days.push(ties);
  }
  return days;
}

/** Ulusal kupa kurası: açık kura; alt lig takımı ev sahibi. */
function drawDomestic(w: World, ids: string[], rng: Rng, final: boolean): CupTie[] {
  const pool = rng.shuffle([...ids]);
  const ties: CupTie[] = [];
  for (let i = 0; i + 1 < pool.length; i += 2) {
    const a = w.clubs[pool[i]], b = w.clubs[pool[i + 1]];
    const ta = tierOf(w, a), tb = tierOf(w, b);
    const aHome = ta !== tb ? ta > tb : rng.chance(0.5);
    ties.push({ h: aHome ? a.id : b.id, a: aHome ? b.id : a.id, hg: 0, ag: 0, played: false, neutral: final });
  }
  return ties;
}

/** Avrupa eleme kurası: üst seri ev sahibi (tek maç). */
function drawSeeded(seeds: string[], others: string[], rng: Rng, final: boolean): CupTie[] {
  const o = rng.shuffle([...others]);
  return seeds.map((s, i) => ({ h: s, a: o[i], hg: 0, ag: 0, played: false, neutral: final }));
}

// ---------------------------------------------------------------- MAÇ ÇÖZÜMÜ
export const isKnockout = (round: CupRound) => round.phase === 'ko';

/** Penaltı atışları (YZ): 5'er atış, sonra ani ölüm. */
export function simShootout(hl: Lineup, al: Lineup, rng: Rng): [number, number] {
  const order = (lu: Lineup) => lu.xi.filter((p) => p.pos !== 'GK').sort((a, b) => b.a[A.shooting] + b.a[A.composure] - a.a[A.shooting] - a.a[A.composure]);
  const gk = (lu: Lineup) => lu.xi.find((p) => p.pos === 'GK')?.a[A.goalkeeping] ?? 50;
  const oh = order(hl), oa = order(al);
  const p = (t: Player | undefined, g: number) => clamp(0.74 + ((t ? t.a[A.shooting] + t.a[A.composure] : 120) - 130) / 500 - (g - 60) / 700, 0.5, 0.92);
  let h = 0, a = 0;
  for (let i = 0; i < 30; i++) {
    if (rng.chance(p(oh[i % Math.max(1, oh.length)], gk(al)))) h++;
    // ev sahibi i+1, deplasman i atış kullandı
    if (i < 5 && (h > a + (5 - i) || a > h + (4 - i))) break;
    if (rng.chance(p(oa[i % Math.max(1, oa.length)], gk(hl)))) a++;
    if (i < 5) { if (Math.abs(h - a) > 4 - i) break; } else if (h !== a) break;
  }
  return [h, a];
}

/** Kupa maçını hızlı simüle eder (uzatma + penaltılar dahil). */
export function simTie(w: World, cup: Cup, round: CupRound, tie: CupTie, rng: Rng): void {
  if (tie.played) return;
  const hc = w.clubs[tie.h], ac = w.clubs[tie.a];
  const r = quickSim(w, hc, ac, rng, { neutral: tie.neutral });
  tie.hg = r.hg; tie.ag = r.ag;
  if (isKnockout(round) && tie.hg === tie.ag) {
    const hl = selectLineup(w, hc), al = selectLineup(w, ac);
    const [lh, la] = expectedGoals(hl, al, tie.neutral);
    tie.et = true;
    tie.hg += rng.poisson(lh * 0.3); tie.ag += rng.poisson(la * 0.3);
    if (tie.hg === tie.ag) tie.pens = simShootout(hl, al, rng);
  }
  completeTie(w, cup, round, tie, rng);
}

/** Bir maç bittikten sonra (canlı veya sim): kazanan, tablo, ödül. */
export function completeTie(w: World, cup: Cup, round: CupRound, tie: CupTie, rng: Rng): void {
  tie.played = true;
  const hw = tie.pens ? tie.pens[0] > tie.pens[1] : tie.hg > tie.ag;
  const draw = !tie.pens && tie.hg === tie.ag;
  if (round.phase === 'league' && cup.table) {
    const rh = cup.table.find((r) => r.club === tie.h), ra = cup.table.find((r) => r.club === tie.a);
    for (const [r, gf, ga] of [[rh, tie.hg, tie.ag], [ra, tie.ag, tie.hg]] as [TableRow | undefined, number, number][]) {
      if (!r) continue;
      r.p++; r.gf += gf; r.ga += ga;
      if (gf > ga) { r.w++; r.pts += 3; r.form = ('G' + r.form).slice(0, 5); } else if (gf === ga) { r.d++; r.pts++; r.form = ('B' + r.form).slice(0, 5); } else { r.l++; r.form = ('M' + r.form).slice(0, 5); }
    }
    if (!draw) { const win = w.clubs[hw ? tie.h : tie.a]; win.budget += cup.prize; }
    else { w.clubs[tie.h].budget += Math.round(cup.prize / 3); w.clubs[tie.a].budget += Math.round(cup.prize / 3); }
    tie.winner = draw ? undefined : hw ? tie.h : tie.a;
    return;
  }
  tie.winner = hw ? tie.h : tie.a;
  const winner = w.clubs[tie.winner];
  const loser = w.clubs[hw ? tie.a : tie.h];
  winner.budget += cup.prize * (round.name === 'Final' ? 6 : 1);
  // dev avcılığı haberi
  if (cup.kind === 'domestic' && tierOf(w, winner) >= tierOf(w, loser) + 2 && (loser.rep > 60 || rng.chance(0.3))) {
    headline(w, `${up(winner.short)} DEV AVLADI!`, `${cup.name} ${round.name}: ${winner.name}, ${loser.name} takımını ${tie.pens ? `penaltılarda ${tie.pens[0]}-${tie.pens[1]}` : `${Math.max(tie.hg, tie.ag)}-${Math.min(tie.hg, tie.ag)}`} eledi!`, 'neutral', rng);
  }
}

const sortTable = (t: TableRow[]) => t.slice().sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
export const cupTable = (cup: Cup) => sortTable(cup.table ?? []);

/** Haftanın kupa maçlarını oynatır (kullanıcının oynamadığı maç dahil) ve tamamlanan turlar için kura çeker. */
export function cupWeek(w: World, rng: Rng): void {
  for (const cup of w.cups ?? []) {
    for (const round of cup.rounds) if (round.week === w.week) for (const t of round.ties) if (!t.played) simTie(w, cup, round, t, rng);
    advanceCup(w, cup, rng);
  }
}

/** Tur bittiyse sonraki turun kurasını çeker; final bittiyse şampiyonu ilan eder. */
export function advanceCup(w: World, cup: Cup, rng: Rng): void {
  const last = cup.rounds[cup.rounds.length - 1];
  if (!last || last.ties.some((t) => !t.played) || cup.champion) return;
  if (last.name === 'Final') { crown(w, cup, last.ties[0].winner!, rng); return; }
  const next = cup.plan[0];
  if (!next) return;
  if (last.phase === 'league') {
    if (cup.rounds.filter((r) => r.phase === 'league').some((r) => r.ties.some((t) => !t.played))) return;
    const t = cupTable(cup).map((r) => r.club);
    cup.plan.shift();
    const top8 = t.slice(0, 8);
    const po = t.slice(8, 24);
    cup.byes = top8;
    cup.rounds.push({ name: next.name, week: next.week, phase: 'ko', ties: po.slice(0, 8).map((s, i) => ({ h: s, a: po[15 - i], hg: 0, ag: 0, played: false })) });
    eliminatedNews(w, cup, t.slice(24));
    return;
  }
  const winners = last.ties.map((x) => x.winner!).filter(Boolean);
  cup.plan.shift();
  let ties: CupTie[];
  const final = next.name === 'Final';
  if (cup.kind === 'domestic') ties = drawDomestic(w, [...winners, ...(cup.byes.splice(0))], rng, final);
  else if (cup.byes.length) ties = drawSeeded(cup.byes.splice(0), winners, rng, final);
  else {
    const sh = rng.shuffle(winners);
    ties = [];
    for (let i = 0; i + 1 < sh.length; i += 2) ties.push({ h: sh[i], a: sh[i + 1], hg: 0, ag: 0, played: false, neutral: final });
  }
  cup.rounds.push({ name: next.name, week: next.week, phase: 'ko', ties });
  const uc = w.players[w.user.playerId]?.club;
  const ut = uc ? ties.find((t) => t.h === uc || t.a === uc) : null;
  if (ut) addNews(w, `${cup.icon} ${cup.name} ${next.name} kurası: ${w.clubs[ut.h].name} - ${w.clubs[ut.a].name} (${next.week}. hafta)`);
}

function eliminatedNews(w: World, cup: Cup, out: string[]) {
  const uc = w.players[w.user.playerId]?.club;
  if (uc && out.includes(uc)) addNews(w, `${cup.name} lig aşamasında elendin. Avrupa macerası bu sezon burada bitti.`);
}

function crown(w: World, cup: Cup, clubId: string, rng: Rng): void {
  cup.champion = clubId;
  const c = w.clubs[clubId];
  const label = seasonLabel(cup.season);
  w.honours.push({ season: label, league: cup.name, club: c.name });
  c.rep = clamp(c.rep + (cup.kind === 'ucl' ? 5 : cup.kind === 'domestic' ? 1.5 : 3), 5, 97);
  const trophy = `${cup.name} Şampiyonu ${label}`;
  for (const id of c.squad) {
    const p = w.players[id];
    if (p && (p.s.apps >= 3 || p.user)) p.trophies.push(trophy);
    if (p?.user) addNews(w, `🏆 ${cup.name} ŞAMPİYONU OLDUN!`);
  }
  headline(w, `${cup.icon} ${up(cup.name)} ${up(c.name)}'IN!`, `${label} sezonunda ${cup.name} kupasını ${c.name} kaldırdı.`, 'good', rng, c.squad.includes(w.user.playerId));
}

// ---------------------------------------------------------------- SORGULAR
export interface UserTie { cup: Cup; round: CupRound; tie: CupTie }
export function userCupTie(w: World): UserTie | null {
  const club = w.players[w.user.playerId]?.club;
  if (!club) return null;
  for (const cup of w.cups ?? []) for (const round of cup.rounds) {
    if (round.week !== w.week) continue;
    const tie = round.ties.find((t) => !t.played && (t.h === club || t.a === club));
    if (tie) return { cup, round, tie };
  }
  return null;
}

/** Kulübün bu sezon hangi kupalarda olduğu ve son durumu. */
export function clubCupStatus(w: World, clubId: string): { cup: Cup; status: string }[] {
  const out: { cup: Cup; status: string }[] = [];
  for (const cup of w.cups ?? []) {
    const inIt = cup.rounds.some((r) => r.ties.some((t) => t.h === clubId || t.a === clubId)) || cup.byes.includes(clubId) || cup.table?.some((r) => r.club === clubId);
    if (!inIt) continue;
    if (cup.champion === clubId) { out.push({ cup, status: '🏆 Şampiyon' }); continue; }
    const lastTie = [...cup.rounds].reverse().find((r) => r.ties.some((t) => t.h === clubId || t.a === clubId));
    const t = lastTie?.ties.find((x) => x.h === clubId || x.a === clubId);
    if (lastTie?.phase === 'ko' && t?.played && t.winner !== clubId) out.push({ cup, status: `${lastTie.name} turunda elendi` });
    else if (cup.table && cupTable(cup).findIndex((r) => r.club === clubId) >= 24 && cup.rounds.some((r) => r.phase === 'ko')) out.push({ cup, status: 'Lig aşamasında elendi' });
    else out.push({ cup, status: lastTie ? `${lastTie.name}` : 'Bay geçti — sonraki tur' });
  }
  return out;
}

/** Sezon sonunda bitmemiş kupaları sonuçlandırır ve ulusal kupa galiplerini döndürür. */
export function finishCups(w: World, rng: Rng): Record<string, string> {
  const winners: Record<string, string> = {};
  for (const cup of w.cups ?? []) {
    let guard = 0;
    while (!cup.champion && guard++ < 20) {
      for (const round of cup.rounds) for (const t of round.ties) if (!t.played) simTie(w, cup, round, t, rng);
      advanceCup(w, cup, rng);
    }
    if (cup.kind === 'domestic' && cup.champion && cup.country) winners[cup.country] = cup.champion;
  }
  return winners;
}
