import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { playWeek, isSeasonOver, endSeason } from '../src/engine/season';
import {
  ensureLife, injuryMul, userInjury, lifeAfterMatch, lifeWeek, momentSkills, invest, sellInvestment, deposit, withdraw, netWorth,
  sponsorAudit, trainWeakness, weakest, offSeasonPhase, offSeasonChoice, setMentee, rehabSession, TRAITS, chronicSignal,
} from '../src/engine/life';
import { skillsOf } from '../src/match/moment';
import { migrate } from '../src/storage/saves';
import { Rng } from '../src/core/rng';
import type { World } from '../src/core/types';

const mk = (seed = 5, clubId = 'galatasaray') => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId, seed, difficulty: 'normal' });

describe('birikimli sakatlık riski', () => {
  it('yük, stres, gece hayatı ve kronik bölge riski artırır; Demir Adam azaltır', () => {
    const w = mk();
    const L = ensureLife(w);
    L.load = 10; L.stress = 10; L.nightlife = 0;
    const low = injuryMul(w);
    L.load = 90; L.stress = 80; L.nightlife = 60; L.chronic.push({ zone: 'Diz', level: 2 });
    const high = injuryMul(w);
    expect(high).toBeGreaterThan(low * 2);
    L.traits.push('demir');
    expect(injuryMul(w)).toBeLessThan(high);
    expect(chronicSignal(w, true)).toContain('Diz');
  });
  it('eski bölge nükseder ve kronikleşir', () => {
    const w = mk(2);
    const L = ensureLife(w);
    L.chronic.push({ zone: 'Hamstring', level: 1 });
    const rng = new Rng(7);
    let relapse = 0;
    for (let i = 0; i < 60; i++) if (userInjury(w, rng).name.includes('nüksetti')) relapse++;
    expect(relapse).toBeGreaterThan(10);
    expect(L.chronic.find((c) => c.zone === 'Hamstring')!.level).toBeGreaterThan(1);
  });
  it('sezon boyunca yük birikir ve dinlenmeyle düşer; sezon tamamlanır', () => {
    const w = mk(3, 'karsiyaka');
    const p = userPlayer(w);
    for (let i = 0; i < 12; i++) p.a[i] = Math.max(p.a[i], 85);
    w.user.managerRel = 100;
    const L = ensureLife(w);
    let peak = 0;
    while (!isSeasonOver(w)) { playWeek(w); peak = Math.max(peak, L.load); }
    expect(peak).toBeGreaterThan(20);
    expect(L.load).toBeLessThanOrEqual(100);
  });
});

describe('rehabilitasyon ve korku eşiği', () => {
  it('ağır sakatlık bitince rehab başlar; korku ikili mücadele becerisini düşürür ve maçlarla azalır', () => {
    const w = mk(4);
    const p = userPlayer(w);
    p.inj = { name: 'Ön çapraz bağ yırtığı', weeks: 1, severe: true };
    lifeWeek(w, new Rng(1));
    const L = ensureLife(w);
    expect(L.rehab).not.toBeNull();
    const base = skillsOf(p);
    const s = momentSkills(w, base, 'open');
    expect(s.strength).toBeLessThan(base.strength);
    const f0 = L.rehab!.fear;
    lifeAfterMatch(w, 30, 6.5, [{ kind: 'open', outcome: 'goal', scorer: 'user', dribbles: 1 }]);
    expect(L.rehab!.fear).toBeLessThan(f0);
    for (let i = 0; i < 6; i++) lifeAfterMatch(w, 90, 7.5, [{ kind: 'open', outcome: 'goal', scorer: 'user', dribbles: 2 }]);
    expect(L.rehab).toBeNull();
    expect(w.user.news.some((n) => n.text.includes('Korkuyu yendin'))).toBe(true);
  });
  it('fizyoterapi kronik bölgeyi iyileştirir', () => {
    const w = mk(5);
    const L = ensureLife(w);
    L.chronic.push({ zone: 'Bel', level: 1 });
    rehabSession(w);
    expect(L.chronic[0].level).toBeLessThan(1);
  });
});

describe('özel yetenekler ve antrenman', () => {
  it('frikik golleri Frikik Ustası yeteneğini açar ve becerilere yansır', () => {
    const w = mk(6);
    const L = ensureLife(w);
    for (let i = 0; i < TRAITS.frikik.need; i++) lifeAfterMatch(w, 90, 7, [{ kind: 'freekick', outcome: 'goal', scorer: 'user', dribbles: 0 }]);
    expect(L.traits).toContain('frikik');
    const base = skillsOf(userPlayer(w));
    expect(momentSkills(w, base, 'freekick').shooting).toBeGreaterThan(base.shooting);
    expect(momentSkills(w, base, 'open').shooting).toBe(base.shooting);
  });
  it('zayıf yön çalışması en zayıf özellikleri geliştirir', () => {
    const w = mk(7);
    const p = userPlayer(w);
    const ws = weakest(p);
    const before = ws.map((i) => p.a[i]);
    for (let k = 0; k < 4; k++) { w.user.trainedThisWeek = false; trainWeakness(w); }
    expect(ws.some((i, j) => p.a[i] > before[j])).toBe(true);
  });
  it('mentorluk: 28 yaş altı yapamaz, sonrası genç oyuncuyu çalıştırır', () => {
    const w = mk(8);
    const p = userPlayer(w);
    const young = w.clubs.galatasaray.squad.map((id) => w.players[id]).find((m) => !m.user && m.age <= 21);
    if (!young) return;
    expect(setMentee(w, young.id)).toContain('28');
    p.age = 30;
    expect(setMentee(w, young.id)).toContain('öğrencin');
    expect(ensureLife(w).mentee).toBe(young.id);
  });
});

describe('kişisel finans ve sponsor', () => {
  it('vadeli hesap faiz getirir; yatırımlar alınır/satılır; net servet hesaplanır', () => {
    const w = mk(9);
    w.user.money = 1_000_000;
    deposit(w, 500_000);
    const L = ensureLife(w);
    expect(L.savings).toBe(500_000);
    lifeWeek(w, new Rng(2));
    expect(L.savings).toBeGreaterThan(500_000);
    expect(invest(w, 'ev_daire')).toContain('yatırımı');
    const cash = w.user.money;
    for (let i = 0; i < 8; i++) lifeWeek(w, new Rng(10 + i));
    expect(w.user.money).toBeGreaterThan(cash); // kira geliri
    const nw = netWorth(w);
    expect(nw).toBeGreaterThan(900_000);
    expect(sellInvestment(w, L.investments[0].id)).toContain('satıldı');
    withdraw(w, 100_000);
    expect(L.savings).toBeLessThan(500_000);
  });
  it('sponsor şartı iki denetimde ihlal edilirse fesih', () => {
    const w = mk(10);
    const p = userPlayer(w);
    w.user.sponsors.push({ id: 'x', brand: 'Test Marka', weekly: 1000, until: w.season, req: 'Formunu 50 üzerinde tut' });
    p.form = 20;
    sponsorAudit(w, new Rng(1));
    expect(w.user.sponsors.length).toBe(1);
    sponsorAudit(w, new Rng(1));
    expect(w.user.sponsors.length).toBe(0);
    expect(w.user.news[0].text).toContain('feshetti');
  });
});

describe('sezon arası', () => {
  it('yaz arası seçimi bir kez yapılır; kamp yükü sıfırlar; hazırlık maçları oynanır', () => {
    const w = mk(11);
    w.user.money = 100_000;
    expect(offSeasonPhase(w)).toBe('yaz');
    const L = ensureLife(w);
    L.load = 60;
    offSeasonChoice(w, 'kamp');
    expect(L.load).toBe(0);
    expect(offSeasonPhase(w)).toBeNull();
    while (!isSeasonOver(w)) playWeek(w);
    endSeason(w);
    expect(L.friendlies.length).toBe(3);
    expect(offSeasonPhase(w)).toBe('yaz');
  });
  it('kış arası ikinci yarı başında açılır', () => {
    const w = mk(12);
    ensureLife(w).offDone = `${w.season}-yaz`;
    while (w.week < Math.floor(w.maxWeek / 2) + 1) playWeek(w);
    expect(offSeasonPhase(w)).toBe('kis');
    w.user.money = 100_000;
    offSeasonChoice(w, 'aile');
    expect(offSeasonPhase(w)).toBeNull();
  });
});

describe('kayıt v5', () => {
  it('eski kayda yaşam durumu eklenir', () => {
    const w = mk();
    delete (w as Partial<World>).life;
    w.version = 4;
    const m = migrate(JSON.parse(JSON.stringify(w)));
    expect(m.version).toBeGreaterThanOrEqual(5);
    expect(m.life!.load).toBeGreaterThanOrEqual(0);
  });
});
