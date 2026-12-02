import { describe, it, expect } from 'vitest';
import { generateWorld, userPlayer } from '../src/engine/worldGen';
import { playWeek, isSeasonOver, endSeason } from '../src/engine/season';
import {
  dynamicValue, ensureMarket, bosmanWindow, negotiate, clubAccepts, forceMove, proposeSwap, enrichOffer, updateCoefficients, rankCountries,
  setGoals, evaluateGoals, facilityInvestments, trainFacMul, medInjuryMul, payBonuses, wageFor, interest,
} from '../src/engine/market';
import { acceptOffer, generateUserOffers } from '../src/engine/career';
import { standings } from '../src/engine/fixtures';
import { migrate } from '../src/storage/saves';
import { ovr } from '../src/engine/ratings';
import { Rng } from '../src/core/rng';
import type { Offer, World } from '../src/core/types';

const mk = (seed = 5, clubId = 'galatasaray') => generateWorld({ fn: 'Can', ln: 'Yıldız', nat: 'TR', pos: 'ST', archetype: 'bitirici', clubId, seed, difficulty: 'normal' });
const boost = (w: World, v = 80) => { const p = userPlayer(w); for (let i = 0; i < 12; i++) p.a[i] = Math.max(p.a[i], v); return p; };

describe('Avrupa ikinci ligleri', () => {
  it('her Avrupa liginin 2. basamağı kurulur; sezon sonu terfi/düşme yapılır', () => {
    const w = mk(3);
    const eng2 = w.leagues.find((l) => l.id === 'eng2')!;
    expect(eng2.tier).toBe(2);
    expect(w.leagues.find((l) => l.id === 'eng')!.relegate).toBe(3);
    const names = Object.values(w.clubs).filter((c) => c.league === 'eng2').map((c) => c.name);
    expect(names.length).toBe(20);
    expect(new Set(Object.values(w.clubs).map((c) => c.name)).size).toBe(Object.keys(w.clubs).length);
    while (!isSeasonOver(w)) playWeek(w);
    const top3 = standings(w.ls.eng2).slice(0, 3).map((r) => r.club);
    const bottom = standings(w.ls.eng).slice(-3).map((r) => r.club);
    const s = endSeason(w);
    for (const id of top3) expect(w.clubs[id].league).toBe('eng');
    for (const id of bottom) expect(w.clubs[id].league).toBe('eng2');
    expect(s.relegated.some((r) => r.to === 'EFL Championship')).toBe(true);
    expect(s.market).toBeDefined();
  });
});

describe('piyasa değeri ve maaş', () => {
  it('performans ve kalan sözleşme değeri etkiler', () => {
    const w = mk(4);
    const p = boost(w, 75);
    p.contract = w.season + 3;
    const v0 = dynamicValue(w, p);
    p.s.apps = 10; p.s.rSum = 80; p.s.goals = 9;
    expect(dynamicValue(w, p)).toBeGreaterThan(v0);
    p.contract = w.season;
    w.week = w.maxWeek - 2;
    expect(dynamicValue(w, p)).toBeLessThan(dynamicValue(w, { ...p, contract: w.season + 3 }));
  });
  it('büyük kulüp ve güçlü lig daha yüksek maaş öder', () => {
    const w = mk(5);
    const p = boost(w, 75);
    expect(wageFor(w, p, w.clubs['real-madrid'])).toBeGreaterThan(wageFor(w, p, w.clubs.karsiyaka));
  });
});

describe('Bosman ön anlaşması', () => {
  it('son 6 ayda teklif gelir; kabul edilince sezon sonunda bedelsiz transfer', () => {
    const w = mk(6);
    const p = boost(w, 78);
    w.user.fame = 60;
    p.contract = w.season;
    let saw = false;
    while (!isSeasonOver(w)) {
      if (bosmanWindow(w)) saw = true;
      const b = w.user.offers.find((o) => o.bosman);
      if (b && !w.market!.preAgreed) { acceptOffer(w, b.id); }
      playWeek(w);
    }
    expect(saw).toBe(true);
    const pa = w.market!.preAgreed;
    expect(pa).toBeTruthy();
    const target = pa!.club;
    const money0 = w.user.money;
    endSeason(w);
    expect(p.club).toBe(target);
    expect(p.contract).toBeGreaterThan(w.season);
    expect(w.user.money).toBeGreaterThanOrEqual(money0);
    expect(w.market!.preAgreed).toBeNull();
  });
});

describe('pazarlık', () => {
  const offer = (w: World): Offer => {
    const c = Object.values(w.clubs).find((x) => x.league === 'tr1' && x.id !== userPlayer(w).club)!;
    const o = enrichOffer(w, { id: w.nextId++, club: c.id, type: 'transfer', wage: 20000, years: 3, fee: 0, expires: w.week + 4 }, new Rng(1));
    o.patience = 2;
    w.user.offers.push(o);
    return o;
  };
  it('makul talep kabul edilir, aşırı talep masadan kaldırır', () => {
    const w = mk(7);
    boost(w, 70);
    const o = offer(w);
    const r = negotiate(w, o.id, { wage: Math.round(o.wage * 1.05), years: 3 });
    expect(r.result).toBe('kabul');
    const o2 = offer(w);
    const r2 = negotiate(w, o2.id, { wage: o2.wage * 4, years: 3 });
    expect(r2.result).toBe('red');
    expect(w.user.offers.find((x) => x.id === o2.id)).toBeUndefined();
  });
  it('orta talep karşı teklif getirir; sabır biter', () => {
    const w = mk(8);
    boost(w, 60);
    const o = offer(w);
    const club = w.clubs[o.club];
    const lim = 1.08 + interest(w, club) * 0.3;
    const r = negotiate(w, o.id, { wage: Math.round(o.wage * (lim + 0.3)), years: 3 });
    expect(r.result).toBe('karsi');
    expect(o.patience).toBe(1);
  });
});

describe('kulüp kararı, bastırma ve takas', () => {
  it('düşük bonservisi kulüp reddeder; bastırma ilişkileri düşürür; takas paketi değerlendirilir', () => {
    const w = mk(9);
    const p = boost(w, 88);
    p.contract = w.season + 3;
    p.value = dynamicValue(w, p);
    const buyer = w.clubs['real-madrid'];
    const off: Offer = enrichOffer(w, { id: w.nextId++, club: buyer.id, type: 'transfer', wage: 90000, years: 4, fee: Math.round(p.value * 0.5), expires: w.week + 4 }, new Rng(3));
    w.user.offers.push(off);
    expect(clubAccepts(w, off)).toBe(false);
    const res = acceptOffer(w, off.id);
    expect(off.status).toBe('clubRejected');
    expect(res).toContain('az buldu');
    expect(p.club).toBe('galatasaray');
    const sw = proposeSwap(w, off.id);
    expect(sw.text.length).toBeGreaterThan(5);
    if (!sw.ok) {
      const rel = w.user.managerRel;
      const f = forceMove(w, off.id);
      expect(w.user.managerRel).toBeLessThan(rel);
      if (f.ok) { acceptOffer(w, off.id); expect(p.club).toBe('real-madrid'); }
    } else {
      const swapId = off.swap!;
      acceptOffer(w, off.id);
      expect(p.club).toBe('real-madrid');
      expect(w.players[swapId].club).toBe('galatasaray');
    }
  });
  it('sonraki satıştan pay: eski kulüp sonraki transferden pay alır', () => {
    const w = mk(10, 'karsiyaka');
    const p = boost(w, 70);
    p.age = 20;
    const M = ensureMarket(w);
    M.sellOn = { club: 'goztepe', pct: 20 };
    const b0 = w.clubs.goztepe.budget;
    const off: Offer = { id: w.nextId++, club: 'besiktas', type: 'transfer', wage: 15000, years: 4, fee: 2_000_000, expires: w.week + 4, forced: true, sellOn: 15 };
    w.user.offers.push(off);
    acceptOffer(w, off.id);
    expect(w.clubs.goztepe.budget).toBe(b0 + 400_000);
    expect(M.sellOn).toEqual({ club: 'karsiyaka', pct: 15 });
  });
  it('kiralık + satın alma opsiyonu: iyi sezonda kalıcı transfer', () => {
    const w = mk(11);
    const p = boost(w, 60);
    const loanClub = Object.values(w.clubs).find((c) => c.league === 'tr2')!;
    const off: Offer = { id: w.nextId++, club: loanClub.id, type: 'loan', wage: p.wage, years: 1, fee: 0, expires: w.week + 4, buyOption: 1_000_000 };
    w.user.offers.push(off);
    acceptOffer(w, off.id);
    expect(w.user.loanFrom).toBe('galatasaray');
    expect(w.market!.buyOption!.fee).toBe(1_000_000);
    p.s.apps = 20; p.s.rSum = 20 * 7.2;
    w.week = w.maxWeek + 1;
    endSeason(w);
    expect(p.club).toBe(loanClub.id);
    expect(w.user.loanFrom).toBeNull();
  });
  it('primler maç ve gol başına ödenir', () => {
    const w = mk(12);
    const M = ensureMarket(w);
    M.bonus = { goal: 1000, app: 200 };
    const p = userPlayer(w);
    const m0 = w.user.money;
    p.s.apps += 2; p.s.goals += 3;
    payBonuses(w);
    expect(w.user.money - m0).toBe(2 * 200 + 3 * 1000);
    payBonuses(w);
    expect(w.user.money - m0).toBe(3400);
  });
});

describe('tesisler, katsayı, hedefler', () => {
  it('tesis seviyeleri antrenman ve sakatlık çarpanını etkiler; kulüpler yatırım yapar', () => {
    const w = mk(13);
    const c = w.clubs.galatasaray;
    c.fac = { train: 5, med: 5, youth: 5 };
    expect(trainFacMul(w)).toBeGreaterThan(1.1);
    expect(medInjuryMul(w)).toBeLessThan(0.95);
    c.fac = { train: 1, med: 1, youth: 1 };
    expect(trainFacMul(w)).toBeLessThan(0.9);
    c.budget = 1e10;
    const lines = facilityInvestments(w, new Rng(1));
    const lv = c.fac.train + c.fac.med + c.fac.youth;
    expect(lv === 4 || lines.length === 0).toBe(true);
  });
  it('UEFA katsayısı Avrupa sonuçlarıyla değişir, kontenjan sıralamaya göre ayarlanır', () => {
    const w = mk(14);
    const M = ensureMarket(w);
    expect(rankCountries(w)[0]).toBe('EN');
    // Türkiye kulüpleri olağanüstü bir Avrupa sezonu geçirsin
    M.coef.TR = [30, 30, 30, 30, 30];
    updateCoefficients(w);
    const tr1 = w.leagues.find((l) => l.id === 'tr1')!;
    expect(tr1.coefRank).toBe(1);
    expect(tr1.europeSpots).toBe(7);
    expect(M.coef.EN.length).toBe(5);
  });
  it('kulüp hedefleri atanır ve sezon sonunda değerlendirilir', () => {
    const w = mk(15);
    setGoals(w);
    const tr1 = Object.values(w.clubs).filter((c) => c.league === 'tr1');
    expect(tr1.some((c) => c.goal!.kind === 'sampiyonluk')).toBe(true);
    expect(tr1.some((c) => c.goal!.kind === 'kumede')).toBe(true);
    expect(Object.values(w.clubs).filter((c) => c.league === 'tr2').some((c) => c.goal!.kind === 'terfi')).toBe(true);
    const tables: Record<string, string[]> = {};
    for (const l of w.leagues) tables[l.id] = Object.values(w.clubs).filter((c) => c.league === l.id).sort((a, b) => b.rep - a.rep).map((c) => c.id);
    const lines = evaluateGoals(w, new Rng(2), tables);
    expect(lines[0]).toContain('BAŞARILDI');
  });
});

describe('teklifler ve kayıt v6', () => {
  it('teklifler imza parası/prim/serbest kalma bedeli içerir', () => {
    const w = mk(16, 'karsiyaka');
    const p = boost(w, 70);
    p.s.apps = 15; p.s.rSum = 15 * 7.5; p.s.goals = 12;
    w.user.fame = 40;
    const offs = generateUserOffers(w, new Rng(4));
    const tr = offs.filter((o) => o.type === 'transfer');
    expect(tr.length).toBeGreaterThan(0);
    for (const o of tr) { expect(o.signOn).toBeGreaterThan(0); expect(o.status).toBe('open'); expect(o.wage).toBeGreaterThan(0); }
    expect(ovr(p)).toBeGreaterThan(50);
  });
  it('v5 kaydına Avrupa 2. ligleri ve piyasa eklenir', () => {
    const w = mk(17);
    for (let i = 0; i < 5; i++) playWeek(w);
    const old = JSON.parse(JSON.stringify(w)) as World;
    old.leagues = old.leagues.filter((l) => !l.id.endsWith('2') || l.id.startsWith('tr'));
    for (const l of old.leagues) if (l.pyramid && l.pyramid !== 'TR') { l.pyramid = null; l.relegate = 0; }
    for (const c of Object.values(old.clubs)) if (!old.leagues.some((l) => l.id === c.league)) { for (const id of c.squad) delete old.players[id]; delete old.clubs[c.id]; }
    for (const k of Object.keys(old.ls)) if (!old.leagues.some((l) => l.id === k)) delete old.ls[k];
    delete old.market;
    for (const c of Object.values(old.clubs)) { delete c.fac; delete c.goal; }
    old.version = 5;
    const m = migrate(old);
    expect(m.version).toBeGreaterThanOrEqual(6);
    expect(m.leagues.some((l) => l.id === 'ger2')).toBe(true);
    expect(m.ls.ger2.fixtures.filter((f) => f.w < m.week).every((f) => f.played)).toBe(true);
    expect(m.market).toBeTruthy();
    expect(Object.values(m.clubs).every((c) => c.fac && c.goal)).toBe(true);
    playWeek(m);
  });
});
