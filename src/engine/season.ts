import { emptyStats, seasonLabel, type Fixture, type League, type World } from '../core/types';
import { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { applyResult, newLeagueState, standings } from './fixtures';
import { quickSim, selectLineup, expectedGoals } from './quickSim';
import { ageAndDevelop, retireChance } from './aging';
import { aiTransfers, archivePlayer, moveClub, squadMaintenance } from './transfers';
import { addNews, generateUserOffers, maybeSponsorOffer, renewOffer, weeklyFinances, acceptOffer } from './career';
import { ovr } from './ratings';
import { userPlayer } from './worldGen';
import { weeklyDrama, seasonEndBoard, headline, up as upper } from './drama';
import { assignSignatures, updateCaptaincy } from './identity';
import { matchConditions } from './conditions';
import { cupWeek, finishCups, setupCups } from './cups';
import { nationalWeek, setupNational, callUp, windowWeeks, finishTournament } from './national';
import { seasonAwards } from './awards';
import { lockerWeek, seasonResetLocker } from './locker';
import { lifeWeek, lifeAfterMatch, injuryMul, userInjury, preseason, ensureLife } from './life';
import type { Award } from '../core/types';
import { chronicleWeek, chronicleSeasonEnd } from './chronicle';
import { postWeek, postSeasonEnd } from './legacy';
import { marketWeek, medRecovery, evaluateGoals, resolveBuyOption, applyPreAgreement, updateCoefficients, facilityInvestments, financialDrift, setGoals, ensureMarket } from './market';

export function userFixture(w: World): { fx: Fixture; league: League } | null {
  const p = userPlayer(w);
  if (!p.club) return null;
  const league = w.leagues.find((l) => l.id === w.clubs[p.club!].league)!;
  const fx = w.ls[league.id].fixtures.find((f) => f.w === w.week && !f.played && (f.h === p.club || f.a === p.club));
  return fx ? { fx, league } : null;
}

export const isSeasonOver = (w: World) => w.week > w.maxWeek;

/** Haftayı oynatır: kullanıcının maçı hariç tüm maçlar hızlı simüle edilir. */
export function playWeek(w: World, opts: { userMatchPlayed?: boolean } = {}): void {
  const rng = new Rng(w.rng);
  const uf = userFixture(w);
  const me = userPlayer(w);
  const appsBefore = me.s.apps;
  const goalsBefore = me.s.goals;
  // önce milli maçlar ve kupa maçları (kullanıcının canlı oynadıkları zaten işlenmiş olur)
  nationalWeek(w, rng);
  cupWeek(w, rng);
  for (const l of w.leagues) {
    const ls = w.ls[l.id];
    for (const f of ls.fixtures) {
      if (f.w !== w.week || f.played) continue;
      if (opts.userMatchPlayed && uf && f === uf.fx) continue;
      const r = quickSim(w, w.clubs[f.h], w.clubs[f.a], rng, { goalMul: matchConditions(w.clubs[f.h], w.week, w.maxWeek, rng).goalMul });
      applyResult(ls, f, r.hg, r.ag);
    }
  }
  weeklyDrama(w, rng, w.week);
  const capNews = updateCaptaincy(w);
  if (capNews) addNews(w, capNews);
  // hızlı simülasyonda oynanan maçlar: yük, özel yetenek ilerlemesi ve birikimli sakatlık riski
  if (!opts.userMatchPlayed && me.s.apps > appsBefore && !me.inj) {
    const n = me.s.apps - appsBefore;
    for (let i = 0; i < n; i++) lifeAfterMatch(w, 85, 6.5, []);
    if (rng.chance(0.045 * n * injuryMul(w))) { me.inj = userInjury(w, rng); addNews(w, `Maçta sakatlandın: ${me.inj.name} (${me.inj.weeks} hafta).`); }
  }
  lockerWeek(w, rng);
  lifeWeek(w, rng);
  // haftalık güncellemeler
  for (const id in w.players) {
    const p = w.players[id];
    p.fit = clamp(p.fit + 22 + p.a[1] / 10, 0, 100);
    p.form += (50 - p.form) * 0.05;
    p.morale += (55 - p.morale) * 0.04;
    medRecovery(w, p);
    if (p.inj && --p.inj.weeks <= 0) {
      if (p.user) addNews(w, `${p.inj.name} sakatlığın iyileşti. Sahalara dönmeye hazırsın!`);
      p.inj = null;
    }
  }
  weeklyFinances(w);
  w.user.fame = clamp(w.user.fame - 0.15, 0, 100);
  maybeSponsorOffer(w, rng);
  // teklif süreleri
  const expired = w.user.offers.filter((o) => o.expires <= w.week);
  for (const o of expired) {
    if (o.type === 'renew' && !o.note) { acceptOffer(w, o.id); addNews(w, 'Sözleşme yenileme teklifi otomatik kabul edildi.'); }
  }
  w.user.offers = w.user.offers.filter((o) => o.expires > w.week);
  if (w.week === Math.floor(w.maxWeek / 2)) {
    const offs = generateUserOffers(w, rng, 3);
    if (offs.length) { w.user.offers.push(...offs); addNews(w, `Devre arası transfer dönemi: ${offs.length} yeni teklif aldın!`); }
  }
  marketWeek(w, rng);
  postWeek(w);
  chronicleWeek(w, appsBefore, goalsBefore, !!opts.userMatchPlayed);
  w.user.trainedThisWeek = false;
  w.week++;
  w.rng = rng.s;
  // milli takım kadrosu: ara hafta başında veya yaz turnuvası öncesi açıklanır
  const t = w.national?.tournament;
  if (w.national && (windowWeeks(w.maxWeek).includes(w.week) || (isSeasonOver(w) && t && t.stage !== 'done' && t.year === w.season + 1))) callUp(w);
}

export interface SeasonSummary {
  season: string;
  champions: { league: string; club: string }[];
  promoted: { club: string; from: string; to: string; how: string }[];
  relegated: { club: string; from: string; to: string }[];
  topScorers: { league: string; name: string; club: string; goals: number }[];
  user: { apps: number; goals: number; assists: number; avg: number; ovrBefore: number; ovrAfter: number; age: number; club: string; league: string; trophies: string[] };
  retired: string[];
  transfers: string[];
  youth: number;
  cups: { name: string; icon: string; champion: string }[];
  awards: Award[];
  ballon: { name: string; club: string; score: number; pid: number }[];
  market?: string[];
  national?: string;
}

function playoffWinner(w: World, clubs: string[], rng: Rng): string {
  // [a..b] sıraları: a vs b, a+1 vs b-1 ... tek maç, eleme
  let round = [...clubs];
  while (round.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < round.length / 2; i++) {
      const h = w.clubs[round[i]];
      const a = w.clubs[round[round.length - 1 - i]];
      const r = quickSim(w, h, a, rng, { neutral: round.length === 2, record: false });
      if (r.hg !== r.ag) next.push(r.hg > r.ag ? h.id : a.id);
      else {
        const [lh, la] = expectedGoals(selectLineup(w, h), selectLineup(w, a));
        next.push(rng.chance(lh / (lh + la)) ? h.id : a.id);
      }
    }
    round = next;
  }
  return round[0];
}

/** Sezon sonu: play-off, şampiyonluk, terfi/düşme, yaşlanma, emeklilik, altyapı, transfer, yeni fikstür. */
export function endSeason(w: World): SeasonSummary {
  const rng = new Rng(w.rng);
  const label = seasonLabel(w.season);
  const up = userPlayer(w);
  // 0) yaz turnuvası, kupalar (kalan maçlar simüle edilir), bireysel ödüller
  finishTournament(w, rng);
  const domesticWinners = finishCups(w, rng);
  const cupList = (w.cups ?? []).filter((c) => c.champion).map((c) => ({ name: c.name, icon: c.icon, champion: w.clubs[c.champion!]?.name ?? '?' }));
  const userCupTrophies = up.trophies.filter((t) => (w.cups ?? []).some((c) => t.startsWith(`${c.name} Şampiyonu ${label}`)));
  const t = w.national?.tournament;
  const nationalLine = t && t.year === w.season + 1 ? `${t.name}: ${t.result ?? '—'}` : undefined;
  const aw = seasonAwards(w, rng);
  const sum: SeasonSummary = {
    season: label, champions: [], promoted: [], relegated: [], topScorers: [], retired: [], transfers: [], youth: 0,
    cups: cupList, awards: aw.list, ballon: aw.ballon, national: nationalLine,
    user: { apps: up.s.apps, goals: up.s.goals, assists: up.s.assists, avg: up.s.apps ? up.s.rSum / up.s.apps : 0, ovrBefore: ovr(up), ovrAfter: 0, age: up.age, club: up.club ? w.clubs[up.club].name : 'Serbest', league: up.club ? w.leagues.find((l) => l.id === w.clubs[up.club!].league)!.name : '-', trophies: [...userCupTrophies] },
  };
  // 1) Şampiyonlar, gol kralları, terfi/düşme kararları
  const moves: { club: string; to: string; from: string; how: string; down: boolean }[] = [];
  const tierLeagues = (pyr: string | null, tier: number) => (pyr ? w.leagues.filter((l) => l.pyramid === pyr && l.tier === tier) : []);
  for (const l of w.leagues) {
    const table = standings(w.ls[l.id]);
    const champ = w.clubs[table[0].club];
    sum.champions.push({ league: l.name, club: champ.name });
    w.honours.push({ season: label, league: l.name, club: champ.name });
    const trophy = `${l.name} Şampiyonu ${label}`;
    for (const id of champ.squad) {
      const p = w.players[id];
      if (p.s.apps >= 5) { p.trophies.push(trophy); if (p.user) sum.user.trophies.push(trophy); }
    }
    let best = null as null | { name: string; club: string; goals: number };
    for (const r of table) for (const id of w.clubs[r.club].squad) {
      const p = w.players[id];
      if (!best || p.s.goals > best.goals) best = { name: `${p.fn} ${p.ln}`.trim(), club: w.clubs[r.club].name, goals: p.s.goals };
    }
    if (best) sum.topScorers.push({ league: l.name, ...best });
    // rep güncellemesi
    table.forEach((r, i) => {
      const c = w.clubs[r.club];
      const d = i === 0 ? 2.5 : i < 4 ? 1 : i >= table.length - 3 ? -1 : 0;
      c.rep = clamp(c.rep + d, 5, 97);
    });
    if (!l.pyramid) continue;
    const upperTier = tierLeagues(l.pyramid, l.tier - 1)[0];
    if (upperTier) {
      for (let i = 0; i < l.promote; i++) moves.push({ club: table[i].club, from: l.id, to: `${l.pyramid}:${l.tier - 1}`, how: i === 0 ? 'Şampiyon' : 'Direkt', down: false });
      if (l.playoff) {
        const [a, b] = l.playoff;
        const winner = playoffWinner(w, table.slice(a - 1, b).map((r) => r.club), rng);
        moves.push({ club: winner, from: l.id, to: `${l.pyramid}:${l.tier - 1}`, how: 'Play-off', down: false });
        if (w.clubs[winner].squad.some((id) => w.players[id].user)) { up.trophies.push(`${l.name} Play-off Galibi ${label}`); sum.user.trophies.push(`${l.name} Play-off Galibi`); }
      }
    }
    if (tierLeagues(l.pyramid, l.tier + 1).length) {
      for (let i = 0; i < l.relegate; i++) moves.push({ club: table[table.length - 1 - i].club, from: l.id, to: `${l.pyramid}:${l.tier + 1}`, how: 'Düşme', down: true });
    }
  }
  const finalTables: Record<string, string[]> = {};
  for (const l of w.leagues) finalTables[l.id] = standings(w.ls[l.id]).map((r) => r.club);
  for (const ch of sum.champions.filter((x) => w.leagues.find((l) => l.name === x.league)?.tier === 1)) headline(w, `ŞAMPİYON ${upper(ch.club)}!`, `${ch.league} ${label} sezonunun şampiyonu belli oldu.`, 'good', rng);
  // 2) Hareketleri uygula: hedef basamaktaki gruplara boşluk kadar dağıt
  const leaving = new Set(moves.map((m) => m.club));
  const pyramids = [...new Set(w.leagues.map((l) => l.pyramid).filter((x): x is string => !!x))];
  for (const pyr of pyramids) for (const tier of [1, 2, 3, 4, 5]) {
    const groups = tierLeagues(pyr, tier);
    if (!groups.length) continue;
    const incoming = rng.shuffle(moves.filter((m) => m.to === `${pyr}:${tier}`));
    for (const g of groups) {
      const stay = Object.values(w.clubs).filter((c) => c.league === g.id && !leaving.has(c.id)).length;
      let need = g.size - stay;
      while (need-- > 0 && incoming.length) {
        const m = incoming.shift()!;
        const c = w.clubs[m.club];
        const fromName = w.leagues.find((x) => x.id === m.from)!.name;
        c.rep = clamp(c.rep + (m.down ? -3 : 3), 5, 97);
        if (m.down) sum.relegated.push({ club: c.name, from: fromName, to: g.name });
        else sum.promoted.push({ club: c.name, from: fromName, to: g.name, how: m.how });
        c.league = g.id;
      }
    }
  }
  const userClubId = up.club;
  if (userClubId) {
    const pr = sum.promoted.find((x) => x.club === w.clubs[userClubId].name);
    if (pr) { const t = `${pr.from} → ${pr.to} Terfi ${label}`; up.trophies.push(t); sum.user.trophies.push(t); }
  }
  // 3) Kullanıcı sezon kaydı
  if (!w.user.retired) w.user.history.push({ season: label, club: sum.user.club, league: sum.user.league, apps: up.s.apps, goals: up.s.goals, assists: up.s.assists, avg: Math.round(sum.user.avg * 100) / 100, ovr: ovr(up), trophies: sum.user.trophies });
  chronicleSeasonEnd(w, label, sum.user.trophies, aw.list);
  // 4) Yaşlanma + gelişim (kullanıcı dahil HERKES 1 yaş büyür) ve kariyer istatistikleri
  for (const id of Object.keys(w.players).map(Number)) {
    const p = w.players[id];
    for (const k of Object.keys(p.c) as (keyof typeof p.c)[]) p.c[k] += p.s[k];
    ageAndDevelop(p, rng, w.season);
    p.s = emptyStats();
    p.yc = 0;
    if (p.susp && p.susp > 1) p.susp = 1; // ağır cezaların bir maçı yeni sezona taşınır
  }
  sum.user.ovrAfter = ovr(up);
  // 5) Emeklilik
  for (const id of Object.keys(w.players).map(Number)) {
    const p = w.players[id];
    if (p.user) continue;
    if (rng.chance(retireChance(p))) {
      const rec = archivePlayer(w, p);
      if (p.real || ovr(p) >= 75) sum.retired.push(`${rec.name} (${rec.age}) — ${rec.c.apps} maç, ${rec.c.goals} gol`);
    }
  }
  ensureMarket(w);
  const marketLines = evaluateGoals(w, rng, finalTables);
  seasonEndBoard(w, rng, finalTables);
  w.user.skipped = 0;
  // 6) Sözleşmeler
  w.season++;
  for (const id in w.players) {
    const p = w.players[id];
    if (p.user || !p.club || p.contract >= w.season) continue;
    if (rng.chance(0.72)) p.contract = w.season + rng.int(1, 3);
    else moveClub(w, p, null);
  }
  // 7) Kiralık dönüşü (satın alma opsiyonu varsa önce o değerlendirilir)
  const bo = resolveBuyOption(w);
  if (bo) marketLines.push(bo);
  if (w.user.loanFrom) {
    const back = w.user.loanFrom;
    w.user.loanFrom = null;
    moveClub(w, up, back);
    addNews(w, `Kiralık dönemin bitti, ${w.clubs[back].name} takımına geri döndün.`);
  }
  // 8) YZ transferleri + altyapı
  sum.transfers = aiTransfers(w, rng).slice(0, 25);
  sum.youth = squadMaintenance(w, rng).youth;
  financialDrift(w);
  marketLines.push(...facilityInvestments(w, rng));
  for (const id of [...w.freeAgents]) {
    const p = w.players[id];
    if (p && p.age >= 33) archivePlayer(w, p);
  }
  if (w.freeAgents.length > 800) for (const id of w.freeAgents.splice(0, w.freeAgents.length - 800)) { const p = w.players[id]; if (p) { p.club = null; archivePlayer(w, p); } }
  // 9) Bütçe yenile + yeni fikstür
  for (const c of Object.values(w.clubs)) c.budget = Math.max(c.budget, Math.round(Math.exp(c.rep / 9.5) * 2000));
  for (const l of w.leagues) {
    const ids = Object.values(w.clubs).filter((c) => c.league === l.id).map((c) => c.id);
    w.ls[l.id] = newLeagueState(l.id, ids, rng);
  }
  w.maxWeek = Math.max(...Object.values(w.ls).map((s) => s.rounds));
  w.week = 1;
  // 9b) Yeni sezonun kupaları ve milli takım takvimi
  if (w.national?.tournament && (w.national.tournament.stage === 'done' || w.national.tournament.year <= w.season)) w.national.tournament = null;
  marketLines.push(...updateCoefficients(w));
  setupCups(w, rng, finalTables, domesticWinners);
  setupNational(w, rng);
  setGoals(w);
  // 10) Kullanıcı: sponsorluk süreleri, teklifler
  w.user.sponsors = w.user.sponsors.filter((s) => s.until >= w.season);
  w.user.offers = [];
  if (up.club && up.contract < w.season && applyPreAgreement(w)) marketLines.push(`Bonservissiz transfer: ${w.clubs[up.club!].name}`);
  else if (up.club && up.contract < w.season) {
    const r = renewOffer(w);
    if (r) w.user.offers.push(r);
    else { moveClub(w, up, null); addNews(w, 'Kulübün sözleşmeni yenilemedi. Serbest oyuncusun!'); }
  }
  if (!w.user.retired) w.user.offers.push(...generateUserOffers(w, rng, 4));
  if (w.user.offers.length) addNews(w, `Yaz transfer dönemi açıldı: ${w.user.offers.length} teklif masanda.`);
  w.rng = rng.s;
  assignSignatures(w);
  seasonResetLocker(w);
  const life = ensureLife(w);
  life.load = Math.max(0, life.load - 30);
  preseason(w, rng);
  w.rng = rng.s;
  sum.market = marketLines;
  const pl = postSeasonEnd(w);
  if (pl) sum.market.unshift(pl);
  const myClub = up.club ? w.clubs[up.club] : null;
  if (myClub?.goal) sum.market.push(`Yeni sezon hedefi (${myClub.name}): ${myClub.goal.text}`);
  return sum;
}
