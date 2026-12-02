import { describe, it, expect } from 'vitest';
import { createMoment, autoPlay, userShoot, step, GOAL_C, type UserSkills, type MomentKind } from '../src/match/moment';
import { reviewIncident, randomIncident } from '../src/engine/var';
import { Rng } from '../src/core/rng';

const sk = (v: number): UserSkills => ({ pace: v, dribbling: v, passing: v, shooting: v, heading: v, technique: v, composure: v, strength: v, stamina: v, form: 60, fit: 90, morale: 60 });
const mates = [1, 2, 3].map((i) => ({ id: i, num: 7 + i, name: 'Mate' + i, ovr: 70, pos: 'CM' as const }));
const defs = [1, 2, 3, 4, 5].map((i) => ({ num: i + 1, name: 'Def' + i, ovr: 70 }));

function rate(kind: MomentKind, skill: number, n = 300) {
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const st = createMoment(kind, 'ST', sk(skill), 9, 'Ben', mates, defs, { num: 1, name: 'Kaleci', ovr: 70 }, i * 7919 + 1);
    const r = autoPlay(st);
    out[r.outcome] = (out[r.outcome] ?? 0) + 1;
  }
  return out;
}

describe('pozisyon motoru', () => {
  it('penaltı gol oranı gerçekçi (%55-92)', () => {
    const r = rate('penalty', 75);
    const g = (r.goal ?? 0) / 300;
    console.log('penaltı', r);
    expect(g).toBeGreaterThan(0.55);
    expect(g).toBeLessThan(0.92);
  });
  it('iyi oyuncu kötü oyuncudan daha çok gol atar (açık oyun)', () => {
    const good = rate('open', 88);
    const bad = rate('open', 40);
    console.log('açık oyun iyi', good, 'kötü', bad);
    expect(good.goal ?? 0).toBeGreaterThan(bad.goal ?? 0);
  });
  it('serbest vuruş ve kafa sonuçlanır', () => {
    const fk = rate('freekick', 75, 200);
    const hd = rate('header', 75, 200);
    console.log('frikik', fk, 'kafa', hd);
    expect(Object.values(fk).reduce((a, b) => a + b)).toBe(200);
    expect(hd.timeout ?? 0).toBeLessThan(40);
  });
  it('kaleye çok yanlış yöne şut auta gider', () => {
    const st = createMoment('penalty', 'ST', sk(80), 9, 'Ben', mates, defs, { num: 1, name: 'K', ovr: 60 }, 3);
    userShoot(st, { dirX: 20, dirY: -11, power: 0.6, curve: 0, chip: false });
    for (let i = 0; i < 300 && !st.done; i++) step(st, 1 / 60);
    expect(['wide', 'post']).toContain(st.done?.outcome);
    expect(GOAL_C).toBe(34);
  });
});

describe('VAR', () => {
  it('ofsayt marjı > 0 ise gol iptal, değilse geçerli', () => {
    const rng = new Rng(1);
    expect(reviewIncident({ kind: 'offside', minute: 10, team: 'home', onField: 'goal', marginCm: 12 }, rng).outcome).toBe('goalCancelled');
    expect(reviewIncident({ kind: 'offside', minute: 10, team: 'home', onField: 'goal', marginCm: -5 }, rng).outcome).toBe('goalStands');
  });
  it('penaltı/kırmızı eşikleri ve monitör (OFR) davranışı', () => {
    const rng = new Rng(2);
    const p = reviewIncident({ kind: 'penalty', minute: 30, team: 'away', onField: 'noPenalty', severity: 0.8 }, rng);
    expect(p.outcome).toBe('penaltyAwarded');
    expect(p.ofr).toBe(true);
    expect(reviewIncident({ kind: 'penalty', minute: 30, team: 'away', onField: 'penalty', severity: 0.1 }, rng).outcome).toBe('penaltyCancelled');
    expect(reviewIncident({ kind: 'redCard', minute: 50, team: 'home', onField: 'yellow', severity: 0.9 }, rng).outcome).toBe('redCard');
    expect(reviewIncident({ kind: 'handball', minute: 50, team: 'home', onField: 'noPenalty', armUnnatural: true, distance: 6 }, rng).outcome).toBe('penaltyAwarded');
  });
  it('rastgele olaylar sahne verisi içerir', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 50; i++) {
      const inc = randomIncident(40, 'home', rng, i % 2 === 0);
      expect(inc.scene).toBeDefined();
      expect(reviewIncident(inc, rng).title.length).toBeGreaterThan(3);
    }
  });
});
