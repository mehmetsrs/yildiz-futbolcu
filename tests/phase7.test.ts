import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { playWeek, isSeasonOver, endSeason } from '../src/engine/season';
import { ensureChronicle, chronicleMatch, checkBadges, timeline, CHALLENGES, markFirst } from '../src/engine/chronicle';
import { importRoster, parseRoster } from '../src/engine/importer';
import { pendingMatch, createLiveMatch, completePending } from '../src/engine/pending';
import { ovr } from '../src/engine/ratings';
import { migrate } from '../src/storage/saves';
import type { MatchReport, World } from '../src/core/types';

const mk = (o: Partial<Parameters<typeof generateWorld>[0]> = {}) => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId: 'karsiyaka', seed: 7, difficulty: 'normal', ...o });
const rep = (w: World, over: Partial<MatchReport> = {}): MatchReport => ({ season: w.season, week: w.week, comp: 'league', home: 'Biz', away: 'Onlar', hg: 3, ag: 2, userRating: 8.4, userGoals: 3, userAssists: 1, userShots: 5, userOnTarget: 4, minutes: 90, events: [], varLog: [], scorers: [], pundits: [], attendance: 1, tags: [], ...over });

describe('başlangıç senaryoları', () => {
  it('harika çocuk 16 yaşında yüksek potansiyelle, tecrübeli 27 yaşında güçlü başlar', () => {
    const y = mk({ scenario: 'yetenek' });
    expect(userPlayer(y).age).toBe(16);
    expect(userPlayer(y).pot).toBeGreaterThanOrEqual(96);
    const t = mk({ scenario: 'tecrubeli', clubId: 'galatasaray' });
    const p = userPlayer(t);
    expect(p.age).toBe(27);
    expect(ovr(p)).toBeGreaterThan(ovr(userPlayer(mk({ clubId: 'galatasaray' }))));
    expect(t.user.money).toBe(150_000);
    expect(ensureChronicle(t).scenario).toBe('tecrubeli');
  });
  it('kendi kulübünü kur: ligin en zayıf kulübü senin adın ve renklerinle yeniden doğar', () => {
    const w = mk({ ownClub: { name: 'Yıldız Spor', short: 'yld', c1: '#ff0000', c2: '#ffffff', league: 'tr5a' } });
    const c = w.clubs[userPlayer(w).club!];
    expect(c.name).toBe('Yıldız Spor');
    expect(c.short).toBe('YLD');
    expect(c.league).toBe('tr5a');
    expect(c.col).toEqual(['#ff0000', '#ffffff']);
    expect(ensureChronicle(w).scenario).toBe('kendi');
  });
});

describe('kariyer albümü ve ilkler', () => {
  it('hat-trick, son dakika golü ve derbi golü albüme kart olarak eklenir; ilkler işaretlenir', () => {
    const w = mk();
    const id = w.user.playerId;
    chronicleMatch(w, rep(w, { tags: ['DERBİ'] }), [{ minute: 10, pid: id, team: 'home' }, { minute: 40, pid: id, team: 'home' }, { minute: 60, pid: 1, team: 'away' }, { minute: 70, pid: 1, team: 'away' }, { minute: 89, pid: id, team: 'home' }], 'home');
    const C = ensureChronicle(w);
    expect(C.firsts.mac).toBeTruthy();
    expect(C.firsts.gol).toBeTruthy();
    expect(C.firsts.hattrick).toBeTruthy();
    expect(C.firsts.derbi).toBeTruthy();
    expect(C.album.some((a) => a.kind === 'son')).toBe(true);
    expect(C.album.some((a) => a.kind === 'derbi')).toBe(true);
    expect(C.album[0].timeline.length).toBe(5);
    expect(C.records.derbyGoals).toBe(3);
    expect(markFirst(w, 'gol', 'tekrar')).toBe(false);
  });
  it('canlı maç ve tam sezon: form grafiği, günlük, zaman tüneli dolar', () => {
    const w = mk();
    const p = userPlayer(w);
    for (let i = 0; i < 12; i++) p.a[i] = Math.max(p.a[i], 80);
    w.user.managerRel = 100;
    let guard = 0;
    while (!isSeasonOver(w) && guard++ < 80) {
      const pm = pendingMatch(w);
      if (pm && pm.kind !== 'league') { const lm = createLiveMatch(w, pm); while (!lm.finished) { lm.tick(); lm.queue.length = 0; if (lm.shootout && !lm.shootout.done) { lm.simulateShootout(); lm.finish(); } } completePending(w, pm, lm); continue; }
      playWeek(w);
    }
    endSeason(w);
    const C = ensureChronicle(w);
    expect(C.formLog.length).toBeGreaterThan(5);
    expect(C.diary.length).toBeGreaterThan(0);
    expect(C.diary[0].entries.some((e) => e.text.startsWith('Sezon özeti'))).toBe(true);
    expect(timeline(w).length).toBeGreaterThan(0);
    expect(C.firsts.mac).toBeTruthy();
  });
});

describe('rozetler', () => {
  it('koşul sağlanınca rozet bir kez verilir ve şöhret kazandırır', () => {
    const w = mk();
    const p = userPlayer(w);
    p.c.goals = 100;
    const fame = w.user.fame;
    const got = checkBadges(w);
    expect(got).toContain('Asırlık Golcü');
    expect(w.user.fame).toBeGreaterThan(fame);
    expect(checkBadges(w)).not.toContain('Asırlık Golcü');
    expect(CHALLENGES.length).toBeGreaterThanOrEqual(12);
  });
});

describe('kadro içe aktarma', () => {
  it('CSV: yeni oyuncu eklenir, var olan güncellenir/transfer edilir, kulüp adı değişir', () => {
    const w = mk();
    const r = importRoster(w, `Kulüp;Ad Soyad;POZ;DoğumYılı;Ülke;OVR
Galatasaray;Deneme Oyuncu;CM;2002;TR;81
Fenerbahçe;Victor Osimhen;ST;1998;NG;88
Göztepe;Hatalı;XX;2000;TR;70
#kulup;Karşıyaka;Karşıyaka SK;KSK`);
    expect(r.added).toBe(1);
    expect(r.updated).toBe(1);
    expect(r.moved).toBe(1);
    expect(r.renamed).toBe(1);
    expect(r.errors.length).toBe(1);
    const os = Object.values(w.players).find((p) => p.ln === 'Osimhen')!;
    expect(os.club).toBe('fenerbahce');
    expect(Math.abs(ovr(os) - 88)).toBeLessThanOrEqual(2);
    const np = Object.values(w.players).find((p) => p.ln === 'Oyuncu' && p.fn === 'Deneme')!;
    expect(np.club).toBe('galatasaray');
    expect(w.clubs.karsiyaka.name).toBe('Karşıyaka SK');
  });
  it('JSON formatı ve hatalı içerik', () => {
    expect(parseRoster('{ "players": [{ "club": "Galatasaray", "name": "A B", "pos": "GK", "born": 2000, "nat": "TR", "ovr": 70 }] }').players.length).toBe(1);
    expect(parseRoster('{bozuk').errors.length).toBe(1);
  });
});

describe('kayıt v7', () => {
  it('eski kayda tarihçe eklenir', () => {
    const w = mk();
    delete (w as Partial<World>).chronicle;
    w.version = 6;
    const m = migrate(JSON.parse(JSON.stringify(w)));
    expect(m.version).toBeGreaterThanOrEqual(7);
    expect(m.chronicle!.album).toEqual([]);
  });
});
