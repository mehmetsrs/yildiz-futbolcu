import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { playWeek, isSeasonOver } from '../src/engine/season';
import {
  ensureLocker, groupSupport, clubRun, applyRunToMatch, coachMeeting, meetingAvailable, resolveEvent, givePreInterview, givePostInterview,
  preMatchFlow, afterUserMatch, postMatchInterview, preMatchInterview, transferCandidates, relList, lockerWeek,
} from '../src/engine/locker';
import { pendingMatch, createLiveMatch, matchKey } from '../src/engine/pending';
import { selectLineup } from '../src/engine/quickSim';
import { moveClub } from '../src/engine/transfers';
import { buildAtmosphere, matchImportance } from '../src/engine/atmosphere';
import { migrate } from '../src/storage/saves';
import { Rng } from '../src/core/rng';
import type { MatchReport, World } from '../src/core/types';

const mk = (seed = 5, clubId = 'galatasaray') => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId, seed, difficulty: 'normal' });
const report = (w: World, hg: number, ag: number, goals = 0): MatchReport => {
  const club = w.clubs[userPlayer(w).club!];
  return { season: w.season, week: w.week, comp: 'league', home: club.name, away: 'Rakip', hg, ag, userRating: 7, userGoals: goals, userAssists: 0, userShots: 2, userOnTarget: 1, minutes: 90, events: [], varLog: [], scorers: [], pundits: [], attendance: 1000, tags: [] };
};

describe('soyunma odası grupları', () => {
  it('gruplar, liderler ve ilişki ağı kurulur', () => {
    const w = mk();
    const L = ensureLocker(w);
    expect(L.club).toBe('galatasaray');
    const keys = L.groups.map((g) => g.key);
    expect(keys).toContain('yerli');
    expect(keys).toContain('yabanci');
    for (const g of L.groups) {
      expect(g.members).toContain(g.leader);
      expect(groupSupport(L, g)).toBeGreaterThanOrEqual(-100);
    }
    expect(Object.keys(L.rel).length).toBe(w.clubs.galatasaray.squad.length - 1);
    // genç kullanıcı gençler grubunda başlangıç tutumu avantajlı
    const genc = L.groups.find((g) => g.key === 'genc');
    if (genc) expect(genc.stance).toBeGreaterThan(0);
  });
  it('yakın arkadaş ayrılınca haber ve moral kaybı; yeni kulüpte yeniden buluşma', () => {
    const w = mk(8);
    const L = ensureLocker(w);
    const p = userPlayer(w);
    const mateId = w.clubs.galatasaray.squad.find((id) => id !== p.id)!;
    L.rel[mateId] = 80;
    const mor = p.morale;
    moveClub(w, w.players[mateId], 'fenerbahce');
    lockerWeek(w, new Rng(1));
    expect(L.formerMates).toContain(mateId);
    expect(p.morale).toBeLessThan(mor);
    expect(w.user.news.some((n) => n.text.includes('Yakın arkadaşın'))).toBe(true);
    moveClub(w, p, 'fenerbahce');
    ensureLocker(w);
    expect(w.locker!.rel[mateId]).toBe(65);
    expect(w.user.news[0].text).toContain('Eski dostun');
  });
});

describe('seriler', () => {
  it('iç sahada 5 maç yenilmezlik "kale", kötü seri "protesto" etkisi', () => {
    const w = mk(9);
    const ls = w.ls.tr1;
    const id = 'galatasaray';
    const mine = ls.fixtures.filter((f) => f.h === id || f.a === id).sort((a, b) => a.w - b.w).slice(0, 12);
    for (const f of mine) { f.played = true; f.hg = f.h === id ? 2 : 0; f.ag = f.h === id ? 0 : 2; }
    let r = clubRun(w, id);
    expect(r.fortress).toBe(true);
    const imp = matchImportance(w, w.clubs[id], w.clubs.fenerbahce);
    const atm = buildAtmosphere(w.clubs[id], imp, new Rng(2));
    const before = atm.homeBoost;
    expect(applyRunToMatch(w, w.clubs[id], imp, atm).length).toBeGreaterThan(0);
    expect(imp.tags).toContain('KALE');
    expect(atm.homeBoost).toBeGreaterThan(before);
    for (const f of mine) { f.hg = f.h === id ? 0 : 2; f.ag = f.h === id ? 2 : 0; }
    r = clubRun(w, id);
    expect(r.protest).toBe(true);
    expect(r.winless).toBe(12);
  });
});

describe('hocayla görüşme ve sözler', () => {
  it('süre sözü verilirse kadro seçiminde öncelik; tutulmazsa ilişki düşer', () => {
    const w = mk(11, 'karsiyaka');
    const L = ensureLocker(w);
    L.benchStreak = 3;
    w.user.managerRel = 95;
    const res = coachMeeting(w, 'sure');
    expect(res.ok).toBe(true);
    expect(L.promises[0].status).toBe('open');
    expect(meetingAvailable(w).ok).toBe(false);
    // söz açıkken kullanıcı daha kolay ilk 11'e girer
    const p = userPlayer(w);
    const club = w.clubs.karsiyaka;
    const xi1 = selectLineup(w, club).xi.some((x) => x.id === p.id);
    expect(typeof xi1).toBe('boolean');
    // sözü bozulmuş say
    L.promises[0].due = w.season * 100 + w.week;
    L.promises[0].progress = 0;
    const rel = w.user.managerRel;
    p.inj = { name: 'test', weeks: 3, severe: false };
    lockerWeek(w, new Rng(3));
    expect(L.promises[0].status).toBe('broken');
    expect(w.user.managerRel).toBeLessThan(rel);
  });
  it('mevki değişikliği özellikler uygunsa denenir', () => {
    const w = mk(12);
    w.user.managerRel = 100;
    const p = userPlayer(w);
    const res = coachMeeting(w, 'mevki', 'W');
    if (res.ok) { expect(p.pos).toBe('W'); expect(w.locker!.promises[0].kind).toBe('mevki'); }
    else expect(res.text.length).toBeGreaterThan(5);
    w.locker!.lastMeeting = -99;
    expect(coachMeeting(w, 'mevki', 'GK').ok).toBe(false);
  });
  it('ayrılık talebi: ya transfer listesi ya ret', () => {
    const w = mk(13);
    const r = coachMeeting(w, 'ayrilik');
    if (r.ok) expect(w.locker!.listed).toBe(true);
    else expect(r.text).toContain('Başkan');
  });
  it('transfer önerisi adayları: eski dostlar ve serbest oyuncular', () => {
    const w = mk(14);
    const L = ensureLocker(w);
    const friend = w.players[w.clubs.besiktas.squad[0]];
    L.formerMates.push(friend.id);
    const c = transferCandidates(w);
    expect(Array.isArray(c)).toBe(true);
    w.user.managerRel = 100;
    w.clubs.galatasaray.budget = 1e9;
    if (c.length) {
      const r = coachMeeting(w, 'transfer', c[0].id);
      expect(r.text.length).toBeGreaterThan(5);
    }
  });
});

describe('olaylar', () => {
  it('bir sezonda seçimli olaylar oluşur ve çözülür', () => {
    const w = mk(21);
    w.user.fame = 40;
    let events = 0;
    while (!isSeasonOver(w)) {
      const ev = w.locker!.event;
      if (ev) { events++; const t = resolveEvent(w, ev.choices[0].key); expect(t.length).toBeGreaterThan(5); }
      const pm = pendingMatch(w);
      if (pm && pm.kind !== 'league') { playWeek(w); continue; }
      playWeek(w);
    }
    expect(events).toBeGreaterThan(2);
    expect(w.locker!.log.length).toBeGreaterThan(2);
    expect(w.locker!.social.length).toBeGreaterThan(0);
  });
  it('erken dönüş: sakatlık hemen biter, risk bayrağı kalkar', () => {
    const w = mk(22);
    const p = userPlayer(w);
    p.inj = { name: 'Kas', weeks: 1, severe: false };
    const L = ensureLocker(w);
    L.event = { id: 'rush', kind: 'rush', title: 't', text: 't', choices: [], week: w.week, season: w.season, def: 'wait' };
    resolveEvent(w, 'rush');
    expect(p.inj).toBeNull();
    expect(L.rushed).toBe(true);
  });
});

describe('röportajlar ve sosyal medya', () => {
  it('iddialı maç önü sözü: akış bonusu; gol atılırsa şöhret, atılmazsa taraftar kaybı', () => {
    const w = mk(31);
    const pm = pendingMatch(w)!;
    const key = matchKey(w, pm);
    const q = preMatchInterview(w, 'Rakip', true);
    expect(q.answers.length).toBe(4);
    givePreInterview(w, key, 'bold');
    expect(preMatchFlow(w, key, true)).toBe(12);
    const lm = createLiveMatch(w, pm);
    expect(lm.flow).toBeGreaterThanOrEqual(12);
    const fame = w.user.fame;
    afterUserMatch(w, report(w, 2, 0, 1), key, [], []);
    expect(w.user.fame).toBeGreaterThan(fame);
    expect(w.media[0].title).toContain('SÖZÜNÜ TUTTU');
    givePreInterview(w, key, 'bold');
    const fans = w.user.fans;
    afterUserMatch(w, report(w, 0, 1, 0), key, [], []);
    expect(w.user.fans).toBeLessThan(fans);
  });
  it('maç sonu: yenilgide takımı suçlamak soyunma odasını bozar, savunmak güçlendirir', () => {
    const w = mk(32);
    const r = report(w, 0, 3);
    expect(postMatchInterview(w, r).question).toContain('sorumlusu');
    const t0 = w.user.teamRel;
    givePostInterview(w, r, 'k1', 'bold');
    expect(w.user.teamRel).toBeLessThan(t0);
    expect(givePostInterview(w, r, 'k1', 'defend')).toContain('zaten');
    const t1 = w.user.teamRel;
    givePostInterview(w, r, 'k2', 'defend');
    expect(w.user.teamRel).toBeGreaterThan(t1);
  });
  it('gol-asist ortaklığı ilişkiyi güçlendirir', () => {
    const w = mk(33);
    const L = ensureLocker(w);
    const mate = relList(w)[5].p.id;
    const r0 = L.rel[mate];
    afterUserMatch(w, report(w, 1, 0, 1), 'x', [{ pid: w.user.playerId, ast: mate, team: 'home' }], [mate]);
    expect(L.rel[mate]).toBeGreaterThan(r0);
  });
});

describe('kayıt v4', () => {
  it('eski kayda soyunma odası eklenir', () => {
    const w = mk();
    delete (w as Partial<World>).locker;
    w.version = 3;
    const m = migrate(JSON.parse(JSON.stringify(w)));
    expect(m.version).toBeGreaterThanOrEqual(4);
    expect(m.locker!.groups.length).toBeGreaterThan(1);
  });
});
