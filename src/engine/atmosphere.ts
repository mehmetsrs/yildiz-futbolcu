import type { Club, World } from '../core/types';
import type { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { DERBIES } from '../data/schema';
import { standings } from './fixtures';

/**
 * TRİBÜN ATMOSFERİ
 * Maçın önem derecesi (derbi, şampiyonluk/düşme yarışı, sezon sonu, play-off/final) seyirci sayısını,
 * koreografi olasılığını, meşale yoğunluğunu ve sahaya taraftar girme ihtimalini belirler.
 */
export const isDerby = (a: string, b: string) => DERBIES.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export interface Importance { score: number; tags: string[]; derby: boolean }

export type CompKind = 'league' | 'playoff' | 'final' | 'cup' | 'euro' | 'national';
export function matchImportance(w: World, home: Club, away: Club, comp: CompKind = 'league'): Importance {
  const tags: string[] = [];
  let s = 0.15;
  const derby = isDerby(home.id, away.id);
  if (derby) { s += 0.45; tags.push('DERBİ'); }
  if (comp === 'playoff') { s += 0.5; tags.push('PLAY-OFF'); }
  if (comp === 'final') { s += 0.7; tags.push('FİNAL'); }
  if (comp === 'cup') { s += 0.15; tags.push('KUPA'); }
  if (comp === 'euro') { s += 0.4; tags.push('AVRUPA GECESİ'); }
  if (comp === 'national') { s += 0.45; tags.push('MİLLİ MAÇ'); }
  const ls = w.ls[home.league];
  if (ls && comp === 'league' && home.league === away.league) {
    const table = standings(ls);
    const n = table.length;
    const pos = (id: string) => table.findIndex((r) => r.club === id) + 1;
    const ph = pos(home.id);
    const pa = pos(away.id);
    const progress = w.week / ls.rounds;
    if (progress > 0.25) {
      if (ph <= 3 && pa <= 3) { s += 0.3; tags.push('ZİRVE YARIŞI'); }
      else if (ph <= 2 || pa <= 2) { s += 0.12; tags.push('ŞAMPİYONLUK YOLU'); }
      if (ph > n - 4 && pa > n - 4) { s += 0.25; tags.push('DÜŞME HATTI'); }
    }
    if (progress > 0.8) { s += 0.12; tags.push('SEZON FİNALİ'); }
  }
  return { score: clamp(s, 0, 1), tags, derby };
}

export interface Atmosphere {
  attendance: number;
  capacity: number;
  fill: number; // 0-1
  choreo: { team: 'home' | 'away'; kind: 'bayrak' | 'mozaik' | 'pankart' }[];
  flareIntensity: number; // 0-1
  invaderMinute: number | null; // sahaya taraftar girme dakikası
  homeBoost: number; // ev sahibine moral/performans etkisi
}

export function buildAtmosphere(home: Club, imp: Importance, rng: Rng): Atmosphere {
  const base = 0.3 + home.rep / 220;
  const fill = clamp(base + imp.score * 0.55 + rng.normal(0, 0.06), 0.12, 1);
  const attendance = Math.round(home.cap * fill / 10) * 10;
  const choreo: Atmosphere['choreo'] = [];
  const bigCrowd = home.cap > 15000;
  if (bigCrowd && (imp.derby || imp.score > 0.55 || rng.chance(0.08))) choreo.push({ team: 'home', kind: rng.pick(['bayrak', 'mozaik', 'pankart'] as const) });
  if (imp.derby && rng.chance(0.55)) choreo.push({ team: 'away', kind: rng.pick(['bayrak', 'pankart'] as const) });
  const flareIntensity = clamp((imp.derby ? 0.6 : 0.1) + imp.score * 0.4 + (home.country === 'TR' ? 0.15 : 0) + rng.range(-0.1, 0.1), 0, 1);
  const invaderMinute = rng.chance(0.02 + imp.score * 0.05) ? rng.int(20, 88) : null;
  return { attendance, capacity: home.cap, fill, choreo, flareIntensity, invaderMinute, homeBoost: fill * (imp.derby ? 0.08 : 0.05) };
}
