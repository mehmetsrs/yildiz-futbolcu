import { A, ATTRS, type Player, type Pos } from '../core/types';
import { clamp } from '../core/util';

/** Pozisyona göre özellik ağırlıkları (genel puan = ağırlıklı ortalama). */
export const POS_WEIGHTS: Record<Pos, Partial<Record<(typeof ATTRS)[number], number>>> = {
  GK: { goalkeeping: 0.72, composure: 0.1, strength: 0.06, passing: 0.06, leadership: 0.06 },
  CB: { defending: 0.34, heading: 0.15, strength: 0.15, pace: 0.1, composure: 0.1, passing: 0.1, leadership: 0.06 },
  FB: { defending: 0.25, pace: 0.24, stamina: 0.15, passing: 0.15, dribbling: 0.11, technique: 0.1 },
  DM: { defending: 0.26, passing: 0.24, stamina: 0.14, strength: 0.1, composure: 0.14, technique: 0.12 },
  CM: { passing: 0.3, technique: 0.15, stamina: 0.15, composure: 0.14, dribbling: 0.1, defending: 0.1, shooting: 0.06 },
  AM: { passing: 0.25, dribbling: 0.2, technique: 0.2, shooting: 0.15, composure: 0.15, pace: 0.05 },
  W: { pace: 0.25, dribbling: 0.25, technique: 0.15, shooting: 0.14, passing: 0.15, stamina: 0.06 },
  ST: { shooting: 0.3, composure: 0.2, pace: 0.15, heading: 0.1, dribbling: 0.1, strength: 0.1, technique: 0.05 },
};

export function ovrFor(a: number[], pos: Pos): number {
  const w = POS_WEIGHTS[pos];
  let s = 0;
  let t = 0;
  for (const k in w) {
    const wk = w[k as keyof typeof w]!;
    s += a[A[k as keyof typeof A]] * wk;
    t += wk;
  }
  return Math.round(s / t);
}
export const ovr = (p: Player) => ovrFor(p.a, p.pos);

/** Oyuncunun anlık maç gücü: genel + form/kondisyon/moral etkisi. */
export function effective(p: Player): number {
  const base = ovr(p);
  const mod = (p.form - 50) * 0.06 + (p.morale - 50) * 0.04 + (Math.min(p.fit, 90) - 90) * 0.1;
  return clamp(base + mod, 1, 99);
}

export function marketValue(o: number, age: number, pot: number): number {
  let v = 1000 * Math.exp(0.24 * (o - 40));
  if (age <= 21) v *= 1 + Math.max(0, pot - o) / 18;
  else if (age >= 30) v *= Math.max(0.08, 1 - (age - 29) * 0.17);
  return Math.round(Math.max(5000, v) / 1000) * 1000;
}
export const weeklyWage = (o: number, age: number, pot: number) => Math.max(300, Math.round((marketValue(o, age, pot) * 0.0016) / 50) * 50);

/** Kulüp itibarına göre hedef kadro ortalaması. */
export const clubTargetOvr = (rep: number) => 38 + rep * 0.52;
