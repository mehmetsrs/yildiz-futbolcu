import { enrichOffer, acceptBosman, clubAccepts, swapValue, onUserTransfer, ensureMarket, trainFacMul } from './market';
import { A, type AttrKey, type Offer, type Sponsor, type World } from '../core/types';
import { Rng } from '../core/rng';
import { clamp, money } from '../core/util';
import { clubTargetOvr, ovr, ovrFor, weeklyWage } from './ratings';
import { userClub, userPlayer } from './worldGen';
import { moveClub } from './transfers';

export const TRAINING: Record<string, { label: string; attrs: AttrKey[] }> = {
  sut: { label: 'Şut & Bitiricilik', attrs: ['shooting', 'composure'] },
  pas: { label: 'Pas & Vizyon', attrs: ['passing', 'technique'] },
  calim: { label: 'Çalım & Top Sürme', attrs: ['dribbling', 'technique'] },
  fizik: { label: 'Fizik & Kondisyon', attrs: ['pace', 'stamina', 'strength'] },
  kafa: { label: 'Kafa & Hava Topu', attrs: ['heading', 'strength'] },
  savunma: { label: 'Savunma & Pozisyon', attrs: ['defending', 'composure'] },
  zihin: { label: 'Zihinsel & Liderlik', attrs: ['composure', 'leadership'] },
};

export type LifestyleCat = 'mulk' | 'araba' | 'deniz' | 'hava' | 'luks' | 'ekip';
export const CAT_TR: Record<LifestyleCat, string> = { mulk: '🏠 Mülkler', araba: '🚗 Arabalar', deniz: '🛥️ Deniz', hava: '🚁 Hava', luks: '💍 Lüks', ekip: '🧑‍⚕️ Kişisel Ekip' };
export interface LifestyleItem { id: string; cat: LifestyleCat; name: string; price: number; upkeep: number; morale: number; fame: number; train: number; recovery: number; income?: number; minFame?: number }

/** Mağaza: kazandığın parayla alabileceklerin. Mülkler kira geliri getirebilir; ekip gelişimi hızlandırır. */
export const LIFESTYLE: LifestyleItem[] = [
  // Mülkler
  { id: 'kiralik', cat: 'mulk', name: 'Kiralık 1+1 daire', price: 1500, upkeep: 150, morale: 4, fame: 0, train: 0, recovery: 2 },
  { id: 'daire', cat: 'mulk', name: 'Şehir merkezinde 3+1 daire', price: 120000, upkeep: 400, morale: 6, fame: 1, train: 0, recovery: 3 },
  { id: 'ev', cat: 'mulk', name: 'Deniz manzaralı villa', price: 350000, upkeep: 2500, morale: 10, fame: 3, train: 0, recovery: 4 },
  { id: 'yazlik', cat: 'mulk', name: 'Bodrum\'da yazlık', price: 900000, upkeep: 3500, morale: 8, fame: 4, train: 0, recovery: 3 },
  { id: 'kiralikdaire', cat: 'mulk', name: 'Kiraya verilen daireler (5 adet)', price: 600000, upkeep: 800, morale: 2, fame: 0, train: 0, recovery: 0, income: 3500 },
  { id: 'yali', cat: 'mulk', name: 'Boğaz\'da tarihi yalı', price: 12000000, upkeep: 30000, morale: 18, fame: 12, train: 0, recovery: 5, minFame: 40 },
  { id: 'otel', cat: 'mulk', name: 'Butik otel yatırımı', price: 6000000, upkeep: 15000, morale: 4, fame: 5, train: 0, recovery: 0, income: 45000, minFame: 25 },
  { id: 'rezidans', cat: 'mulk', name: 'Londra\'da penthouse', price: 25000000, upkeep: 60000, morale: 15, fame: 15, train: 0, recovery: 3, minFame: 60 },
  // Arabalar
  { id: 'araba1', cat: 'araba', name: 'İkinci el hatchback', price: 6000, upkeep: 60, morale: 3, fame: 1, train: 0, recovery: 0 },
  { id: 'suv', cat: 'araba', name: 'Aile SUV\'u', price: 45000, upkeep: 300, morale: 4, fame: 1, train: 0, recovery: 0 },
  { id: 'spor', cat: 'araba', name: 'Spor otomobil', price: 180000, upkeep: 1500, morale: 8, fame: 5, train: 0, recovery: 0 },
  { id: 'klasik', cat: 'araba', name: 'Koleksiyonluk klasik araba', price: 450000, upkeep: 2000, morale: 7, fame: 4, train: 0, recovery: 0 },
  { id: 'hiper', cat: 'araba', name: 'Hiper otomobil (sınırlı üretim)', price: 3200000, upkeep: 12000, morale: 14, fame: 12, train: 0, recovery: 0, minFame: 45 },
  { id: 'garaj', cat: 'araba', name: '10 araçlık süper araba koleksiyonu', price: 15000000, upkeep: 50000, morale: 16, fame: 18, train: 0, recovery: 0, minFame: 70 },
  // Deniz
  { id: 'jetski', cat: 'deniz', name: 'Jet-ski', price: 18000, upkeep: 150, morale: 4, fame: 1, train: 0, recovery: 0 },
  { id: 'tekne', cat: 'deniz', name: 'Gezi teknesi', price: 160000, upkeep: 1800, morale: 7, fame: 3, train: 0, recovery: 2 },
  { id: 'yat', cat: 'deniz', name: 'Yat', price: 2500000, upkeep: 15000, morale: 15, fame: 8, train: 0, recovery: 3, minFame: 30 },
  { id: 'megayat', cat: 'deniz', name: 'Mega yat (60 m)', price: 40000000, upkeep: 150000, morale: 22, fame: 22, train: 0, recovery: 4, minFame: 80 },
  // Hava
  { id: 'heli', cat: 'hava', name: 'Helikopter', price: 3500000, upkeep: 20000, morale: 12, fame: 10, train: 0, recovery: 3, minFame: 40 },
  { id: 'jet', cat: 'hava', name: 'Özel jet', price: 22000000, upkeep: 90000, morale: 18, fame: 18, train: 0, recovery: 5, minFame: 65 },
  // Lüks
  { id: 'saat', cat: 'luks', name: 'Lüks saat', price: 90000, upkeep: 0, morale: 6, fame: 3, train: 0, recovery: 0 },
  { id: 'gardirop', cat: 'luks', name: 'Tasarım gardırop', price: 40000, upkeep: 500, morale: 4, fame: 3, train: 0, recovery: 0 },
  { id: 'sanat', cat: 'luks', name: 'Sanat koleksiyonu', price: 1500000, upkeep: 1000, morale: 6, fame: 6, train: 0, recovery: 0, minFame: 30 },
  { id: 'atciftligi', cat: 'luks', name: 'At çiftliği', price: 2800000, upkeep: 18000, morale: 10, fame: 6, train: 0, recovery: 2, minFame: 35 },
  { id: 'kulup', cat: 'luks', name: 'Memleket amatör kulübüne sponsorluk', price: 250000, upkeep: 4000, morale: 6, fame: 4, train: 0, recovery: 0 },
  // Kişisel ekip
  { id: 'beslenme', cat: 'ekip', name: 'Beslenme uzmanı', price: 9000, upkeep: 400, morale: 1, fame: 0, train: 0.1, recovery: 5 },
  { id: 'kisiselhoca', cat: 'ekip', name: 'Kişisel antrenör', price: 25000, upkeep: 1200, morale: 1, fame: 0, train: 0.25, recovery: 0 },
  { id: 'fizyo', cat: 'ekip', name: 'Özel fizyoterapist', price: 40000, upkeep: 1500, morale: 2, fame: 0, train: 0.05, recovery: 10 },
  { id: 'psikolog', cat: 'ekip', name: 'Spor psikoloğu', price: 30000, upkeep: 1000, morale: 6, fame: 0, train: 0.05, recovery: 0 },
  { id: 'menajer', cat: 'ekip', name: 'Üst düzey menajerlik ajansı', price: 60000, upkeep: 2000, morale: 2, fame: 4, train: 0, recovery: 0 },
  { id: 'pr', cat: 'ekip', name: 'Halkla ilişkiler & sosyal medya ekibi', price: 80000, upkeep: 3000, morale: 1, fame: 6, train: 0, recovery: 0 },
  { id: 'evkampi', cat: 'ekip', name: 'Evde performans merkezi', price: 500000, upkeep: 4000, morale: 3, fame: 1, train: 0.2, recovery: 8 },
];

export interface LifeEvent { id: string; name: string; cost: number; fame: number; fans: number; morale: number; sponsorBoost: number; managerRel?: number; fit?: number; minFame?: number; risk?: string }
/** Etkinlikler (haftalık aktivite hakkını kullanır): popülerlik, taraftar ve sponsor ilgisi kazandırır. */
export const EVENTS: LifeEvent[] = [
  { id: 'okul', name: 'Okul ziyareti & imza günü', cost: 0, fame: 1, fans: 4, morale: 3, sponsorBoost: 0.05 },
  { id: 'hayir', name: 'Hayır etkinliği / bağış gecesi', cost: 5000, fame: 2, fans: 6, morale: 4, sponsorBoost: 0.1 },
  { id: 'tv', name: 'Akşam TV programına konuk ol', cost: 0, fame: 3, fans: 2, morale: 2, sponsorBoost: 0.15, minFame: 8 },
  { id: 'reklam', name: 'Reklam filmi çekimi', cost: 0, fame: 4, fans: 1, morale: 1, sponsorBoost: 0.3, fit: -4, minFame: 15 },
  { id: 'gala', name: 'Moda haftası / ödül galası', cost: 15000, fame: 5, fans: 1, morale: 5, sponsorBoost: 0.25, minFame: 20, risk: 'Hocan bu kadar magazinle ilgilenmeni sevmeyebilir.', managerRel: -2 },
  { id: 'podcast', name: 'Popüler podcast röportajı', cost: 0, fame: 3, fans: 3, morale: 2, sponsorBoost: 0.12, minFame: 10 },
  { id: 'gece', name: 'Gece kulübü açılışı', cost: 8000, fame: 4, fans: -2, morale: 8, sponsorBoost: 0.08, managerRel: -5, fit: -8, risk: 'Basına yansırsa disiplin sorunu olur.' },
  { id: 'esports', name: 'E-spor turnuvasında boy göster', cost: 0, fame: 3, fans: 4, morale: 4, sponsorBoost: 0.15, minFame: 12 },
  { id: 'belgesel', name: 'Hayatını anlatan belgesel çekimi', cost: 0, fame: 8, fans: 5, morale: 3, sponsorBoost: 0.4, minFame: 50 },
];

export function attendEvent(w: World, id: string): string {
  const ev = EVENTS.find((e) => e.id === id);
  if (!ev) return 'Etkinlik bulunamadı.';
  if (w.user.trainedThisWeek) return 'Bu hafta zaten bir aktivite yaptın.';
  if ((ev.minFame ?? 0) > w.user.fame) return `Bu etkinliğe davet edilmek için şöhretin en az ${ev.minFame} olmalı.`;
  if (w.user.money < ev.cost) return 'Yeterli paran yok.';
  const p = userPlayer(w);
  const pr = w.user.lifestyle.includes('pr') ? 1.5 : 1;
  w.user.money -= ev.cost;
  w.user.fame = clamp(w.user.fame + ev.fame * pr, 0, 100);
  w.user.fans = clamp(w.user.fans + ev.fans, 0, 100);
  p.morale = clamp(p.morale + ev.morale, 0, 100);
  if (ev.managerRel) w.user.managerRel = clamp(w.user.managerRel + ev.managerRel, 0, 100);
  if (ev.fit) p.fit = clamp(p.fit + ev.fit, 0, 100);
  w.user.trainedThisWeek = true;
  const rng = new Rng((w.rng ^ (w.week * 104729) ^ ev.id.length) | 0);
  let extra = '';
  if (rng.chance(ev.sponsorBoost + w.user.fame / 300)) {
    const before = w.user.sponsorOffers.length;
    maybeSponsorOffer(w, rng, true);
    if (w.user.sponsorOffers.length > before) extra = ' Etkinlikte bir marka yöneticisiyle tanıştın: yeni sponsorluk teklifi!';
  }
  return `${ev.name}: şöhret +${Math.round(ev.fame * pr)}, taraftar ${ev.fans >= 0 ? '+' : ''}${ev.fans}.${extra}`;
}

export const lifestyleOf = (w: World) => LIFESTYLE.filter((l) => w.user.lifestyle.includes(l.id));

export function addNews(w: World, text: string): void {
  w.user.news.unshift({ week: w.week, season: w.season, text });
  if (w.user.news.length > 60) w.user.news.length = 60;
}

/** Haftalık antrenman: seçili odak özelliklerine deneyim puanı ekler. */
export function train(w: World, focus: keyof typeof TRAINING): string {
  const p = userPlayer(w);
  if (w.user.trainedThisWeek) return 'Bu hafta zaten antrenman/aktivite yaptın.';
  if (p.inj) return 'Sakatken antrenman yapamazsın. Dinlenmeyi seç.';
  if (p.fit < 35) return 'Kondisyonun çok düşük. Önce dinlen.';
  const rng = new Rng(w.rng ^ (w.week * 7919));
  const mult = (1 + lifestyleOf(w).reduce((s, l) => s + l.train, 0)) * (w.life?.rehab ? 0.6 : 1) * trainFacMul(w);
  const ageF = p.age <= 21 ? 1.25 : p.age <= 27 ? 1 : p.age <= 31 ? 0.7 : 0.4;
  const gained: string[] = [];
  for (const k of TRAINING[focus].attrs) {
    const i = A[k];
    const curOvr = ovrFor(p.a, p.pos);
    w.user.xp[i] += 0.55 * mult * ageF * rng.range(0.7, 1.3) * (curOvr >= p.pot ? 0.15 : 1);
    while (w.user.xp[i] >= 1 && p.a[i] < 99) {
      w.user.xp[i] -= 1;
      p.a[i]++;
      gained.push(k);
    }
  }
  p.fit = clamp(p.fit - 9, 0, 100);
  w.user.trainedThisWeek = true;
  w.user.managerRel = clamp(w.user.managerRel + 1, 0, 100);
  return gained.length ? `Antrenman verimli geçti! +1 ${gained.join(', +1 ')}` : 'Antrenman tamamlandı. Gelişim puanı biriktiriyorsun.';
}

export function rest(w: World): string {
  if (w.user.trainedThisWeek) return 'Bu hafta zaten bir aktivite yaptın.';
  const p = userPlayer(w);
  p.fit = clamp(p.fit + 18, 0, 100);
  p.morale = clamp(p.morale + 4, 0, 100);
  if (p.inj && p.inj.weeks > 1 && !p.inj.severe) p.inj.weeks--;
  w.user.trainedThisWeek = true;
  return 'Dinlendin. Kondisyon ve moral yükseldi.';
}

export function pressActivity(w: World): string {
  if (w.user.trainedThisWeek) return 'Bu hafta zaten bir aktivite yaptın.';
  const p = userPlayer(w);
  w.user.fans = clamp(w.user.fans + 3, 0, 100);
  w.user.fame = clamp(w.user.fame + 1, 0, 100);
  p.morale = clamp(p.morale + 2, 0, 100);
  w.user.trainedThisWeek = true;
  return 'Taraftar etkinliği ve sosyal medya: taraftar sevgisi ve şöhret arttı.';
}

export function teamBonding(w: World): string {
  if (w.user.trainedThisWeek) return 'Bu hafta zaten bir aktivite yaptın.';
  const cost = 500;
  if (w.user.money < cost) return 'Takım yemeği için yeterli paran yok (€500).';
  w.user.money -= cost;
  w.user.teamRel = clamp(w.user.teamRel + 6, 0, 100);
  w.user.trainedThisWeek = true;
  return 'Takım arkadaşlarına yemek ısmarladın. Takım uyumu arttı (sana daha çok pas gelecek).';
}

export function buyLifestyle(w: World, id: string): string {
  const it = LIFESTYLE.find((l) => l.id === id);
  if (!it) return 'Ürün bulunamadı.';
  if (w.user.lifestyle.includes(id)) return 'Buna zaten sahipsin.';
  if (w.user.money < it.price) return 'Yeterli paran yok.';
  if ((it.minFame ?? 0) > w.user.fame) return `Bunu satın almak için şöhretin en az ${it.minFame} olmalı (satıcılar seni ciddiye almıyor!).`;
  w.user.money -= it.price;
  w.user.lifestyle.push(id);
  w.user.fame = clamp(w.user.fame + it.fame, 0, 100);
  const p = userPlayer(w);
  p.morale = clamp(p.morale + it.morale, 0, 100);
  addNews(w, `${it.name} satın aldın.`);
  return `${it.name} artık senin!`;
}

export function sellLifestyle(w: World, id: string): string {
  const it = LIFESTYLE.find((l) => l.id === id);
  if (!it || !w.user.lifestyle.includes(id)) return 'Sahip olmadığın bir ürün.';
  w.user.lifestyle = w.user.lifestyle.filter((x) => x !== id);
  w.user.money += Math.round(it.price * 0.5);
  return `${it.name} yarı fiyatına satıldı.`;
}

/** Haftalık gelir/gider. */
export function weeklyFinances(w: World): void {
  const p = userPlayer(w);
  const club = p.club ? w.clubs[p.club] : null;
  const paid = club && !club.crisis;
  if (club && club.crisis) w.user.unpaidOwed += p.wage;
  if (paid && w.user.unpaidOwed > 0) { w.user.money += w.user.unpaidOwed; addNews(w, `Birikmiş maaş alacağın (€${w.user.unpaidOwed}) ödendi.`); w.user.unpaidOwed = 0; }
  const inc = (paid ? p.wage : 0) + w.user.sponsors.reduce((s, sp) => s + sp.weekly, 0);
  const out = lifestyleOf(w).reduce((s, l) => s + l.upkeep - (l.income ?? 0), 0);
  w.user.money += inc - out;
  const rec = lifestyleOf(w).reduce((s, l) => s + l.recovery, 0);
  p.fit = clamp(p.fit + rec, 0, 100);
  if (w.user.money < 0) {
    p.morale = clamp(p.morale - 5, 0, 100);
    if (w.user.lifestyle.length) {
      const sold = w.user.lifestyle.pop()!;
      const it = LIFESTYLE.find((l) => l.id === sold)!;
      w.user.money += Math.round(it.price * 0.4);
      addNews(w, `Borç nedeniyle ${it.name} haciz edilip satıldı!`);
    }
  }
}

const BRANDS = ['Kuzey Rüzgârı Otomotiv', 'Lale Kozmetik', 'Atlas Havayolları', 'Pixel Akıllı Saat', 'Dağ Suyu', 'Yıldırım Spor Giyim', 'Anadolu Enerji İçeceği', 'Kuzey Telekom', 'Boğaz Bank', 'Efe Kramponları', 'Turuncu Kargo', 'Mavi Kartal Saat', 'Ege Zeytinyağı', 'Pusula Sigorta', 'NovaGame Konsol'];

export function maybeSponsorOffer(w: World, rng: Rng, force = false): void {
  const fame = w.user.fame;
  if (w.user.sponsors.length + w.user.sponsorOffers.length >= 6) return;
  if (!force && !rng.chance(0.08 + fame / 250)) return;
  const brand = rng.pick(BRANDS.filter((b) => !w.user.sponsors.some((s) => s.brand === b)));
  if (!brand) return;
  const weekly = Math.round((80 + Math.pow(fame + 3, 1.85) * 14) * rng.range(0.7, 1.3) / 10) * 10;
  const req = rng.pick(['Formunu 50 üzerinde tut', 'Sezonda en az 5 gol/asist', 'Taraftar sevgisini 40 üzerinde tut']);
  w.user.sponsorOffers.push({ id: `${brand}-${w.season}-${w.week}`, brand, weekly, until: w.season, req });
}

export function acceptSponsor(w: World, id: string): string {
  const sp = w.user.sponsorOffers.find((s) => s.id === id);
  if (!sp) return 'Teklif bulunamadı.';
  w.user.sponsorOffers = w.user.sponsorOffers.filter((s) => s.id !== id);
  w.user.sponsors.push(sp);
  addNews(w, `${sp.brand} ile sponsorluk anlaşması imzaladın (haftalık €${sp.weekly}).`);
  return `${sp.brand} sponsorluğu kabul edildi.`;
}
export function rejectSponsor(w: World, id: string): void {
  w.user.sponsorOffers = w.user.sponsorOffers.filter((s) => s.id !== id);
}

/** Kullanıcıya transfer/kiralık teklifleri üretir (yaz ve devre arası). */
export function generateUserOffers(w: World, rng: Rng, expiresInWeeks = 4): Offer[] {
  const p = userPlayer(w);
  const o = ovr(p);
  const apps = p.s.apps || 1;
  const avg = p.s.apps ? p.s.rSum / apps : 6.4;
  const perf = (avg - 6.5) * 2 + (p.s.goals + p.s.assists) / Math.max(4, apps) * 3 + w.user.fame / 25;
  const cur = p.club ? w.clubs[p.club] : null;
  const curT = cur ? clubTargetOvr(cur.rep) : 0;
  const cands = Object.values(w.clubs).filter((c) => c.id !== p.club && clubTargetOvr(c.rep) >= o - 8 + perf && clubTargetOvr(c.rep) <= o + 3 + perf);
  const n = clamp(Math.round(rng.range(0, 2.2) + perf * 0.6 + (p.club ? 0 : 2)), 0, 5);
  const offers: Offer[] = [];
  for (let i = 0; i < n && cands.length; i++) {
    const c = cands.splice(rng.int(0, cands.length - 1), 1)[0];
    const better = clubTargetOvr(c.rep) > curT;
    const wage = Math.round(Math.max(p.wage * (better ? 1.3 : 1.05), weeklyWage(o, p.age, p.pot)) * rng.range(0.9, 1.4) / 10) * 10;
    const fee = p.club ? Math.round((p.value * rng.range(0.85, 1.3)) / 1000) * 1000 : 0;
    offers.push(enrichOffer(w, { id: w.nextId++, club: c.id, type: 'transfer', wage, years: rng.int(2, 5), fee, expires: w.week + expiresInWeeks }, rng));
  }
  // genç ve az oynayan oyuncuya kiralık teklifi
  if (p.age <= 22 && p.club && cur && p.s.apps < 8 && w.week > 10) {
    const lower = Object.values(w.clubs).filter((c) => c.country === cur.country && clubTargetOvr(c.rep) < curT - 4 && clubTargetOvr(c.rep) >= o - 6);
    if (lower.length) offers.push(enrichOffer(w, { id: w.nextId++, club: rng.pick(lower).id, type: 'loan', wage: p.wage, years: 1, fee: 0, expires: w.week + expiresInWeeks }, rng));
  }
  return offers;
}

export function renewOffer(w: World): Offer | null {
  const p = userPlayer(w);
  if (!p.club) return null;
  const o = ovr(p);
  const t = clubTargetOvr(w.clubs[p.club].rep);
  if (o < t - 14 && w.user.managerRel < 45) return null;
  return { id: w.nextId++, club: p.club, type: 'renew', wage: Math.round(Math.max(p.wage * 1.15, weeklyWage(o, p.age, p.pot)) / 10) * 10, years: 3, fee: 0, expires: 4 };
}

export function acceptOffer(w: World, id: number): string {
  const off = w.user.offers.find((o) => o.id === id);
  if (!off) return 'Teklif bulunamadı.';
  const p = userPlayer(w);
  const club = w.clubs[off.club];
  if (off.bosman) return acceptBosman(w, off);
  if (off.type === 'transfer' && !clubAccepts(w, off)) {
    off.status = 'clubRejected';
    off.note = `${userClub(w)?.name ?? 'Kulübün'} bu bonservisi (${money(off.fee + swapValue(w, off))}) az buldu. Bastırabilir ya da takas önerebilirsin.`;
    return off.note;
  }
  if (off.type === 'renew') {
    p.wage = off.wage;
    p.contract = w.season + off.years;
    const M = ensureMarket(w);
    M.bonus = { goal: off.goalBonus ?? M.bonus.goal, app: off.appBonus ?? M.bonus.app };
    if (off.release !== undefined && off.note) M.release = off.release;
    if (off.signOn) w.user.money += off.signOn;
    w.user.managerRel = clamp(w.user.managerRel + 5, 0, 100);
    addNews(w, `${club.name} ile sözleşmeni ${off.years} yıl uzattın (haftalık €${off.wage}).`);
  } else {
    const old = userClub(w);
    if (off.type === 'loan') {
      w.user.loanFrom = p.club;
      ensureMarket(w).buyOption = off.buyOption ? { club: off.club, fee: off.buyOption } : null;
    } else {
      w.user.loanFrom = null;
      if (old) old.budget += off.fee;
      club.budget -= off.fee;
      p.contract = w.season + off.years;
      if (!off.signOn) w.user.money += off.wage * 4; // imza parası
    }
    p.wage = off.wage;
    const fromId = p.club;
    moveClub(w, p, club.id);
    if (off.type === 'transfer') onUserTransfer(w, off, fromId);
    w.user.managerRel = 50;
    w.user.teamRel = 45;
    addNews(w, off.type === 'loan' ? `${club.name} takımına sezon sonuna kadar kiralandın.` : `${club.name} ile ${off.years} yıllık sözleşme imzaladın! Bonservis: €${Math.round(off.fee / 1000)}B`);
  }
  w.user.offers = off.type === 'renew' ? w.user.offers.filter((o) => o.id !== id) : [];
  return 'Anlaşma tamamlandı!';
}

export function rejectOffer(w: World, id: number): void {
  w.user.offers = w.user.offers.filter((o) => o.id !== id);
}

export function sponsorCheck(sp: Sponsor): string { return sp.req; }

/** 3+ hafta maaş alamayan oyuncu sözleşmesini haklı nedenle feshedebilir (serbest kalır). */
export function terminateContract(w: World): string {
  const p = userPlayer(w);
  if (!p.club) return 'Zaten serbestsin.';
  const c = w.clubs[p.club];
  if (c.unpaid < 3) return 'Fesih için en az 3 hafta ödenmemiş maaş gerekir.';
  moveClub(w, p, null);
  w.user.loanFrom = null;
  w.user.fans = clamp(w.user.fans - 10, 0, 100);
  addNews(w, `${c.name} ile sözleşmeni ödenmeyen maaşlar nedeniyle feshettin. Artık serbest oyuncusun.`);
  const rng = new Rng(w.rng ^ 0x5bd1e995);
  w.user.offers.push(...generateUserOffers(w, rng, 3));
  return 'Sözleşme feshedildi. Serbest oyuncu olarak teklif bekleyebilirsin.';
}
