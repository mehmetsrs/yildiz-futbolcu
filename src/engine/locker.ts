import { A, POS_TR, type Club, type CoachPromise, type GroupKey, type LockerEvent, type LockerGroup, type LockerState, type MatchReport, type Player, type Pos, type SocialPost, type Tone, type World } from '../core/types';
import { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { ovr, ovrFor, clubTargetOvr } from './ratings';
import { addNews, generateUserOffers } from './career';
import { headline, up } from './drama';
import { moveClub } from './transfers';
import type { Atmosphere, Importance } from './atmosphere';

/**
 * SOYUNMA ODASI VE MEDYA (Aşama 4)
 *  - Kadro içi gruplar: tecrübeliler, gençler, yerliler, yabancılar; her grubun lideri, morali ve sana bakışı.
 *  - Takım arkadaşı ilişki ağı: birlikte gol/asist, sözler, yakın arkadaşın gitmesi, yıllar sonra yeniden buluşma.
 *  - Hocayla özel görüşmeler (süre, mevki, transfer önerisi, ayrılık) ve takip edilen sözler.
 *  - Kriz/fırsat olayları (seçimli), maç önü/sonu röportajları, sosyal medya gündemi.
 *  - İç saha serisi ("kale") ve kötü gidişte taraftar protestosu.
 */

const abs = (w: World) => w.season * 100 + w.week;
const userP = (w: World) => w.players[w.user.playerId];
const nameOf = (p: Player) => `${p.fn} ${p.ln}`.trim();
const hash = (a: number, b: number) => (((a * 2654435761) ^ (b * 40503)) >>> 0) % 1000 / 1000;

export const GROUP_META: Record<GroupKey, { name: string; icon: string }> = {
  veteran: { name: 'Tecrübeliler (30+)', icon: '🧔' },
  genc: { name: 'Gençler (≤22)', icon: '🧒' },
  yerli: { name: 'Yerliler', icon: '🏠' },
  yabanci: { name: 'Yabancılar', icon: '🌍' },
};

export const TONE_TR: Record<Tone, { label: string; icon: string }> = {
  humble: { label: 'Alçakgönüllü', icon: '🙏' },
  bold: { label: 'İddialı', icon: '🔥' },
  defend: { label: 'Takımı savun', icon: '🛡️' },
  fans: { label: 'Taraftara seslen', icon: '📣' },
};

export const followersFor = (fame: number) => Math.round(400 * Math.exp(fame / 11.5));

// ---------------------------------------------------------------- KURULUM
export function newLocker(w: World): LockerState {
  return {
    club: null, groups: [], rel: {}, names: {}, formerMates: [], promises: [], benchStreak: 0, lastApps: userP(w).s.apps, lastMeeting: -99,
    event: null, log: [], pre: null, postDone: '', social: [], trends: [], followers: followersFor(w.user.fame), rushed: false, protest: 0, listed: false,
  };
}

/** Kulüp değiştiyse ilişki ağını ve grupları yeniden kurar. */
export function ensureLocker(w: World): LockerState {
  const p = userP(w);
  const L = (w.locker ??= newLocker(w));
  if (L.club !== p.club) {
    for (const [id, r] of Object.entries(L.rel)) if (r >= 55) addFormer(w, L, Number(id));
    L.rel = {}; L.promises = []; L.benchStreak = 0; L.listed = false; L.protest = 0; L.event = null;
    L.club = p.club; L.lastApps = p.s.apps;
    if (p.club) {
      const club = w.clubs[p.club];
      const reunited: string[] = [];
      for (const id of club.squad) if (id !== p.id) {
        L.rel[id] = initialRel(w, p, w.players[id], L);
        if (L.formerMates.includes(id)) reunited.push(nameOf(w.players[id]));
      }
      if (reunited.length) addNews(w, `🤝 Eski dostun ${reunited.join(', ')} ile yeniden aynı formayı giyiyorsun! Saha içi uyumunuz korunuyor.`);
      L.groups = buildGroups(w, club, L);
    } else L.groups = [];
  }
  return L;
}

function addFormer(w: World, L: LockerState, id: number) {
  const pl = w.players[id];
  if (!pl) return;
  if (!L.formerMates.includes(id)) L.formerMates.unshift(id);
  L.names[id] = nameOf(pl);
  if (L.formerMates.length > 30) L.formerMates.length = 30;
}

function initialRel(w: World, u: Player, m: Player, L: LockerState): number {
  if (!m) return 0;
  if (L.formerMates.includes(m.id)) return 65;
  let r = Math.round(hash(m.id, w.seed) * 24 - 12);
  if (m.nat === u.nat) r += 10;
  if (Math.abs(m.age - u.age) <= 3) r += 7;
  if (m.pos === u.pos) r -= 6; // forma rekabeti
  return clamp(r + (w.user.teamRel - 50) * 0.3, -40, 50);
}

const leadScore = (p: Player) => p.a[A.leadership] + p.age * 0.8 + ovr(p) * 0.5;

export function buildGroups(w: World, club: Club, L: LockerState): LockerGroup[] {
  const u = userP(w);
  const ps = club.squad.map((id) => w.players[id]).filter((p) => p && !p.user);
  const defs: [GroupKey, (p: Player) => boolean][] = [
    ['veteran', (p) => p.age >= 30], ['genc', (p) => p.age <= 22], ['yerli', (p) => p.nat === club.country], ['yabanci', (p) => p.nat !== club.country],
  ];
  const out: LockerGroup[] = [];
  for (const [key, f] of defs) {
    const members = ps.filter(f);
    if (members.length < 2) continue;
    const leader = members.reduce((b, p) => (leadScore(p) > leadScore(b) ? p : b), members[0]);
    const prev = L.groups.find((g) => g.key === key);
    const userIn = f(u);
    out.push({ key, name: GROUP_META[key].name, leader: leader.id, members: members.map((p) => p.id), mood: prev?.mood ?? 60, stance: prev?.stance ?? (userIn ? 12 : 0) });
  }
  return out;
}

/** Grubun sana desteği (-100..100): tutum + üyelerle ilişkilerin ortalaması. */
export function groupSupport(L: LockerState, g: LockerGroup): number {
  const rs = g.members.map((id) => L.rel[id] ?? 0);
  const avg = rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : 0;
  const leader = g.leader != null ? L.rel[g.leader] ?? 0 : 0;
  return clamp(g.stance * 0.55 + avg * 0.3 + leader * 0.25, -100, 100);
}

const avgSupport = (L: LockerState) => {
  if (!L.groups.length) return 0;
  const n = L.groups.reduce((s, g) => s + g.members.length, 0) || 1;
  return L.groups.reduce((s, g) => s + groupSupport(L, g) * g.members.length, 0) / n;
};
const shiftStance = (L: LockerState, d: number, key?: GroupKey) => { for (const g of L.groups) if (!key || g.key === key) g.stance = clamp(g.stance + d, -100, 100); };
const shiftRel = (L: LockerState, id: number, d: number) => { if (L.rel[id] != null) L.rel[id] = clamp(L.rel[id] + d, -100, 100); };

// ---------------------------------------------------------------- SERİLER: KALE / PROTESTO
export interface ClubRun { form: string; homeStreak: number; winless: number; lost5: number; fortress: boolean; protest: boolean }
export function clubRun(w: World, clubId: string): ClubRun {
  const c = w.clubs[clubId];
  const ls = c ? w.ls[c.league] : undefined;
  const empty = { form: '', homeStreak: 0, winless: 0, lost5: 0, fortress: false, protest: false };
  if (!ls) return empty;
  const fx = ls.fixtures.filter((f) => f.played && (f.h === clubId || f.a === clubId)).sort((a, b) => a.w - b.w);
  const res = fx.map((f) => { const home = f.h === clubId; const gf = home ? f.hg : f.ag, ga = home ? f.ag : f.hg; return { home, r: gf > ga ? 'G' : gf === ga ? 'B' : 'M' }; });
  let homeStreak = 0;
  for (const x of [...res].reverse().filter((x) => x.home)) { if (x.r === 'M') break; homeStreak++; }
  let winless = 0;
  for (const x of [...res].reverse()) { if (x.r === 'G') break; winless++; }
  const last5 = res.slice(-5);
  const lost5 = last5.filter((x) => x.r === 'M').length;
  return {
    form: res.slice(-6).map((x) => x.r).join(''), homeStreak, winless, lost5,
    fortress: homeStreak >= 5, protest: c.rep >= 35 && res.length >= 5 && (winless >= 6 || lost5 >= 4),
  };
}

/** Canlı maç atmosferine seri etkisi; tribün anlatımı döner. */
export function applyRunToMatch(w: World, home: Club, imp: Importance, atm: Atmosphere): string[] {
  if (!w.clubs[home.id]) return [];
  const r = clubRun(w, home.id);
  const lines: string[] = [];
  if (r.fortress) {
    imp.tags.push('KALE');
    atm.fill = Math.min(1, atm.fill + 0.08); atm.homeBoost += 0.025;
    lines.push(`${home.short} iç sahada ${r.homeStreak} maçtır yenilmiyor — tribünler "burası bizim kalemiz" diye inliyor!`);
  }
  if (r.protest) {
    imp.tags.push('PROTESTO');
    atm.fill = Math.max(0.1, atm.fill * 0.78); atm.homeBoost -= 0.03;
    lines.push(`Kötü gidişe tepki: tribünlerde "Yönetim istifa!" pankartları, bazı taraftarlar maçı protesto ediyor.`);
  }
  atm.attendance = Math.round(atm.capacity * atm.fill / 10) * 10;
  return lines;
}

// ---------------------------------------------------------------- HAFTALIK SOYUNMA ODASI
function clubResultThisWeek(w: World, clubId: string): 'G' | 'B' | 'M' | null {
  const c = w.clubs[clubId];
  const f = w.ls[c.league]?.fixtures.find((x) => x.w === w.week && x.played && (x.h === clubId || x.a === clubId));
  if (!f) return null;
  const gf = f.h === clubId ? f.hg : f.ag, ga = f.h === clubId ? f.ag : f.hg;
  return gf > ga ? 'G' : gf === ga ? 'B' : 'M';
}

export function lockerWeek(w: World, rng: Rng): void {
  const p = userP(w);
  const L = ensureLocker(w);
  L.followers = Math.round(L.followers + (followersFor(w.user.fame) - L.followers) * 0.25);
  if (!p.club) { weeklySocial(w, rng, L, null); return; }
  const club = w.clubs[p.club];
  // kadro değişiklikleri: giden arkadaşlar, gelen yüzler
  const squad = new Set(club.squad);
  for (const id of Object.keys(L.rel).map(Number)) {
    if (squad.has(id)) continue;
    const r = L.rel[id];
    const mate = w.players[id];
    if (mate && r >= 55) {
      addFormer(w, L, id);
      p.morale = clamp(p.morale - 6, 0, 100);
      addNews(w, `💔 Yakın arkadaşın ${nameOf(mate)} takımdan ayrıldı${mate.club ? ` (${w.clubs[mate.club]?.name})` : ''}. Soyunma odasında boşluğu hissediyorsun.`);
    }
    delete L.rel[id];
  }
  for (const id of club.squad) if (id !== p.id && L.rel[id] == null) L.rel[id] = initialRel(w, p, w.players[id], L);
  L.groups = buildGroups(w, club, L);

  // forma süresi
  const res = clubResultThisWeek(w, club.id);
  const played = p.s.apps > L.lastApps;
  if (res) {
    if (played) L.benchStreak = 0;
    else if (!p.inj) L.benchStreak++;
  }
  L.lastApps = p.s.apps;
  if (L.benchStreak >= 3) {
    p.morale = clamp(p.morale - 2, 0, 100);
    if (L.benchStreak === 3) addNews(w, '🪑 Üç maçtır forma giyemiyorsun. Hocayla konuşmayı düşünebilirsin (Soyunma Odası).');
    // aynı durumdaki gençler/yedekler seni yalnız bırakmaz
    shiftStance(L, 0.6, 'genc');
  }

  // sözler
  for (const pr of L.promises) {
    if (pr.status !== 'open') continue;
    if (res && played) pr.progress++;
    if (abs(w) >= pr.due) resolvePromise(w, L, pr, rng);
  }

  // grup morali ve tutumu
  for (const g of L.groups) {
    g.mood = clamp(g.mood + (res === 'G' ? 5 : res === 'M' ? -5 : 0) + (55 - g.mood) * 0.05 - (club.crisis ? 3 : 0) - (L.protest ? 2 : 0), 0, 100);
    g.stance *= 0.985;
  }
  // takım uyumu, grupların desteğine doğru kayar
  const target = 50 + avgSupport(L) / 2 + (w.life?.traits.includes('lider') ? 8 : 0);
  w.user.teamRel = clamp(w.user.teamRel + (target - w.user.teamRel) * (w.life?.traits.includes('lider') ? 0.12 : 0.08), 0, 100);

  // liderler ve hoca
  const avgMood = L.groups.length ? L.groups.reduce((s, g) => s + g.mood, 0) / L.groups.length : 55;
  if (avgMood < 32 && rng.chance(0.25)) {
    club.staff.security = clamp(club.staff.security - 5, 0, 100);
    const vet = L.groups.find((g) => g.key === 'veteran' || g.key === 'yerli');
    const leader = vet?.leader != null ? w.players[vet.leader] : null;
    addNews(w, `Soyunma odası liderleri${leader ? ` (${nameOf(leader)} başta olmak üzere)` : ''} teknik direktöre cephe aldı.`);
    if (rng.chance(0.4)) headline(w, `${up(club.name)}: SOYUNMA ODASI KAYNIYOR`, 'Takımın ağabeyleri hocanın kararlarını sorguluyor; yönetim durumu yakından izliyor.', 'bad', rng, true);
  } else if (avgMood > 72) club.staff.security = clamp(club.staff.security + 1, 0, 100);

  // seriler: kale ve protesto
  const run = clubRun(w, club.id);
  if (L.protest > 0) L.protest--;
  else if (run.protest && rng.chance(0.55)) {
    L.protest = 3;
    club.staff.security = clamp(club.staff.security - 8, 0, 100);
    for (const g of L.groups) g.mood = clamp(g.mood - 5, 0, 100);
    headline(w, `${up(club.name)} TARAFTARI AYAKTA!`, `Son ${Math.max(run.winless, 5)} maçtaki kötü gidiş sonrası taraftarlar tesis önünde toplandı: "Yönetim istifa!"`, 'bad', rng, true);
    addNews(w, '📢 Taraftar grupları kötü gidişi protesto ediyor. İç saha maçlarında tribünler yarı boş ve gergin olabilir.');
    if (p.s.apps && p.s.rSum / p.s.apps < 6.3) w.user.fans = clamp(w.user.fans - 3, 0, 100);
  }
  if (run.fortress && run.homeStreak === 5 && res && club.squad.length) {
    const f = w.ls[club.league].fixtures.find((x) => x.w === w.week && x.h === club.id);
    if (f) headline(w, `${up(club.stadium)} KALEYE DÖNDÜ`, `${club.name} iç sahada üst üste 5 maçtır yenilmiyor. Rakipler bu deplasmandan korkuyor.`, 'good', rng, true);
  }

  // aceleyle dönüşün bedeli
  if (L.rushed) {
    if (played && rng.chance(0.3)) {
      p.inj = { name: 'Sakatlığın nüksetti', weeks: rng.int(3, 6), severe: false };
      addNews(w, '🩹 Erken dönüş pahalıya patladı: sakatlığın nüksetti.');
      headline(w, `${up(p.ln)} YİNE SAKAT`, 'Erken dönüş kararı tartışma yarattı; sağlık ekibi eleştiri oklarının hedefinde.', 'bad', rng, true);
    }
    L.rushed = false;
  }

  // olaylar
  if (L.event && abs(w) > L.event.season * 100 + L.event.week + 1) {
    const t = resolveEvent(w, L.event.def, rng);
    addNews(w, `(Cevap vermedin) ${t}`);
  }
  if (!L.event && rng.chance(0.2)) L.event = makeEvent(w, rng, L, club);
  weeklySocial(w, rng, L, run);
}

function resolvePromise(w: World, L: LockerState, pr: CoachPromise, rng: Rng) {
  const p = userP(w);
  if (pr.kind === 'sure') {
    if (pr.progress >= pr.target) {
      pr.status = 'kept';
      w.user.managerRel = clamp(w.user.managerRel + 3, 0, 100);
      addNews(w, `✅ Hoca sözünü tuttu: son haftalarda ${pr.progress} maçta forma giydin.`);
    } else {
      pr.status = 'broken';
      w.user.managerRel = clamp(w.user.managerRel - 10, 0, 100);
      p.morale = clamp(p.morale - 8, 0, 100);
      shiftStance(L, -3);
      addNews(w, '❌ Hoca sözünü tutmadı. Forma şansı verilmedi; güvenin sarsıldı.');
      if (rng.chance(0.5)) headline(w, `${up(p.ln)} SÖZ BEKLİYORDU`, 'Teknik direktörün verdiği forma sözü yerine gelmedi; oyuncunun çevresi rahatsız.', 'bad', rng, true);
    }
  } else if (pr.kind === 'mevki') {
    const [oldPos, appsAt] = (pr.data ?? '').split(',');
    const games = p.s.apps - Number(appsAt || 0);
    const recent = w.user.reports.filter((r) => r.season === w.season && r.minutes > 0).slice(0, Math.max(1, games));
    const avg = recent.length ? recent.reduce((s, r) => s + r.userRating, 0) / recent.length : 6;
    if (games >= pr.target && avg >= 6.5) {
      pr.status = 'kept';
      addNews(w, `✅ Yeni mevkinde (${POS_TR[p.pos]}) kalıcı oldun! Ortalama ${avg.toFixed(2)}.`);
    } else {
      pr.status = 'broken';
      if (oldPos && oldPos !== p.pos) { p.pos = oldPos as Pos; }
      addNews(w, `Mevki denemesi tutmadı (ort. ${avg.toFixed(2)}, ${games} maç). Hoca seni eski görevine (${POS_TR[p.pos]}) döndürdü.`);
    }
  }
  L.log.unshift(`${pr.text} → ${pr.status === 'kept' ? 'tutuldu' : 'tutulmadı'}`);
  if (L.log.length > 30) L.log.length = 30;
}

// ---------------------------------------------------------------- HOCAYLA ÖZEL GÖRÜŞME
export type MeetingKind = 'sure' | 'mevki' | 'transfer' | 'ayrilik';
export const MEETING_TR: Record<MeetingKind, string> = {
  sure: '⏱️ Daha fazla süre istiyorum', mevki: '🔁 Mevki değişikliği', transfer: '✍️ Transfer önerisi', ayrilik: '🚪 Ayrılmak istiyorum',
};

export function meetingAvailable(w: World): { ok: boolean; reason?: string } {
  const p = userP(w);
  if (!p.club) return { ok: false, reason: 'Kulübün yok.' };
  if (w.week > w.maxWeek) return { ok: false, reason: 'Sezon bitti.' };
  const L = ensureLocker(w);
  const wait = L.lastMeeting + 4 - abs(w);
  if (wait > 0 && L.lastMeeting > 0 && Math.floor(L.lastMeeting / 100) === w.season) return { ok: false, reason: `Hoca seni ${wait} hafta sonra tekrar kabul edecek.` };
  return { ok: true };
}

/** Hocanın sana güveni: ilişki, liderlerin desteği, güç farkı, hocanın kişiliği. */
export function coachTrust(w: World): number {
  const p = userP(w);
  if (!p.club) return 0;
  const club = w.clubs[p.club];
  const L = ensureLocker(w);
  const persona = hash(club.staff.coach.length * 97 + club.staff.coach.charCodeAt(0), 13) * 20 - 10;
  return w.user.managerRel + avgSupport(L) * 0.3 + (ovr(p) - clubTargetOvr(club.rep)) * 2 + persona;
}

export function transferCandidates(w: World): Player[] {
  const p = userP(w);
  if (!p.club) return [];
  const club = w.clubs[p.club];
  const L = ensureLocker(w);
  const tgt = clubTargetOvr(club.rep);
  const friends = L.formerMates.map((id) => w.players[id]).filter((m) => m && m.club !== p.club && m.age <= 33 && ovr(m) >= tgt - 6);
  const free = w.freeAgents.map((id) => w.players[id]).filter((m) => m && m.age <= 31 && ovr(m) >= tgt - 3).sort((a, b) => ovr(b) - ovr(a)).slice(0, 3);
  return [...friends.slice(0, 5), ...free];
}

export function coachMeeting(w: World, kind: MeetingKind, arg?: string | number): { ok: boolean; text: string } {
  const av = meetingAvailable(w);
  if (!av.ok) return { ok: false, text: av.reason! };
  const p = userP(w);
  const club = w.clubs[p.club!];
  const L = ensureLocker(w);
  const rng = new Rng(w.rng ^ (abs(w) * 31 + kind.length));
  const trust = coachTrust(w);
  const coach = club.staff.coach;
  let out: { ok: boolean; text: string };
  if (kind === 'sure') {
    const rounds = Math.max(1, w.week - 1);
    if (L.benchStreak < 2 && p.s.apps >= rounds * 0.7) {
      w.user.managerRel = clamp(w.user.managerRel - 1, 0, 100);
      out = { ok: false, text: `${coach}: "Zaten neredeyse her maç oynuyorsun. Biraz sabır."` };
    } else if (trust >= 55) {
      const pr: CoachPromise = { kind: 'sure', text: 'Önümüzdeki 4 haftada en az 2 maç forma', season: w.season, due: abs(w) + 4, target: 2, progress: 0, status: 'open' };
      L.promises.push(pr);
      out = { ok: true, text: `${coach}: "Haklısın. Önümüzdeki haftalarda sana şans vereceğim — söz." (4 hafta içinde en az 2 maç)` };
    } else if (trust >= 35) {
      w.user.managerRel = clamp(w.user.managerRel - 2, 0, 100);
      out = { ok: false, text: `${coach}: "Formayı antrenmanda kazanırsın. Bana sahada göster."` };
    } else {
      w.user.managerRel = clamp(w.user.managerRel - 6, 0, 100);
      p.morale = clamp(p.morale - 4, 0, 100);
      out = { ok: false, text: `${coach} sinirlendi: "Kadroyu ben kurarım. Bu konuşma burada biter."` };
    }
  } else if (kind === 'mevki') {
    const pos = String(arg) as Pos;
    if (!POS_TR[pos] || pos === p.pos) return { ok: false, text: 'Geçerli bir mevki seç.' };
    if ((pos === 'GK') !== (p.pos === 'GK')) return { ok: false, text: `${coach}: "Kaleci–saha oyuncusu değişimi mi? Ciddi olamazsın."` };
    const cur = ovr(p), next = ovrFor(p.a, pos);
    if (next < cur - 4) {
      out = { ok: false, text: `${coach}: "Özelliklerin ${POS_TR[pos]} için uygun değil (${next} vs ${cur}). Önce o yönlerini geliştir."` };
    } else if (trust >= 45) {
      const pr: CoachPromise = { kind: 'mevki', text: `${POS_TR[pos]} denemesi (3 maç, ort. ≥6.5)`, season: w.season, due: abs(w) + 5, target: 3, progress: 0, status: 'open', data: `${p.pos},${p.s.apps}` };
      p.pos = pos;
      L.promises.push(pr);
      out = { ok: true, text: `${coach}: "Tamam, seni ${POS_TR[pos]} olarak deneyelim. 5 hafta içinde 3 maçta iyi oynarsan kalıcı olur."` };
    } else {
      w.user.managerRel = clamp(w.user.managerRel - 2, 0, 100);
      out = { ok: false, text: `${coach}: "Şu an deneme yapacak lüksümüz yok."` };
    }
  } else if (kind === 'transfer') {
    const cand = w.players[Number(arg)];
    if (!cand) return { ok: false, text: 'Oyuncu bulunamadı.' };
    const seller = cand.club ? w.clubs[cand.club] : null;
    const fee = seller ? cand.value : 0;
    if (club.budget < fee * 1.1) out = { ok: false, text: `${coach}: "${nameOf(cand)} iyi oyuncu ama bütçemiz yetmiyor."` };
    else if (ovr(cand) < clubTargetOvr(club.rep) - 4) out = { ok: false, text: `${coach}: "${nameOf(cand)} bizim seviyemizin altında."` };
    else if (seller && seller.rep > club.rep + 10) out = { ok: false, text: `${seller.name}, ${nameOf(cand)} için teklifimizi reddetti.` };
    else if (trust < 58 || rng.chance(0.25)) { w.user.managerRel = clamp(w.user.managerRel - 1, 0, 100); out = { ok: false, text: `${coach}: "Önerin için teşekkürler, ama planlarımda yok."` }; }
    else {
      if (seller) seller.budget += fee;
      club.budget -= fee;
      moveClub(w, cand, club.id);
      cand.contract = Math.max(cand.contract, w.season + 2);
      L.rel[cand.id] = clamp(Math.max(L.rel[cand.id] ?? 0, 60) + 15, -100, 100);
      w.user.managerRel = clamp(w.user.managerRel + 2, 0, 100);
      out = { ok: true, text: `Önerin kabul edildi! ${nameOf(cand)}${seller ? ` ${seller.name}'dan` : ' serbest oyuncu olarak'} kadroya katıldı.` };
      addNews(w, `✍️ Senin önerinle ${nameOf(cand)} takıma katıldı.`);
      headline(w, `${up(club.name)}'A YENİ TRANSFER: ${up(cand.ln)}`, `Transferde ${p.ln}'ın tavsiyesinin etkili olduğu konuşuluyor.`, 'neutral', rng, true);
    }
  } else {
    if (L.listed) return { ok: false, text: 'Zaten transfer listesindesin.' };
    const key = ovr(p) >= clubTargetOvr(club.rep) + 5 && p.contract > w.season;
    if (key && rng.chance(0.6)) {
      w.user.managerRel = clamp(w.user.managerRel - 4, 0, 100);
      p.morale = clamp(p.morale - 5, 0, 100);
      shiftStance(L, -2);
      out = { ok: false, text: `Başkan ${club.staff.president}: "Sen bu takımın yapı taşısın. Sözleşmen bitene kadar buradasın."` };
    } else {
      L.listed = true;
      const offs = generateUserOffers(w, rng, 4).filter((o) => o.type === 'transfer');
      w.user.offers.push(...offs);
      w.user.fans = clamp(w.user.fans - 6, 0, 100);
      w.user.managerRel = clamp(w.user.managerRel - 8, 0, 100);
      shiftStance(L, -6);
      out = { ok: true, text: `Kulüp seni transfer listesine koydu. ${offs.length ? `${offs.length} teklif geldi (Transfer sekmesi).` : 'Henüz teklif yok, kapıyı aralık tuttular.'}` };
      headline(w, `${up(p.ln)} AYRILMAK İSTİYOR!`, `${club.name} yıldız oyuncusunun talebini kabul etti; taraftarlar tepkili.`, 'bad', rng, true);
    }
  }
  L.lastMeeting = abs(w);
  L.log.unshift(`${MEETING_TR[kind]}: ${out.text}`);
  if (L.log.length > 30) L.log.length = 30;
  w.rng = rng.s;
  return out;
}

// ---------------------------------------------------------------- KRİZ / FIRSAT OLAYLARI
function makeEvent(w: World, rng: Rng, L: LockerState, club: Club): LockerEvent | null {
  const p = userP(w);
  const base = { week: w.week, season: w.season };
  const pool: (() => LockerEvent | null)[] = [];
  const bigClubs = Object.values(w.clubs).filter((c) => c.rep > club.rep + 8 && c.id !== club.id).sort((a, b) => b.rep - a.rep).slice(0, 8);
  if ((w.user.fame >= 20 || ovr(p) >= clubTargetOvr(club.rep) + 4) && bigClubs.length) pool.push(() => {
    const big = rng.pick(bigClubs);
    return { ...base, id: `rumor-${big.id}`, kind: 'rumor', title: '🗞️ Transfer dedikodusu', text: `Gazeteler ${big.name}'ın seni yakından takip ettiğini yazıyor. Muhabirler kapında.`,
      choices: [{ key: 'deny', label: '"Burada mutluyum"', hint: 'Taraftar ve hoca memnun olur' }, { key: 'flirt', label: '"Her oyuncunun hayali"', hint: 'Şöhret artar, taraftar kızar; gerçek teklif gelebilir' }, { key: 'silent', label: 'Yorum yok', hint: 'Nötr' }], def: 'silent' };
  });
  if (p.inj && p.inj.weeks <= 2 && !p.inj.severe) pool.push(() => ({ ...base, id: 'rush', kind: 'rush', title: '🩹 Erken dönüş baskısı', text: `${club.staff.coach} kritik maçlar öncesi seni sahada görmek istiyor; sağlık ekibi bir hafta daha dinlenmeni öneriyor.`,
    choices: [{ key: 'rush', label: 'Oynarım', hint: 'Hemen iyileşirsin ama nüksetme riski (%30)' }, { key: 'wait', label: 'Tam iyileşmeyi bekle', hint: 'Hoca biraz bozulur, kondisyon artar' }], def: 'wait' }));
  const rivals = club.squad.map((id) => w.players[id]).filter((m) => m && !m.user && m.pos === p.pos && ovr(m) >= ovr(p) - 4);
  if (rivals.length) pool.push(() => {
    const r = rng.pick(rivals);
    return { ...base, id: `rival-${r.id}`, kind: 'rival', pid: r.id, title: '⚔️ Forma rakibinden çıkış', text: `${nameOf(r)} basına "Forma benim hakkım, kimse elimden alamaz" dedi. Gözler sende.`,
      choices: [{ key: 'public', label: 'Basın üzerinden cevap ver', hint: 'Taraftar sever, soyunma odası gerilir' }, { key: 'private', label: 'Yüz yüze konuş', hint: 'İlişki düzelir' }, { key: 'ignore', label: 'Görmezden gel', hint: 'Moralin biraz düşer' }], def: 'ignore' };
  });
  const vet = L.groups.find((g) => g.key === 'veteran');
  if (vet?.leader != null && p.age <= 24) pool.push(() => {
    const m = w.players[vet.leader!];
    return { ...base, id: `mentor-${m.id}`, kind: 'mentor', pid: m.id, title: '🧔 Ağabeyden teklif', text: `Takımın tecrübeli ismi ${nameOf(m)} antrenman sonrası sana özel çalışma yapmayı teklif etti.`,
      choices: [{ key: 'accept', label: 'Kabul et', hint: 'Gelişim + ilişki, biraz yorgunluk' }, { key: 'decline', label: 'Nazikçe reddet', hint: 'Ağabey biraz kırılır' }], def: 'decline' };
  });
  const genc = L.groups.find((g) => g.key === 'genc');
  if (genc?.leader != null) pool.push(() => {
    const m = w.players[genc.leader!];
    return { ...base, id: `party-${m.id}`, kind: 'party', pid: m.id, title: '🎉 Gece daveti', text: `${nameOf(m)} maçtan iki gün önce gençlerle doğum günü partisi veriyor ve seni de çağırıyor.`,
      choices: [{ key: 'go', label: 'Git', hint: 'Gençlerle bağ, ama yorgunluk ve basına sızma riski' }, { key: 'decline', label: 'Gitme', hint: 'Gençler biraz bozulur' }], def: 'decline' };
  });
  if (club.crisis && club.unpaid >= 2) pool.push(() => ({ ...base, id: 'boycott', kind: 'boycott', title: '💸 Maaş boykotu', text: `${club.unpaid} haftadır maaş yatmıyor. Takım liderleri antrenman boykotuna katılmanı istiyor.`,
    choices: [{ key: 'join', label: 'Boykota katıl', hint: 'Takım arkadaşları seni bağrına basar, yönetim kızar' }, { key: 'refuse', label: 'Antrenmana çık', hint: 'Hoca memnun, soyunma odası tepkili' }], def: 'refuse' }));
  if (w.user.fame >= 12) pool.push(() => ({ ...base, id: 'charity', kind: 'charity', title: '❤️ Hastane ziyareti', text: 'Kulübün sosyal sorumluluk ekibi çocuk hastanesine ziyaret düzenliyor; senin de gelmeni çok istiyorlar.',
    choices: [{ key: 'go', label: 'Katıl (€1.000 bağış)', hint: 'Taraftar sevgisi ve moral' }, { key: 'skip', label: 'Programım dolu', hint: 'Küçük taraftar kaybı' }], def: 'skip' }));
  if (w.user.fame >= 30 && bigClubs.length && !L.listed) pool.push(() => {
    const big = rng.pick(bigClubs);
    return { ...base, id: `surprise-${big.id}`, kind: 'surprise', title: '📞 Sürpriz teklif', text: `${big.name} menajerin aracılığıyla resmi teklif yapmaya hazır olduğunu iletti.`,
      choices: [{ key: 'listen', label: 'Teklifi dinle', hint: 'Teklif masaya gelir; hoca bozulur' }, { key: 'refuse', label: 'Kapıyı kapat', hint: 'Taraftar ve hoca seni sever' }], def: 'refuse' };
  });
  if (!pool.length) return null;
  const ev = rng.pick(pool)();
  // yakın zamanda yaşanan olay tekrar etmesin
  if (!ev || L.log.slice(0, 5).some((x) => x.startsWith(ev.title))) return null;
  return ev;
}

export function resolveEvent(w: World, key: string, rng: Rng = new Rng(w.rng ^ 0x1e7)): string {
  const L = ensureLocker(w);
  const ev = L.event;
  if (!ev) return '';
  L.event = null;
  const p = userP(w);
  const u = w.user;
  const m = ev.pid != null ? w.players[ev.pid] : null;
  let t = '';
  const fam = (d: number) => { u.fame = clamp(u.fame + d, 0, 100); };
  const fans = (d: number) => { u.fans = clamp(u.fans + d, 0, 100); };
  const mgr = (d: number) => { u.managerRel = clamp(u.managerRel + d, 0, 100); };
  switch (`${ev.kind}:${key}`) {
    case 'rumor:deny': fans(4); mgr(2); fam(0.5); t = '"Burada çok mutluyum." Taraftarlar sosyal medyada seni alkışladı.'; post(w, rng, 'fan', `${p.ln} kulübüne bağlılığını ilan etti, işte bizim oyuncumuz! 💪`, 'good'); break;
    case 'rumor:flirt': {
      fam(2); fans(-5); mgr(-4);
      const big = w.clubs[ev.id.slice(6)];
      t = '"Her oyuncunun hayalidir." Manşetlere çıktın, taraftarlar tepkili.';
      if (big && rng.chance(0.5)) {
        u.offers.push({ id: w.nextId++, club: big.id, type: 'transfer', wage: Math.round(p.wage * 1.6 / 10) * 10, years: 4, fee: p.value, expires: w.week + 3 });
        t += ` ${big.name} resmi teklif yaptı!`;
      }
      post(w, rng, 'fan', `${p.ln} gitmek istiyorsa gitsin, forma kimseye mecbur değil 😤`, 'bad');
      break;
    }
    case 'rumor:silent': fam(0.5); t = 'Yorum yapmadın; dedikodu kendi kendine söndü.'; break;
    case 'rush:rush': if (p.inj) p.inj = null; L.rushed = true; mgr(5); fans(1); t = 'Sağlık ekibine rağmen kadroya döndün. Hoca memnun — umarım bedeli olmaz.'; break;
    case 'rush:wait': mgr(-2); p.fit = clamp(p.fit + 10, 0, 100); t = 'Tam iyileşmeyi bekledin. Hoca biraz bozuldu ama vücudun teşekkür edecek.'; break;
    case 'rival:public':
      fans(3); fam(1); if (m) shiftRel(L, m.id, -35); u.teamRel = clamp(u.teamRel - 4, 0, 100); shiftStance(L, -3, 'veteran');
      t = `"Formayı sahada konuşuruz." ${m ? nameOf(m) : 'Rakibin'} ile aranız iyice açıldı.`;
      post(w, rng, 'press', `Soyunma odasında forma savaşı: ${p.ln} ile ${m?.ln ?? '?'} arasında soğuk rüzgârlar!`, 'neutral');
      break;
    case 'rival:private': if (m) shiftRel(L, m.id, 15); u.teamRel = clamp(u.teamRel + 2, 0, 100); mgr(1); t = `${m ? nameOf(m) : 'Rakibin'} ile oturup konuştunuz; sağlıklı bir rekabette anlaştınız.`; break;
    case 'rival:ignore': p.morale = clamp(p.morale - 2, 0, 100); t = 'Görmezden geldin, ama içten içe canın sıkıldı.'; break;
    case 'mentor:accept': {
      for (const k of [A.composure, A.technique]) u.xp[k] += 0.6;
      p.fit = clamp(p.fit - 6, 0, 100); if (m) shiftRel(L, m.id, 20); shiftStance(L, 6, 'veteran');
      if (m && w.life) w.life.mentor = m.id;
      t = `${m ? nameOf(m) : 'Ağabeyin'} ile ekstra çalıştın: soğukkanlılık ve teknik gelişimi hızlandı.`;
      break;
    }
    case 'mentor:decline': if (m) shiftRel(L, m.id, -8); t = 'Teklifi reddettin; ağabey biraz kırıldı.'; break;
    case 'party:go': {
      shiftStance(L, 8, 'genc'); u.teamRel = clamp(u.teamRel + 2, 0, 100); p.fit = clamp(p.fit - 15, 0, 100); p.morale = clamp(p.morale + 5, 0, 100);
      if (m) shiftRel(L, m.id, 10);
      t = 'Gençlerle harika bir gece geçirdin.';
      if (rng.chance(0.35)) {
        mgr(-6); fans(-2); t += ' Ama fotoğraflar sosyal medyaya sızdı!';
        headline(w, `${up(p.ln)} GECE HAYATINDA`, 'Maçtan iki gün önce eğlence mekânında görüntülendi; teknik heyet rahatsız.', 'bad', rng, true);
        post(w, rng, 'rival', `Maç öncesi parti mi? ${p.ln} profesyonelliği unutmuş 🍾`, 'bad');
      }
      break;
    }
    case 'party:decline': shiftStance(L, -4, 'genc'); t = 'Partiye gitmedin; gençler "bizden değil" diye homurdandı.'; break;
    case 'boycott:join':
      u.teamRel = clamp(u.teamRel + 6, 0, 100); shiftStance(L, 5); mgr(-3); fans(-2); u.trainedThisWeek = true;
      t = 'Boykota katıldın. Takım arkadaşların yanında durduğun için minnettar; yönetim ise öfkeli.';
      break;
    case 'boycott:refuse': shiftStance(L, -8); u.teamRel = clamp(u.teamRel - 5, 0, 100); mgr(3); t = 'Antrenmana çıktın. Hoca takdir etti, soyunma odası ise sana soğuk.'; break;
    case 'charity:go': fans(5); fam(1); p.morale = clamp(p.morale + 3, 0, 100); u.money -= 1000; t = 'Çocuklarla unutulmaz bir gün geçirdin. Taraftarlar duygulandı.'; post(w, rng, 'fan', `${p.ln} bugün hastanedeki çocukları ziyaret etti ❤️ Adam gibi adam!`, 'good'); break;
    case 'charity:skip': fans(-1); t = 'Ziyarete katılmadın.'; break;
    case 'surprise:listen': {
      const big = w.clubs[ev.id.slice(9)];
      mgr(-2);
      if (big) u.offers.push({ id: w.nextId++, club: big.id, type: 'transfer', wage: Math.round(p.wage * 1.8 / 10) * 10, years: 4, fee: p.value, expires: w.week + 2 });
      t = `${big?.name ?? 'Kulüp'} teklifini masaya koydu (Transfer sekmesi, 2 hafta geçerli).`;
      break;
    }
    case 'surprise:refuse': fans(3); mgr(3); t = 'Teklifi dinlemeden reddettin. Taraftarlar bunu duyunca sevindi.'; break;
    default: t = 'Olay kapandı.';
  }
  L.log.unshift(`${ev.title}: ${t}`);
  if (L.log.length > 30) L.log.length = 30;
  return t;
}

// ---------------------------------------------------------------- RÖPORTAJLAR
export interface Interview { question: string; answers: { tone: Tone; text: string }[] }

export function preMatchInterview(w: World, opp: string, derby: boolean): Interview {
  const p = userP(w);
  const L = ensureLocker(w);
  const run = p.club ? clubRun(w, p.club) : null;
  let q = `${opp} maçı öncesi ne düşünüyorsun?`;
  if (derby) q = `Derbi haftası! ${opp} karşısında taraftara ne söz veriyorsun?`;
  else if (L.benchStreak >= 3) q = `Son ${L.benchStreak} maçtır forma giyemedin. Bu maçta şans bekliyor musun?`;
  else if (run && run.winless >= 3) q = `Takım ${run.winless} maçtır kazanamıyor. ${opp} maçında seriyi bitirebilecek misiniz?`;
  else if (p.s.goals >= 5) q = `${p.s.goals} golle formdasın. ${opp} savunması seni nasıl durduracak?`;
  return {
    question: q,
    answers: [
      { tone: 'humble', text: `${opp} saygı duyduğumuz bir takım. Maç maç düşünüyoruz.` },
      { tone: 'bold', text: derby ? 'Bu maçı kazanacağız ve golü ben atacağım!' : 'Yarın gol atacağım, yazın bunu.' },
      { tone: 'defend', text: 'Takımımıza güveniyorum; eleştirilerin hepsi haksız.' },
      { tone: 'fans', text: 'Taraftarımız tribünleri doldursun, bu maçı onlar için oynayacağız!' },
    ],
  };
}

export function postMatchInterview(w: World, r: MatchReport): Interview {
  const p = userP(w);
  const us = r.home === (p.club ? w.clubs[p.club]?.name : '') ? 0 : 1;
  const gf = us === 0 ? r.hg : r.ag, ga = us === 0 ? r.ag : r.hg;
  const res = gf > ga ? 'win' : gf === ga ? 'draw' : 'loss';
  const q = res === 'win' ? (r.userGoals ? `${r.userGoals} golle maçın adamı oldun. Galibiyeti kime armağan ediyorsun?` : 'Önemli bir galibiyet. Neler söylersin?')
    : res === 'draw' ? 'Bir puanla yetindiniz. Memnun musun?' : `${ga}-${gf}'lik mağlubiyetin sorumlusu kim?`;
  return {
    question: q,
    answers: [
      { tone: 'humble', text: res === 'loss' ? 'Önce kendime bakmalıyım, daha iyisini yapmalıydım.' : 'Takım arkadaşlarım olmasa bunların hiçbiri olmazdı.' },
      { tone: 'bold', text: res === 'loss' ? 'Bazı arkadaşlar sahada yoktu, ben elimden geleni yaptım.' : 'Ligin en iyisi olduğumu herkes görüyor.' },
      { tone: 'defend', text: res === 'loss' ? 'Bu takım hep birlikte kazanır, hep birlikte kaybeder. Kimseyi suçlamam.' : 'Herkes savaştı, bu galibiyet hepimizin.' },
      { tone: 'fans', text: res === 'loss' ? 'Taraftarımızdan özür dileriz, bu formayı hak etmedik.' : 'Bu galibiyet tribünlerdeki taraftarımıza armağan!' },
    ],
  };
}

export function givePreInterview(w: World, key: string, tone: Tone): string {
  const L = ensureLocker(w);
  const u = w.user;
  L.pre = { tone, key, claim: tone === 'bold' };
  const rng = new Rng(w.rng ^ 0xa11);
  const p = userP(w);
  switch (tone) {
    case 'humble': u.managerRel = clamp(u.managerRel + 1, 0, 100); shiftStance(L, 2, 'veteran'); return 'Mütevazı açıklaman hocanın ve tecrübelilerin hoşuna gitti.';
    case 'bold':
      u.fame = clamp(u.fame + 1, 0, 100);
      headline(w, `${up(p.ln)}: "GOL ATACAĞIM!"`, 'İddialı açıklama maç öncesi gündemin bir numarası oldu. Sözünü tutabilecek mi?', 'neutral', rng, true);
      post(w, rng, 'rival', `${p.ln} gol atacakmış 😂 Görürüz bakalım...`, 'bad');
      return 'İddialı açıklaman manşet oldu! Maçta akışa daha kolay gireceksin ama gol atamazsan bedeli ağır olur.';
    case 'defend': u.teamRel = clamp(u.teamRel + 2, 0, 100); shiftStance(L, 1); return 'Takım arkadaşlarını savundun; soyunma odasında puan topladın.';
    case 'fans': u.fans = clamp(u.fans + 2, 0, 100); post(w, rng, 'fan', `${p.ln}'ın çağrısına kulak verelim, herkes stada! 📣`, 'good'); return 'Taraftara çağrın karşılık buldu; tribünler seninle.';
  }
}

export function givePostInterview(w: World, r: MatchReport, key: string, tone: Tone): string {
  const L = ensureLocker(w);
  if (L.postDone === key) return 'Bu maç için zaten konuştun.';
  L.postDone = key;
  const u = w.user;
  const p = userP(w);
  const rng = new Rng(w.rng ^ 0xb22);
  const us = r.home === (p.club ? w.clubs[p.club]?.name : '') ? 0 : 1;
  const gf = us === 0 ? r.hg : r.ag, ga = us === 0 ? r.ag : r.hg;
  const res = gf > ga ? 'win' : gf === ga ? 'draw' : 'loss';
  const m = (d: number) => { u.managerRel = clamp(u.managerRel + d, 0, 100); };
  switch (tone) {
    case 'humble': if (res === 'win') { m(2); shiftStance(L, 2); } else u.fans = clamp(u.fans + 1, 0, 100); return 'Alçakgönüllü tavrın takdir topladı.';
    case 'bold':
      if (res === 'loss') {
        m(-4); u.teamRel = clamp(u.teamRel - 4, 0, 100); shiftStance(L, -4);
        headline(w, `${up(p.ln)} TAKIM ARKADAŞLARINI SUÇLADI`, '"Bazı arkadaşlar sahada yoktu" sözleri soyunma odasını karıştırdı.', 'bad', rng, true);
        return 'Takım arkadaşlarını suçladın: soyunma odası ve hoca rahatsız.';
      }
      u.fame = clamp(u.fame + 2, 0, 100); u.fans = clamp(u.fans + 2, 0, 100); post(w, rng, 'fan', `${p.ln} haklı, ligin en iyisi! 🔥`, 'good');
      return 'Özgüvenli sözlerin taraftarı coşturdu; şöhretin arttı.';
    case 'defend': u.teamRel = clamp(u.teamRel + (res === 'loss' ? 4 : 2), 0, 100); shiftStance(L, res === 'loss' ? 3 : 1); if (res === 'loss') m(2); return 'Takımını savundun; arkadaşların bunu unutmayacak.';
    case 'fans':
      u.fans = clamp(u.fans + 3, 0, 100);
      if (res === 'loss') u.teamRel = clamp(u.teamRel - 1, 0, 100);
      post(w, rng, 'fan', res === 'loss' ? `En azından ${p.ln} özür diledi, gerisi utansın.` : `${p.ln} bizi unutmuyor ❤️`, res === 'loss' ? 'neutral' : 'good');
      return 'Taraftara seslendin; tribünlerin gözdesi oluyorsun.';
  }
}

/** Canlı maç öncesi: basın toplantısındaki tavrın akış başlangıcına etkisi. */
export function preMatchFlow(w: World, key: string, home: boolean): number {
  const pre = w.locker?.pre;
  if (!pre || pre.key !== key) return 0;
  return pre.tone === 'bold' ? 12 : pre.tone === 'fans' && home ? 6 : pre.tone === 'humble' ? 3 : 0;
}

/** Canlı maç sonrası: ilişki ağı (gol-asist ortaklığı), iddialı sözün hesabı. */
export function afterUserMatch(w: World, r: MatchReport, key: string, goals: { pid: number; ast: number | null; team: string }[], xi: number[]): void {
  const L = w.locker;
  if (!L) return;
  const uid = w.user.playerId;
  const rng = new Rng(w.rng ^ 0xc33);
  for (const g of goals) {
    if (g.pid === uid && g.ast != null) shiftRel(L, g.ast, 6);
    if (g.ast === uid) shiftRel(L, g.pid, 6);
  }
  if (r.minutes > 0) for (const id of xi) shiftRel(L, id, 0.4);
  const pre = L.pre;
  if (pre && pre.key === key) {
    const p = userP(w);
    if (pre.claim && r.minutes > 0) {
      if (r.userGoals > 0) {
        w.user.fame = clamp(w.user.fame + 3, 0, 100); w.user.fans = clamp(w.user.fans + 4, 0, 100);
        headline(w, `${up(p.ln)} SÖZÜNÜ TUTTU!`, `Maç öncesi "gol atacağım" demişti; ${r.userGoals} golle cevabı sahada verdi.`, 'good', rng, true);
        post(w, rng, 'fan', `Dedi ve yaptı! ${p.ln} efsane 🐐`, 'good');
      } else {
        w.user.fans = clamp(w.user.fans - 4, 0, 100); w.user.fame = clamp(w.user.fame - 1, 0, 100);
        headline(w, `${up(p.ln)}: SÖZ UÇTU`, 'İddialı açıklamalar sahaya yansımadı; rakip taraftar sosyal medyada dalga geçti.', 'bad', rng, true);
        post(w, rng, 'rival', `Hani gol atacaktın ${p.ln}? 🤡`, 'bad');
      }
    }
    L.pre = null;
  }
}

/** Maç anlarında yakın arkadaşlarla pas uyumu: arkadaş ilişkisi oyuncu gücüne bonus. */
export const chemistry = (w: World, pid: number) => Math.round((w.locker?.rel[pid] ?? 0) / 12) + (w.locker?.formerMates.includes(pid) && w.locker.rel[pid] == null ? 5 : 0);

// ---------------------------------------------------------------- SOSYAL MEDYA
const FAN_NAMES = ['Tribün Çocuğu', 'Kale Arkası', 'Efsane Taraftar', 'Forma Aşığı', 'Deplasman Kralı', 'Maç Bileti Cebimde', 'Doksan Artı', 'Şampiyon Kalp'];
const PRESS_HANDLES = [['Manşet Spor', '@mansetspor'], ['Gol Postası', '@golpostasi'], ['Tribün Gazetesi', '@tribungzt'], ['Saha Kenarı', '@sahakenari']];

export function post(w: World, rng: Rng, kind: SocialPost['kind'], text: string, tone: SocialPost['tone']): void {
  const L = (w.locker ??= newLocker(w));
  const p = userP(w);
  const club = p.club ? w.clubs[p.club] : null;
  let author: string, handle: string;
  if (kind === 'press') { const x = rng.pick(PRESS_HANDLES); author = x[0]; handle = x[1]; }
  else if (kind === 'user') { author = nameOf(p); handle = `@${p.ln.toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü0-9]/g, '')}${p.id % 100}`; }
  else {
    author = FAN_NAMES[(text.length * 7 + L.social.length * 3 + w.week) % FAN_NAMES.length];
    const tag = (club?.short ?? 'futbol').toLocaleLowerCase('tr-TR');
    const n = (text.length * 37 + L.social.length * 11 + w.week * 5) % 900 + 10;
    handle = kind === 'rival' ? `@rakip_${n}` : `@${tag}_${n}`;
  }
  const likes = Math.round(L.followers * rng.range(0.01, 0.08) * (tone === 'bad' ? 0.7 : 1) + rng.int(3, 60));
  L.social.unshift({ season: w.season, week: w.week, author, handle, text, likes, tone, kind });
  if (L.social.length > 50) L.social.length = 50;
}

function weeklySocial(w: World, rng: Rng, L: LockerState, run: ClubRun | null): void {
  const p = userP(w);
  const club = p.club ? w.clubs[p.club] : null;
  const r = w.user.lastReport && w.user.lastReport.season === w.season && w.user.lastReport.week === w.week ? w.user.lastReport : null;
  const trends: string[] = [];
  const tag = (s: string) => '#' + s.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü0-9]/g, '');
  if (r && r.minutes > 0) {
    if (r.userGoals >= 2) { trends.push(tag(p.ln)); post(w, rng, 'fan', `${p.ln} bugün başka bir seviyedeydi! ${r.userGoals} gol 🔥`, 'good'); }
    else if (r.userGoals === 1 && rng.chance(0.6)) post(w, rng, 'fan', `${p.ln} golünü attı, devam! ⚽`, 'good');
    else if (r.userRating < 5.8 && rng.chance(0.6)) post(w, rng, 'fan', `${p.ln} bugün yoktu... Hoca bir dahakine kenara alsın.`, 'bad');
  }
  if (L.benchStreak >= 3) { trends.push(tag(`${p.ln}Oynasın`)); if (rng.chance(0.5)) post(w, rng, 'fan', `${p.ln} neden oynamıyor?! Hoca açıklasın! #${p.ln}Oynasın`, 'neutral'); }
  if (club && L.protest > 0) { trends.push(tag(`${club.short}Yönetimİstifa`)); if (rng.chance(0.5)) post(w, rng, 'fan', `Bu yönetimle olmaz. Tribünler boş kalacak. #${club.short}Yönetimİstifa`, 'bad'); }
  if (club && run?.fortress) trends.push(tag(`Kale${club.short}`));
  if (club && club.staff.security < 20) trends.push(tag(`${club.staff.coach.split(' ').pop()}İstifa`));
  if (L.listed) trends.push(tag(`${p.ln}Gitmesin`));
  if (w.user.offers.length && rng.chance(0.3)) { trends.push('#TransferGündemi'); post(w, rng, 'press', `Kulisler hareketli: ${p.ln} için masada ${w.user.offers.length} teklif var.`, 'neutral'); }
  if (w.national?.called) trends.push(tag(`Milli${p.ln}`));
  L.trends = [...new Set([...trends, ...L.trends.filter((t) => !trends.includes(t)).slice(0, 3)])].slice(0, 6);
}

// ---------------------------------------------------------------- YARDIMCILAR (UI)
export function relList(w: World): { p: Player; rel: number }[] {
  const L = ensureLocker(w);
  return Object.entries(L.rel).map(([id, rel]) => ({ p: w.players[Number(id)], rel })).filter((x) => x.p).sort((a, b) => b.rel - a.rel);
}

export function relLabel(r: number): string {
  return r >= 60 ? 'Kankası' : r >= 35 ? 'Yakın arkadaş' : r >= 10 ? 'İyi anlaşıyor' : r > -10 ? 'Mesafeli' : r > -35 ? 'Soğuk' : 'Rakip';
}

export function seasonResetLocker(w: World): void {
  const L = w.locker;
  if (!L) return;
  L.lastApps = 0;
  L.benchStreak = 0;
  L.promises = [];
  L.pre = null;
  L.event = null;
  L.lastMeeting = -99;
  for (const g of L.groups) g.mood = (g.mood + 60) / 2;
}
