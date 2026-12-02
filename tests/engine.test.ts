import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { playWeek, endSeason, isSeasonOver, userFixture } from '../src/engine/season';
import { ageAndDevelop, retireChance } from '../src/engine/aging';
import { makePlayer } from '../src/engine/playerGen';
import { ovr } from '../src/engine/ratings';
import { Rng } from '../src/core/rng';
import { standings } from '../src/engine/fixtures';
import { train } from '../src/engine/career';

const newWorld = (clubId = 'galatasaray') =>
  generateWorld({ fn: 'Test', ln: 'Oyuncu', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId, seed: 1234 });

describe('dünya üretimi', () => {
  it('tüm ligleri, kulüpleri ve gerçek oyuncuları oluşturur', () => {
    const w = newWorld();
    expect(w.leagues.length).toBe(28); // 10 TR + 9 Avrupa 1. lig + 9 Avrupa 2. lig
    for (const l of w.leagues) expect(Object.values(w.clubs).filter((c) => c.league === l.id).length).toBe(l.size);
    for (const c of Object.values(w.clubs)) expect(c.squad.length).toBeGreaterThanOrEqual(22);
    const osimhen = Object.values(w.players).find((p) => p.ln === 'Osimhen')!;
    expect(osimhen.club).toBe('galatasaray');
    expect(ovr(osimhen)).toBeGreaterThanOrEqual(85);
    expect(userPlayer(w).age).toBe(17);
    expect(userFixture(w)).not.toBeNull();
  });
  it('aynı tohumla deterministiktir', () => {
    const a = newWorld();
    const b = newWorld();
    expect(Object.keys(a.players).length).toBe(Object.keys(b.players).length);
    expect(a.ls.tr1.fixtures[0]).toEqual(b.ls.tr1.fixtures[0]);
  });
});

describe('fikstür', () => {
  it('her takım her rakiple iç saha + deplasman oynar', () => {
    const w = newWorld();
    const fx = w.ls.tr1.fixtures;
    expect(fx.length).toBe(18 * 17);
    const pairs = new Set(fx.map((f) => f.h + '>' + f.a));
    expect(pairs.size).toBe(fx.length);
    for (let r = 1; r <= w.ls.tr1.rounds; r++) {
      const teams = fx.filter((f) => f.w === r).flatMap((f) => [f.h, f.a]);
      expect(new Set(teams).size).toBe(teams.length);
    }
  });
});

describe('yaşlanma motoru', () => {
  it('genç oyuncu gelişir, 34+ oyuncu hız kaybeder', () => {
    const rng = new Rng(5);
    let youngUp = 0;
    let oldPaceDown = 0;
    for (let i = 0; i < 50; i++) {
      const y = makePlayer({ id: i, pos: 'W', ovr: 60, age: 18, nat: 'TR', season: 2026, club: null, pot: 80 }, rng);
      const r = ageAndDevelop(y, rng, 2026);
      if (r.after > r.before) youngUp++;
      const o = makePlayer({ id: 100 + i, pos: 'ST', ovr: 78, age: 34, nat: 'TR', season: 2026, club: null }, rng);
      const pace = o.a[0];
      ageAndDevelop(o, rng, 2026);
      if (o.a[0] < pace) oldPaceDown++;
      expect(o.age).toBe(35);
    }
    expect(youngUp).toBeGreaterThan(40);
    expect(oldPaceDown).toBe(50);
  });
  it('emeklilik olasılığı yaşla artar', () => {
    const rng = new Rng(9);
    const p = makePlayer({ id: 1, pos: 'CM', ovr: 70, age: 29, nat: 'TR', season: 2026, club: 'x' }, rng);
    expect(retireChance(p)).toBe(0);
    p.age = 36;
    expect(retireChance(p)).toBeGreaterThan(0.3);
  });
});

describe('tam sezon döngüsü', () => {
  it('sezon oynanır, terfi/düşme uygulanır, herkes 1 yaş büyür', () => {
    const w = newWorld('karsiyaka');
    const u = userPlayer(w);
    const totalBefore = Object.keys(w.players).length;
    expect(train(w, 'sut')).toBeTypeOf('string');
    while (!isSeasonOver(w)) playWeek(w);
    for (const l of w.leagues) for (const f of w.ls[l.id].fixtures) expect(f.played).toBe(true);
    const champ = standings(w.ls.tr1)[0];
    expect(champ.p).toBe(34);
    const realAges = new Map(Object.values(w.players).map((p) => [p.id, p.age]));
    const s = endSeason(w);
    expect(w.season).toBe(2027);
    expect(w.week).toBe(1);
    expect(u.age).toBe(18);
    for (const [id, age] of realAges) if (w.players[id]) expect(w.players[id].age).toBe(age + 1);
    expect(s.promoted.length).toBe(3 + 4 + 8 + 8 + 21);
    expect(s.relegated.length).toBe(3 + 4 + 8 + 8 + 21);
    for (const l of w.leagues) expect(Object.values(w.clubs).filter((c) => c.league === l.id).length).toBe(l.size);
    expect(s.youth).toBeGreaterThan(300);
    expect(Object.keys(w.players).length).toBeGreaterThan(totalBefore * 0.9);
    expect(w.user.history.length).toBe(1);
    // ikinci sezon da sorunsuz
    while (!isSeasonOver(w)) playWeek(w);
    endSeason(w);
    expect(w.season).toBe(2028);
    for (const c of Object.values(w.clubs)) expect(c.squad.length).toBeGreaterThanOrEqual(22);
  }, 60000);
});
