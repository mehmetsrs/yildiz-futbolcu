import type { Club, Player, Referee, World, MatchReport } from '../core/types';
import { Rng, hashStr } from '../core/rng';
import { clamp } from '../core/util';
import { personName, headline, up } from './drama';

/**
 * HAKEMLER & DİSİPLİN
 *  - Her ülkenin kurgusal hakem havuzu: kalite, kart eğilimi, avantaj, penaltı cesareti, baskıdan etkilenme
 *  - Önemli maçlara en iyi hakemler atanır
 *  - Kart birikimi: her 4. sarı kartta 1 maç ceza; düz kırmızı 1–3 maç, ikinci sarıdan kırmızı 1 maç
 *  - İtiraz (hakeme baskı) → sarı kart riski / bazen avantaj
 *  - Tartışmalı maç sonrası Hakem Kurulu / federasyon açıklamaları
 * Hakem isimleri kurgusaldır.
 */
const COUNTRIES = ['TR', 'EN', 'ES', 'IT', 'DE', 'FR', 'NL', 'PT', 'BE', 'CZ'];

export function makeReferees(seed: number): Referee[] {
  const rng = new Rng(seed ^ 0x5eed);
  const refs: Referee[] = [];
  for (const c of COUNTRIES) {
    const n = c === 'TR' ? 28 : 10;
    for (let i = 0; i < n; i++) {
      const elite = i < (c === 'TR' ? 8 : 5);
      refs.push({
        id: `${c}-${i}`, name: personName(c, rng), country: c,
        rating: Math.round(clamp(elite ? rng.normal(82, 5) : rng.normal(64, 9), 40, 95)),
        strict: clamp(rng.normal(0.5, 0.2), 0.05, 0.98), advantage: clamp(rng.normal(0.5, 0.2), 0.05, 0.98),
        penBrave: clamp(rng.normal(0.5, 0.2), 0.05, 0.98), pressure: clamp(rng.normal(elite ? 0.3 : 0.45, 0.18), 0.02, 0.95),
        apps: 0, yel: 0, red: 0, pens: 0, errors: 0,
      });
    }
  }
  return refs;
}

export function ensureReferees(w: World): Referee[] {
  if (!w.refs || !w.refs.length) w.refs = makeReferees(w.seed);
  return w.refs;
}

/** Maça hakem atar: önem arttıkça daha kaliteli hakem; alt liglerde düşük puanlılar. */
export function assignReferee(w: World, home: Club, tier: number, importance: number, rng: Rng, away?: Club): Referee {
  // Avrupa / milli maçlarda iki ülkeden de olmayan tarafsız hakem
  const refs = away
    ? ensureReferees(w).filter((r) => r.country !== home.country && r.country !== away.country && r.rating >= 70)
    : ensureReferees(w).filter((r) => r.country === home.country);
  if (away && refs.length) return rng.pick(refs.sort((a, b) => b.rating - a.rating).slice(0, Math.max(6, Math.round(refs.length * 0.25))));
  const pool = refs.length ? refs : ensureReferees(w);
  const sorted = pool.slice().sort((a, b) => b.rating - a.rating);
  const topN = Math.max(3, Math.round(sorted.length * 0.3));
  if (tier === 1 && importance > 0.4) return rng.pick(sorted.slice(0, topN));
  if (tier <= 2) return rng.pick(sorted.slice(0, Math.max(topN, Math.round(sorted.length * 0.65))));
  return rng.pick(sorted.slice(Math.round(sorted.length * 0.35)));
}

export const refStyle = (r: Referee): string => {
  const t: string[] = [];
  if (r.strict > 0.68) t.push('kartçı'); else if (r.strict < 0.32) t.push('kart çıkarmayı sevmez');
  if (r.advantage > 0.65) t.push('avantajı iyi uygular'); else if (r.advantage < 0.3) t.push('sık düdük çalar');
  if (r.penBrave > 0.68) t.push('penaltıya cesur'); else if (r.penBrave < 0.3) t.push('penaltıda çekingen');
  if (r.pressure > 0.6) t.push('büyük maçta zorlanır');
  return t.join(', ') || 'dengeli';
};

/** Dakikalık kart olasılığı (iki takım toplamı). */
export const cardRatePerMin = (r: Referee, importance: number) => 0.024 * (0.55 + r.strict * 0.95) * (1 + importance * 0.35);

/** Sarı kartı işler; 4'te bir 1 maç ceza. Dönen değer: cezaya girdiyse true. */
export function giveYellow(p: Player): boolean {
  p.s.yel++;
  p.yc = (p.yc ?? 0) + 1;
  if (p.yc >= 4) { p.yc = 0; p.susp = (p.susp ?? 0) + 1; return true; }
  return false;
}

export function giveRed(p: Player, matches: number): void {
  p.s.red++;
  p.susp = (p.susp ?? 0) + matches;
}

/** Kulüp bir maça çıkarken cezalılar cezasını çeker (kadroya alınmazlar, sayaç 1 düşer). */
export function serveSuspensions(w: World, club: Club): void {
  for (const id of club.squad) {
    const p = w.players[id];
    if (p && p.susp && p.susp > 0) p.susp--;
  }
}

export interface DissentResult { text: string; card: 'Y' | 'R' | null; lean: number }

/** Kullanıcı hakeme itiraz eder. Kaptan daha az risk taşır; kartçı hakem daha tehlikelidir. */
export function dissent(ref: Referee, captain: boolean, alreadyYellow: boolean, composure: number, rng: Rng): DissentResult {
  const pCard = clamp(0.12 + ref.strict * 0.45 - (captain ? 0.16 : 0) - (composure - 50) / 400, 0.03, 0.8);
  if (rng.chance(pCard)) {
    if (alreadyYellow) return { text: `Hakem ${ref.name} ikinci sarıyı gösterdi — KIRMIZI KART! İtiraz pahalıya patladı.`, card: 'R', lean: 0 };
    return { text: `Hakem ${ref.name} itirazın için sarı kart gösterdi.`, card: 'Y', lean: 0 };
  }
  const lean = rng.chance(0.35 + ref.pressure * 0.4) ? 0.12 : 0;
  return {
    text: captain ? `Kaptan olarak hakemle konuştun. ${lean ? 'Hakem bir sonraki pozisyonda daha dikkatli olacağını söyledi.' : 'Hakem açıklama yaptı, oyun devam.'}` : lean ? 'İtirazın tribünleri ateşledi; hakem baskıyı hissetti.' : 'Hakem itirazını dinlemedi, "devam" işareti yaptı.',
    card: null, lean,
  };
}

/** Maç sonrası: tartışmalı kararlar için Hakem Kurulu / federasyon açıklaması ve hakem istatistikleri. */
export function refereeAftermath(w: World, ref: Referee, r: MatchReport, importance: number, rng: Rng): void {
  ref.apps++;
  const overturned = r.varLog.filter((v) => v.overturned).length;
  const pens = r.varLog.filter((v) => v.kind === 'penalty' && /PENALTI/i.test(v.final)).length;
  ref.pens += pens;
  const controversial = overturned >= 1 && (importance > 0.4 || rng.chance(0.25));
  if (!controversial) return;
  // hakem sahada hata yaptı mı? (kalite düşükse ve VAR düzeltmek zorunda kaldıysa)
  const error = rng.chance(clamp(0.7 - ref.rating / 140, 0.05, 0.6));
  if (error) ref.errors++;
  const body = rng.pick(['Hakem Kurulu', 'Federasyon', 'Merkez Hakem Kurulu Başkanı']);
  const title = error
    ? `${up(body)}: "${ref.name.toLocaleUpperCase('tr-TR')} HATALI, VAR DOĞRU MÜDAHALE ETTİ"`
    : `${up(body)}: "VAR KARARLARI PROTOKOLE UYGUN"`;
  headline(w, title, `${r.home} ${r.hg}-${r.ag} ${r.away} maçındaki ${overturned} değişen karar sonrası açıklama yapıldı.${error ? ' Hakemin bir süre üst lig maçı yönetmemesi bekleniyor.' : ''}`, error ? 'bad' : 'neutral', rng);
  if (error) ref.rating = Math.max(40, ref.rating - 3);
}

/** Kaydırılmış (deterministik) tohumdan hakemin maça özel durumu. */
export const refSeed = (ref: Referee, week: number) => hashStr(ref.id) ^ (week * 7919);
