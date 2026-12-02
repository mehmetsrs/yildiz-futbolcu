import { medInjuryMul } from './market';
import { A, ATTRS, ATTR_TR, type Injury, type InvestKind, type LifeState, type Player, type TraitKey, type World } from '../core/types';
import { Rng } from '../core/rng';
import { clamp, money } from '../core/util';
import { addNews, lifestyleOf } from './career';
import { headline, up } from './drama';
import type { UserSkills, MomentKind } from '../match/moment';

/**
 * YAŞAM DENGESİ VE GELİŞİM (Aşama 5)
 *  - Birikimli sakatlık riski: yük (yorgunluk, sık maç), stres, gece hayatı, kronik bölgeler.
 *  - Ağır sakatlık sonrası rehabilitasyon ve "korku eşiği"; eski bölgenin zorlu zeminde sinyal vermesi.
 *  - Kişisel finans: vadeli hesap, gayrimenkul, işletme, fon — kariyer sonrasına hazırlık; harcamaların odağa etkisi.
 *  - Sponsor şartlarının denetimi (uyarı → fesih).
 *  - Özel yetenekler (oynayarak açılır), zayıf yön çalışması, mentorluk.
 *  - Sezon arası (yaz/kış) seçimleri ve hazırlık maçları.
 */

const userP = (w: World) => w.players[w.user.playerId];

export function newLife(): LifeState {
  return {
    load: 20, stress: 20, nightlife: 5, focus: 70, chronic: [], rehab: null, savings: 0, investments: [], traits: [], traitXp: {},
    mentor: null, mentee: null, offDone: '', sponsorStrikes: {}, friendlies: [], incomeLog: 0,
  };
}
export const ensureLife = (w: World): LifeState => (w.life ??= newLife());

// ---------------------------------------------------------------- SAKATLIK RİSKİ
export const ZONES = ['Hamstring', 'Diz', 'Ayak bileği', 'Kasık', 'Baldır', 'Bel'];
const ZONE_INJ: Record<string, { minor: string; major: string }> = {
  Hamstring: { minor: 'Hamstring gerilmesi', major: 'Hamstring yırtığı' },
  Diz: { minor: 'Diz darbesi', major: 'Ön çapraz bağ yırtığı' },
  'Ayak bileği': { minor: 'Ayak bileği burkulması', major: 'Ayak bileği kırığı' },
  Kasık: { minor: 'Kasık ağrısı', major: 'Kasık fıtığı ameliyatı' },
  Baldır: { minor: 'Baldır zorlanması', major: 'Aşil tendonu problemi' },
  Bel: { minor: 'Bel tutulması', major: 'Bel fıtığı' },
};

/** Kullanıcının sakatlık çarpanı (1 = normal). */
export function injuryMul(w: World): number {
  const L = ensureLife(w);
  const chronic = L.chronic.reduce((s, c) => s + c.level * 0.12, 0);
  const trait = L.traits.includes('demir') ? 0.75 : 1;
  const age = Math.max(0, userP(w).age - 29) * 0.04;
  return clamp((0.55 + L.load / 85 + L.stress / 220 + L.nightlife / 160 + chronic + age) * trait * medInjuryMul(w), 0.4, 3);
}

export function riskLabel(m: number): string {
  return m < 0.8 ? 'Düşük' : m < 1.15 ? 'Normal' : m < 1.6 ? 'Yüksek' : 'Çok yüksek';
}

/** Kullanıcı sakatlığı: kronik bölge nüksetebilir; ağır olursa bölge kronikleşir. */
export function userInjury(w: World, rng: Rng): Injury {
  const L = ensureLife(w);
  const old = L.chronic.length && rng.chance(0.45) ? rng.pick(L.chronic) : null;
  const zone = old?.zone ?? rng.pick(ZONES);
  const severe = rng.chance(0.07 + (old ? old.level * 0.03 : 0));
  let weeks = severe ? rng.int(10, 30) : rng.int(1, 5);
  if (old) weeks = Math.round(weeks * (1 + old.level * 0.2));
  const name = `${severe ? ZONE_INJ[zone].major : ZONE_INJ[zone].minor}${old ? ' (eski sakatlık nüksetti)' : ''}`;
  const c = L.chronic.find((x) => x.zone === zone);
  if (c) c.level = Math.min(3, c.level + (severe ? 1 : 0.5));
  else if (severe || rng.chance(0.3)) L.chronic.push({ zone, level: severe ? 1 : 0.5 });
  if (severe) L.rehab = null; // iyileşince başlar
  return { name, weeks, severe };
}

/** Eski bölge zorlu koşulda sinyal verir (maç öncesi anlatım). */
export function chronicSignal(w: World, hardPitch: boolean): string | null {
  const L = ensureLife(w);
  const c = L.chronic.filter((x) => x.level >= 1).sort((a, b) => b.level - a.level)[0];
  if (!c || (!hardPitch && L.load < 70)) return null;
  return `${c.zone} bölgende tanıdık bir gerginlik var — ${hardPitch ? 'zemin sert' : 'vücudun yorgun'}, dikkatli ol.`;
}

// ---------------------------------------------------------------- MAÇ SONRASI / MOMENT BECERİLERİ
export function momentSkills(w: World, base: UserSkills, kind: MomentKind): UserSkills {
  const L = ensureLife(w);
  const s = { ...base };
  const t = L.traits;
  if (t.includes('plase') && kind === 'open') s.technique = Math.min(99, s.technique + 6);
  if (t.includes('frikik') && kind === 'freekick') { s.shooting = Math.min(99, s.shooting + 8); s.technique = Math.min(99, s.technique + 6); }
  if (t.includes('hava') && kind === 'header') s.heading = Math.min(99, s.heading + 8);
  if (t.includes('buz') && kind === 'penalty') s.composure = Math.min(99, s.composure + 12);
  if (t.includes('patlama')) s.pace = Math.min(99, s.pace + 4);
  if (L.rehab && L.rehab.fear > 0) {
    // korku eşiği: ikili mücadelede çekingenlik
    const f = L.rehab.fear / 100;
    s.strength = Math.round(s.strength * (1 - 0.25 * f));
    s.dribbling = Math.round(s.dribbling * (1 - 0.15 * f));
    s.composure = Math.round(s.composure * (1 - 0.1 * f));
  }
  return s;
}

export interface MomentLogItem { kind: MomentKind; outcome: string; scorer?: string; dribbles: number }

export const TRAITS: Record<TraitKey, { label: string; icon: string; desc: string; need: number; req?: (p: Player) => boolean }> = {
  plase: { label: 'Plase Bitirici', icon: '🎯', desc: 'Açık oyunda plase vuruşlarda ekstra isabet.', need: 8, req: (p) => p.a[A.technique] >= 60 },
  frikik: { label: 'Frikik Ustası', icon: '🌀', desc: 'Serbest vuruşlarda güç ve falso bonusu.', need: 3 },
  pres: { label: 'Pres Canavarı', icon: '⚡', desc: 'Maç başı yorgunluk daha az; yük daha yavaş birikir.', need: 25, req: (p) => p.a[A.stamina] >= 65 },
  patlama: { label: 'Çalım Sonrası Patlama', icon: '💨', desc: 'Çalımdan sonra hız patlaması (+hız).', need: 18, req: (p) => p.a[A.dribbling] >= 62 },
  hava: { label: 'Hava Hakimi', icon: '🦅', desc: 'Kafa vuruşlarında ekstra güç ve isabet.', need: 4, req: (p) => p.a[A.heading] >= 58 },
  buz: { label: 'Buz Gibi', icon: '🧊', desc: 'Penaltıda (atışlar dahil) üstün soğukkanlılık.', need: 3 },
  lider: { label: 'Saha İçi Lider', icon: '📢', desc: 'Takım uyumu ve soyunma odası desteği daha hızlı artar.', need: 20, req: (p) => p.a[A.leadership] >= 62 },
  demir: { label: 'Demir Adam', icon: '🛡️', desc: 'Sakatlık riski %25 daha düşük.', need: 30 },
};

function addTraitXp(w: World, k: TraitKey, d: number): void {
  const L = ensureLife(w);
  if (L.traits.includes(k)) return;
  L.traitXp[k] = (L.traitXp[k] ?? 0) + d;
  const T = TRAITS[k];
  if ((L.traitXp[k] ?? 0) >= T.need && (!T.req || T.req(userP(w)))) {
    L.traits.push(k);
    addNews(w, `${T.icon} YENİ ÖZEL YETENEK: ${T.label}! ${T.desc}`);
    headline(w, `${up(userP(w).ln)}: ${up(T.label)}`, `Son haftalardaki performansıyla yeni bir özellik kazandı: ${T.desc}`, 'good', new Rng(w.rng ^ 0x7a), true);
  }
}

/** Canlı/hızlı maç sonrası: yük, korku, özel yetenek ilerlemesi. */
export function lifeAfterMatch(w: World, minutes: number, rating: number, log: MomentLogItem[]): void {
  const L = ensureLife(w);
  if (minutes <= 0) return;
  const p = userP(w);
  L.load = clamp(L.load + (minutes / 90) * (L.traits.includes('pres') ? 9 : 12), 0, 100);
  if (L.rehab) {
    const before = L.rehab.fear;
    const won = log.some((x) => x.dribbles > 0 || (x.outcome === 'goal' && x.scorer === 'user'));
    L.rehab.fear = clamp(L.rehab.fear - 12 - (rating >= 7 ? 10 : 0) - (won ? 18 : 0), 0, 100);
    if (before > 0 && L.rehab.fear === 0) addNews(w, '💪 Korkuyu yendin! İkili mücadelelere eskisi gibi giriyorsun.');
    L.rehab.left = Math.max(0, L.rehab.left - 1);
    if (L.rehab.left === 0 && L.rehab.fear === 0) { L.rehab = null; addNews(w, 'Rehabilitasyon süreci tamamlandı.'); }
  }
  for (const x of log) {
    const goal = x.outcome === 'goal' && x.scorer === 'user';
    if (goal && x.kind === 'open') addTraitXp(w, 'plase', 1);
    if (goal && x.kind === 'freekick') addTraitXp(w, 'frikik', 1);
    if (goal && x.kind === 'header') addTraitXp(w, 'hava', 1);
    if (goal && x.kind === 'penalty') addTraitXp(w, 'buz', 1);
    if (x.dribbles) addTraitXp(w, 'patlama', x.dribbles);
  }
  addTraitXp(w, 'pres', minutes >= 80 ? 1 : 0.4);
  if (w.user.captain || p.a[A.leadership] >= 70) addTraitXp(w, 'lider', rating >= 6.8 ? 1 : 0.5);
  if (minutes >= 60) addTraitXp(w, 'demir', 1);
}

// ---------------------------------------------------------------- HAFTALIK
const INTEREST_W = 0.0008; // ~%4 yıllık

export function lifeWeek(w: World, rng: Rng): void {
  const L = ensureLife(w);
  const p = userP(w);
  const u = w.user;
  const lk = w.locker;
  // toparlanma: dinlenme ve kişisel ekip yükü düşürür
  const recovery = lifestyleOf(w).reduce((s, l) => s + l.recovery, 0);
  L.load = clamp(L.load - 9 - recovery * 0.8, 0, 100);
  // stres: kulübe, protesto, borç, kötü sosyal medya, sakatlık
  const badPosts = lk ? lk.social.filter((s) => s.week === w.week && s.season === w.season && s.tone === 'bad').length : 0;
  const stressIn = (lk && lk.benchStreak >= 3 ? 4 : 0) + (lk?.protest ? 3 : 0) + (u.money < 0 ? 6 : 0) + badPosts * 2 + (p.inj ? 3 : 0) + (u.unpaidOwed > 0 ? 2 : 0);
  L.stress = clamp(L.stress + stressIn - 4 - (p.morale > 70 ? 2 : 0), 0, 100);
  // gece hayatı: lüks yaşam ve ünle artar, zamanla söner
  const luxury = lifestyleOf(w).filter((l) => l.cat === 'luks' || l.cat === 'deniz' || l.cat === 'hava').length;
  L.nightlife = clamp(L.nightlife * 0.9 + luxury * 1.2 + (u.fame > 60 ? 1 : 0), 0, 100);
  // odak: lüks harcama ve stres dağıtır, düzenli antrenman toplar
  L.focus = clamp(L.focus + (u.trainedThisWeek ? 1.5 : -1) - luxury * 0.4 - L.stress / 60 + (70 - L.focus) * 0.05, 0, 100);
  p.form = clamp(p.form + (L.focus - 60) * 0.03, 5, 99);
  // aşırı yük + kronik bölge → antrenmanda sakatlık
  if (!p.inj && L.load > 75 && L.chronic.some((c) => c.level >= 1) && rng.chance(0.08)) {
    p.inj = userInjury(w, rng);
    addNews(w, `🩹 Aşırı yüklenme: antrenmanda ${p.inj.name}. (${p.inj.weeks} hafta)`);
  } else if (!p.inj && L.load > 70 && L.chronic.length && rng.chance(0.25)) addNews(w, `⚠️ ${L.chronic[0].zone} bölgen sinyal veriyor. Dinlenmeyi düşün (yük %${Math.round(L.load)}).`);
  // ağır sakatlık bitti → rehabilitasyon
  if (p.inj && p.inj.severe && p.inj.weeks <= 1 && !L.rehab) {
    const zone = ZONES.find((z) => p.inj!.name.startsWith(ZONE_INJ[z].major)) ?? 'Diz';
    L.rehab = { left: 4, fear: 70, zone };
    addNews(w, `Rehabilitasyon başlıyor: ilk maçlarda kademeli döneceksin; ${zone.toLocaleLowerCase('tr-TR')} için ikili mücadelelerde çekingen olabilirsin (korku eşiği).`);
  }
  // finans: faiz, kira, işletme, fon
  const interest = Math.round(L.savings * INTEREST_W);
  L.savings += interest;
  let cash = 0;
  for (const inv of L.investments) {
    if (inv.failed) continue;
    const spec = INVEST[inv.id.split('#')[0]];
    if (!spec) continue;
    const drift = spec.growth + rng.normal(0, spec.vol);
    inv.value = Math.max(0, Math.round(inv.value * (1 + drift)));
    const y = Math.round(inv.value * spec.yieldW * (spec.kind === 'isletme' ? rng.range(0.2, 1.8) : 1));
    cash += y;
    if (spec.kind === 'isletme' && rng.chance(spec.fail)) {
      inv.failed = true;
      inv.value = Math.round(inv.value * 0.15);
      addNews(w, `📉 ${inv.name} iflas etti! Yatırımın büyük kısmı eridi.`);
      L.stress = clamp(L.stress + 15, 0, 100);
    }
  }
  // faiz mevduatta birikir; kira ve işletme getirisi nakde geçer
  u.money += cash;
  L.incomeLog = interest + cash;
  // mentorluk
  if (L.mentor != null) {
    const m = w.players[L.mentor];
    if (!m || m.club !== p.club) { L.mentor = null; }
    else { u.xp[A.composure] += 0.12; u.xp[A.leadership] += 0.08; }
  }
  if (L.mentee != null) {
    const m = w.players[L.mentee];
    if (!m || m.club !== p.club) L.mentee = null;
    else {
      if (rng.chance(0.25) && m.pot > m.a.reduce((a, b) => a + b, 0) / 12) { const i = rng.int(0, 9); m.a[i] = Math.min(99, m.a[i] + 1); }
      u.xp[A.leadership] += 0.1;
      if (lk && lk.rel[m.id] != null) lk.rel[m.id] = clamp(lk.rel[m.id] + 1, -100, 100);
    }
  }
  // sponsor denetimi (6 haftada bir)
  if (w.week % 6 === 0) sponsorAudit(w, rng);
}

// ---------------------------------------------------------------- FİNANS
export interface InvestSpec { kind: InvestKind; name: string; cost: number; growth: number; vol: number; yieldW: number; fail: number; desc: string; minFame?: number }
export const INVEST: Record<string, InvestSpec> = {
  fon_endeks: { kind: 'fon', name: 'Endeks Fonu', cost: 10_000, growth: 0.0014, vol: 0.018, yieldW: 0, fail: 0, desc: 'Uzun vadede büyür, kısa vadede dalgalanır.' },
  fon_altin: { kind: 'fon', name: 'Altın Fonu', cost: 10_000, growth: 0.0008, vol: 0.01, yieldW: 0, fail: 0, desc: 'Güvenli liman; krizlerde değer korur.' },
  ev_daire: { kind: 'gayrimenkul', name: 'Kiralık Daire', cost: 180_000, growth: 0.0009, vol: 0.003, yieldW: 0.0008, fail: 0, desc: 'Düzenli kira geliri, yavaş değer artışı.' },
  ev_dukkan: { kind: 'gayrimenkul', name: 'Çarşıda Dükkân', cost: 450_000, growth: 0.0008, vol: 0.004, yieldW: 0.001, fail: 0, desc: 'Daha yüksek kira, yüksek giriş bedeli.' },
  ev_rezidans: { kind: 'gayrimenkul', name: 'Rezidans Katı', cost: 1_500_000, growth: 0.0011, vol: 0.005, yieldW: 0.0007, fail: 0, desc: 'Prestijli, değeri hızlı artar.', minFame: 35 },
  is_kafe: { kind: 'isletme', name: 'Kafe', cost: 80_000, growth: 0, vol: 0.006, yieldW: 0.0035, fail: 0.004, desc: 'Getirisi oynak; batma riski var.' },
  is_salon: { kind: 'isletme', name: 'Spor Salonu', cost: 250_000, growth: 0.0003, vol: 0.006, yieldW: 0.003, fail: 0.0025, desc: 'Futbol sonrası için sağlam bir iş.' },
  is_okul: { kind: 'isletme', name: 'Futbol Okulu', cost: 400_000, growth: 0.0004, vol: 0.004, yieldW: 0.0025, fail: 0.0015, desc: 'Taraftar sevgisi kazandırır, emeklilikte seni bekler.', minFame: 25 },
};

export function invest(w: World, key: string): string {
  const spec = INVEST[key];
  const L = ensureLife(w);
  if (!spec) return 'Yatırım bulunamadı.';
  if ((spec.minFame ?? 0) > w.user.fame) return `Bu yatırım için şöhret ${spec.minFame} gerekli.`;
  if (w.user.money < spec.cost) return `Yeterli nakit yok (${money(spec.cost)}).`;
  w.user.money -= spec.cost;
  L.investments.push({ id: `${key}#${w.nextId++}`, kind: spec.kind, name: spec.name, cost: spec.cost, value: spec.cost, since: w.season });
  if (key === 'is_okul') w.user.fans = clamp(w.user.fans + 4, 0, 100);
  return `${spec.name} yatırımı yapıldı (${money(spec.cost)}).`;
}

export function sellInvestment(w: World, id: string): string {
  const L = ensureLife(w);
  const inv = L.investments.find((i) => i.id === id);
  if (!inv) return 'Yatırım bulunamadı.';
  const got = Math.round(inv.value * 0.97);
  w.user.money += got;
  L.investments = L.investments.filter((i) => i.id !== id);
  const pl = got - inv.cost;
  return `${inv.name} satıldı: ${money(got)} (${pl >= 0 ? 'kâr' : 'zarar'} ${money(Math.abs(pl))}).`;
}

export function deposit(w: World, amount: number): string {
  const L = ensureLife(w);
  const a = Math.min(Math.max(0, Math.round(amount)), Math.max(0, w.user.money));
  if (!a) return 'Yatırılacak nakit yok.';
  w.user.money -= a; L.savings += a;
  return `${money(a)} vadeli hesaba yatırıldı (yıllık ~%4).`;
}
export function withdraw(w: World, amount: number): string {
  const L = ensureLife(w);
  const a = Math.min(Math.max(0, Math.round(amount)), L.savings);
  if (!a) return 'Hesapta para yok.';
  L.savings -= a; w.user.money += a;
  return `${money(a)} çekildi.`;
}

export function netWorth(w: World): number {
  const L = ensureLife(w);
  const assets = lifestyleOf(w).reduce((s, l) => s + l.price * 0.5, 0);
  return Math.round(w.user.money + L.savings + L.investments.reduce((s, i) => s + i.value, 0) + assets);
}

/** Sponsor şartları: ihlalde uyarı, ikinci ihlalde fesih; şartı aşana prim. */
export function sponsorAudit(w: World, rng: Rng): void {
  const L = ensureLife(w);
  const p = userP(w);
  const u = w.user;
  for (const sp of [...u.sponsors]) {
    let ok = true;
    if (sp.req.startsWith('Formunu')) ok = p.form >= 50;
    else if (sp.req.startsWith('Taraftar')) ok = u.fans >= 40;
    else if (sp.req.startsWith('Sezonda')) ok = w.week < w.maxWeek * 0.5 || p.s.goals + p.s.assists >= Math.round(5 * w.week / w.maxWeek);
    if (ok) {
      L.sponsorStrikes[sp.id] = 0;
      if (rng.chance(0.15)) { const b = sp.weekly * 2; u.money += b; addNews(w, `🤝 ${sp.brand} şartları fazlasıyla karşıladığın için ${money(b)} prim gönderdi.`); }
      continue;
    }
    const n = (L.sponsorStrikes[sp.id] ?? 0) + 1;
    L.sponsorStrikes[sp.id] = n;
    if (n === 1) addNews(w, `⚠️ ${sp.brand} uyarısı: "${sp.req}" şartını karşılamıyorsun. Bir sonraki denetimde sözleşme feshedilebilir.`);
    else {
      u.sponsors = u.sponsors.filter((s) => s.id !== sp.id);
      u.fame = clamp(u.fame - 1, 0, 100);
      addNews(w, `❌ ${sp.brand} sponsorluk sözleşmesini feshetti (şart: ${sp.req}).`);
      headline(w, `${up(sp.brand)} ${up(p.ln)} İLE YOLLARINI AYIRDI`, 'Şartların yerine getirilmediği gerekçesiyle sponsorluk sona erdi.', 'bad', rng, true);
    }
  }
}

// ---------------------------------------------------------------- ANTRENMAN: ZAYIF YÖN, REHAB
/** En zayıf (kaleci olmayanlar için kalecilik hariç) iki özellik. */
export function weakest(p: Player): number[] {
  return ATTRS.map((_, i) => i).filter((i) => p.pos === 'GK' || i !== A.goalkeeping).sort((a, b) => p.a[a] - p.a[b]).slice(0, 2);
}

export function trainWeakness(w: World): string {
  const p = userP(w);
  const L = ensureLife(w);
  if (w.user.trainedThisWeek) return 'Bu hafta zaten antrenman/aktivite yaptın.';
  if (p.inj) return 'Sakatken bu çalışmayı yapamazsın.';
  const ws = weakest(p);
  const gained: string[] = [];
  const mult = L.rehab ? 0.5 : 1;
  for (const i of ws) {
    w.user.xp[i] += 0.75 * mult * (p.age <= 23 ? 1.2 : p.age <= 29 ? 1 : 0.6);
    while (w.user.xp[i] >= 1 && p.a[i] < 99) { w.user.xp[i] -= 1; p.a[i]++; gained.push(ATTR_TR[ATTRS[i]]); }
  }
  p.fit = clamp(p.fit - 7, 0, 100);
  L.load = clamp(L.load + 4, 0, 100);
  w.user.trainedThisWeek = true;
  return gained.length ? `Zayıf yön çalışması meyvesini verdi: +1 ${gained.join(', +1 ')}` : `Zayıf yönlerin (${ws.map((i) => ATTR_TR[ATTRS[i]]).join(', ')}) üzerinde çalıştın.`;
}

export function rehabSession(w: World): string {
  const L = ensureLife(w);
  if (w.user.trainedThisWeek) return 'Bu hafta zaten bir aktivite yaptın.';
  const p = userP(w);
  if (!L.rehab && !p.inj && !L.chronic.length && L.load < 30) return 'Şu an fizyoterapiye ihtiyacın yok.';
  if (p.inj && p.inj.weeks > 1 && rngLike(w) < 0.5) p.inj.weeks--;
  if (L.rehab) L.rehab.fear = clamp(L.rehab.fear - 10, 0, 100);
  L.load = clamp(L.load - 8, 0, 100);
  for (const c of L.chronic) c.level = Math.max(0, c.level - 0.15);
  L.chronic = L.chronic.filter((c) => c.level > 0.05);
  w.user.trainedThisWeek = true;
  return 'Fizyoterapistle özel seans: iyileşme hızlandı, kronik bölgeler güçlendi, korku azaldı.';
}
const rngLike = (w: World) => ((w.rng >>> 0) % 1000) / 1000;

export function setMentee(w: World, pid: number | null): string {
  const L = ensureLife(w);
  const p = userP(w);
  if (pid == null) { L.mentee = null; return 'Mentorluk sona erdi.'; }
  const m = w.players[pid];
  if (!m || m.club !== p.club || m.age > 21) return 'Yalnızca takımdaki 21 yaş altı oyuncuları çalıştırabilirsin.';
  if (p.age < 28) return 'Mentorluk için en az 28 yaşında olmalısın.';
  L.mentee = pid;
  w.user.teamRel = clamp(w.user.teamRel + 3, 0, 100);
  return `${m.fn} ${m.ln} artık senin öğrencin. Her hafta onun gelişimine katkı sağlayacaksın.`;
}

// ---------------------------------------------------------------- SEZON ARASI
export type OffKey = 'ozel' | 'kamp' | 'tatil' | 'aile';
export const OFF_TR: Record<OffKey, { label: string; icon: string; desc: string; cost: number }> = {
  ozel: { label: 'Bireysel özel antrenman', icon: '🏋️', desc: 'Seçilen alanlarda gelişim; yük biraz artar, dinlenme az.', cost: 15_000 },
  kamp: { label: 'Kondisyon & esneklik kampı', icon: '🧘', desc: 'Yük sıfırlanır, kronik bölgeler iyileşir, sezona tam kondisyonla başlarsın.', cost: 25_000 },
  tatil: { label: 'Tatil & dinlenme', icon: '🏝️', desc: 'Stres erir, moral tavan; ama sezona form eksik başlarsın.', cost: 30_000 },
  aile: { label: 'Aile & sosyal zaman', icon: '👨‍👩‍👧', desc: 'Stres ve gece hayatı düşer, odak yükselir; dengeli başlangıç.', cost: 0 },
};

/** Maliyet oyuncunun maaşıyla ölçeklenir: amatör ligde ucuz, yıldızken tam fiyat. Aile zamanı ücretsiz. */
export function offCost(w: World, key: OffKey, phase: 'yaz' | 'kis'): number {
  const base = OFF_TR[key].cost;
  const scale = clamp((userP(w).wage * 52) / 1_500_000, 0.04, 1);
  return Math.round((base * scale * (phase === 'kis' ? 0.5 : 1)) / 50) * 50;
}

export const offKey = (w: World, phase: 'yaz' | 'kis') => `${w.season}-${phase}`;
export function offSeasonPhase(w: World): 'yaz' | 'kis' | null {
  const L = ensureLife(w);
  if (w.week === 1 && L.offDone !== offKey(w, 'yaz')) return 'yaz';
  const mid = Math.floor(w.maxWeek / 2) + 1;
  if (w.week === mid && L.offDone !== offKey(w, 'kis')) return 'kis';
  return null;
}

export function offSeasonChoice(w: World, key: OffKey, focus: 'sut' | 'fizik' | 'teknik' = 'teknik'): string {
  const L = ensureLife(w);
  const phase = offSeasonPhase(w);
  if (!phase) return 'Şu an sezon arası değil.';
  const p = userP(w);
  const o = OFF_TR[key];
  const cost = offCost(w, key, phase);
  if (w.user.money < cost) return `Yeterli paran yok (${money(cost)}).`;
  w.user.money -= cost;
  const k = phase === 'kis' ? 0.5 : 1;
  let t = '';
  if (key === 'ozel') {
    const idx = focus === 'sut' ? [A.shooting, A.composure] : focus === 'fizik' ? [A.pace, A.stamina, A.strength] : [A.technique, A.dribbling, A.passing];
    for (const i of idx) w.user.xp[i] += 1.4 * k;
    for (const i of idx) while (w.user.xp[i] >= 1 && p.a[i] < 99) { w.user.xp[i] -= 1; p.a[i]++; }
    L.load = clamp(L.load + 10, 0, 100); p.form = clamp(p.form + 6, 5, 99); L.stress = clamp(L.stress - 5, 0, 100);
    t = 'Özel hocanla yoğun çalıştın: yeni sezona daha keskin başlıyorsun.';
  } else if (key === 'kamp') {
    L.load = 0; p.fit = 100;
    for (const c of L.chronic) c.level = Math.max(0, c.level - 0.7 * k);
    L.chronic = L.chronic.filter((c) => c.level > 0.05);
    L.stress = clamp(L.stress - 10, 0, 100);
    t = 'Kamp tamamlandı: vücudun sıfırlandı, sakatlık direncin arttı.';
  } else if (key === 'tatil') {
    L.stress = clamp(L.stress - 45 * k, 0, 100); p.morale = clamp(p.morale + 15 * k, 0, 100); L.nightlife = clamp(L.nightlife + 8, 0, 100);
    p.form = clamp(p.form - 6 * k, 5, 99); L.load = clamp(L.load - 25, 0, 100);
    t = 'Tatil yaptın: kafa tamamen dinlendi ama formun biraz düştü.';
  } else {
    L.stress = clamp(L.stress - 30 * k, 0, 100); L.nightlife = clamp(L.nightlife - 20, 0, 100); L.focus = clamp(L.focus + 15, 0, 100);
    p.morale = clamp(p.morale + 8 * k, 0, 100); L.load = clamp(L.load - 20, 0, 100);
    t = 'Ailene ve dostlarına vakit ayırdın: dengeli ve odaklı dönüyorsun.';
  }
  L.offDone = offKey(w, phase);
  addNews(w, `${o.icon} ${phase === 'yaz' ? 'Yaz' : 'Kış'} arası: ${t}`);
  return t;
}

/** Yaz hazırlık maçları (sonuçlar ve formun ısınması). */
export function preseason(w: World, rng: Rng): void {
  const L = ensureLife(w);
  const p = userP(w);
  L.friendlies = [];
  if (!p.club) return;
  const club = w.clubs[p.club];
  const opps = Object.values(w.clubs).filter((c) => c.id !== club.id && Math.abs(c.rep - club.rep) < 25);
  let goals = 0;
  for (let i = 0; i < 3 && opps.length; i++) {
    const o = rng.pick(opps);
    const gf = rng.poisson(1.4 + (club.rep - o.rep) / 40), ga = rng.poisson(1.2 - (club.rep - o.rep) / 50);
    const ug = rng.chance(0.3) ? 1 : 0;
    goals += ug;
    L.friendlies.push(`${club.short} ${Math.max(0, gf)}-${Math.max(0, ga)} ${o.short}${ug ? ' (⚽ sen)' : ''}`);
  }
  p.form = clamp(p.form + 4 + goals * 2, 5, 99);
  p.fit = clamp(p.fit + 10, 0, 100);
  addNews(w, `Hazırlık maçları: ${L.friendlies.join(' · ')}`);
}
