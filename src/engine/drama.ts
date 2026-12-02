import type { Club, Headline, Pundit, World, MatchReport } from '../core/types';
import { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { NAMES } from '../data/names';
import { standings } from './fixtures';
import { clubTargetOvr } from './ratings';

/**
 * KULÜP DRAMI & MEDYA
 *  - Teknik direktör koltuğu (güven puanı) → kötü seride kovulma, yeni hoca
 *  - Başkanlık: kriz sırasında istifa, sezon sonu seçim; yeni başkan bütçe enjekte eder
 *  - Mali kriz → ödenmeyen maaşlar → oyuncu isyanı (antrenman boykotu)
 *  - Spor gazetesi manşetleri ve TV yorumcuları
 * Not: Başkan/hoca isimleri kurgusaldır (gerçek kişilerle ilgili yanıltıcı haber üretmemek için).
 */
export const up = (s: string) => s.toLocaleUpperCase('tr-TR');

export const PAPERS = ['Manşet Spor', 'Gol Postası', 'Tribün Gazetesi', 'Saha Kenarı', 'Kale Arkası'];
export const PUNDITS = [
  { name: 'Erol Kaptanoğlu', role: 'Eski milli futbolcu' },
  { name: 'Selin Aydemir', role: 'Taktik analisti' },
  { name: 'Hikmet Duran', role: 'Eski FIFA hakemi (VAR yorumcusu)' },
  { name: 'Cemal Ateşoğlu', role: 'Spor yazarı' },
  { name: 'Nuri Bektaş', role: 'Eski teknik direktör' },
];

export function personName(country: string, rng: Rng): string {
  const pool = NAMES[country] ?? NAMES.EN;
  return `${rng.pick(pool.f)} ${rng.pick(pool.l)}`;
}

export function newStaff(c: Pick<Club, 'country'>, season: number, rng: Rng) {
  return { president: personName(c.country, rng), coach: personName(rng.chance(0.75) ? c.country : rng.pick(['ES', 'IT', 'PT', 'DE', 'NL']), rng), coachSince: season, security: 60, presidentSince: season };
}

export function headline(w: World, title: string, sub: string, tone: Headline['tone'], rng: Rng, aboutUser = false): void {
  w.media.unshift({ season: w.season, week: w.week, paper: rng.pick(PAPERS), title, sub, tone, aboutUser });
  if (w.media.length > 80) w.media.length = 80;
}

/** Haftalık dram: sonuçlara göre hoca güveni, mali kriz, başkan istifası, isyan, manşetler. */
export function weeklyDrama(w: World, rng: Rng, week: number): void {
  const userClubId = w.players[w.user.playerId].club;
  for (const l of w.leagues) {
    const ls = w.ls[l.id];
    const table = standings(ls);
    const n = table.length;
    const results = ls.fixtures.filter((f) => f.w === week && f.played);
    const repRank = [...table].sort((a, b) => w.clubs[b.club].rep - w.clubs[a.club].rep).map((r) => r.club);
    for (const f of results) {
      for (const side of ['h', 'a'] as const) {
        const c = w.clubs[f[side]];
        const gf = side === 'h' ? f.hg : f.ag;
        const ga = side === 'h' ? f.ag : f.hg;
        const expected = repRank.indexOf(c.id) + 1;
        const pos = table.findIndex((r) => r.club === c.id) + 1;
        const under = clamp((pos - expected) / n, -1, 1);
        c.staff.security = clamp(c.staff.security + (gf > ga ? 5 : gf === ga ? 0.5 : -5) - under * 4 + (week < 5 ? 2 : 0), 0, 100);
        if (c.staff.security < 8 && week > 5 && rng.chance(0.3)) sackCoach(w, c, rng, l.tier === 1 || c.rep > 60);
      }
      // sürpriz sonuç manşeti (üst lig)
      const h = w.clubs[f.h];
      const a = w.clubs[f.a];
      if (l.tier === 1 && Math.abs(h.rep - a.rep) > 18 && rng.chance(0.4)) {
        const fav = h.rep > a.rep ? h : a;
        const favLost = (fav === h && f.hg < f.ag) || (fav === a && f.ag < f.hg);
        if (favLost) headline(w, `${up(fav.name)} YIKILDI!`, `${h.name} ${f.hg}-${f.ag} ${a.name}: haftanın sürprizi`, 'bad', rng);
      }
    }
    if (l.tier === 1 && table[0] && rng.chance(0.12)) {
      const leader = w.clubs[table[0].club];
      headline(w, `${l.name}: zirvede ${leader.name}`, `${table[0].pts} puanla liderlik koltuğunda. ${w.clubs[table[1].club].name} takipte.`, 'neutral', rng);
    }
  }
  // Mali durum
  for (const c of Object.values(w.clubs)) {
    const lowTr = c.country === 'TR' && c.rep < 60;
    if (!c.crisis && rng.chance(lowTr ? 0.004 : c.country === 'TR' ? 0.002 : 0.0007)) {
      c.crisis = true;
      if (c.id === userClubId || c.rep > 65) headline(w, `${up(c.name)}: MALİ KRİZ!`, 'Kulübün hesaplarına haciz geldi, maaşlar ödenemiyor.', 'bad', rng, c.id === userClubId);
    }
    if (c.crisis) {
      c.unpaid++;
      if (rng.chance(0.06)) changePresident(w, c, rng, 'Mali kriz sonrası başkan istifa etti');
      else if (rng.chance(0.08)) { c.crisis = false; c.unpaid = 0; if (c.id === userClubId) headline(w, 'MAAŞLAR ÖDENDİ', `${c.name} yönetimi birikmiş alacakları kapattı.`, 'good', rng, true); }
      if (c.unpaid >= 3 && rng.chance(0.25)) playerRevolt(w, c, rng);
    }
  }
}

export function sackCoach(w: World, c: Club, rng: Rng, headlineIt: boolean): void {
  const old = c.staff.coach;
  c.staff.coach = personName(rng.chance(0.7) ? c.country : rng.pick(['ES', 'IT', 'PT', 'DE']), rng);
  c.staff.coachSince = w.season;
  c.staff.security = 62;
  const userHere = w.players[w.user.playerId].club === c.id;
  if (userHere) {
    w.user.managerRel = 45;
    w.user.news.unshift({ week: w.week, season: w.season, text: `Teknik direktör ${old} görevden alındı. Yeni hoca ${c.staff.coach} — kendini yeniden kanıtlaman gerek!` });
  }
  if (headlineIt || userHere) headline(w, `${up(c.name)}: ${up(old)} DÖNEMİ BİTTİ`, `Yönetim kötü gidişe dur dedi. Yeni teknik direktör: ${c.staff.coach}.`, 'bad', rng, userHere);
}

export function changePresident(w: World, c: Club, rng: Rng, reason: string): void {
  const old = c.staff.president;
  c.staff.president = personName(c.country, rng);
  c.staff.presidentSince = w.season;
  c.budget += Math.round(Math.exp(c.rep / 10) * 3000 * rng.range(0.5, 1.5));
  c.crisis = false;
  c.unpaid = 0;
  const userHere = w.players[w.user.playerId].club === c.id;
  if (userHere || c.rep > 60) headline(w, `${up(c.name)}: YENİ BAŞKAN ${up(c.staff.president)}`, `${reason}. ${old} dönemi sona erdi, yeni yönetim transfer sözü verdi.`, 'neutral', rng, userHere);
  if (rng.chance(0.4)) sackCoach(w, c, rng, false);
}

export function playerRevolt(w: World, c: Club, rng: Rng): void {
  for (const id of c.squad) {
    const p = w.players[id];
    p.morale = clamp(p.morale - 12, 0, 100);
    p.form = clamp(p.form - 5, 0, 100);
  }
  const userHere = w.players[w.user.playerId].club === c.id;
  headline(w, `${up(c.name)}: SOYUNMA ODASINDA İSYAN!`, `${c.unpaid} haftadır maaş alamayan oyuncular antrenmana çıkmadı.`, 'bad', rng, userHere);
  if (userHere) w.user.news.unshift({ week: w.week, season: w.season, text: 'Takım arkadaşların ödenmeyen maaşlar yüzünden antrenmanı boykot etti. Kariyer ekranından tavır alabilirsin.' });
}

/** Sezon sonu başkanlık seçimleri ve hoca değerlendirmesi. */
export function seasonEndBoard(w: World, rng: Rng, finalTables: Record<string, string[]>): void {
  for (const c of Object.values(w.clubs)) {
    const order = finalTables[c.league] ?? [];
    const pos = order.indexOf(c.id) + 1;
    const bad = c.goal?.met === false || (!c.goal && pos > order.length * 0.7);
    if (rng.chance(c.crisis ? 0.5 : bad ? 0.2 : 0.07)) changePresident(w, c, rng, 'Olağan genel kurulda seçim yapıldı');
    else if (bad && !c.goal && rng.chance(0.45)) sackCoach(w, c, rng, c.rep > 60);
  }
}

/** Kullanıcının maçı için TV yorumcuları. */
export function punditComments(r: MatchReport, userName: string, rng: Rng): Pundit[] {
  const out: Pundit[] = [];
  const p = () => rng.pick(PUNDITS.filter((x) => !x.role.includes('hakem') && !out.some((o) => o.name === x.name)));
  const rating = r.userRating;
  if (r.minutes > 0) {
    const a = p();
    let t: string;
    if (r.userGoals >= 3) t = `${userName} bu akşam tarih yazdı. Hat-trick yapan bir genç... Böyle yetenek kolay çıkmaz!`;
    else if (rating >= 8) t = `${userName} oyunun yıldızıydı. Top ayağına geldiğinde tribünler ayağa kalkıyor.`;
    else if (rating >= 7) t = `${userName} iyi bir maç çıkardı, özgüveni giderek artıyor.`;
    else if (rating >= 6) t = `${userName} vasat bir performans gösterdi, daha fazlasını bekliyoruz.`;
    else t = `${userName} bugün sahada yoktu. Teknik direktör bu performansı uzun süre unutmaz.`;
    out.push({ ...a, text: t });
  }
  const b = p();
  const gd = r.hg - r.ag;
  out.push({ ...b, text: gd === 0 ? 'İki takım da birbirine üstünlük kuramadı, beraberlik adil.' : Math.abs(gd) >= 3 ? 'Tek taraflı bir maç izledik; kaybeden tarafın savunma organizasyonu felaketti.' : 'Detaylarda kazanılan bir maç. Duran toplar ve geçiş anları belirleyici oldu.' });
  for (const v of r.varLog.slice(0, 2)) {
    const ref = PUNDITS[2];
    const agree = rng.chance(v.overturned ? 0.7 : 0.8);
    out.push({ ...ref, text: `${v.minute}. dakika, ${v.final}: ${agree ? 'VAR doğru müdahale etti, karar net.' : 'Bence burada müdahale edilecek açık bir hata yoktu, saha kararı korunmalıydı.'} ${v.detail}` });
  }
  if (r.tags.includes('DERBİ')) out.push({ ...p(), text: `${r.attendance.toLocaleString('tr-TR')} seyirci, koreografiler, meşaleler... Derbi atmosferi muhteşemdi!` });
  return out;
}

/** Kullanıcının maç sonrası manşeti. */
export function userHeadline(w: World, r: MatchReport, userName: string, rng: Rng): void {
  const surname = up(userName.split(' ').pop()!);
  if (r.userGoals >= 3) headline(w, `${surname} ŞOVU!`, `Hat-trick yaptı, ${r.home} ${r.hg}-${r.ag} ${r.away}`, 'good', rng, true);
  else if (r.userRating >= 8.3) headline(w, `YENİ YILDIZ DOĞUYOR: ${surname}`, `Puan ${r.userRating.toFixed(1)} — ${r.userGoals} gol, ${r.userAssists} asist`, 'good', rng, true);
  else if (r.minutes > 45 && r.userRating < 5.2) headline(w, `${surname} SINIFTA KALDI`, 'Taraftarlar sosyal medyada tepki gösterdi.', 'bad', rng, true);
  else if (r.varLog.some((v) => v.overturned) && rng.chance(0.5)) headline(w, 'VAR GECESİ!', `${r.home}-${r.away} maçında VAR kararları tartışma yarattı.`, 'neutral', rng);
}

/** Antrenmanı asma. */
export function skipTraining(w: World, rng: Rng): string {
  if (w.user.trainedThisWeek) return 'Bu hafta zaten bir aktivite yaptın.';
  const p = w.players[w.user.playerId];
  const club = p.club ? w.clubs[p.club] : null;
  if (!club) return 'Kulübün yok, asacak antrenman da yok.';
  w.user.trainedThisWeek = true;
  w.user.skipped++;
  p.morale = clamp(p.morale + 6, 0, 100);
  p.fit = clamp(p.fit + 8, 0, 100);
  const caught = rng.chance(0.55 + w.user.skipped * 0.08);
  if (!caught) return 'Antrenmanı astın, gece hayatının tadını çıkardın. Kimse fark etmedi... şimdilik.';
  const fine = Math.round(Math.max(200, p.wage * 0.5));
  w.user.money -= fine;
  w.user.managerRel = clamp(w.user.managerRel - 10, 0, 100);
  w.user.teamRel = clamp(w.user.teamRel - 3, 0, 100);
  w.user.fans = clamp(w.user.fans - 2, 0, 100);
  if (w.user.skipped >= 3 || w.user.fame > 30) headline(w, `${up(p.ln)} ANTRENMANI ASTI!`, `${club.staff.coach}: "Disiplinsizliğe göz yummam." Oyuncuya €${fine} ceza.`, 'bad', rng, true);
  return `Yakalandın! ${club.staff.coach} sana €${fine} para cezası kesti, güveni azaldı.`;
}

/** Maaş ödenmediği için sözleşmeyi tek taraflı feshetme (3+ hafta). */
export function terminateForUnpaid(w: World): string | null {
  const p = w.players[w.user.playerId];
  if (!p.club) return null;
  const c = w.clubs[p.club];
  if (c.unpaid < 3) return null;
  return c.name;
}

export const expectedPos = (c: Club) => clubTargetOvr(c.rep);
