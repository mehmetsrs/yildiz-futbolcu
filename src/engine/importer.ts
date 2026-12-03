import type { Player, Pos, World } from '../core/types';
import { POSITIONS } from '../core/types';
import { clamp, slug } from '../core/util';
import { parseReal } from './playerGen';
import { ovr } from './ratings';
import { moveClub } from './transfers';

/**
 * KADRO / İSİM GÜNCELLEME (JSON veya CSV)
 * CSV satırı:   Kulüp;Ad Soyad;POZ;DoğumYılı;Ülke;OVR      (virgül de olur, başlık satırı atlanır)
 * Kulüp adı:    #kulup;Eski Ad;Yeni Ad;KISA
 * JSON:         { "players": [{ "club", "name", "pos", "born", "nat", "ovr" }], "clubs": [{ "from", "to", "short" }] }
 */
export interface ImportRow { club: string; name: string; pos: string; born: number; nat: string; ovr: number }
export interface ImportReport { updated: number; added: number; renamed: number; moved: number; errors: string[] }

const norm = (s: string) => slug(s.trim());

export function parseRoster(text: string): { players: ImportRow[]; clubs: { from: string; to: string; short?: string }[]; errors: string[] } {
  const errors: string[] = [];
  const t = text.trim();
  if (!t) return { players: [], clubs: [], errors: ['Boş içerik.'] };
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      const j = JSON.parse(t);
      const players = (Array.isArray(j) ? j : j.players ?? []) as ImportRow[];
      const clubs = (Array.isArray(j) ? [] : j.clubs ?? []) as { from: string; to: string; short?: string }[];
      return { players, clubs, errors };
    } catch (e) {
      return { players: [], clubs: [], errors: ['JSON okunamadı: ' + (e as Error).message] };
    }
  }
  const players: ImportRow[] = [];
  const clubs: { from: string; to: string; short?: string }[] = [];
  t.split(/\r?\n/).forEach((line, i) => {
    const l = line.trim();
    if (!l || l.startsWith('//')) return;
    const f = l.split(l.includes(';') ? ';' : ',').map((x) => x.trim());
    if (f[0].toLowerCase() === '#kulup') { if (f[1] && f[2]) clubs.push({ from: f[1], to: f[2], short: f[3] }); else errors.push(`Satır ${i + 1}: kulüp satırı eksik.`); return; }
    if (i === 0 && /kul[üu]p/i.test(f[0]) && isNaN(Number(f[3]))) return; // başlık
    if (f.length < 6) { errors.push(`Satır ${i + 1}: 6 alan gerekli (Kulüp;Ad Soyad;POZ;DoğumYılı;Ülke;OVR).`); return; }
    players.push({ club: f[0], name: f[1], pos: f[2].toUpperCase(), born: Number(f[3]), nat: f[4].toUpperCase(), ovr: Number(f[5]) });
  });
  return { players, clubs, errors };
}

function findClub(w: World, name: string) {
  const n = norm(name);
  return Object.values(w.clubs).find((c) => c.id === n || norm(c.name) === n || norm(c.short) === n) ?? null;
}

/** Oyuncunun özelliklerini hedef genel güce ölçekler. */
function scaleTo(p: Player, target: number): void {
  for (let k = 0; k < 6; k++) {
    const d = target - ovr(p);
    if (Math.abs(d) < 1) break;
    p.a = p.a.map((v, i) => (p.pos !== 'GK' && i === 10) || (p.pos === 'GK' && i !== 10 && i !== 8) ? v : clamp(Math.round(v + d), 1, 99));
  }
  p.pot = Math.max(p.pot, ovr(p));
}

export function importRoster(w: World, text: string): ImportReport {
  const { players, clubs, errors } = parseRoster(text);
  const rep: ImportReport = { updated: 0, added: 0, renamed: 0, moved: 0, errors: [...errors] };
  for (const c of clubs) {
    const club = findClub(w, c.from);
    if (!club) { rep.errors.push(`Kulüp bulunamadı: ${c.from}`); continue; }
    club.name = c.to;
    if (c.short) club.short = c.short.toLocaleUpperCase('tr-TR').slice(0, 4);
    rep.renamed++;
  }
  const byName = new Map<string, Player>();
  for (const p of Object.values(w.players)) if (!p.user) byName.set(norm(`${p.fn} ${p.ln}`), p);
  for (const r of players) {
    if (!r.name || !POSITIONS.includes(r.pos as Pos) || !(r.ovr >= 1 && r.ovr <= 99) || !(r.born > 1960 && r.born <= w.season)) { rep.errors.push(`Geçersiz satır: ${r.name || '?'} (${r.pos}, ${r.born}, ${r.ovr})`); continue; }
    const club = findClub(w, r.club);
    if (!club) { rep.errors.push(`Kulüp bulunamadı: ${r.club} (${r.name})`); continue; }
    const ex = byName.get(norm(r.name));
    if (ex) {
      ex.pos = r.pos as Pos; ex.nat = r.nat || ex.nat; ex.age = w.season - r.born; ex.real = true;
      scaleTo(ex, r.ovr);
      if (ex.club !== club.id) { moveClub(w, ex, club.id); rep.moved++; }
      rep.updated++;
      continue;
    }
    const p = parseReal(`${r.name}|${r.pos}|${r.born}|${r.nat || club.country}|${r.ovr}`, w.nextId++, club.id, w.season);
    p.contract = w.season + 2;
    w.players[p.id] = p;
    club.squad.push(p.id);
    byName.set(norm(r.name), p);
    rep.added++;
    // kadro şişerse en zayıf prosedürel oyuncu serbest kalır
    if (club.squad.length > 30) {
      const weakest = club.squad.map((id) => w.players[id]).filter((q) => !q.user && !q.real && q.pos === p.pos).sort((a, b) => ovr(a) - ovr(b))[0];
      if (weakest) moveClub(w, weakest, null);
    }
  }
  return rep;
}

export const IMPORT_SAMPLE = `Kulüp;Ad Soyad;POZ;DoğumYılı;Ülke;OVR
Galatasaray;Örnek Oyuncu;CM;2003;TR;78
#kulup;Karşıyaka;Karşıyaka SK;KSK`;
