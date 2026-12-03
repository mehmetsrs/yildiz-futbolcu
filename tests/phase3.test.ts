import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { playWeek, isSeasonOver, endSeason } from '../src/engine/season';
import { simShootout, cupTable, userCupTie, euroWeeks, domesticWeeks } from '../src/engine/cups';
import { windowWeeks, tournamentFor, nationLineup, callUp, decideQualification, finishTournament } from '../src/engine/national';
import { pendingMatch, createLiveMatch, completePending } from '../src/engine/pending';
import { selectLineup } from '../src/engine/quickSim';
import { createMoment, autoPlay, skillsOf } from '../src/match/moment';
import type { LiveMatch } from '../src/match/liveMatch';
import { migrate } from '../src/storage/saves';
import { Rng } from '../src/core/rng';
import type { World } from '../src/core/types';

const mk = (seed = 5, clubId = 'galatasaray') => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId, seed, difficulty: 'normal' });
const star = (w: World) => { const p = userPlayer(w); for (let i = 0; i < 12; i++) p.a[i] = Math.max(p.a[i], 92); p.fit = 100; w.user.managerRel = 100; return w; };

function runLive(lm: LiveMatch, seed = 7) {
  let guard = 0;
  while (!lm.finished && guard++ < 600) {
    if (lm.shootout && !lm.shootout.done) { lm.simulateShootout(); lm.finish(); break; }
    lm.tick();
    while (lm.queue.length) {
      const ev = lm.queue.shift()!;
      if (ev.type === 'moment') {
        const cast = lm.momentCast();
        const st = createMoment(ev.kind, lm.momentPos, { ...skillsOf(lm.user), flow: lm.flow }, 9, lm.user.ln, cast.mates, cast.defs, cast.gk, guard * 31 + seed, lm.momentCond);
        lm.applyMoment(ev.kind, autoPlay(st));
      }
    }
  }
  return lm;
}

describe('kupa kurulumu', () => {
  it('her ülkenin kupası ve 3 Avrupa kupası (36 takım) kurulur', () => {
    const w = mk();
    const cups = w.cups!;
    expect(cups.find((c) => c.id === 'cup-TR')!.name).toBe('Türkiye Kupası');
    for (const k of ['ucl', 'uel', 'uecl']) {
      const c = cups.find((x) => x.id === k)!;
      expect(c.table!.length).toBe(36);
      expect(c.rounds.filter((r) => r.phase === 'league').length).toBe(8);
      // her takım 8 farklı rakip
      for (const row of c.table!) {
        const opps = c.rounds.flatMap((r) => r.ties).filter((t) => t.h === row.club || t.a === row.club).map((t) => (t.h === row.club ? t.a : t.h));
        expect(opps.length).toBe(8);
        expect(new Set(opps).size).toBe(8);
      }
    }
    const all = ['ucl', 'uel', 'uecl'].flatMap((k) => cups.find((x) => x.id === k)!.table!.map((r) => r.club));
    expect(new Set(all).size).toBe(108);
  });
  it('kupa, Avrupa ve milli maç haftaları çakışmaz', () => {
    for (const mw of [30, 34, 38]) {
      const e = euroWeeks(mw), d = domesticWeeks(mw, 8), n = windowWeeks(mw);
      expect(new Set(e).size).toBe(e.length);
      for (const x of n) { expect(e).not.toContain(x); expect(d).not.toContain(x); }
      for (const x of [...e, ...d, ...n]) { expect(x).toBeGreaterThanOrEqual(1); expect(x).toBeLessThanOrEqual(mw); }
    }
  });
});

describe('penaltı atışları', () => {
  it('YZ atışları geçerli skor üretir (eşitlik yok, 5 atış kuralı)', () => {
    const w = mk();
    const hl = selectLineup(w, w.clubs.galatasaray), al = selectLineup(w, w.clubs.fenerbahce);
    const rng = new Rng(9);
    for (let i = 0; i < 300; i++) {
      const [a, b] = simShootout(hl, al, rng);
      expect(a).not.toBe(b);
      expect(Math.max(a, b)).toBeLessThanOrEqual(30);
      if (Math.max(a, b) <= 5) expect(Math.abs(a - b)).toBeLessThanOrEqual(3);
    }
  });
  it('canlı maç: eleme maçı berabere biterse uzatma ve penaltılar oynanır', () => {
    let et = 0, pens = 0;
    for (let s = 0; s < 40 && pens < 2; s++) {
      const w = star(mk(300 + s));
      const ct = w.cups!.find((c) => c.id === 'cup-TR')!;
      const round = ct.rounds[0];
      const tie = round.ties[0];
      const lm = createLiveMatch(w, { kind: 'cup', title: 'test', homeId: tie.h, awayId: tie.a, cup: ct, round, tie });
      // eşitliği zorla: normal süreyi kısa kesip berabere bırak
      lm.lambdas = [0.01, 0.01];
      lm.momentMinutes = [];
      runLive(lm, s);
      if (lm.half >= 3) et++;
      if (lm.shootout) {
        pens++;
        expect(lm.shootout.done).toBe(true);
        expect(lm.shootout.score[0]).not.toBe(lm.shootout.score[1]);
        expect(w.user.lastReport!.pens).toBeTruthy();
      }
      completePending(w, { kind: 'cup', title: 'test', homeId: tie.h, awayId: tie.a, cup: ct, round, tie }, lm);
      expect(tie.played).toBe(true);
      expect(tie.winner).toBeTruthy();
      if (lm.half >= 3) expect(tie.et).toBe(true);
    }
    expect(et).toBeGreaterThan(0);
    expect(pens).toBeGreaterThan(0);
  });
});

describe('sezon döngüsü (kupa + milli + ödüller)', () => {
  it('bir sezonda tüm kupalar şampiyonunu bulur, ödüller verilir, yeni sezon kupaları kurulur', () => {
    const w = star(mk(41));
    let cupMatches = 0;
    while (!isSeasonOver(w)) {
      const pm = pendingMatch(w);
      if (pm?.kind === 'cup') cupMatches++;
      playWeek(w);
    }
    expect(cupMatches).toBeGreaterThan(0);
    const ucl = w.cups!.find((c) => c.id === 'ucl')!;
    expect(ucl.champion).toBeTruthy();
    expect(ucl.rounds[ucl.rounds.length - 1].name).toBe('Final');
    expect(ucl.rounds[ucl.rounds.length - 1].ties[0].neutral).toBe(true);
    expect(cupTable(ucl)[0].p).toBe(8);
    const trCup = w.cups!.find((c) => c.id === 'cup-TR')!;
    expect(trCup.champion).toBeTruthy();
    const sum = endSeason(w);
    expect(sum.cups.length).toBeGreaterThanOrEqual(13);
    expect(sum.awards.some((a) => a.title === 'Altın Top')).toBe(true);
    expect(sum.awards.filter((a) => a.title === 'Gol Kralı').length).toBeGreaterThan(10);
    expect(sum.ballon.length).toBe(10);
    expect(w.awards![0].list.length).toBe(sum.awards.length);
    // yeni sezon
    expect(w.cups!.every((c) => c.season === w.season && !c.champion)).toBe(true);
    expect(w.national!.fixtures.length).toBe(8);
  });
  it('milli takım: yıldız oyuncu davet edilir, milli maçlar canlı oynanabilir', () => {
    const w = star(mk(55));
    const p = userPlayer(w);
    p.age = 26; for (let i = 0; i < 12; i++) p.a[i] = 95;
    let intl = 0, guard = 0, everCalled = false;
    while (!isSeasonOver(w) && guard++ < 60) {
      p.inj = null;
      if (w.national?.called) everCalled = true;
      const pm = pendingMatch(w);
      if (pm && pm.kind !== 'league') {
        const lm = runLive(createLiveMatch(w, pm), guard);
        completePending(w, pm, lm);
        if (pm.kind === 'intl') intl++;
        continue;
      }
      playWeek(w);
    }
    // son davet anında sakatlık tesadüfen kadro dışı bırakabilir; sezon içinde davet edilmiş olması yeterli
    expect(everCalled || w.national!.called).toBe(true);
    expect(intl).toBeGreaterThanOrEqual(4);
    expect(w.national!.caps).toBeGreaterThanOrEqual(4);
    expect(w.national!.log.length).toBe(8);
    expect(p.s.apps).toBeGreaterThan(10); // milli maçlar kulüp istatistiğine yazılmaz ama lig maçları yazılır
  });
  it('turnuva: takvim, vize ve tamamlanma', () => {
    expect(tournamentFor('TR', 2028)!.name).toBe('EURO 2028');
    expect(tournamentFor('TR', 2032)!.hosts).toContain('TR');
    expect(tournamentFor('BR', 2030)!.name).toBe('Dünya Kupası 2030');
    expect(tournamentFor('TR', 2027)).toBeNull();
    const w = mk(61);
    w.season = 2027;
    w.national!.qualPts = 20; w.national!.qualPlayed = 8;
    decideQualification(w, new Rng(1));
    const t = w.national!.tournament!;
    expect(t.name).toBe('EURO 2028');
    expect(t.group.length).toBe(4);
    finishTournament(w, new Rng(2));
    expect(t.stage).toBe('done');
    expect(t.result).toBeTruthy();
    const nl = nationLineup(w, 'BR');
    expect(nl.xi.length).toBe(11);
  });
  it('kadro: 26 kişi (3 kaleci)', () => {
    const w = mk(62);
    const { squad } = callUp(w);
    expect(squad.length).toBe(26);
    expect(squad.filter((p) => p.pos === 'GK').length).toBe(3);
  });
});

describe('çok sezonluk döngü', () => {
  it('2 sezon: elemeler → EURO 2028 vizesi → yaz turnuvası canlı oynanır → yeni sezon', () => {
    const w = star(mk(77));
    const p = userPlayer(w);
    p.age = 25; for (let i = 0; i < 12; i++) p.a[i] = 96;
    let tourMatches = 0, guard = 0;
    for (let season = 0; season < 2; season++) {
      while (guard++ < 400) {
        // ikinci sezon: elemelerde kesin vize için puanı yüksek tut
        if (w.season === 2027 && w.national) { w.national.qualPts = Math.max(w.national.qualPts, w.national.qualPlayed * 3); }
        p.inj = null; // bu test turnuva akışını doğrular; sakatlık kadro dışı bırakmasın
        const pm = pendingMatch(w);
        if (pm && pm.kind !== 'league') {
          const lm = runLive(createLiveMatch(w, pm), guard);
          completePending(w, pm, lm);
          if (pm.kind === 'intl' && pm.tournament) tourMatches++;
          continue;
        }
        if (isSeasonOver(w)) break;
        playWeek(w);
      }
      if (season === 1) {
        const t = w.national!.tournament!;
        expect(t.name).toBe('EURO 2028');
        expect(t.stage).toBe('done');
        expect(tourMatches).toBeGreaterThanOrEqual(3);
      }
      endSeason(w);
    }
    expect(w.season).toBe(2028);
    expect(w.national!.tournament).toBeNull();
    expect(w.awards!.length).toBe(2);
    expect(w.cups!.every((c) => c.season === 2028)).toBe(true);
  });
});

describe('kayıt uyumluluğu v3', () => {
  it('v2 kaydına kupalar ve milli takım eklenir', () => {
    const w = mk();
    delete (w as Partial<World>).cups; delete (w as Partial<World>).national; delete (w as Partial<World>).awards;
    w.version = 2;
    const m = migrate(JSON.parse(JSON.stringify(w)));
    expect(m.version).toBeGreaterThanOrEqual(3);
    expect(m.cups!.length).toBeGreaterThan(10);
    expect(m.national!.nat).toBe('TR');
    expect(userCupTie(m)).toBeNull();
  });
});
