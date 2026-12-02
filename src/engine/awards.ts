import type { Award, Player, World } from '../core/types';
import { seasonLabel } from '../core/types';
import type { Rng } from '../core/rng';
import { ovr } from './ratings';
import { headline, up } from './drama';
import { addNews } from './career';

/**
 * BİREYSEL ÖDÜLLER (sezon sonu, istatistikler sıfırlanmadan önce)
 *  - Her lig: Gol Kralı, Asist Kralı, Yılın Oyuncusu (ort. puan, yeterli maç), Yılın Genç Oyuncusu (≤21)
 *  - Altın Top: ilk 10 ligin üst basamağındaki oyuncular; puan, gol/asist, lig gücü, kupalar, milli turnuva
 */
const leagueStrength = (rank?: number) => (rank ? 12 - rank : 0);

export function seasonAwards(w: World, rng: Rng): { list: Award[]; ballon: { name: string; club: string; score: number; pid: number }[] } {
  const list: Award[] = [];
  const label = seasonLabel(w.season);
  const name = (p: Player) => `${p.fn} ${p.ln}`.trim();
  for (const l of w.leagues) {
    const ps = Object.values(w.clubs).filter((c) => c.league === l.id).flatMap((c) => c.squad.map((id) => w.players[id]).filter(Boolean));
    if (!ps.length) continue;
    const rounds = w.ls[l.id]?.rounds ?? 30;
    const club = (p: Player) => (p.club ? w.clubs[p.club]?.name ?? '' : '');
    const by = (f: (p: Player) => number, pool = ps) => pool.reduce((b, p) => (f(p) > f(b) ? p : b), pool[0]);
    const gs = by((p) => p.s.goals + p.s.assists * 0.01);
    if (gs.s.goals > 0) list.push({ title: 'Gol Kralı', league: l.name, name: name(gs), club: club(gs), value: `${gs.s.goals} gol`, pid: gs.id });
    const as = by((p) => p.s.assists + p.s.goals * 0.01);
    if (as.s.assists > 0) list.push({ title: 'Asist Kralı', league: l.name, name: name(as), club: club(as), value: `${as.s.assists} asist`, pid: as.id });
    const eligible = ps.filter((p) => p.s.apps >= rounds * 0.55);
    if (eligible.length) {
      const avg = (p: Player) => p.s.rSum / p.s.apps + p.s.goals * 0.012 + p.s.assists * 0.008;
      const poy = by(avg, eligible);
      list.push({ title: 'Yılın Oyuncusu', league: l.name, name: name(poy), club: club(poy), value: `ort. ${(poy.s.rSum / poy.s.apps).toFixed(2)}`, pid: poy.id });
      const young = eligible.filter((p) => p.age <= 21);
      if (young.length) { const y = by(avg, young); list.push({ title: 'Yılın Genç Oyuncusu', league: l.name, name: name(y), club: club(y), value: `${y.age} yaş · ort. ${(y.s.rSum / y.s.apps).toFixed(2)}`, pid: y.id }); }
    }
  }
  // Altın Top
  const tops = w.leagues.filter((l) => l.tier === 1 && l.coefRank);
  const cand = tops.flatMap((l) => Object.values(w.clubs).filter((c) => c.league === l.id).flatMap((c) => c.squad.map((id) => ({ p: w.players[id], l }))))
    .filter((x) => x.p && x.p.s.apps >= 15);
  const yearTag = String(w.season + 1).slice(-2);
  const scored = cand.map(({ p, l }) => {
    const avg = p.s.rSum / p.s.apps;
    const trophies = p.trophies.filter((t) => t.includes(label) || t.endsWith(String(w.season + 1)) || t.includes(`-${yearTag}`)).length;
    const big = p.trophies.filter((t) => (t.includes('Şampiyonlar Ligi') && t.includes(label)) || t.includes(`EURO ${w.season + 1}`) || t.includes(`Dünya Kupası ${w.season + 1}`)).length;
    const score = avg * 9 + p.s.goals * 0.55 + p.s.assists * 0.35 + leagueStrength(l.coefRank) * 1.2 + ovr(p) * 0.45 + trophies * 4 + big * 10 + (p.pos === 'GK' ? -6 : 0);
    return { name: name(p), club: p.club ? w.clubs[p.club].name : '', score: Math.round(score * 10) / 10, pid: p.id };
  }).sort((a, b) => b.score - a.score).slice(0, 10);
  if (scored[0]) list.unshift({ title: 'Altın Top', league: 'Dünya', name: scored[0].name, club: scored[0].club, value: `${scored[0].score} puan`, pid: scored[0].pid });
  // kullanıcının ödülleri
  const uid = w.user.playerId;
  const me = w.players[uid];
  for (const a of list.filter((x) => x.pid === uid)) {
    const t = `🏅 ${a.title} — ${a.league} ${label}`;
    me.trophies.push(t);
    w.user.fame = Math.min(100, w.user.fame + (a.title === 'Altın Top' ? 20 : a.title === 'Yılın Oyuncusu' ? 6 : 3));
    addNews(w, `🏅 ${a.title} ödülü senin! (${a.league}, ${a.value})`);
    headline(w, `${up(a.title)}: ${up(a.name)}!`, `${a.league} ${label} sezonunda ${a.value} ile ödülün sahibi oldu.`, 'good', rng, true);
  }
  const rank = scored.findIndex((s) => s.pid === uid);
  if (rank > 0) addNews(w, `Altın Top oylamasında ${rank + 1}. oldun!`);
  if (scored[0] && scored[0].pid !== uid) headline(w, `ALTIN TOP ${up(scored[0].name)}'A`, `${scored[0].club} forması giyen yıldız ${label} sezonunun en iyisi seçildi.`, 'neutral', rng);
  (w.awards ??= []).unshift({ season: label, list, ballon: scored });
  if (w.awards.length > 30) w.awards.length = 30;
  return { list, ballon: scored };
}
