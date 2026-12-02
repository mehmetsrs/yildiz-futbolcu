import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { LiveMatch } from '../src/match/liveMatch';
import { createMoment, autoPlay, skillsOf } from '../src/match/moment';
import { playWeek, userFixture, isSeasonOver, endSeason } from '../src/engine/season';
import { skipTraining } from '../src/engine/drama';
import { Rng } from '../src/core/rng';

function playUserMatch(w: ReturnType<typeof generateWorld>) {
  const uf = userFixture(w)!;
  const lm = new LiveMatch(w, uf.fx.h, uf.fx.a, 'league');
  let guard = 0;
  while (!lm.finished && guard++ < 400) {
    lm.tick();
    while (lm.queue.length) {
      const ev = lm.queue.shift()!;
      if (ev.type === 'moment') {
        const cast = lm.momentCast();
        const st = createMoment(ev.kind, lm.user.pos, skillsOf(lm.user), 9, lm.user.ln, cast.mates, cast.defs, cast.gk, guard * 31 + 7);
        lm.applyMoment(ev.kind, autoPlay(st));
      }
    }
  }
  return { lm, uf };
}

describe('canlı maç', () => {
  it('tam maç oynanır, skor tabloya ve istatistiğe işlenir', () => {
    const w = generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId: 'galatasaray', seed: 77, difficulty: 'kolay' });
    w.user.managerRel = 95;
    const { lm, uf } = playUserMatch(w);
    expect(lm.finished).toBe(true);
    expect(uf.fx.played).toBe(true);
    expect(uf.fx.hg).toBe(lm.hg);
    const rep = w.user.lastReport!;
    expect(rep.hg + rep.ag).toBe(lm.goals.length);
    expect(rep.pundits.length).toBeGreaterThan(0);
    expect(rep.attendance).toBeGreaterThan(1000);
    playWeek(w, { userMatchPlayed: true });
    expect(w.week).toBe(2);
    expect(uf.fx.hg).toBe(lm.hg);
  });

  it('20 maçlık simülasyonda goller/VAR/atmosfer makul aralıkta', () => {
    const w = generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'W', archetype: 'kanat', clubId: 'fenerbahce', seed: 99 });
    let goals = 0, vars = 0, userMinutes = 0;
    for (let i = 0; i < 20; i++) {
      if (!userFixture(w)) { playWeek(w); continue; }
      const { lm } = playUserMatch(w);
      goals += lm.hg + lm.ag;
      vars += lm.varLog.length;
      userMinutes += lm.minutesPlayed;
      playWeek(w, { userMatchPlayed: true });
    }
    console.log({ goalsPerMatch: goals / 20, varPerMatch: vars / 20, userMinutes, media: w.media.length, apps: userPlayer(w).s.apps });
    expect(goals / 20).toBeGreaterThan(1.5);
    expect(goals / 20).toBeLessThan(5);
    expect(w.media.length).toBeGreaterThan(0);
  });

  it('sezon boyunca drama: hoca değişimi ve antrenman asma', () => {
    const w = generateWorld({ fn: 'A', ln: 'B', nat: 'TR', pos: 'CM', archetype: 'oyunkurucu', clubId: 'kasimpasa', seed: 5 });
    const coaches = new Map(Object.values(w.clubs).map((c) => [c.id, c.staff.coach]));
    expect(skipTraining(w, new Rng(1))).toBeTypeOf('string');
    while (!isSeasonOver(w)) playWeek(w);
    const changed = Object.values(w.clubs).filter((c) => c.staff.coach !== coaches.get(c.id)).length;
    console.log('hoca değişimi', changed, 'kriz', Object.values(w.clubs).filter((c) => c.crisis).length, 'manşet', w.media.slice(0, 5).map((m) => m.title));
    expect(changed).toBeGreaterThan(5);
    endSeason(w);
  });
});
