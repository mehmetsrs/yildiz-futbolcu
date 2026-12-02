import { A, ATTRS, emptyStats, type Player, type Pos } from '../core/types';
import { Rng, hashStr } from '../core/rng';
import { clamp } from '../core/util';
import { NAMES } from '../data/names';
import { POS_WEIGHTS, ovrFor, marketValue, weeklyWage } from './ratings';

/** Hedef OVR ve pozisyondan tutarlı bir özellik dizisi üretir. */
export function buildAttrs(target: number, pos: Pos, rng: Rng, age: number): number[] {
  const w = POS_WEIGHTS[pos];
  const a = ATTRS.map((k) => {
    const wk = (w as Record<string, number>)[k] ?? 0;
    let off = wk * 60 - 12;
    if (pos === 'GK' && k !== 'goalkeeping' && k !== 'leadership' && k !== 'composure') off -= 14;
    return target + off + rng.normal(0, 5);
  });
  if (pos !== 'GK') a[A.goalkeeping] = rng.int(5, 18);
  // fiziksel yaş eğrisi
  const phys = [A.pace, A.stamina];
  if (age >= 31) for (const i of phys) a[i] -= (age - 30) * 2.2;
  if (age <= 19) a[A.strength] -= (20 - age) * 2;
  a[A.leadership] += (age - 25) * 1.2;
  for (let it = 0; it < 4; it++) {
    const cur = ovrFor(a.map((x) => clamp(Math.round(x), 1, 99)), pos);
    const d = target - cur;
    if (d === 0) break;
    for (let i = 0; i < a.length; i++) if (!(pos !== 'GK' && i === A.goalkeeping)) a[i] += d;
  }
  return a.map((x) => clamp(Math.round(x), 1, 99));
}

export function pickName(nat: string, rng: Rng): { fn: string; ln: string } {
  const pool = NAMES[nat] ?? NAMES[rng.pick(['BR', 'AF', 'AR'])];
  return { fn: rng.pick(pool.f), ln: rng.pick(pool.l) };
}

export interface GenOpts { id: number; pos: Pos; ovr: number; age: number; nat: string; pot?: number; season: number; club: string | null }

export function makePlayer(o: GenOpts, rng: Rng, name?: { fn: string; ln: string }, real = false): Player {
  const nm = name ?? pickName(o.nat, rng);
  const a = buildAttrs(o.ovr, o.pos, rng, o.age);
  const real0 = ovrFor(a, o.pos);
  const pot = o.pot ?? clamp(Math.round(real0 + (o.age < 21 ? rng.range(4, 20) : o.age < 24 ? rng.range(1, 9) : o.age < 27 ? rng.range(0, 3) : 0)), real0, 96);
  return {
    id: o.id, fn: nm.fn, ln: nm.ln, nat: o.nat, age: o.age, pos: o.pos, a, pot, club: o.club,
    value: marketValue(real0, o.age, pot), wage: weeklyWage(real0, o.age, pot),
    contract: o.season + rng.int(1, 4), form: rng.int(45, 65), morale: rng.int(55, 75), fit: 100, inj: null, real,
    s: emptyStats(), c: emptyStats(), trophies: [],
  };
}

/** "Ad Soyad|POZ|1998|NG|87" satırını oyuncuya dönüştürür (deterministik). */
export function parseReal(line: string, id: number, club: string, season: number): Player {
  const [full, pos, by, nat, o] = line.split('|');
  const parts = full.trim().split(/\s+/);
  const ln = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  const fn = parts.length > 1 ? parts.slice(0, -1).join(' ') : '';
  const rng = new Rng(hashStr(full));
  const age = season - Number(by);
  return makePlayer({ id, pos: pos as Pos, ovr: Number(o), age, nat, season, club }, rng, { fn, ln }, true);
}

/** Kadro şablonu (24): 3 GK, 4 CB, 4 FB, 2 DM, 3 CM, 2 AM, 3 W, 3 ST */
export const SQUAD_TEMPLATE: Pos[] = ['GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'FB', 'FB', 'FB', 'FB', 'DM', 'DM', 'CM', 'CM', 'CM', 'AM', 'AM', 'W', 'W', 'W', 'ST', 'ST', 'ST'];

export function nationalityFor(country: string, rng: Rng): string {
  const r = rng.next();
  if (country === 'TR') return r < 0.82 ? 'TR' : rng.pick(['BR', 'AF', 'NL', 'DE', 'PT']);
  if (r < 0.62) return country;
  return rng.pick(['BR', 'AF', 'AR', 'FR', 'ES', 'PT', 'NL', 'BE', 'DE', 'EN', 'IT', 'TR']);
}

export function randomAge(rng: Rng): number {
  return clamp(Math.round(rng.normal(25.5, 4.2)), 17, 36);
}
