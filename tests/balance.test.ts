import { it, expect } from 'vitest';
import { generateWorld } from '../src/engine/worldGen';
import { playWeek, isSeasonOver } from '../src/engine/season';
import { standings } from '../src/engine/fixtures';

it('lig dengesi: gol ortalaması ve şampiyonlar makul', () => {
  const w = generateWorld({ fn: 'A', ln: 'B', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId: 'karsiyaka', seed: 42 });
  const coaches = new Map(Object.values(w.clubs).map((c) => [c.id, c.staff.coach]));
  while (!isSeasonOver(w)) playWeek(w);
  const out: Record<string, unknown> = {};
  for (const id of ['tr1', 'eng', 'esp', 'tr4a']) {
    const fx = w.ls[id].fixtures;
    const avg = fx.reduce((s, f) => s + f.hg + f.ag, 0) / fx.length;
    const t = standings(w.ls[id]);
    out[id] = { avg: avg.toFixed(2), top3: t.slice(0, 3).map((r) => `${w.clubs[r.club].short}:${r.pts}`), last: `${w.clubs[t[t.length - 1].club].short}:${t[t.length - 1].pts}` };
    expect(avg).toBeGreaterThan(2.2);
    expect(avg).toBeLessThan(3.1);
  }
  out.coachChanges = Object.values(w.clubs).filter((c) => c.staff.coach !== coaches.get(c.id)).length;
  console.log(out);
});
