import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { playWeek, isSeasonOver, endSeason } from '../src/engine/season';
import {
  clubLegends, legendCard, canJubilee, jubileeClub, allStars, retireUser, postOffers, startPost, applyPhilosophy, careerFilm, ensureLegacy, grantHonours, tierOf,
} from '../src/engine/legacy';
import { createLiveMatch, completePending, type PendingMatch } from '../src/engine/pending';
import { ensureChronicle } from '../src/engine/chronicle';
import { migrate } from '../src/storage/saves';
import type { World } from '../src/core/types';

const mk = (seed = 9) => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId: 'galatasaray', seed, difficulty: 'normal' });
/** 15 sezon aynı kulüpte geçmiş bir kariyer kurgular. */
function veteran(w: World, seasons = 15) {
  const p = userPlayer(w);
  for (let i = 0; i < seasons; i++) w.user.history.push({ season: `${2026 + i}-${String((27 + i) % 100).padStart(2, '0')}`, club: 'Galatasaray', league: 'Trendyol Süper Lig', apps: 32, goals: 14, assists: 6, avg: 7.1, ovr: 80, trophies: i % 3 === 0 ? ['Trendyol Süper Lig Şampiyonu'] : [] });
  p.c.apps = 32 * seasons; p.c.goals = 14 * seasons; p.age = 35;
  w.user.fans = 90; w.user.fame = 70;
  return p;
}
function runLive(lm: ReturnType<typeof createLiveMatch>) {
  let g = 0;
  while (!lm.finished && g++ < 800) { lm.tick(); lm.queue.length = 0; if (lm.shootout && !lm.shootout.done) { lm.simulateShootout(); lm.finish(); } }
  if (!lm.finished) lm.finish();
}

describe('efsane statüsü', () => {
  it('sadakat, gol ve kupalar kulüp efsane puanı üretir', () => {
    const w = mk();
    veteran(w);
    const top = clubLegends(w)[0];
    expect(top.club).toBe('Galatasaray');
    expect(top.score).toBeGreaterThanOrEqual(80);
    expect(tierOf(top.score)).toBe('EFSANE');
    const card = legendCard(w);
    expect(card.tier).toBe('EFSANE');
    const kisa = mk(10);
    kisa.user.history.push({ season: '2026-27', club: 'Galatasaray', league: 'Trendyol Süper Lig', apps: 10, goals: 1, assists: 0, avg: 6.5, ovr: 70, trophies: [] });
    expect(clubLegends(kisa)[0].score).toBeLessThan(40);
  });
  it('onurlar: forma numarası, tribün, müze, heykel', () => {
    const w = mk();
    veteran(w);
    const lines = grantHonours(w);
    const L = ensureLegacy(w);
    expect(lines.length).toBeGreaterThanOrEqual(4);
    expect(L.retiredNumber).toBeTruthy();
    expect(L.honours.some((h) => h.includes('heykel'))).toBe(true);
  });
});

describe('jübile maçı', () => {
  it('Yıldızlar Karması kurulur; jübile canlı oynanır, onurlar ve albüm kartı verilir', () => {
    const w = mk();
    veteran(w);
    expect(canJubilee(w)).toBe(true);
    const club = jubileeClub(w)!;
    expect(club.id).toBe('galatasaray');
    const as = allStars(w, club);
    expect(as.lineup.xi.length).toBe(11);
    expect(as.homeLineup.xi.some((p) => p.user)).toBe(true);
    const appsBefore = userPlayer(w).s.apps;
    const pm: PendingMatch = { kind: 'jubilee', title: 'Jübile', homeId: club.id, awayId: 'yildizlar-karmasi' };
    const lm = createLiveMatch(w, pm);
    expect(lm.status).toBe('start');
    expect(lm.atm.fill).toBe(1);
    expect(lm.momentMinutes).toContain(88);
    runLive(lm);
    completePending(w, pm, lm);
    expect(ensureLegacy(w).jubilee).toBeTruthy();
    expect(w.user.fans).toBe(100);
    expect(ensureChronicle(w).album[0].kind).toBe('jubile');
    expect(userPlayer(w).s.apps).toBe(appsBefore); // jübile istatistiğe yazılmaz
    expect(canJubilee(w)).toBe(false);
  });
});

describe('emeklilik ve futbol sonrası', () => {
  it('emekli oyuncu kulüpsüz kalır, YZ imzalayamaz, milli takıma çağrılmaz; dünya dönmeye devam eder', () => {
    const w = mk();
    veteran(w, 6);
    retireUser(w);
    const p = userPlayer(w);
    expect(w.user.retired).toBe(true);
    expect(p.club).toBeNull();
    expect(w.freeAgents).not.toContain(p.id);
    const hist = w.user.history.length;
    let g = 0;
    while (!isSeasonOver(w) && g++ < 80) playWeek(w);
    endSeason(w);
    expect(p.club).toBeNull();
    expect(w.user.history.length).toBe(hist);
    expect(w.user.offers.length).toBe(0);
    expect(w.national!.called).toBe(false);
    expect(w.players[p.id]).toBeTruthy();
  });
  it('teklifler şöhrete göre gelir; teknik direktörlükte sezon oynanır ve değerlendirilir', () => {
    const w = mk();
    veteran(w, 8);
    retireUser(w);
    const offers = postOffers(w);
    expect(offers.some((o) => o.role === 'teknik')).toBe(true);
    expect(offers.some((o) => o.role === 'yorumcu')).toBe(true);
    expect(offers[offers.length - 1].role).toBe('emekli');
    const coach = offers.find((o) => o.role === 'teknik')!;
    startPost(w, coach);
    const club = w.clubs[coach.club!];
    expect(club.staff.coach).toContain('Yıldız');
    applyPhilosophy(w, 'hucum');
    const m0 = w.user.money;
    let g = 0;
    while (!isSeasonOver(w) && g++ < 80) playWeek(w);
    const s = endSeason(w);
    expect(w.user.money).toBeGreaterThan(m0);
    const post = ensureLegacy(w).post!;
    expect(post.seasons.length).toBe(1);
    expect(s.market![0]).toBe(post.seasons[0].text);
  });
  it('sportif direktör yıldız transferi yapar; altyapı antrenörü genç yetenek çıkarır', () => {
    const w = mk();
    veteran(w, 8);
    retireUser(w);
    startPost(w, { role: 'sportif', club: 'galatasaray', text: '' });
    w.clubs.galatasaray.budget = 2e8;
    const sq = w.clubs.galatasaray.squad.length;
    expect(applyPhilosophy(w, 'yildiz')).toContain('Yıldız transferi');
    expect(w.clubs.galatasaray.squad.length).toBe(sq + 1);
    startPost(w, { role: 'altyapi', club: 'karsiyaka', text: '' });
    const n = w.clubs.karsiyaka.squad.length;
    expect(applyPhilosophy(w, 'genc')).toContain('gençler');
    expect(w.clubs.karsiyaka.squad.length).toBe(n + 2);
  });
  it('kariyer filmi tüm sezonları kronolojik sunar', () => {
    const w = mk();
    veteran(w, 5);
    const f = careerFilm(w);
    expect(f.length).toBe(7);
    expect(f[1].title).toBe('2026-27');
  });
});

describe('kayıt v8', () => {
  it('eski kayda efsane durumu eklenir', () => {
    const w = mk();
    delete (w as Partial<World>).legacy;
    w.version = 7;
    const m = migrate(JSON.parse(JSON.stringify(w)));
    expect(m.version).toBeGreaterThanOrEqual(8);
    expect(m.legacy!.honours).toEqual([]);
  });
});
