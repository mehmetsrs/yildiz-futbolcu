import { A, type Player } from '../core/types';
import type { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { ovrFor, marketValue, weeklyWage } from './ratings';

/**
 * YAŞLANMA & GELİŞİM MOTORU
 *  17–21: hızlı gelişim (hız, çeviklik, dayanıklılık, teknik)
 *  22–27: zirve gelişimi, fiziksel/zihinsel olgunlaşma
 *  28–31: tecrübe, soğukkanlılık, pas/şut/pozisyon artışı; fiziksel denge/hafif düşüş
 *  32+  : hız & dayanıklılık düşüşü; tecrübe, liderlik, duran top/bitiricilikte direnç
 */
export type AttrGroup = 'phys' | 'tech' | 'mental' | 'finish';
export const GROUP: AttrGroup[] = [
  'phys', 'phys', 'phys', // pace, stamina, strength
  'tech', 'tech', 'finish', 'tech', 'finish', // dribbling, passing, shooting, heading, technique
  'mental', 'tech', 'tech', 'mental', // composure, defending, goalkeeping, leadership
];

export function ageDelta(age: number, attrIndex: number, rng: Rng): number {
  const g = GROUP[attrIndex];
  if (age <= 21) {
    if (g === 'phys') return rng.range(1.5, 4.5);
    if (g === 'mental') return rng.range(0.5, 2.5);
    return rng.range(1.5, 4);
  }
  if (age <= 27) {
    if (g === 'phys') return age <= 25 ? rng.range(0, 2) : rng.range(-0.5, 1);
    if (g === 'mental') return rng.range(1, 2.2);
    return rng.range(0.5, 2.5);
  }
  if (age <= 31) {
    if (g === 'phys') return attrIndex === A.pace ? rng.range(-2.5, 0) : rng.range(-1.5, 0.5);
    if (g === 'mental') return rng.range(0.5, 2.5);
    if (g === 'finish' || attrIndex === A.passing) return rng.range(0.3, 1.8);
    return rng.range(-0.3, 1);
  }
  // 32+
  if (attrIndex === A.pace) return rng.range(-5, -2.5);
  if (attrIndex === A.stamina) return rng.range(-4, -2);
  if (attrIndex === A.strength) return rng.range(-2, -0.5);
  if (g === 'mental') return attrIndex === A.leadership ? rng.range(0.5, 2) : rng.range(0, 1.2);
  if (g === 'finish') return rng.range(-0.6, 0.5);
  return rng.range(-1.6, 0.2);
}

/** Sezon sonu: 1 yaş yaşlandır + gelişim/gerileme uygula. apps → oynama süresi etkisi. */
export function ageAndDevelop(p: Player, rng: Rng, season: number): { before: number; after: number } {
  const before = ovrFor(p.a, p.pos);
  p.age += 1;
  const age = p.age;
  const play = 0.55 + Math.min(p.s.apps, 30) / 30 * 0.65;
  const growth = clamp((p.pot - before) / 8, 0.05, 1.5) * play;
  const a = p.a.map((v, i) => {
    if (p.pos !== 'GK' && i === A.goalkeeping) return v;
    let d = ageDelta(age, i, rng);
    if (d > 0) d *= growth;
    return v + d;
  });
  let rounded = a.map((x) => clamp(Math.round(x), 1, 99));
  const cap = Math.max(p.pot, before);
  let after = ovrFor(rounded, p.pos);
  let guard = 0;
  while (after > cap && guard++ < 20) {
    rounded = rounded.map((v, i) => (v > p.a[i] ? v - 1 : v));
    after = ovrFor(rounded, p.pos);
  }
  p.a = rounded;
  if (age >= 29) p.pot = Math.min(p.pot, Math.max(after, p.pot - 1));
  if (after > p.pot) p.pot = after;
  p.value = marketValue(after, age, p.pot);
  if (p.contract <= season) p.wage = weeklyWage(after, age, p.pot);
  return { before, after };
}

export function retireChance(p: Player): number {
  const o = ovrFor(p.a, p.pos);
  if (p.age < 30) return p.inj?.severe && p.age >= 27 && o < 55 ? 0.06 : 0;
  const table: Record<number, number> = { 30: 0.02, 31: 0.04, 32: 0.08, 33: 0.15, 34: 0.25, 35: 0.4, 36: 0.58, 37: 0.75 };
  let base = table[p.age] ?? 0.92;
  base *= o >= 80 ? 0.55 : o >= 70 ? 0.8 : 1.1;
  if (p.pos === 'GK') base *= 0.7;
  if (!p.club) base += 0.25;
  if (p.inj?.severe) base += 0.15;
  if (p.form < 30) base += 0.05;
  return clamp(base, 0, 0.97);
}
