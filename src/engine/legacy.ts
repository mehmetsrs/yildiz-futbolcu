import type { Club, LegacyState, Player, World } from '../core/types';
import { A } from '../core/types';
import { Rng } from '../core/rng';
import { clamp, money } from '../core/util';
import { userPlayer } from './worldGen';
import { ovr, clubTargetOvr } from './ratings';
import { addNews } from './career';
import { moveClub } from './transfers';
import { lineupFromPool, type Lineup } from './quickSim';
import { ensureChronicle, diary, checkBadges } from './chronicle';
import { ensureLocker } from './locker';
import { headline } from './drama';
import { facCost } from './market';
import { makePlayer, nationalityFor } from './playerGen';

/**
 * AŞAMA 8 — EFSANE STATÜSÜ, JÜBİLE VE FUTBOL SONRASI HAYAT
 * Kulüp / lig / milli efsane puanı, oynanabilir jübile maçı (Yıldızlar Karması), onurlar (forma numarası, tribün adı, müze, heykel),
 * Kariyer Efsane Kartı, kariyer filmi ve emeklilik sonrası görevler: teknik direktörlük, sportif direktörlük, altyapı antrenörlüğü,
 * TV yorumculuğu, elçilik veya sakin emeklilik.
 */

export function ensureLegacy(w: World): LegacyState {
  if (!w.legacy) w.legacy = { jubilee: null, retiredNumber: null, honours: [], card: null, post: null };
  return w.legacy;
}
export const shirtNumber = (w: World) => userPlayer(w).id % 30 + 1;

// ------------------------------------------------------------------ efsane puanı
export interface ClubLegend { club: string; seasons: number; apps: number; goals: number; assists: number; trophies: number; loyalty: number; score: number }
const clubNameToId = (w: World, name: string) => Object.values(w.clubs).find((c) => c.name === name)?.id ?? null;

/** Sezon kayıtları kulüp kulüp toplanır; sadakat (art arda sezon, düşmede kalmak), rekorlar, kupalar ve taraftar bağı puanlanır. */
export function clubLegends(w: World): ClubLegend[] {
  const p = userPlayer(w);
  const hist = [...w.user.history];
  // içinde bulunulan sezonun istatistikleri henüz kayıtta değilse ekle
  const cur = p.club ? w.clubs[p.club].name : null;
  if (cur && p.s.apps > 0 && !w.user.retired) hist.push({ season: 'şimdi', club: cur, league: '', apps: p.s.apps, goals: p.s.goals, assists: p.s.assists, avg: 0, ovr: ovr(p), trophies: [] });
  const map = new Map<string, ClubLegend & { streak: number; best: number; stayedDown: boolean; lastLeague: string }>();
  let prev = '';
  for (const h of hist) {
    let e = map.get(h.club);
    if (!e) { e = { club: h.club, seasons: 0, apps: 0, goals: 0, assists: 0, trophies: 0, loyalty: 0, score: 0, streak: 0, best: 0, stayedDown: false, lastLeague: h.league }; map.set(h.club, e); }
    e.seasons++; e.apps += h.apps; e.goals += h.goals; e.assists += h.assists; e.trophies += h.trophies.length;
    e.streak = prev === h.club ? e.streak + 1 : 1;
    e.best = Math.max(e.best, e.streak);
    // düşen takımda kalmak sadakat puanıdır
    if (prev === h.club && h.league && e.lastLeague && h.league !== e.lastLeague && /Lig|League|Liga|Serie|Bundes/.test(h.league) && w.leagues.find((l) => l.name === h.league)?.tier! > (w.leagues.find((l) => l.name === e!.lastLeague)?.tier ?? 9)) e.stayedDown = true;
    if (h.league) e.lastLeague = h.league;
    prev = h.club;
  }
  const C = ensureChronicle(w);
  const out: ClubLegend[] = [];
  for (const e of map.values()) {
    const isCurrent = e.club === cur || (!cur && e.club === hist[hist.length - 1]?.club);
    e.loyalty = clamp(e.best * 6 + (e.stayedDown ? 15 : 0), 0, 60);
    const fanBond = isCurrent ? w.user.fans / 5 : 0;
    const crit = isCurrent ? Math.min(12, C.records.derbyGoals * 1.5 + C.records.finals * 2) : 0;
    e.score = Math.round(clamp(e.loyalty * 0.6 + e.apps * 0.08 + e.goals * 0.22 + e.assists * 0.1 + e.trophies * 6 + fanBond + crit, 0, 100));
    out.push({ club: e.club, seasons: e.seasons, apps: e.apps, goals: e.goals, assists: e.assists, trophies: e.trophies, loyalty: e.loyalty, score: e.score });
  }
  return out.sort((a, b) => b.score - a.score);
}
export function leagueLegend(w: World): { league: string; score: number } {
  const p = userPlayer(w);
  const by = new Map<string, number>();
  for (const h of w.user.history) if (h.league) by.set(h.league, (by.get(h.league) ?? 0) + h.goals * 0.15 + h.apps * 0.05 + h.trophies.length * 5);
  for (const a of w.awards ?? []) for (const x of a.list) if (x.pid === p.id) by.set(x.league, (by.get(x.league) ?? 0) + 8);
  const best = [...by].sort((a, b) => b[1] - a[1])[0];
  return best ? { league: best[0], score: Math.round(clamp(best[1], 0, 100)) } : { league: '-', score: 0 };
}
export function nationLegend(w: World): number {
  const n = w.national;
  if (!n) return 0;
  const tourn = (n.log ?? []).filter((l) => /EURO|Dünya Kupası/.test(l)).length;
  return Math.round(clamp(n.caps * 0.9 + n.goals * 2 + n.assists + tourn * 4, 0, 100));
}
export const tierOf = (s: number) => (s >= 80 ? 'EFSANE' : s >= 60 ? 'KULÜP İKONU' : s >= 40 ? 'SEVİLEN İSİM' : 'KARİYER OYUNCUSU');

export function legendCard(w: World): NonNullable<LegacyState['card']> {
  const cl = clubLegends(w)[0];
  const lg = leagueLegend(w);
  const nat = nationLegend(w);
  const top = Math.max(cl?.score ?? 0, lg.score, nat);
  return { club: cl?.club ?? '-', clubScore: cl?.score ?? 0, leagueScore: lg.score, nationScore: nat, tier: tierOf(top) };
}

// ------------------------------------------------------------------ jübile
export const canJubilee = (w: World) => { const p = userPlayer(w); const L = ensureLegacy(w); return !L.jubilee && p.age >= 32 && (clubLegends(w)[0]?.score ?? 0) >= 35; };
/** Jübile kulübü: efsane puanı en yüksek kulüp. */
export function jubileeClub(w: World): Club | null {
  const id = clubNameToId(w, clubLegends(w)[0]?.club ?? '');
  return id ? w.clubs[id] : null;
}
/** Yıldızlar Karması: eski takım arkadaşları + yaşını başını almış yıldızlar. */
export function allStars(w: World, home: Club): { club: Club; lineup: Lineup; homeLineup: Lineup } {
  const L = ensureLocker(w);
  const me = userPlayer(w);
  const mates = L.formerMates.map((id) => w.players[id]).filter((p): p is Player => !!p && !p.user && p.club !== home.id);
  const vets = Object.values(w.players).filter((p) => !p.user && p.age >= 29 && p.club !== home.id).sort((a, b) => ovr(b) - ovr(a)).slice(0, 40);
  const pool = [...new Map([...mates, ...vets].map((p) => [p.id, p])).values()];
  const club: Club = { ...home, id: 'yildizlar-karmasi', name: 'Yıldızlar Karması', short: 'YK', col: ['#ffffff', '#c9a227'], squad: pool.map((p) => p.id), league: home.league };
  const lineup = lineupFromPool(pool);
  const homePool = home.squad.map((id) => w.players[id]).filter((p) => !!p);
  if (!homePool.includes(me)) homePool.push(me);
  const homeLineup = lineupFromPool(homePool, (p) => (p.user ? 999 : ovr(p)));
  return { club, lineup, homeLineup };
}

/** Jübile maçı bitti: onurlar, albüm, veda. */
export function completeJubilee(w: World, goals: number, won: boolean): string[] {
  const L = ensureLegacy(w);
  const label = `${w.season}-${String((w.season + 1) % 100).padStart(2, '0')}`;
  L.jubilee = label;
  const club = jubileeClub(w);
  const out: string[] = [`${club?.name ?? ''} jübile maçı: ${goals ? `${goals} gol attın` : 'gol atamadın ama tribünler adını haykırdı'}${won ? ', takımın kazandı' : ''}.`];
  w.user.fans = 100;
  w.user.fame = clamp(w.user.fame + 10, 0, 100);
  const C = ensureChronicle(w);
  C.album.unshift({ id: `jubile-${label}`, season: w.season, week: w.week, kind: 'jubile', icon: '👋', title: 'Jübile maçı', text: out[0], opp: 'Yıldızlar Karması', score: '', timeline: [] });
  diary(w, `Jübile: ${out[0]}`, 'good');
  out.push(...grantHonours(w));
  checkBadges(w);
  return out;
}

/** Efsane puanına göre onurlar. */
export function grantHonours(w: World): string[] {
  const L = ensureLegacy(w);
  const cl = clubLegends(w)[0];
  if (!cl) return [];
  const out: string[] = [];
  const add = (t: string) => { if (!L.honours.includes(t)) { L.honours.push(t); out.push(t); addNews(w, `🏛️ ${t}`); } };
  if (cl.score >= 40) add(`${cl.club} müzesinde senin için bir köşe açıldı.`);
  if (cl.score >= 55) { L.retiredNumber = shirtNumber(w); add(`${cl.club}, ${shirtNumber(w)} numaralı formayı emekliye ayırdı.`); }
  if (cl.score >= 70) add(`${cl.club} stadında bir tribüne adın verildi.`);
  if (cl.score >= 80) add(`${cl.club} altyapı tesislerine adın verildi.`);
  if (cl.score >= 90) add(`${cl.club} stadının önüne heykelin dikildi.`);
  if (nationLegend(w) >= 60) add('Milli takım tarihinin en büyükleri arasında anılıyorsun.');
  L.card = legendCard(w);
  return out;
}

// ------------------------------------------------------------------ emeklilik ve futbol sonrası
export type PostRole = NonNullable<LegacyState['post']>['role'];
export const POST_TR: Record<PostRole, { label: string; icon: string; desc: string }> = {
  teknik: { label: 'Teknik Direktör', icon: '📋', desc: 'Kadro, taktik ve sezon felsefesi senin; hedef tutmazsa kovulursun.' },
  sportif: { label: 'Sportif Direktör', icon: '🗂️', desc: 'Transfer stratejisi, tesis yatırımı ve kulübün uzun vadeli planı.' },
  altyapi: { label: 'Altyapı Antrenörü', icon: '🌱', desc: 'Yeni nesil yıldızları yetiştir; keşfettiğin gençler senin mirasın olur.' },
  yorumcu: { label: 'TV Yorumcusu', icon: '🎙️', desc: 'Büyük maçları yorumla; şöhretin ve gelirin sürer.' },
  elci: { label: 'Milli Takım Elçisi', icon: '🤝', desc: 'Milli takımın yüzü ol; sponsorluk ve temsil gelirleri.' },
  emekli: { label: 'Sakin Emeklilik', icon: '🌅', desc: 'Birikimlerinle ailene ve kendine zaman ayır. Hikâye burada kapanır.' },
};

/** Futbolu bırak: kulüpten ayrılır, serbest listesinden çıkar (YZ kulüpleri seni yeniden imzalayamaz). */
export function retireUser(w: World): string[] {
  const p = userPlayer(w);
  const lines: string[] = [];
  w.user.retired = true;
  w.user.offers = [];
  if (w.national) w.national.called = false;
  ensureLegacy(w).card = legendCard(w);
  lines.push(...grantHonours(w));
  if (p.club) moveClub(w, p, null);
  w.freeAgents = w.freeAgents.filter((id) => id !== p.id);
  const rng = new Rng(w.rng ^ 0x1e9);
  headline(w, `${p.ln.toLocaleUpperCase('tr-TR')} FUTBOLU BIRAKTI`, `${p.c.apps} maç, ${p.c.goals} gol ve ${p.trophies.length} kupayla dolu bir kariyer sona erdi.`, 'neutral', rng, true);
  diary(w, `Futbolu bıraktım: ${p.c.apps} maç, ${p.c.goals} gol, ${p.trophies.length} kupa.`, 'neutral');
  return lines;
}

export interface PostOffer { role: PostRole; club: string | null; text: string }
/** Şöhret, liderlik, ilişkiler ve kulüp bağlılığı görev tekliflerini belirler. */
export function postOffers(w: World): PostOffer[] {
  const p = userPlayer(w);
  const fame = w.user.fame;
  const lead = p.a[A.leadership];
  const legends = clubLegends(w);
  const level = 30 + fame * 0.45 + lead * 0.15 + (legends[0]?.score ?? 0) * 0.15;
  const out: PostOffer[] = [];
  const clubs = Object.values(w.clubs).filter((c) => c.rep <= level && c.rep >= level - 22).sort((a, b) => b.rep - a.rep);
  const legendClub = clubNameToId(w, legends[0]?.club ?? '');
  const pick = (n: number) => { const r = new Rng((w.rng ^ w.season) >>> 0); return r.shuffle(clubs.slice(0, 30)).slice(0, n); };
  const coachClubs = pick(3);
  if (legendClub && legends[0].score >= 50 && !coachClubs.some((c) => c.id === legendClub)) coachClubs.unshift(w.clubs[legendClub]);
  for (const c of coachClubs.slice(0, 3)) out.push({ role: 'teknik', club: c.id, text: `${c.name} (itibar ${Math.round(c.rep)}) teknik direktörlük teklif ediyor.` });
  if (fame >= 25 || (legends[0]?.score ?? 0) >= 45) { const c = legendClub ? w.clubs[legendClub] : coachClubs[0]; if (c) out.push({ role: 'sportif', club: c.id, text: `${c.name} sportif direktör olmanı istiyor.` }); }
  { const c = legendClub ? w.clubs[legendClub] : clubs[clubs.length - 1]; if (c) out.push({ role: 'altyapi', club: c.id, text: `${c.name} altyapısının başına geçmeni istiyor.` }); }
  if (fame >= 15) out.push({ role: 'yorumcu', club: null, text: 'Bir spor kanalı yorumculuk teklif ediyor.' });
  if ((w.national?.caps ?? 0) >= 15 || fame >= 50) out.push({ role: 'elci', club: null, text: 'Federasyon milli takım elçiliği teklif ediyor.' });
  out.push({ role: 'emekli', club: null, text: 'Hiçbirini kabul etmeyip sakin bir emeklilik.' });
  return out;
}

export function startPost(w: World, o: PostOffer): string {
  const L = ensureLegacy(w);
  const prevRating = L.post?.rating ?? 50;
  const rating = clamp(Math.round(prevRating * 0.5 + 25 + w.user.fame * 0.2 + userPlayer(w).a[A.leadership] * 0.1), 30, 80);
  L.post = { role: o.role, club: o.club, since: w.season, seasons: L.post?.seasons ?? [], rating };
  const c = o.club ? w.clubs[o.club] : null;
  if (o.role === 'teknik' && c) c.staff = { ...c.staff, coach: `${userPlayer(w).fn} ${userPlayer(w).ln}`, coachSince: w.season };
  const t = `${POST_TR[o.role].icon} Yeni görev: ${POST_TR[o.role].label}${c ? ` — ${c.name}` : ''}.`;
  addNews(w, t);
  diary(w, t, 'good');
  return t;
}

export type Philosophy = 'hucum' | 'denge' | 'savunma' | 'genc' | 'yildiz' | 'tesis' | 'altyapi';
export const PHIL_TR: Record<Philosophy, string> = {
  hucum: '⚔️ Hücum futbolu', denge: '⚖️ Dengeli', savunma: '🛡️ Önce savunma', genc: '🌱 Gençlere şans',
  yildiz: '⭐ Yıldız transferi', tesis: '🏗️ Tesis yatırımı', altyapi: '🎓 Altyapıya yatırım',
};
export const philosophiesFor = (role: PostRole): Philosophy[] => (role === 'teknik' ? ['hucum', 'denge', 'savunma', 'genc'] : role === 'sportif' ? ['yildiz', 'tesis', 'altyapi'] : role === 'altyapi' ? ['genc', 'altyapi'] : []);

/** Sezon başı kararı uygulanır (kalıcı etkiler: transfer, tesis, gençler). */
export function applyPhilosophy(w: World, ph: Philosophy): string {
  const L = ensureLegacy(w);
  const post = L.post;
  const c = post?.club ? w.clubs[post.club] : null;
  if (!post || !c) return '';
  post.phil = ph;
  const rng = new Rng((w.rng ^ 0x9a1) >>> 0);
  if (ph === 'yildiz') {
    const budget = c.budget * 0.5;
    const target = Object.values(w.players).filter((p) => !p.user && p.club && p.club !== c.id && p.value <= budget && ovr(p) >= clubTargetOvr(c.rep) + 3 && p.age <= 30).sort((a, b) => ovr(b) - ovr(a))[0];
    if (target) {
      const from = w.clubs[target.club!];
      from.budget += target.value; c.budget -= target.value;
      moveClub(w, target, c.id);
      target.contract = w.season + 3;
      return `Yıldız transferi: ${target.fn} ${target.ln} (${from.name}, ${money(target.value)}).`;
    }
    return 'Bütçeye uygun yıldız bulunamadı.';
  }
  if (ph === 'tesis' && c.fac) {
    const k = (['train', 'med', 'youth'] as const).reduce((a, b) => (c.fac![a] <= c.fac![b] ? a : b));
    const cost = facCost(c, c.fac[k] + 1);
    if (c.fac[k] < 5 && c.budget >= cost) { c.budget -= cost; c.fac[k]++; return `Tesis yatırımı: ${k === 'train' ? 'antrenman' : k === 'med' ? 'sağlık' : 'altyapı'} seviye ${c.fac[k]} (${money(cost)}).`; }
    return 'Tesis yatırımı için bütçe yetersiz.';
  }
  if (ph === 'altyapi' || (post.role === 'altyapi' && ph === 'genc')) {
    const n = post.role === 'altyapi' ? 2 : 1;
    const names: string[] = [];
    for (let i = 0; i < n; i++) {
      const pos = rng.pick(['ST', 'W', 'AM', 'CM', 'CB', 'FB'] as const);
      const pot = clamp(Math.round(clubTargetOvr(c.rep) + 8 + post.rating / 8 + rng.normal(0, 4)), 60, 97);
      const p = makePlayer({ id: w.nextId++, pos, ovr: clamp(Math.round(clubTargetOvr(c.rep) - 14), 30, 70), age: 17, nat: nationalityFor(c.country, rng), season: w.season, club: c.id, pot }, rng);
      p.contract = w.season + 3;
      w.players[p.id] = p;
      c.squad.push(p.id);
      names.push(`${p.fn} ${p.ln} (potansiyel ${pot})`);
    }
    if (c.fac && c.fac.youth < 5 && ph === 'altyapi' && c.budget > facCost(c, c.fac.youth + 1)) { c.budget -= facCost(c, c.fac.youth + 1); c.fac.youth++; }
    return `Keşfettiğin gençler A takıma yükseldi: ${names.join(', ')}.`;
  }
  return `${PHIL_TR[ph]} felsefesi benimsendi.`;
}

/** Haftalık: teknik direktör felsefesi ve kalitesi oyuncuların form/moraline yansır; yorumcu/elçi geliri. */
export function postWeek(w: World): void {
  const post = w.legacy?.post;
  if (!post || !w.user.retired) return;
  if (post.role === 'yorumcu') { w.user.money += Math.round(2000 + w.user.fame * 120); return; }
  if (post.role === 'elci') { w.user.money += Math.round(1500 + w.user.fame * 80); return; }
  if (post.role === 'altyapi' || post.role === 'sportif') { w.user.money += post.role === 'sportif' ? 6000 : 3000; return; }
  if (post.role !== 'teknik' || !post.club) return;
  w.user.money += Math.round(4000 + (w.clubs[post.club]?.rep ?? 40) * 150);
  const ph = (post.phil as Philosophy | undefined) ?? 'denge';
  const q = (post.rating - 50) / 50; // -0.4..+0.6
  for (const id of w.clubs[post.club]?.squad ?? []) {
    const p = w.players[id];
    if (!p) continue;
    const att = ['ST', 'W', 'AM'].includes(p.pos), def = ['CB', 'FB', 'DM', 'GK'].includes(p.pos);
    const tilt = ph === 'hucum' ? (att ? 2 : -0.5) : ph === 'savunma' ? (def ? 2 : -0.5) : ph === 'genc' ? (p.age <= 22 ? 2.5 : -0.3) : 0.8;
    p.form = clamp(p.form + q * 2 + tilt * 0.6, 5, 99);
    p.morale = clamp(p.morale + q * 1.5, 0, 100);
  }
}

/** Sezon sonu: görev değerlendirmesi (hedef, kovulma, yeni teklifler). */
export function postSeasonEnd(w: World): string | null {
  const post = w.legacy?.post;
  if (!post || !w.user.retired || post.role === 'emekli') return null;
  const c = post.club ? w.clubs[post.club] : null;
  let text: string, ok = true;
  if ((post.role === 'teknik' || post.role === 'sportif') && c) {
    ok = c.goal?.met !== false;
    post.rating = clamp(post.rating + (ok ? 8 : -12), 5, 99);
    text = `${c.name}: sezon hedefi ${ok ? 'tuttu ✅' : 'tutmadı ❌'} · değerlendirme ${post.rating}`;
    if (!ok && (post.rating < 40 || post.seasons.filter((s) => !s.ok).length >= 1) && post.role === 'teknik') {
      text += ' · Yönetim yollarınızı ayırdı.';
      post.club = null;
    }
  } else if (post.role === 'altyapi' && c) {
    const kids = c.squad.map((id) => w.players[id]).filter((p) => p && p.age <= 21);
    const best = kids.sort((a, b) => ovr(b) - ovr(a))[0];
    post.rating = clamp(post.rating + 4, 5, 99);
    text = `${c.name} altyapısı: ${kids.length} genç A takımda${best ? `, en parlak: ${best.fn} ${best.ln} (${ovr(best)})` : ''}.`;
  } else {
    post.rating = clamp(post.rating + 2, 5, 99);
    w.user.fame = clamp(w.user.fame + (post.role === 'yorumcu' ? 1 : 0.5), 0, 100);
    text = post.role === 'yorumcu' ? `Yorumculukta bir sezon daha: şöhret ${Math.round(w.user.fame)}.` : `Elçilik görevinde bir sezon daha.`;
  }
  post.seasons.push({ season: w.season - 1, text, ok });
  diary(w, text, ok ? 'good' : 'bad');
  addNews(w, text);
  return text;
}

// ------------------------------------------------------------------ kariyer filmi
export interface FilmSlide { title: string; sub: string; lines: string[]; icon: string }
export function careerFilm(w: World): FilmSlide[] {
  const p = userPlayer(w);
  const C = ensureChronicle(w);
  const L = ensureLegacy(w);
  const slides: FilmSlide[] = [{ icon: '🎬', title: `${p.fn} ${p.ln}`, sub: 'Bir futbolcunun hikâyesi', lines: [`${C.startClub} formasıyla başladı.`, `${p.c.apps + p.s.apps} maç · ${p.c.goals + p.s.goals} gol · ${p.c.assists + p.s.assists} asist`] }];
  for (const h of w.user.history) {
    const y = Number(h.season.slice(0, 4));
    const album = C.album.filter((a) => a.season === y).slice(0, 3).map((a) => `${a.icon} ${a.title}`);
    const firsts = Object.entries(C.firsts).filter(([, f]) => f.season === y).map(([, f]) => `⭐ ${f.text}`).slice(0, 2);
    const clip = C.clippings.find((c) => c.season === y);
    slides.push({ icon: h.trophies.length ? '🏆' : '⚽', title: h.season, sub: `${h.club} · ${h.league}`, lines: [`${h.apps} maç, ${h.goals} gol, ${h.assists} asist (ort. ${h.avg})`, ...h.trophies.map((t) => `🏆 ${t}`), ...album, ...firsts, clip ? `🗞️ "${clip.title}"` : ''].filter(Boolean) });
  }
  const card = L.card ?? legendCard(w);
  slides.push({ icon: '🏛️', title: card.tier, sub: `${card.club} efsane puanı ${card.clubScore}`, lines: [...L.honours, `Rozetler: ${Object.keys(C.badges).length}`, L.jubilee ? `Jübile: ${L.jubilee}` : ''].filter(Boolean) });
  return slides;
}
