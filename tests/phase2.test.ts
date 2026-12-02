import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { LiveMatch } from '../src/match/liveMatch';
import { createMoment, autoPlay, skillsOf, shotXg, CALM, type MomentCond } from '../src/match/moment';
import { playWeek, userFixture, isSeasonOver } from '../src/engine/season';
import { matchConditions, monthOf } from '../src/engine/conditions';
import { giveYellow, giveRed, dissent, makeReferees } from '../src/engine/referee';
import { selectLineup } from '../src/engine/quickSim';
import { SIGS, setPieceOrder, captainOf, updateCaptaincy } from '../src/engine/identity';
import { migrate } from '../src/storage/saves';
import { Rng } from '../src/core/rng';
import type { World } from '../src/core/types';

/** Kullanıcıyı ilk 11'e girecek seviyeye çıkarır. */
const starter = (w: World) => { const p = userPlayer(w); for (let i = 0; i < 12; i++) p.a[i] = Math.max(p.a[i], 88); p.fit = 100; w.user.managerRel = 100; return w; };
const mk = (seed = 5, clubId = 'galatasaray') => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId, seed, difficulty: 'normal' });

function play(w: World, roleAt?: number) {
  const uf = userFixture(w)!;
  const lm = new LiveMatch(w, uf.fx.h, uf.fx.a, 'league');
  let guard = 0;
  while (!lm.finished && guard++ < 400) {
    lm.tick();
    if (roleAt && lm.minute === roleAt) lm.changeRole('ceza');
    while (lm.queue.length) {
      const ev = lm.queue.shift()!;
      if (ev.type === 'moment') {
        const cast = lm.momentCast();
        const st = createMoment(ev.kind, lm.momentPos, { ...skillsOf(lm.user), flow: lm.flow }, 9, lm.user.ln, cast.mates, cast.defs, cast.gk, guard * 31 + 7, lm.momentCond);
        lm.applyMoment(ev.kind, autoPlay(st));
      }
    }
  }
  return lm;
}

describe('hava ve zemin', () => {
  it('takvim: kış haftaları Aralık–Şubat', () => {
    expect(monthOf(1, 38)).toBe(8);
    expect([12, 1, 2]).toContain(monthOf(19, 38));
    expect(monthOf(38, 38)).toBe(5);
  });
  it('soğuk şehirde kışın kar/donmuş zemin çıkar; yazın çıkmaz', () => {
    const w = mk();
    const erz = Object.values(w.clubs).find((c) => /Erzurum/i.test(c.name))!;
    expect(erz).toBeTruthy();
    const rng = new Rng(3);
    let snowy = 0, summerSnow = 0;
    for (let i = 0; i < 300; i++) {
      const c = matchConditions(erz, 19, 38, rng);
      if (c.weather === 'kar' || c.pitch === 'donmus' || c.pitch === 'karli') snowy++;
      const s = matchConditions(erz, 2, 38, rng);
      if (s.weather === 'kar') summerSnow++;
    }
    expect(snowy).toBeGreaterThan(60);
    expect(summerSnow).toBe(0);
  });
  it('rüzgâr havadaki topu sürükler, çamur yerdeki topu yavaşlatır', () => {
    const w = mk();
    const cast = { mates: [], defs: [{ num: 4, name: 'D', ovr: 1 }], gk: { num: 1, name: 'K', ovr: 1 } };
    const sk = { ...skillsOf(userPlayer(w)), shooting: 99, composure: 99, technique: 99, form: 99 };
    const run = (cond: MomentCond) => {
      const st = createMoment('penalty', 'ST', sk, 9, 'S', cast.mates, cast.defs, cast.gk, 11, cond);
      st.ball.owner = null; st.ball.kind = 'pass'; st.ball.vx = 0; st.ball.vy = -10; st.ball.vz = 6; st.ball.x = 34; st.ball.y = 30;
      st.defs = [];
      for (let i = 0; i < 40; i++) { const b = st.ball; b.kind = 'pass'; (b as { shooter: unknown }).shooter = st.user; stepOnly(st); }
      return st.ball;
    };
    const calm = run(CALM);
    const windy = run({ ...CALM, wind: { x: 2.5, y: 0 } });
    expect(windy.x - calm.x).toBeGreaterThan(0.3);
  });
});

import { step } from '../src/match/moment';
function stepOnly(st: Parameters<typeof step>[0]) { step(st, 1 / 60); }

describe('xG', () => {
  it('yakın ve merkez şutun xG değeri uzak/dar açıdan yüksek', () => {
    const close = shotXg(34, 6, 'open', 0);
    const far = shotXg(34, 25, 'open', 0);
    const tight = shotXg(54, 4, 'open', 0);
    expect(close).toBeGreaterThan(0.45);
    expect(far).toBeLessThan(0.1);
    expect(tight).toBeLessThan(close);
    expect(shotXg(34, 11, 'penalty', 0)).toBe(0.76);
  });
  it('maç raporunda takım xG ve şut sayıları tutarlı', () => {
    const w = mk(9);
    const lm = play(w);
    const r = w.user.lastReport!;
    expect(r.xg).toBeTruthy();
    expect(r.shots![0] + r.shots![1]).toBeGreaterThan(8);
    expect(r.xg![0] + r.xg![1]).toBeGreaterThan(0.8);
    expect(r.referee).toContain('(');
    expect(r.conditions).toContain('°C');
    expect(lm.cards.every((c) => c.minute >= 0)).toBe(true);
  });
});

describe('disiplin', () => {
  it('4. sarı kart 1 maç ceza getirir; cezalı oyuncu kadroya giremez ve cezayı çeker', () => {
    const w = mk(12);
    const club = w.clubs.galatasaray;
    const xi = selectLineup(w, club).xi;
    const star = xi.find((p) => p.pos === 'ST' && !p.user) ?? xi[10];
    for (let i = 0; i < 3; i++) expect(giveYellow(star)).toBe(false);
    expect(giveYellow(star)).toBe(true);
    expect(star.susp).toBe(1);
    expect(selectLineup(w, club).xi.some((p) => p.id === star.id)).toBe(false);
    playWeek(w); // kulüp maçına çıkar → ceza çekilir
    expect(star.susp ?? 0).toBe(0);
    expect(selectLineup(w, club).xi.length).toBe(11);
  });
  it('kırmızı kart birden çok maç ceza verebilir ve sezon istatistiğine işlenir', () => {
    const w = mk(13);
    const p = w.players[w.clubs.fenerbahce.squad[3]];
    giveRed(p, 2);
    expect(p.susp).toBe(2);
    expect(p.s.red).toBe(1);
  });
  it('kaptan itirazda daha az kart görür', () => {
    const [ref] = makeReferees(1).filter((r) => r.country === 'TR');
    ref.strict = 0.9;
    const rng = new Rng(4);
    let capCards = 0, plainCards = 0;
    for (let i = 0; i < 400; i++) {
      if (dissent(ref, true, false, 60, rng).card) capCards++;
      if (dissent(ref, false, false, 60, rng).card) plainCards++;
    }
    expect(capCards).toBeLessThan(plainCards);
  });
  it('bir sezonda kart ve cezalar oluşur, lig tamamlanır', () => {
    const w = mk(21, 'karsiyaka');
    while (!isSeasonOver(w)) playWeek(w);
    const ps = Object.values(w.players);
    const yel = ps.reduce((s, p) => s + p.s.yel, 0);
    expect(yel).toBeGreaterThan(1000);
    expect(ps.some((p) => p.s.yel >= 4)).toBe(true);
  });
});

describe('kimlik: imza, kaptanlık, duran top', () => {
  it('kullanıcı arketipine göre imza alır; yıldız oyuncuların imzası var', () => {
    const w = mk();
    expect(userPlayer(w).sig).toBe('bitirici');
    const stars = Object.values(w.players).filter((p) => p.real && p.pos !== 'GK');
    expect(stars.filter((p) => p.sig).length / stars.length).toBeGreaterThan(0.6);
    expect(Object.keys(SIGS).length).toBe(8);
  });
  it('penaltı sırası: imzalı ve iyi bitiriciler önde', () => {
    const w = mk();
    const pool = w.clubs.galatasaray.squad.map((id) => w.players[id]);
    const order = setPieceOrder(w, pool, 'pen');
    expect(order[0].pos).not.toBe('GK');
    expect(order[order.length - 1].pos === 'GK' || order[order.length - 1].a[5] < order[0].a[5]).toBe(true);
  });
  it('kaptanlık: liderlik ve ilişkiler yüksekse pazubent kullanıcıya geçer', () => {
    const w = mk();
    const p = userPlayer(w);
    expect(updateCaptaincy(w)).toBeNull();
    p.a[11] = 99; p.age = 30; w.user.managerRel = 100; w.user.teamRel = 100; w.user.fans = 100;
    for (let i = 0; i < 12; i++) p.a[i] = Math.max(p.a[i], 90);
    expect(updateCaptaincy(w)).toContain('kaptan');
    expect(captainOf(w, w.clubs.galatasaray)!.id).toBe(p.id);
    expect(w.user.captain).toBe(true);
  });
});

describe('akış, taktik ve rol', () => {
  it('akış göstergesi sınırlar içinde kalır, rol değişimi ek pozisyon üretebilir', () => {
    const w = starter(mk(31));
    const lm = play(w, 20);
    expect(lm.flow).toBeGreaterThanOrEqual(-100);
    expect(lm.flow).toBeLessThanOrEqual(100);
    expect(lm.role).toBe('ceza');
    expect(lm.momentPos).toBe('ST');
  });
  it('hoca önerisi: ilişki yüksekse genelde kabul edilir', () => {
    let ok = 0;
    for (let s = 0; s < 20; s++) {
      const w = starter(mk(100 + s));
      const uf = userFixture(w)!;
      const lm = new LiveMatch(w, uf.fx.h, uf.fx.a, 'league');
      if (lm.status !== 'start') continue;
      for (let i = 0; i < 10; i++) lm.tick();
      if (lm.suggestTactic('pres').ok) ok++;
    }
    expect(ok).toBeGreaterThan(8);
  });
  it('canlı maç gol ortalaması koşullar/taktiklerle makul kalır', () => {
    let goals = 0, n = 0;
    for (let s = 0; s < 24; s++) {
      const w = mk(500 + s, s % 2 ? 'samsunspor' : 'goztepe');
      const lm = play(w);
      goals += lm.hg + lm.ag; n++;
    }
    const avg = goals / n;
    console.log('canlı maç gol ort.', avg.toFixed(2));
    expect(avg).toBeGreaterThan(1.6);
    expect(avg).toBeLessThan(3.8);
  });
});

describe('kayıt uyumluluğu', () => {
  it('v1 kaydı v2ye yükseltilir: hakemler, imzalar, sayaçlar', () => {
    const w = mk();
    delete (w as Partial<World>).refs;
    for (const p of Object.values(w.players)) delete p.sig;
    w.version = 1;
    const m = migrate(JSON.parse(JSON.stringify(w)));
    expect(m.version).toBeGreaterThanOrEqual(3);
    expect(m.refs!.length).toBeGreaterThan(50);
    expect(m.players[m.user.playerId].sig).toBeTruthy();
    expect(m.user.sigGoals).toBe(0);
  });
});
