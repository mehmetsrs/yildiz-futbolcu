import type { ChronicleState, AlbumCard, MatchReport, World } from '../core/types';
import { clamp, money } from '../core/util';
import { userPlayer } from './worldGen';
import { addNews } from './career';
import { ovr } from './ratings';
import { netWorth } from './life';

/**
 * AŞAMA 7 — KARİYER TARİHÇESİ
 * Kariyer Albümü (unutulmaz anlar + mini tekrar), "İlkler" listesi, meydan okumalar ve rozetler, kariyer günlüğü,
 * gazete kupürleri, kişisel rekorlar ve sezonluk form grafiği.
 */

export function ensureChronicle(w: World): ChronicleState {
  if (!w.chronicle) {
    const p = userPlayer(w);
    const club = p.club ? w.clubs[p.club] : null;
    const lg = club ? w.leagues.find((l) => l.id === club.league) : null;
    w.chronicle = {
      album: [], firsts: {}, diary: [], clippings: [], badges: {}, formLog: [],
      records: { seasonGoals: 0, matchGoals: 0, bestRating: 0, maxValue: p.value, maxFee: 0, scoringStreak: 0, curStreak: 0, derbyGoals: 0, euroGoals: 0, finals: 0 },
      startTier: lg?.tier ?? 1, startPyramid: lg?.pyramid ?? null, startClub: club?.name ?? '', seenMedia: 0,
    };
  }
  return w.chronicle;
}

// ------------------------------------------------------------------ İlkler
export const FIRSTS: Record<string, string> = {
  mac: 'İlk profesyonel maç', gol: 'İlk gol', asist: 'İlk asist', derbi: 'İlk derbi golü', hattrick: 'İlk hat-trick', kupa: 'İlk kupa',
  milli: 'İlk milli maç', milligol: 'İlk milli gol', var: 'İlk VAR kararı', avrupa: 'İlk Avrupa golü', final: 'İlk final', kirmizi: 'İlk kırmızı kart',
  transfer: 'İlk transfer', kaptan: 'İlk kaptanlık', odul: 'İlk bireysel ödül', imza: 'İlk imza golü',
};
export function markFirst(w: World, key: keyof typeof FIRSTS | string, text: string): boolean {
  const C = ensureChronicle(w);
  if (C.firsts[key]) return false;
  C.firsts[key] = { season: w.season, week: w.week, text };
  addNews(w, `⭐ ${FIRSTS[key] ?? key}: ${text}`);
  diary(w, `${FIRSTS[key] ?? key} — ${text}`, 'good');
  return true;
}

export function diary(w: World, text: string, tone: 'good' | 'bad' | 'neutral' = 'neutral'): void {
  const C = ensureChronicle(w);
  let s = C.diary.find((d) => d.season === w.season);
  if (!s) { s = { season: w.season, entries: [] }; C.diary.push(s); }
  if (s.entries.some((e) => e.text === text)) return;
  s.entries.push({ week: w.week, text, tone });
  if (s.entries.length > 40) s.entries.shift();
}

function addCard(w: World, c: Omit<AlbumCard, 'id' | 'season' | 'week'>): void {
  const C = ensureChronicle(w);
  C.album.unshift({ id: `${w.season}-${w.week}-${C.album.length}`, season: w.season, week: w.week, ...c });
  if (C.album.length > 150) C.album.length = 150;
  diary(w, `📸 Albüme eklendi: ${c.title}`, 'good');
}

// ------------------------------------------------------------------ maç sonrası
export interface GoalLite { minute: number; pid: number; ast?: number | null; team: 'home' | 'away' }

/** Canlı oynanan maç sonrası: ilkler, albüm kartları, rekorlar, form. */
export function chronicleMatch(w: World, r: MatchReport, goals: GoalLite[], userSide: 'home' | 'away', national = false): void {
  const C = ensureChronicle(w);
  const p = userPlayer(w);
  const opp = userSide === 'home' ? r.away : r.home;
  const score = `${r.home} ${r.hg}-${r.ag} ${r.away}`;
  const myGoals = goals.filter((g) => g.pid === p.id);
  const myGd = userSide === 'home' ? r.hg - r.ag : r.ag - r.hg;
  const timeline = goals.map((g) => ({ m: g.minute, mine: g.team === userSide, me: g.pid === p.id }));
  const derby = r.tags.includes('DERBİ');
  const final = r.tags.includes('FİNAL') || /final/i.test(r.comp);
  const euro = r.tags.includes('AVRUPA GECESİ');
  if (r.minutes > 0) {
    if (national) markFirst(w, 'milli', `${opp} karşısında ay-yıldızlı formayı giydin.`);
    else markFirst(w, 'mac', `${score} — ${r.minutes} dakika, puan ${r.userRating}.`);
    C.formLog.push({ season: w.season, week: w.week, r: r.userRating });
    if (C.formLog.length > 400) C.formLog.splice(0, C.formLog.length - 400);
    C.records.bestRating = Math.max(C.records.bestRating, r.userRating);
  }
  if (final && r.minutes > 0) { C.records.finals++; markFirst(w, 'final', `${score}`); }
  if (r.userAssists > 0) markFirst(w, 'asist', `${score}`);
  if (r.userCard === 'R') markFirst(w, 'kirmizi', `${opp} maçında oyundan atıldın.`);
  if (r.varLog.length && r.minutes > 0) markFirst(w, 'var', `${r.varLog[0].minute}' ${r.varLog[0].final}`);
  if (r.sigGoals) markFirst(w, 'imza', `${opp} karşısında imza hareketinle gol.`);
  if (myGoals.length) {
    const first = markFirst(w, national ? 'milligol' : 'gol', `${myGoals[0].minute}' — ${score}`);
    if (first) addCard(w, { kind: national ? 'milli' : 'gol', icon: national ? '🇹🇷' : '⚽', title: national ? 'İlk milli gol' : 'İlk profesyonel gol', text: `${myGoals[0].minute}. dakikada fileleri havalandırdın.`, opp, score, timeline });
    if (derby) {
      C.records.derbyGoals += myGoals.length;
      markFirst(w, 'derbi', `${opp} ağlarına ${myGoals.length} gol.`);
      addCard(w, { kind: 'derbi', icon: '🔥', title: myGoals.length >= 3 ? 'Derbide hat-trick!' : 'Derbi golü', text: `Derbide ${myGoals.map((g) => g.minute + "'").join(', ')} golleri.`, opp, score, timeline });
    }
    if (euro) { C.records.euroGoals += myGoals.length; if (markFirst(w, 'avrupa', `${opp} karşısında Avrupa golü.`)) addCard(w, { kind: 'avrupa', icon: '🌍', title: 'İlk Avrupa golü', text: 'Avrupa gecesinde sahne senin.', opp, score, timeline }); }
    if (myGoals.length >= 3) {
      markFirst(w, 'hattrick', `${opp} karşısında ${myGoals.length} gol.`);
      if (!derby) addCard(w, { kind: 'hattrick', icon: '🎩', title: `${myGoals.length === 3 ? 'Hat-trick' : myGoals.length + ' gol'}!`, text: `${opp} karşısında ${myGoals.map((g) => g.minute + "'").join(', ')}.`, opp, score, timeline });
    }
    const last = myGoals[myGoals.length - 1];
    if (last.minute >= 85 && myGd === 1) addCard(w, { kind: 'son', icon: '⏱️', title: 'Son dakika galibiyet golü', text: `${last.minute}. dakikada maçı sen kazandırdın!`, opp, score, timeline });
    if (final && myGd > 0) addCard(w, { kind: 'final', icon: '🏆', title: 'Finalde gol', text: `${r.comp} finalinde skora katkı.`, opp, score, timeline });
    C.records.matchGoals = Math.max(C.records.matchGoals, myGoals.length);
  }
  const ov = r.varLog.find((v) => v.overturned && v.team === userSide);
  if (ov && myGd >= 0) addCard(w, { kind: 'var', icon: '🖥️', title: "VAR'dan dönen karar", text: `${ov.minute}' ${ov.onField} → ${ov.final}`, opp, score, timeline });
  if (r.pens && r.minutes > 0 && myGd === 0) addCard(w, { kind: 'penalti', icon: '🥅', title: 'Penaltılarla gelen zafer/hüzün', text: `Penaltılar ${r.pens[0]}-${r.pens[1]}.`, opp, score, timeline });
}

/** Haftalık: hızlı simüle maçlar için ilkler/rekorlar, gol serisi, değer rekoru, gazete kupürleri, rozetler. */
export function chronicleWeek(w: World, appsBefore: number, goalsBefore: number, liveReport: boolean): void {
  const C = ensureChronicle(w);
  const p = userPlayer(w);
  const dApps = p.s.apps - appsBefore, dGoals = p.s.goals - goalsBefore;
  if (dApps > 0 && !liveReport) {
    markFirst(w, 'mac', `${w.season} sezonu ${w.week}. hafta.`);
    if (dGoals > 0) markFirst(w, 'gol', `${w.week}. hafta (hızlı simülasyon).`);
    const avg = p.s.apps ? p.s.rSum / p.s.apps : 6.5;
    C.formLog.push({ season: w.season, week: w.week, r: Math.round(avg * 10) / 10 });
  }
  if (dApps === 1 && !liveReport) C.records.matchGoals = Math.max(C.records.matchGoals, dGoals);
  if (dApps > 0) { if (dGoals > 0) C.records.curStreak++; else C.records.curStreak = 0; C.records.scoringStreak = Math.max(C.records.scoringStreak, C.records.curStreak); }
  C.records.seasonGoals = Math.max(C.records.seasonGoals, p.s.goals);
  C.records.maxValue = Math.max(C.records.maxValue, p.value);
  if (w.user.captain) markFirst(w, 'kaptan', `${p.club ? w.clubs[p.club].name : ''} pazubandı artık sende.`);
  // kupürler: kullanıcıyla ilgili yeni manşetler
  for (const m of w.media.filter((x) => x.aboutUser && (x.season > Math.floor(C.seenMedia / 100) || (x.season === Math.floor(C.seenMedia / 100) && x.week > C.seenMedia % 100)))) {
    if (!C.clippings.some((c) => c.title === m.title && c.season === m.season)) C.clippings.unshift({ ...m });
  }
  if (C.clippings.length > 120) C.clippings.length = 120;
  C.seenMedia = w.season * 100 + w.week;
  checkBadges(w);
}

/** Transfer anı (albüm + ilk). */
export function chronicleTransfer(w: World, from: string | null, to: string, fee: number): void {
  const C = ensureChronicle(w);
  C.records.maxFee = Math.max(C.records.maxFee, fee);
  markFirst(w, 'transfer', `${from ? w.clubs[from]?.name + ' → ' : ''}${w.clubs[to].name}${fee ? ` (${money(fee)})` : ''}`);
  if (fee >= 1_000_000) addCard(w, { kind: 'transfer', icon: '✍️', title: 'Büyük transfer', text: `${w.clubs[to].name} için ${money(fee)} ödendi.`, opp: w.clubs[to].name, score: '', timeline: [] });
}

/** Sezon sonu: kupalar, ödüller, günlük özeti. */
export function chronicleSeasonEnd(w: World, label: string, trophies: string[], awards: { title: string; pid: number; league: string }[]): void {
  const p = userPlayer(w);
  for (const t of trophies) {
    markFirst(w, 'kupa', t);
    addCard(w, { kind: 'sampiyon', icon: '🏆', title: t, text: `${label} sezonunun unutulmaz zaferi.`, opp: '', score: '', timeline: [] });
  }
  for (const a of awards.filter((x) => x.pid === p.id)) {
    markFirst(w, 'odul', `${a.title} (${a.league})`);
    addCard(w, { kind: 'odul', icon: '🏅', title: a.title, text: `${a.league} — ${label}`, opp: '', score: '', timeline: [] });
  }
  const avg = p.s.apps ? (p.s.rSum / p.s.apps).toFixed(2) : '-';
  diary(w, `Sezon özeti ${label}: ${p.s.apps} maç, ${p.s.goals} gol, ${p.s.assists} asist, ort. ${avg}, genel güç ${ovr(p)}.`, 'neutral');
  checkBadges(w);
}

// ------------------------------------------------------------------ meydan okumalar ve rozetler
export interface Challenge { id: string; icon: string; title: string; desc: string; check: (w: World) => boolean; fame: number }
const has = (w: World, re: RegExp) => userPlayer(w).trophies.some((t) => re.test(t));
export const CHALLENGES: Challenge[] = [
  { id: 'alttan', icon: '🪜', title: 'Sokaktan Zirveye', desc: "3. Lig veya aşağısından başla, Süper Lig şampiyonu ol.", fame: 15, check: (w) => ensureChronicle(w).startPyramid === 'TR' && ensureChronicle(w).startTier >= 4 && has(w, /Süper Lig Şampiyonu/) },
  { id: 'golkral', icon: '👟', title: 'Avrupa Gol Kralı', desc: 'Avrupa ilk 10 liginden birinde gol kralı ol.', fame: 10, check: (w) => (w.awards ?? []).some((a) => a.list.some((x) => x.title === 'Gol Kralı' && x.pid === w.user.playerId && w.leagues.some((l) => l.name === x.league && l.tier === 1))) },
  { id: 'sadakat', icon: '💙', title: 'Tek Forma', desc: 'Aynı kulüpte 15 sezon oyna ve jübile yap.', fame: 20, check: (w) => { const h = w.user.history; return h.length >= 15 && h.slice(-15).every((x) => x.club === h[h.length - 1].club) && !!w.legacy?.jubilee; } },
  { id: 'yuzgol', icon: '💯', title: 'Asırlık Golcü', desc: 'Kariyerinde 100 gol at.', fame: 8, check: (w) => { const p = userPlayer(w); return p.c.goals + p.s.goals >= 100; } },
  { id: 'sezon30', icon: '🔥', title: '30 Gollük Sezon', desc: 'Bir sezonda 30 gol at.', fame: 8, check: (w) => ensureChronicle(w).records.seasonGoals >= 30 },
  { id: 'hattrick', icon: '🎩', title: 'Şapkacı', desc: 'Bir maçta hat-trick yap.', fame: 3, check: (w) => !!ensureChronicle(w).firsts.hattrick },
  { id: 'derbi5', icon: '⚔️', title: 'Derbi Kralı', desc: 'Derbilerde 5 gol at.', fame: 6, check: (w) => ensureChronicle(w).records.derbyGoals >= 5 },
  { id: 'milli50', icon: '🇹🇷', title: 'Milli Takımın Direği', desc: '50 milli maça çık.', fame: 10, check: (w) => (w.national?.caps ?? 0) >= 50 },
  { id: 'ucl', icon: '⭐', title: 'Kulağı Büyük Kupa', desc: 'Şampiyonlar Ligi kazan.', fame: 15, check: (w) => has(w, /Şampiyonlar Ligi/) },
  { id: 'altintop', icon: '🥇', title: 'Dünyanın En İyisi', desc: 'Altın Top kazan.', fame: 20, check: (w) => (w.awards ?? []).some((a) => a.list.some((x) => x.title === 'Altın Top' && x.pid === w.user.playerId)) },
  { id: 'gen90', icon: '💪', title: '90 Kulübü', desc: 'Genel gücünü 90\'a çıkar.', fame: 6, check: (w) => ovr(userPlayer(w)) >= 90 },
  { id: 'milyoner', icon: '💰', title: 'Akıllı Yatırımcı', desc: 'Net servetini €10M\'a çıkar.', fame: 4, check: (w) => netWorth(w) >= 10_000_000 },
  { id: 'kupa3', icon: '🏆', title: 'Koleksiyoncu', desc: '3 farklı kupa kazan.', fame: 6, check: (w) => new Set(userPlayer(w).trophies.map((t) => t.replace(/ \d{4}-\d{2}$/, '').replace(/ Şampiyonu.*$/, ''))).size >= 3 },
  { id: 'avrupa', icon: '🌍', title: 'Avrupa Gecesi', desc: 'Avrupa kupalarında 10 gol at.', fame: 6, check: (w) => ensureChronicle(w).records.euroGoals >= 10 },
  { id: 'seri', icon: '📈', title: 'Durdurulamaz', desc: '5 maç üst üste gol at.', fame: 5, check: (w) => ensureChronicle(w).records.scoringStreak >= 5 },
];
export function checkBadges(w: World): string[] {
  const C = ensureChronicle(w);
  const got: string[] = [];
  for (const ch of CHALLENGES) {
    if (C.badges[ch.id]) continue;
    let ok = false;
    try { ok = ch.check(w); } catch { ok = false; }
    if (!ok) continue;
    C.badges[ch.id] = `${w.season}`;
    w.user.fame = clamp(w.user.fame + ch.fame, 0, 100);
    addNews(w, `${ch.icon} Rozet kazandın: ${ch.title}!`);
    diary(w, `Rozet: ${ch.title} — ${ch.desc}`, 'good');
    got.push(ch.title);
  }
  return got;
}

/** Kariyer zaman tüneli: sezon kayıtları + ilkler kronolojik. */
export function timeline(w: World): { season: number; label: string; items: string[] }[] {
  const C = ensureChronicle(w);
  const out = new Map<number, string[]>();
  for (const [k, f] of Object.entries(C.firsts)) (out.get(f.season) ?? out.set(f.season, []).get(f.season)!).push(`⭐ ${FIRSTS[k] ?? k}: ${f.text}`);
  for (const h of w.user.history) {
    const y = Number(h.season.slice(0, 4));
    (out.get(y) ?? out.set(y, []).get(y)!).unshift(`📋 ${h.club} (${h.league}) · ${h.apps} maç ${h.goals} gol ${h.assists} asist · ort. ${h.avg} · GEN ${h.ovr}${h.trophies.length ? ' · 🏆 ' + h.trophies.join(', ') : ''}`);
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([season, items]) => ({ season, label: `${season}-${String((season + 1) % 100).padStart(2, '0')}`, items }));
}
