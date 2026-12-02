import type { Fixture, LeagueState, TableRow } from '../core/types';
import type { Rng } from '../core/rng';

/** Çift devreli lig fikstürü (circle method). Tur numarası = hafta. */
export function roundRobin(clubIds: string[], rng: Rng): Fixture[] {
  const ids = rng.shuffle([...clubIds]);
  if (ids.length % 2) ids.push('__BAY__');
  const n = ids.length;
  const half: Fixture[] = [];
  const arr = [...ids];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a === '__BAY__' || b === '__BAY__') continue;
      const swap = (r + i) % 2 === 0;
      half.push({ w: r + 1, h: swap ? a : b, a: swap ? b : a, hg: 0, ag: 0, played: false });
    }
    arr.splice(1, 0, arr.pop()!);
  }
  const second = half.map((f) => ({ ...f, w: f.w + n - 1, h: f.a, a: f.h }));
  return [...half, ...second];
}

export function newLeagueState(id: string, clubIds: string[], rng: Rng): LeagueState {
  const fixtures = roundRobin(clubIds, rng);
  const rounds = Math.max(...fixtures.map((f) => f.w));
  return { id, fixtures, rounds, table: clubIds.map(emptyRow) };
}

export const emptyRow = (club: string): TableRow => ({ club, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: '' });

export function applyResult(ls: LeagueState, f: Fixture, hg: number, ag: number): void {
  f.hg = hg;
  f.ag = ag;
  f.played = true;
  const h = ls.table.find((r) => r.club === f.h)!;
  const a = ls.table.find((r) => r.club === f.a)!;
  h.p++; a.p++;
  h.gf += hg; h.ga += ag; a.gf += ag; a.ga += hg;
  const res = (row: TableRow, c: 'G' | 'B' | 'M') => (row.form = (row.form + c).slice(-5));
  if (hg > ag) { h.w++; a.l++; h.pts += 3; res(h, 'G'); res(a, 'M'); }
  else if (hg < ag) { a.w++; h.l++; a.pts += 3; res(a, 'G'); res(h, 'M'); }
  else { h.d++; a.d++; h.pts++; a.pts++; res(h, 'B'); res(a, 'B'); }
}

export function standings(ls: LeagueState): TableRow[] {
  return [...ls.table].sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || x.club.localeCompare(y.club));
}
