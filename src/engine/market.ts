import type { Club, ClubFacilities, GoalKind, League, MarketState, Offer, Player, World } from '../core/types';
import { Rng } from '../core/rng';
import { clamp, money, slug } from '../core/util';
import { clubTargetOvr, marketValue, ovr, weeklyWage } from './ratings';
import { makePlayer, nationalityFor, randomAge, SQUAD_TEMPLATE } from './playerGen';
import { applyResult, newLeagueState, standings } from './fixtures';
import { quickSim } from './quickSim';
import { newStaff, sackCoach, headline } from './drama';
import { SECOND_TIERS, colorsFor, shortFor } from '../data/clubsEurope2';
import { userPlayer } from './worldGen';
import { addNews } from './career';
import { moveClub } from './transfers';
import { chronicleTransfer } from './chronicle';

/**
 * AŞAMA 6 — TRANSFER PAZARI VE KULÜP DÜNYASI
 * Dinamik piyasa değeri, maaş skalası, Bosman ön anlaşması, pazarlık (maaş/süre/prim/serbest kalma bedeli,
 * kiralık + satın alma opsiyonu, sonraki satıştan pay, takas), kulüp tesisleri, dinamik UEFA katsayısı,
 * kulüp hedefleri ve Avrupa'da ikinci lig / küme düşme.
 */

// ------------------------------------------------------------------ Avrupa ikinci ligleri
type WorldCore = Pick<World, 'clubs' | 'leagues' | 'players' | 'nextId' | 'season'>;

/** Avrupa liglerine ikinci basamak ekler (dünya kurulurken ya da eski kayıtta). Döndürür: eklenen lig kimlikleri. */
export function addSecondTiers(w: WorldCore, rng: Rng): string[] {
  const added: string[] = [];
  for (const st of SECOND_TIERS) {
    if (w.leagues.some((l) => l.id === st.id)) continue;
    const parent = w.leagues.find((l) => l.id === st.parent);
    if (!parent) continue;
    parent.pyramid = st.country;
    parent.relegate = st.swap;
    const existing = new Set(Object.values(w.clubs).map((c) => c.name));
    const names = st.clubs.filter((n) => !existing.has(n)).slice(0, st.size);
    const league: League = { id: st.id, name: st.name, country: st.country, flag: st.flag, pyramid: st.country, tier: 2, size: names.length, promote: st.swap, playoff: null, relegate: 0 };
    w.leagues.push(league);
    names.forEach((name, i) => {
      let id = slug(name);
      if (w.clubs[id]) id = `${id}-${st.id}`;
      const rep = clamp(Math.round(st.baseRep + 8 - (i / names.length) * 14 + rng.normal(0, 2)), 25, 75);
      const club: Club = {
        id, name, short: shortFor(name), league: st.id, country: st.country, rep, col: colorsFor(i + st.id.length),
        stadium: `${name} Stadyumu`, cap: Math.round(clamp(Math.pow(rep, 2.4) * 1.6 + rng.int(0, 1500), 3000, 40000) / 100) * 100,
        budget: Math.round(Math.exp(rep / 9.5) * 2000 / 1000) * 1000, squad: [], staff: newStaff({ country: st.country }, w.season, rng), unpaid: 0, crisis: false,
      };
      w.clubs[id] = club;
      const target = clubTargetOvr(rep);
      const seen: Record<string, number> = {};
      for (const pos of SQUAD_TEMPLATE) {
        seen[pos] = (seen[pos] ?? 0) + 1;
        const depth = seen[pos] > (pos === 'GK' ? 1 : 2);
        const o = clamp(Math.round(target + (depth ? -rng.range(3, 9) : rng.normal(0, 3))), 30, 85);
        const p = makePlayer({ id: w.nextId++, pos, ovr: o, age: randomAge(rng), nat: nationalityFor(st.country, rng), season: w.season, club: id }, rng);
        w.players[p.id] = p;
        club.squad.push(p.id);
      }
    });
    added.push(st.id);
  }
  return added;
}

/** Eski kayıt: sezon ortasında eklenen liglerin geçmiş haftaları hızlıca simüle edilir. */
export function migrateSecondTiers(w: World): void {
  const rng = new Rng(w.seed ^ 0x6a09);
  const added = addSecondTiers(w, rng);
  for (const id of added) {
    const ids = Object.values(w.clubs).filter((c) => c.league === id).map((c) => c.id);
    const ls = newLeagueState(id, ids, rng);
    w.ls[id] = ls;
    for (const f of ls.fixtures) if (f.w < w.week) { const r = quickSim(w, w.clubs[f.h], w.clubs[f.a], rng, { record: false }); applyResult(ls, f, r.hg, r.ag); }
  }
  w.maxWeek = Math.max(w.maxWeek, ...Object.values(w.ls).map((s) => s.rounds));
}

// ------------------------------------------------------------------ durum
const BASE_COEF = [22, 19, 18, 17, 15, 13, 12, 11, 10, 9.5];

export function ensureMarket(w: World): MarketState {
  if (!w.market) {
    const p = userPlayer(w);
    const coef: Record<string, number[]> = {};
    for (const l of w.leagues) if (l.tier === 1 && l.coefRank) coef[l.country] = Array(5).fill(BASE_COEF[l.coefRank - 1] ?? 9);
    w.market = {
      valueHist: [], preAgreed: null, bonus: { goal: 0, app: 0 }, release: 0, sellOn: null, buyOption: null,
      paid: { apps: p.c.apps + p.s.apps, goals: p.c.goals + p.s.goals }, coef, goalsLog: [], bosmanNoticed: 0,
    };
  }
  ensureClubWorld(w);
  return w.market;
}

/** Tesisler ve hedefler eksikse kurulur (deterministik). */
export function ensureClubWorld(w: World): void {
  let needGoals = false;
  for (const c of Object.values(w.clubs)) {
    if (!c.fac) c.fac = initialFacilities(c);
    if (!c.goal) needGoals = true;
  }
  if (needGoals) setGoals(w);
}

function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
export function initialFacilities(c: Club): ClubFacilities {
  const lv = (k: string) => clamp(Math.round(c.rep / 21 + (hash(c.id + k) - 0.5) * 1.6), 1, 5);
  return { train: lv('t'), med: lv('m'), youth: lv('y') };
}

// ------------------------------------------------------------------ piyasa değeri ve maaş
export function leagueFactor(w: World, leagueId: string): number {
  const l = w.leagues.find((x) => x.id === leagueId);
  if (!l) return 0.5;
  if (l.tier === 1) return l.coefRank ? 1.4 - (l.coefRank - 1) * 0.07 : 0.7;
  if (l.pyramid === 'TR') return ([0, 0, 0.45, 0.28, 0.18, 0.1][l.tier] ?? 0.1);
  return 0.55;
}

/** Performans, yaş, kalan sözleşme, lig prestiji ve şöhrete göre güncel piyasa değeri. */
export function dynamicValue(w: World, p: Player): number {
  const o = ovr(p);
  let v = marketValue(o, p.age, p.pot);
  const apps = p.s.apps;
  if (apps >= 3) {
    const avg = p.s.rSum / apps;
    v *= clamp(1 + (avg - 6.6) * 0.3 + ((p.s.goals + p.s.assists * 0.7) / apps) * 0.35, 0.65, 1.8);
  }
  const left = p.contract - w.season;
  const late = w.week > w.maxWeek / 2;
  v *= left >= 3 ? 1.05 : left === 2 ? 0.95 : left === 1 ? 0.82 : late ? 0.35 : 0.55;
  if (p.club) v *= Math.sqrt(clamp(leagueFactor(w, w.clubs[p.club].league), 0.36, 1.44));
  if (p.user) v *= 1 + (w.user.fame ?? 0) / 200;
  if (p.inj?.severe) v *= 0.85;
  return Math.round(Math.max(5000, v) / 1000) * 1000;
}

export function updateValues(w: World): void {
  const M = ensureMarket(w);
  const p = userPlayer(w);
  p.value = dynamicValue(w, p);
  const last = M.valueHist[M.valueHist.length - 1];
  if (!last || last.season !== w.season || w.week - last.week >= 2) {
    M.valueHist.push({ season: w.season, week: w.week, v: p.value });
    if (M.valueHist.length > 120) M.valueHist.splice(0, M.valueHist.length - 120);
  }
  if (w.week % 4 === 0) for (const id in w.players) { const q = w.players[id]; if (!q.user) q.value = dynamicValue(w, q); }
}

/** Kulübün ödeyebileceği maaş: oyuncu seviyesi × kulüp itibarı × lig prestiji. */
export function wageFor(w: World, p: Player, club: Club): number {
  const base = weeklyWage(ovr(p), p.age, p.pot);
  const scale = clamp(0.35 + club.rep / 90, 0.4, 1.45) * Math.pow(clamp(leagueFactor(w, club.league), 0.1, 1.4), 0.3);
  return Math.max(250, Math.round((base * scale) / 10) * 10);
}

export const contractLeft = (w: World, p: Player) => p.contract - w.season;
/** Sözleşmesinin son 6 ayında (son sezonun ikinci yarısı) oyuncu başka kulüple ön anlaşma yapabilir. */
export const bosmanWindow = (w: World) => { const p = userPlayer(w); return !!p.club && contractLeft(w, p) <= 0 && w.week >= Math.floor(w.maxWeek / 2) && !w.user.loanFrom; };

// ------------------------------------------------------------------ teklif zenginleştirme
export function enrichOffer(w: World, o: Offer, rng: Rng): Offer {
  const p = userPlayer(w);
  const club = w.clubs[o.club];
  const att = ['ST', 'W', 'AM'].includes(p.pos);
  o.rounds = 0;
  o.patience = rng.int(1, 3);
  o.status = 'open';
  if (o.type === 'loan') {
    if (rng.chance(0.5)) o.buyOption = Math.round((p.value * rng.range(1, 1.4)) / 1000) * 1000;
    return o;
  }
  o.wage = Math.round(Math.max(o.wage, wageFor(w, p, club) * rng.range(0.9, 1.15)) / 10) * 10;
  o.signOn = Math.round((o.wage * (o.bosman ? rng.range(12, 22) : rng.range(3, 9))) / 100) * 100;
  o.goalBonus = att ? Math.round((o.wage * rng.range(0.05, 0.15)) / 10) * 10 : 0;
  o.appBonus = Math.round((o.wage * rng.range(0.02, 0.06)) / 10) * 10;
  o.release = club.rep >= 70 ? 0 : Math.round((p.value * rng.range(2, 4)) / 1000) * 1000;
  if (o.type === 'transfer' && o.fee > 0 && p.age <= 24) o.sellOn = rng.pick([10, 15, 20]);
  return o;
}

/** Sözleşmenin son 6 ayında bonservissiz ön anlaşma teklifleri. */
export function bosmanOffers(w: World, rng: Rng): Offer[] {
  const p = userPlayer(w);
  const o = ovr(p);
  const cands = Object.values(w.clubs).filter((c) => c.id !== p.club && Math.abs(clubTargetOvr(c.rep) - o) <= 6 + w.user.fame / 20);
  const n = clamp(Math.round(rng.range(0.5, 2.5) + w.user.fame / 40), 0, 3);
  const out: Offer[] = [];
  for (let i = 0; i < n && cands.length; i++) {
    const c = cands.splice(rng.int(0, cands.length - 1), 1)[0];
    out.push(enrichOffer(w, { id: w.nextId++, club: c.id, type: 'transfer', bosman: true, wage: Math.round(wageFor(w, p, c) * 1.1), years: rng.int(2, 4), fee: 0, expires: w.week + 4 }, rng));
  }
  return out;
}

// ------------------------------------------------------------------ pazarlık
export interface Ask { wage: number; years: number; goalBonus?: number; release?: 'yok' | 'dusuk' | 'yuksek' }

/** Kulübün sana olan ilgisi (0-1): seviyen, şöhretin ve kulüp hedefi. */
export function interest(w: World, club: Club): number {
  const p = userPlayer(w);
  return clamp(0.5 + (ovr(p) - clubTargetOvr(club.rep)) / 20 + w.user.fame / 250, 0.15, 1);
}

/** Talep et → kabul / karşı teklif / masadan kalkma. */
export function negotiate(w: World, id: number, ask: Ask): { result: 'kabul' | 'karsi' | 'red'; text: string } {
  const off = w.user.offers.find((o) => o.id === id);
  if (!off) return { result: 'red', text: 'Teklif bulunamadı.' };
  const club = w.clubs[off.club];
  const p = userPlayer(w);
  const intr = interest(w, club);
  off.rounds = (off.rounds ?? 0) + 1;
  // talebin maliyeti teklif edilen pakete göre oran
  const releaseCost = ask.release === 'dusuk' ? 0.12 : ask.release === 'yok' ? 0.06 : 0;
  const bonusCost = ((ask.goalBonus ?? off.goalBonus ?? 0) - (off.goalBonus ?? 0)) / Math.max(1, off.wage) * 0.6;
  const yearsPenalty = p.age <= 24 && ask.years < off.years ? 0.04 * (off.years - ask.years) : p.age >= 31 && ask.years > off.years ? 0.06 * (ask.years - off.years) : 0;
  const ratio = ask.wage / off.wage + releaseCost + bonusCost + yearsPenalty;
  const limit = 1 + 0.08 + intr * 0.3 - (off.rounds - 1) * 0.04;
  const apply = () => {
    off.wage = Math.round(ask.wage / 10) * 10;
    off.years = clamp(ask.years, 1, 5);
    if (ask.goalBonus !== undefined) off.goalBonus = ask.goalBonus;
    if (ask.release === 'yok') off.release = 0;
    else if (ask.release === 'dusuk') off.release = Math.round((p.value * 1.5) / 1000) * 1000;
  };
  if (ratio <= limit) {
    apply();
    off.note = `Anlaştınız: ${money(off.wage)}/hf, ${off.years} yıl. İmza bekleniyor.`;
    return { result: 'kabul', text: `${club.name} şartlarını kabul etti!` };
  }
  if ((off.patience ?? 0) <= 0 || ratio > limit + 0.6) {
    w.user.offers = w.user.offers.filter((o) => o.id !== id);
    addNews(w, `${club.name} pazarlık masasından kalktı.`);
    return { result: 'red', text: `${club.name} talepleri fazla buldu ve teklifini geri çekti.` };
  }
  off.patience = (off.patience ?? 1) - 1;
  const mid = off.wage + (ask.wage - off.wage) * clamp((limit - 1) / Math.max(0.01, ratio - 1), 0.2, 0.8);
  off.wage = Math.round(mid / 10) * 10;
  if (ask.years !== off.years) off.years = Math.round((ask.years + off.years) / 2);
  off.note = `Karşı teklif: ${money(off.wage)}/hf, ${off.years} yıl. Sabır: ${off.patience}`;
  return { result: 'karsi', text: `${club.name} karşı teklif yaptı: ${money(off.wage)}/hafta.` };
}

// ------------------------------------------------------------------ mevcut kulübün kararı
function squadRank(w: World, p: Player): number {
  if (!p.club) return 99;
  const o = ovr(p);
  return w.clubs[p.club].squad.filter((id) => ovr(w.players[id]) > o).length + 1;
}
export function clubThreshold(w: World): number {
  const p = userPlayer(w);
  if (!p.club) return 0;
  const left = contractLeft(w, p);
  const listed = w.locker?.listed;
  if (left <= 0) return p.value * 0.5;
  if (listed) return p.value * 0.7;
  const key = squadRank(w, p) <= 5;
  return p.value * (key ? 1.25 : 1) * (w.user.managerRel > 70 ? 1.1 : 1);
}
export function swapValue(w: World, off: Offer): number {
  return off.swap && w.players[off.swap] ? w.players[off.swap].value * 0.9 : 0;
}
/** Satan kulüp teklifi kabul ediyor mu? Serbest kalma bedeli ödenirse reddedemez. */
export function clubAccepts(w: World, off: Offer): boolean {
  const p = userPlayer(w);
  if (off.type !== 'transfer' || off.bosman || off.forced || !p.club) return true;
  const M = ensureMarket(w);
  if (M.release > 0 && off.fee >= M.release) return true;
  return off.fee + swapValue(w, off) >= clubThreshold(w);
}

/** Kulübün reddettiği transfer için bastırmak: ilişkiler zarar görür, kulüp bazen yumuşar. */
export function forceMove(w: World, id: number): { ok: boolean; text: string } {
  const off = w.user.offers.find((o) => o.id === id);
  if (!off) return { ok: false, text: 'Teklif bulunamadı.' };
  if (off.note?.includes('bastırdın')) return { ok: false, text: 'Zaten bastırdın; kulüp kararını verdi.' };
  w.user.managerRel = clamp(w.user.managerRel - 18, 0, 100);
  w.user.fans = clamp(w.user.fans - 8, 0, 100);
  w.user.teamRel = clamp(w.user.teamRel - 6, 0, 100);
  const relent = w.user.managerRel < 40 || off.fee + swapValue(w, off) >= clubThreshold(w) * 0.85;
  if (relent) {
    off.status = 'open';
    off.fee = Math.max(off.fee, Math.round(clubThreshold(w) * 0.85 / 1000) * 1000);
    off.note = 'Kulüp bastırdın diye ikna oldu: transfere izin var.';
    off.forced = true;
    return { ok: true, text: 'Yönetim, mutsuz bir oyuncu tutmak istemedi. Transfere onay verdi!' };
  }
  off.note = 'Transfer için bastırdın ama kulüp geri adım atmadı.';
  return { ok: false, text: 'Kulüp geri adım atmadı. Hoca ve taraftarla ilişkin zedelendi.' };
}

/** Alıcı kulüp takasa bir oyuncu ekler (bonservis bir miktar düşer, toplam paket büyür). */
export function proposeSwap(w: World, id: number): { ok: boolean; text: string } {
  const off = w.user.offers.find((o) => o.id === id);
  if (!off) return { ok: false, text: 'Teklif bulunamadı.' };
  if (off.swap) return { ok: false, text: 'Takas zaten teklif edildi.' };
  const buyer = w.clubs[off.club];
  const need = clubThreshold(w) - off.fee;
  const cands = buyer.squad.map((x) => w.players[x]).filter((q) => q && !q.user && q.pos !== 'GK' && q.value >= need * 0.3 && q.value <= need * 2.5).sort((a, b) => Math.abs(a.value - need) - Math.abs(b.value - need));
  if (!cands.length) { off.note = 'Alıcı kulüpte takasa uygun oyuncu yok.'; return { ok: false, text: off.note }; }
  const s = cands[0];
  off.swap = s.id;
  off.fee = Math.max(0, Math.round((off.fee * 0.85) / 1000) * 1000);
  const ok = clubAccepts(w, off);
  off.status = ok ? 'open' : 'clubRejected';
  off.note = ok ? `Takas paketi kabul edildi: ${s.fn} ${s.ln} (${money(s.value)}) + ${money(off.fee)}.` : `Takas önerisi (${s.fn} ${s.ln}) de yetmedi.`;
  return { ok, text: off.note };
}

/** Transfer gerçekleşirken: takas oyuncusu, sonraki satıştan pay, primler, imza parası, serbest kalma bedeli. */
export function onUserTransfer(w: World, off: Offer, fromClub: string | null): void {
  const M = ensureMarket(w);
  if (off.swap && fromClub && w.players[off.swap]) {
    const s = w.players[off.swap];
    moveClub(w, s, fromClub);
    s.contract = w.season + 2;
    addNews(w, `Takas: ${s.fn} ${s.ln} ${w.clubs[fromClub].name} takımına gitti.`);
  }
  if (M.sellOn && off.fee > 0 && w.clubs[M.sellOn.club] && M.sellOn.club !== off.club) {
    const share = Math.round((off.fee * M.sellOn.pct) / 100);
    w.clubs[M.sellOn.club].budget += share;
    if (fromClub) w.clubs[fromClub].budget -= share;
    addNews(w, `${w.clubs[M.sellOn.club].name}, sonraki satıştan pay maddesiyle ${money(share)} kazandı.`);
  }
  M.sellOn = off.sellOn && fromClub && off.fee > 0 ? { club: fromClub, pct: off.sellOn } : null;
  chronicleTransfer(w, fromClub, off.club, off.fee);
  M.bonus = { goal: off.goalBonus ?? 0, app: off.appBonus ?? 0 };
  M.release = off.release ?? 0;
  if (off.signOn) { w.user.money += off.signOn; addNews(w, `İmza parası: ${money(off.signOn)} hesabına yattı.`); }
  M.preAgreed = null;
  if (w.locker) w.locker.listed = false;
}

/** Bosman ön anlaşması: transfer sezon sonunda bedelsiz gerçekleşir. */
export function acceptBosman(w: World, off: Offer): string {
  const M = ensureMarket(w);
  M.preAgreed = { club: off.club, wage: off.wage, years: off.years, signOn: off.signOn ?? 0, goalBonus: off.goalBonus ?? 0, appBonus: off.appBonus ?? 0, release: off.release ?? 0 };
  w.user.offers = w.user.offers.filter((o) => !o.bosman && o.type !== 'renew');
  w.user.managerRel = clamp(w.user.managerRel - 8, 0, 100);
  w.user.fans = clamp(w.user.fans - 6, 0, 100);
  const c = w.clubs[off.club];
  addNews(w, `${c.name} ile bonservissiz ön anlaşma imzaladın! Sezon sonunda ${off.years} yıllığına oraya gidiyorsun.`);
  const rng = new Rng(w.rng ^ 0xb05);
  headline(w, `${userPlayer(w).ln.toLocaleUpperCase('tr-TR')} BEDAVAYA GİDİYOR`, `${c.name} ile ön anlaşma tamam; taraftar tepkili.`, 'neutral', rng, true);
  return `Ön anlaşma tamam: sezon sonunda ${c.name}.`;
}

/** Sezon sonu: ön anlaşma uygulanır (sözleşme bittiyse). */
export function applyPreAgreement(w: World): boolean {
  const M = ensureMarket(w);
  const pa = M.preAgreed;
  const p = userPlayer(w);
  if (!pa || !w.clubs[pa.club]) return false;
  const from = p.club;
  moveClub(w, p, pa.club);
  p.contract = w.season + pa.years;
  p.wage = pa.wage;
  w.user.money += pa.signOn;
  M.bonus = { goal: pa.goalBonus, app: pa.appBonus };
  M.release = pa.release;
  M.sellOn = null;
  M.preAgreed = null;
  w.user.managerRel = 50; w.user.teamRel = 45;
  chronicleTransfer(w, from, pa.club, 0);
  addNews(w, `Bonservissiz transfer tamamlandı: ${from ? w.clubs[from].name + ' → ' : ''}${w.clubs[pa.club].name}. İmza parası ${money(pa.signOn)}.`);
  return true;
}

/** Kiralık dönüşünde satın alma opsiyonu: iyi performansta kulüp opsiyonu kullanır. */
export function resolveBuyOption(w: World): string | null {
  const M = ensureMarket(w);
  const bo = M.buyOption;
  M.buyOption = null;
  const p = userPlayer(w);
  if (!bo || !w.user.loanFrom || p.club !== bo.club) return null;
  const avg = p.s.apps ? p.s.rSum / p.s.apps : 0;
  // p.s endSeason'da sıfırlandığı için son sezon kaydına bak
  const last = w.user.history[w.user.history.length - 1];
  const apps = last?.apps ?? p.s.apps;
  const a = last?.avg ?? avg;
  if (apps < 8 || a < 6.7) return null;
  const parent = w.user.loanFrom;
  w.clubs[bo.club].budget -= bo.fee;
  w.clubs[parent].budget += bo.fee;
  w.user.loanFrom = null;
  p.contract = w.season + 3;
  const t = `${w.clubs[bo.club].name} satın alma opsiyonunu kullandı (${money(bo.fee)}). Artık kalıcı olarak buradasın!`;
  addNews(w, t);
  return t;
}

/** Haftalık maç/gol primleri. */
export function payBonuses(w: World): void {
  const M = ensureMarket(w);
  const p = userPlayer(w);
  const apps = p.c.apps + p.s.apps, goals = p.c.goals + p.s.goals;
  const da = Math.max(0, apps - M.paid.apps), dg = Math.max(0, goals - M.paid.goals);
  const sum = da * M.bonus.app + dg * M.bonus.goal;
  if (sum > 0) { w.user.money += sum; if (sum >= 1000) addNews(w, `Primler: ${da} maç, ${dg} gol → ${money(sum)}.`); }
  M.paid = { apps, goals };
}

/** Haftalık pazar akışı: değerler, Bosman penceresi, primler. */
export function marketWeek(w: World, rng: Rng): void {
  const M = ensureMarket(w);
  updateValues(w);
  payBonuses(w);
  if (bosmanWindow(w) && !M.preAgreed) {
    const abs = w.season * 100 + w.week;
    if (M.bosmanNoticed === 0 || abs - M.bosmanNoticed >= 4) {
      const first = M.bosmanNoticed === 0 || Math.floor(M.bosmanNoticed / 100) !== w.season;
      M.bosmanNoticed = abs;
      const offs = bosmanOffers(w, rng);
      if (first) {
        addNews(w, 'Sözleşmenin son 6 ayındasın: başka kulüplerle bonservissiz ön anlaşma yapabilirsin.');
        const p = userPlayer(w);
        const club = w.clubs[p.club!];
        if (ovr(p) >= clubTargetOvr(club.rep) - 8 || w.user.managerRel >= 55) {
          w.user.offers.push({ id: w.nextId++, club: club.id, type: 'renew', wage: Math.round(Math.max(p.wage * 1.2, wageFor(w, p, club)) / 10) * 10, years: 3, fee: 0, expires: w.week + 6, note: 'Kulübün erken yenileme teklifi', rounds: 0, patience: 2, status: 'open', appBonus: Math.round(p.wage * 0.04 / 10) * 10 });
        }
      }
      if (offs.length) { w.user.offers.push(...offs); addNews(w, `${offs.length} kulüp bonservissiz ön anlaşma teklif etti.`); }
    }
  }
}

// ------------------------------------------------------------------ tesisler
export const FAC_TR: Record<keyof ClubFacilities, { label: string; icon: string; effect: string }> = {
  train: { label: 'Antrenman Tesisi', icon: '🏋️', effect: 'antrenman gelişimi' },
  med: { label: 'Sağlık Merkezi', icon: '🩺', effect: 'sakatlık riski ve iyileşme hızı' },
  youth: { label: 'Altyapı Akademisi', icon: '🌱', effect: 'genç oyuncu potansiyeli' },
};
const fac = (w: World): ClubFacilities => { const p = userPlayer(w); const c = p.club ? w.clubs[p.club] : null; return c?.fac ?? { train: 3, med: 3, youth: 3 }; };
export const trainFacMul = (w: World) => 0.82 + 0.06 * fac(w).train;
export const medInjuryMul = (w: World) => 1.12 - 0.04 * fac(w).med;
/** Sağlık merkezi 4-5: iyileşme haftası bazen erken düşer (deterministik). */
export function medRecovery(w: World, p: Player): void {
  if (!p.inj || !p.club) return;
  const med = w.clubs[p.club]?.fac?.med ?? 3;
  if (med >= 4 && p.inj.weeks > 1 && (w.week + p.id) % (med === 5 ? 2 : 3) === 0) p.inj.weeks--;
}
export const facCost = (c: Club, lv: number) => Math.round((Math.exp(c.rep / 9.5) * 2000 * 0.2 * lv) / 1000) * 1000;

/** Sezon sonu: kulüpler gelirle tesis yatırımı yapar; krizdeki kulüplerin tesisleri yıpranır. */
export function facilityInvestments(w: World, rng: Rng): string[] {
  const out: string[] = [];
  const me = userPlayer(w).club;
  for (const c of Object.values(w.clubs)) {
    if (!c.fac) c.fac = initialFacilities(c);
    if (c.crisis && rng.chance(0.25)) {
      const k = rng.pick(['train', 'med', 'youth'] as const);
      if (c.fac[k] > 1) { c.fac[k]--; if (c.id === me) out.push(`${c.name}: mali kriz nedeniyle ${FAC_TR[k].label} geriledi (seviye ${c.fac[k]}).`); }
      continue;
    }
    const k = (['train', 'med', 'youth'] as const).reduce((a, b) => (c.fac![a] <= c.fac![b] ? a : b));
    const lv = c.fac[k];
    if (lv >= 5) continue;
    const cost = facCost(c, lv + 1);
    if (c.budget > cost * 1.8 && rng.chance(0.55)) {
      c.budget -= cost;
      c.fac[k] = lv + 1;
      if (c.id === me) out.push(`${c.name}, ${FAC_TR[k].label} yatırımı yaptı (seviye ${lv + 1}, ${money(cost)}).`);
    }
  }
  return out;
}

// ------------------------------------------------------------------ UEFA katsayısı
const SPOTS = (rank: number): [number, number, number] => (rank <= 4 ? [4, 2, 1] : rank === 5 ? [3, 2, 1] : rank <= 7 ? [2, 2, 1] : [1, 2, 1]);
export const coefTotal = (arr: number[]) => Math.round(arr.reduce((s, x) => s + x, 0) * 10) / 10;

/** Biten sezonun Avrupa sonuçlarından ülke puanları; sıralama ve kontenjan güncellenir. */
export function updateCoefficients(w: World): string[] {
  const M = ensureMarket(w);
  const pts: Record<string, number> = {};
  const cnt: Record<string, Set<string>> = {};
  const country = (id: string) => w.clubs[id]?.country;
  for (const cup of (w.cups ?? []).filter((c) => c.kind !== 'domestic')) {
    const mul = cup.kind === 'ucl' ? 1.2 : cup.kind === 'uel' ? 1 : 0.8;
    for (const r of cup.rounds) for (const t of r.ties) {
      if (!t.played) continue;
      for (const [id, gf, ga] of [[t.h, t.hg, t.ag], [t.a, t.ag, t.hg]] as [string, number, number][]) {
        const k = country(id);
        if (!k || !M.coef[k]) continue;
        (cnt[k] ??= new Set()).add(id);
        const won = t.winner ? t.winner === id : gf > ga;
        const draw = !t.winner && gf === ga;
        pts[k] = (pts[k] ?? 0) + mul * ((won ? 2 : draw ? 1 : 0) + (r.phase === 'ko' ? 1 : 0));
      }
    }
  }
  const before = rankCountries(w);
  for (const k of Object.keys(M.coef)) {
    const v = cnt[k]?.size ? Math.round((pts[k] / cnt[k].size) * 10) / 10 : 4;
    M.coef[k].push(v);
    if (M.coef[k].length > 5) M.coef[k].shift();
  }
  const after = rankCountries(w);
  const out: string[] = [];
  after.forEach((k, i) => {
    const l = w.leagues.find((x) => x.tier === 1 && x.country === k);
    if (!l) return;
    l.coefRank = i + 1;
    const [a, b, c] = SPOTS(i + 1);
    l.europeSpots = a + b + c;
    const prev = before.indexOf(k) + 1;
    if (prev && prev !== i + 1 && (k === 'TR' || Math.abs(prev - (i + 1)) >= 2)) out.push(`UEFA ülke sıralaması: ${l.flag} ${prev}. → ${i + 1}. sıra (${l.europeSpots} Avrupa kontenjanı).`);
  });
  return out;
}
export function rankCountries(w: World): string[] {
  const M = w.market!;
  return Object.keys(M.coef).sort((a, b) => coefTotal(M.coef[b]) - coefTotal(M.coef[a]));
}

// ------------------------------------------------------------------ kulüp hedefleri
export const GOAL_TR: Record<GoalKind, string> = {
  sampiyonluk: '🏆 Şampiyonluk', avrupa: '🌍 Avrupa kupalarına katıl', ilkyari: '📈 İlk yarıda bitir', kumede: '🛡️ Kümede kal', terfi: '⬆️ Terfi yarışında ol', genc: '🌱 Gençlerle kümede kal',
};
export function setGoals(w: World): void {
  for (const l of w.leagues) {
    const clubs = Object.values(w.clubs).filter((c) => c.league === l.id).sort((a, b) => b.rep - a.rep);
    const n = clubs.length;
    const hasUpper = w.leagues.some((x) => x.pyramid && x.pyramid === l.pyramid && x.tier === l.tier - 1);
    clubs.forEach((c, i) => {
      let kind: GoalKind, target: number;
      if (l.tier === 1 && i === 0) { kind = 'sampiyonluk'; target = 1; }
      else if (l.tier === 1 && i < (l.europeSpots ?? 0)) { kind = 'avrupa'; target = l.europeSpots ?? 4; }
      else if (hasUpper && i < Math.max(l.promote, l.playoff ? l.playoff[1] : 0)) { kind = 'terfi'; target = l.playoff ? l.playoff[1] : l.promote; }
      else if (i < n / 2) { kind = 'ilkyari'; target = Math.floor(n / 2); }
      else if (l.relegate > 0) { kind = c.rep < 45 && l.tier >= 2 ? 'genc' : 'kumede'; target = n - l.relegate; }
      else { kind = 'ilkyari'; target = n - 2; }
      c.goal = { kind, target, text: `${GOAL_TR[kind]} (hedef: ${target}. sıra veya üstü)` };
    });
  }
}
/** Sezon sonu hedef değerlendirmesi: başarı bütçe/itibar getirir, başarısızlık hocayı yakar. */
export function evaluateGoals(w: World, rng: Rng, finalTables: Record<string, string[]>): string[] {
  const out: string[] = [];
  const M = ensureMarket(w);
  const me = userPlayer(w).club;
  for (const c of Object.values(w.clubs)) {
    if (!c.goal) continue;
    const pos = (finalTables[c.league] ?? []).indexOf(c.id) + 1;
    if (!pos) continue;
    c.goal.met = pos <= c.goal.target;
    if (c.goal.met) { c.budget = Math.round(c.budget * 1.08); c.rep = clamp(c.rep + 0.8, 5, 97); }
    else { c.rep = clamp(c.rep - 0.5, 5, 97); if (rng.chance(c.rep > 60 ? 0.55 : 0.4)) sackCoach(w, c, rng, c.rep > 70); }
    if (c.id === me) {
      const t = `${c.name} sezon hedefi — ${GOAL_TR[c.goal.kind]}: ${pos}. sıra → ${c.goal.met ? 'BAŞARILDI ✅' : 'tutmadı ❌'}`;
      out.push(t);
      M.goalsLog.unshift(`${w.season}: ${t}`);
      addNews(w, t);
    }
  }
  return out;
}

/** Zengin kulüpler güçlenir, yoksullar geriler: bütçeye göre itibar kayması (yaşayan dünya). */
export function financialDrift(w: World): void {
  for (const c of Object.values(w.clubs)) {
    const expected = Math.exp(c.rep / 9.5) * 2000;
    const ratio = c.budget / Math.max(1, expected);
    c.rep = clamp(c.rep + clamp((ratio - 1) * 0.6, -1, 1), 5, 97);
  }
}

/** Kullanıcının kulübünün hedef durumu (canlı). */
export function goalProgress(w: World, club: Club): { pos: number; target: number; ok: boolean } | null {
  if (!club.goal) return null;
  const ls = w.ls[club.league];
  if (!ls) return null;
  const pos = standings(ls).findIndex((r) => r.club === club.id) + 1;
  return { pos, target: club.goal.target, ok: pos <= club.goal.target };
}

/** Yükselen yıldızlar: 21 yaş altı en yüksek potansiyelli oyuncular. */
export function risingStars(w: World, n = 8): Player[] {
  return Object.values(w.players).filter((p) => p.age <= 21 && p.club).sort((a, b) => b.pot + ovr(b) * 0.5 - (a.pot + ovr(a) * 0.5)).slice(0, n);
}
export function richestClubs(w: World, n = 8): Club[] {
  return Object.values(w.clubs).sort((a, b) => b.budget - a.budget).slice(0, n);
}
