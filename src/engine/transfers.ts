import type { Club, Player, RetiredRecord, World } from '../core/types';
import type { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { clubTargetOvr, ovr } from './ratings';
import { makePlayer, nationalityFor, SQUAD_TEMPLATE } from './playerGen';

export function moveClub(w: World, p: Player, to: string | null): void {
  if (p.club) {
    const from = w.clubs[p.club];
    from.squad = from.squad.filter((id) => id !== p.id);
  } else {
    w.freeAgents = w.freeAgents.filter((id) => id !== p.id);
  }
  p.club = to;
  if (to) w.clubs[to].squad.push(p.id);
  else w.freeAgents.push(p.id);
}

/** Yapay zekâ transferleri: yeteneğin kulüp seviyesine göre yukarı/aşağı akışı. */
export function aiTransfers(w: World, rng: Rng): string[] {
  const news: string[] = [];
  const clubs = Object.values(w.clubs);
  const byTarget = clubs.map((c) => ({ c, t: clubTargetOvr(c.rep) }));
  const ids = rng.shuffle(Object.keys(w.players).map(Number));
  for (const id of ids) {
    const p = w.players[id];
    if (!p || p.user || !p.club) continue;
    const src = w.clubs[p.club];
    const o = ovr(p);
    const t = clubTargetOvr(src.rep);
    let dest: Club | null = null;
    if (o >= t + 5 && p.age <= 31 && rng.chance(0.3)) {
      const cands = byTarget.filter((x) => x.c !== src && Math.abs(x.t - o) <= 4 && x.t > t + 2 && x.c.squad.length < 30 && x.c.budget > p.value * 0.6);
      if (cands.length) dest = rng.weighted(cands, (x) => (x.c.country === src.country ? 3 : 1) * (x.c.rep / 50)).c;
    } else if (o <= t - 10 && p.age >= 22 && rng.chance(0.35)) {
      const cands = byTarget.filter((x) => x.c !== src && Math.abs(x.t - o) <= 4 && x.c.squad.length < 28);
      if (cands.length) dest = rng.weighted(cands, (x) => (x.c.country === src.country ? 4 : 1)).c;
      else { moveClub(w, p, null); continue; }
    }
    if (!dest) continue;
    const fee = p.contract > w.season ? p.value : 0;
    dest.budget -= fee;
    src.budget += fee;
    moveClub(w, p, dest.id);
    p.contract = w.season + 1 + rng.int(1, 4);
    if (fee >= 15e6 || (p.real && fee >= 3e6)) news.push(`${p.fn} ${p.ln}: ${src.name} → ${dest.name} (€${(fee / 1e6).toFixed(1)}M)`);
  }
  return news;
}

/** Altyapı (regen) alımı + kadro dengeleme + serbest oyuncular. */
export function squadMaintenance(w: World, rng: Rng): { youth: number } {
  let youth = 0;
  for (const club of Object.values(w.clubs)) {
    const t = clubTargetOvr(club.rep);
    const intake = rng.int(1, 3);
    for (let i = 0; i < intake; i++) {
      const pos = rng.pick(SQUAD_TEMPLATE);
      const age = rng.int(16, 18);
      const yl = (club.fac?.youth ?? 3) - 3;
      const wonder = rng.chance(0.04 + yl * 0.01);
      const pot = clamp(Math.round(t + rng.normal(2 + yl * 2, 7) + (wonder ? 14 : 0)), 45, 95);
      const p = makePlayer({ id: w.nextId++, pos, ovr: clamp(Math.round(t - rng.range(12, 22)), 28, 70), age, nat: nationalityFor(club.country, rng), season: w.season, club: club.id, pot }, rng);
      p.contract = w.season + 3;
      w.players[p.id] = p;
      club.squad.push(p.id);
      youth++;
    }
    const gkCount = () => club.squad.filter((id) => w.players[id].pos === 'GK').length;
    while (gkCount() < 2) {
      const p = makePlayer({ id: w.nextId++, pos: 'GK', ovr: Math.round(t - 3), age: rng.int(20, 30), nat: nationalityFor(club.country, rng), season: w.season, club: club.id }, rng);
      w.players[p.id] = p;
      club.squad.push(p.id);
    }
    // Fazla kadroyu serbest bırak
    if (club.squad.length > 28) {
      const sorted = club.squad.map((id) => w.players[id]).filter((p) => !p.user).sort((a, b) => ovr(a) + (a.pot - ovr(a)) * 0.3 - (ovr(b) + (b.pot - ovr(b)) * 0.3));
      while (club.squad.length > 28 && sorted.length) {
        const p = sorted.shift()!;
        if (p.pos === 'GK' && gkCount() <= 2) continue;
        moveClub(w, p, null);
      }
    }
    // Eksik kadroyu serbest oyuncularla veya yeni oyuncularla tamamla
    while (club.squad.length < 22) {
      const fa = w.freeAgents.map((id) => w.players[id]).filter((p) => p && Math.abs(ovr(p) - (t - 3)) <= 6 && p.age <= 33);
      if (fa.length) {
        const p = rng.pick(fa);
        moveClub(w, p, club.id);
        p.contract = w.season + rng.int(1, 2);
      } else {
        const p = makePlayer({ id: w.nextId++, pos: rng.pick(SQUAD_TEMPLATE), ovr: Math.round(t - rng.range(2, 7)), age: rng.int(19, 29), nat: nationalityFor(club.country, rng), season: w.season, club: club.id }, rng);
        w.players[p.id] = p;
        club.squad.push(p.id);
      }
    }
  }
  return { youth };
}

export function archivePlayer(w: World, p: Player): RetiredRecord {
  const rec: RetiredRecord = {
    id: p.id, name: `${p.fn} ${p.ln}`.trim(), nat: p.nat, pos: p.pos, retiredAt: w.season, age: p.age,
    lastClub: p.club ? w.clubs[p.club].name : 'Serbest', c: { ...p.c }, trophies: [...p.trophies], peakOvr: Math.max(ovr(p), p.pot - 2),
  };
  if (p.real || p.c.apps >= 80 || p.trophies.length) {
    w.archive.push(rec);
    if (w.archive.length > 4000) w.archive.splice(0, w.archive.length - 4000);
  }
  if (p.club) w.clubs[p.club].squad = w.clubs[p.club].squad.filter((id) => id !== p.id);
  w.freeAgents = w.freeAgents.filter((id) => id !== p.id);
  delete w.players[p.id];
  return rec;
}
