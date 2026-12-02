import { A, type Club, type Player, type Pos, type World } from '../core/types';
import type { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { effective } from './ratings';
import { giveYellow, giveRed, serveSuspensions } from './referee';

export const FORMATION: Pos[] = ['GK', 'CB', 'CB', 'FB', 'FB', 'DM', 'CM', 'AM', 'W', 'W', 'ST'];

export interface Lineup { xi: Player[]; bench: Player[]; att: number; def: number; mid: number }

/** En iyi 11'i seçer. Kullanıcının teknik direktörle ilişkisi seçimi etkiler. */
export function selectLineup(world: World, club: Club): Lineup {
  const pool = club.squad.map((id) => world.players[id]).filter((p) => p && !p.inj && !(p.susp && p.susp > 0));
  const promised = (world.locker?.promises.some((pr) => pr.kind === 'sure' && pr.status === 'open') ? 7 : 0) - (world.life?.rehab && world.life.rehab.left > 2 ? 6 : 0);
  return lineupFromPool(pool, (p) => effective(p) + (p.user ? 4 + (world.user.managerRel - 50) * 0.15 + promised : 0));
}

/** Verilen oyuncu havuzundan 4-2-3-1 ilk 11 + yedekler (milli takım için de kullanılır). */
export function lineupFromPool(pool: Player[], score: (p: Player) => number = effective): Lineup {
  const used = new Set<number>();
  const xi: Player[] = [];
  for (const pos of FORMATION) {
    let best: Player | null = null;
    for (const p of pool) if (!used.has(p.id) && p.pos === pos && (!best || score(p) > score(best))) best = p;
    if (!best) {
      for (const p of pool) {
        if (used.has(p.id) || (pos === 'GK') !== (p.pos === 'GK')) continue;
        if (!best || score(p) > score(best)) best = p;
      }
    }
    if (best) { used.add(best.id); xi.push(best); }
  }
  const bench = pool.filter((p) => !used.has(p.id)).sort((a, b) => score(b) - score(a)).slice(0, 7);
  const e = (i: number) => (xi[i] ? effective(xi[i]) - (xi[i].pos !== FORMATION[i] ? 6 : 0) : 30);
  const def = (e(0) * 1.6 + e(1) + e(2) + e(3) + e(4) + e(5)) / 6.6;
  const mid = (e(5) + e(6) + e(7)) / 3;
  const att = (e(7) + e(8) + e(9) + e(10) * 1.4 + e(6) * 0.6) / 5;
  return { xi, bench, att, def, mid };
}

export function expectedGoals(home: Lineup, away: Lineup, neutral = false): [number, number] {
  const hAdv = neutral ? 0 : 0.17;
  const lh = 1.25 * Math.exp((home.att - away.def) * 0.034 + (home.mid - away.mid) * 0.015 + hAdv);
  const la = 1.04 * Math.exp((away.att - home.def) * 0.034 + (away.mid - home.mid) * 0.015);
  return [clamp(lh, 0.15, 4.5), clamp(la, 0.15, 4.5)];
}

const GOAL_W: Record<Pos, number> = { GK: 0, CB: 0.5, FB: 0.45, DM: 0.6, CM: 1.4, AM: 2.8, W: 3, ST: 5 };
const AST_W: Record<Pos, number> = { GK: 0.05, CB: 0.35, FB: 1.8, DM: 1, CM: 2.8, AM: 4, W: 3.4, ST: 1.6 };

export interface Goal { minute: number; pid: number; ast: number | null; team: 'home' | 'away' }
export interface SimResult { hg: number; ag: number; goals: Goal[]; ratings: Map<number, number> }

export function pickScorer(lu: Lineup, rng: Rng, exclude?: number): Player {
  const pool = lu.xi.filter((p) => p.id !== exclude);
  return rng.weighted(pool, (p) => GOAL_W[p.pos] * (p.a[A.shooting] / 70) ** 2 + 0.01);
}
export function pickAssister(lu: Lineup, scorer: number, rng: Rng, exclude?: number): Player | null {
  if (!rng.chance(0.74)) return null;
  const pool = lu.xi.filter((p) => p.id !== scorer && p.id !== exclude);
  return pool.length ? rng.weighted(pool, (p) => AST_W[p.pos] * (p.a[A.passing] / 70) ** 2 + 0.01) : null;
}

export interface UserOverride { pid: number; rating: number; played: boolean; fitAfter: number }
/** Canlı maçta gösterilen kartlar (verilirse rastgele kart üretilmez). */
export interface CardEvent { pid: number; kind: 'Y' | 'R' | 'YR'; minute: number }

/** Bir maçın sonucunu oyuncu istatistiklerine işler (hızlı sim ve interaktif maç ortak kullanır). */
export function recordMatch(hl: Lineup, al: Lineup, hg: number, ag: number, goals: Goal[], rng: Rng, user?: UserOverride, cards?: CardEvent[]): Map<number, number> {
  const ratings = new Map<number, number>();
  for (const g of goals) {
    ratings.set(g.pid, (ratings.get(g.pid) ?? 0) + 1);
    if (g.ast != null) ratings.set(g.ast, (ratings.get(g.ast) ?? 0) + 0.6);
  }
  const all = [...hl.xi, ...al.xi];
  const byId = new Map(all.map((p) => [p.id, p]));
  if (user && !byId.has(user.pid)) {
    const up = [...hl.bench, ...al.bench].find((p) => p.id === user.pid);
    if (up && user.played) byId.set(up.id, up);
  }
  for (const g of goals) {
    const s = byId.get(g.pid);
    if (s) s.s.goals++;
    if (g.ast != null) { const a = byId.get(g.ast); if (a) a.s.assists++; }
  }
  const fin = (lu: Lineup, gd: number) => {
    for (const p of lu.xi) {
      if (user && p.id === user.pid) continue;
      const r = clamp(6.4 + gd * 0.18 + (ratings.get(p.id) ?? 0) + rng.normal(0, 0.45), 3.5, 10);
      ratings.set(p.id, r);
      p.s.apps++;
      p.s.rSum += r;
      p.fit = clamp(p.fit - rng.int(14, 26) * (1.25 - p.a[A.stamina] / 200), 20, 100);
      p.form = clamp(p.form + (r - 6.5) * 6, 5, 99);
      if (!cards) {
        if (rng.chance(0.11)) giveYellow(p);
        else if (rng.chance(0.006)) giveRed(p, rng.int(1, 3));
      }
      if (!p.user && rng.chance(0.012)) p.inj = rollInjury(rng);
    }
  };
  fin(hl, hg - ag);
  fin(al, ag - hg);
  if (cards) {
    for (const c of cards) {
      const p = byId.get(c.pid) ?? [...hl.bench, ...al.bench].find((x) => x.id === c.pid);
      if (!p) continue;
      if (c.kind === 'Y') giveYellow(p);
      else if (c.kind === 'YR') { p.s.yel++; giveRed(p, 1); }
      else giveRed(p, rng.int(1, 3));
    }
  }
  if (user && user.played) {
    const up = byId.get(user.pid);
    if (up) {
      up.s.apps++;
      up.s.rSum += user.rating;
      up.fit = clamp(user.fitAfter, 10, 100);
      up.form = clamp(up.form + (user.rating - 6.5) * 7, 5, 99);
      ratings.set(up.id, user.rating);
    }
  }
  return ratings;
}

/** Hızlı maç simülasyonu (Poisson). */
export function quickSim(world: World, home: Club, away: Club, rng: Rng, opts: { neutral?: boolean; record?: boolean; goalMul?: number } = {}): SimResult {
  const hl = selectLineup(world, home);
  const al = selectLineup(world, away);
  if (opts.record !== false) { serveSuspensions(world, home); serveSuspensions(world, away); }
  const [lh0, la0] = expectedGoals(hl, al, opts.neutral);
  const gm = opts.goalMul ?? 1;
  const lh = lh0 * gm, la = la0 * gm;
  const hg = rng.poisson(lh);
  const ag = rng.poisson(la);
  const goals: Goal[] = [];
  const credit = (lu: Lineup, n: number, team: 'home' | 'away') => {
    for (let i = 0; i < n; i++) {
      if (!lu.xi.length) break;
      const s = pickScorer(lu, rng);
      const a = pickAssister(lu, s.id, rng);
      goals.push({ minute: rng.int(1, 90), pid: s.id, ast: a?.id ?? null, team });
    }
  };
  credit(hl, hg, 'home');
  credit(al, ag, 'away');
  goals.sort((a, b) => a.minute - b.minute);
  const ratings = opts.record === false ? new Map<number, number>() : recordMatch(hl, al, hg, ag, goals, rng);
  return { hg, ag, goals, ratings };
}

const MINOR = ['Kas zorlanması', 'Ayak bileği burkulması', 'Diz darbesi', 'Hamstring gerilmesi', 'Kasık ağrısı'];
const MAJOR = ['Ön çapraz bağ yırtığı', 'Kırık (metatarsal)', 'Menisküs yırtığı', 'Aşil tendonu problemi'];
export function rollInjury(rng: Rng): { name: string; weeks: number; severe: boolean } {
  if (rng.chance(0.08)) return { name: rng.pick(MAJOR), weeks: rng.int(10, 34), severe: true };
  return { name: rng.pick(MINOR), weeks: rng.int(1, 5), severe: false };
}
