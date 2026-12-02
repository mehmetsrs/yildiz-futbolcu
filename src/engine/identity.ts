import { A, type Club, type Player, type SigKey, type World } from '../core/types';
import { hashStr } from '../core/rng';
import { ovr } from './ratings';

/**
 * OYUNCU KİMLİĞİ — imza hareketleri, kaptanlık ve duran top sırası.
 */
export interface SigInfo { label: string; desc: string; icon: string; call: string }
export const SIGS: Record<SigKey, SigInfo> = {
  plase: { icon: '🎯', label: 'Uzak Direğe Plase', desc: 'Ceza sahası dışından falsolu plase vuruşlarda isabet ve falso bonusu.', call: 'klasik uzak direğe plasesi' },
  kafa: { icon: '🦅', label: 'Hava Hakimi', desc: 'Kafa vuruşlarında daha geniş erişim ve isabet; son dakikalarda ekstra güç.', call: 'havada asılı kalan kafası' },
  penalti: { icon: '🧊', label: 'Buz Gibi Penaltıcı', desc: 'Penaltıda baskı hissetmez; sapma yarıya iner.', call: 'buz gibi penaltısı' },
  uzunpas: { icon: '📐', label: 'Uzun Pas Ustası', desc: 'Uzun paslarda isabet artar; arka planda daha fazla asist.', call: 'milimetrik uzun pası' },
  frikik: { icon: '🌀', label: 'Frikik Ustası', desc: 'Serbest vuruşlarda daha az sapma, daha sert düşüş (dip); daha çok frikik pozisyonu.', call: 'imza frikiği' },
  calim: { icon: '⚡', label: 'Çalım + Patlama', desc: 'Bire birde daha kolay geçer, çalım sonrası kısa süreli hız patlaması.', call: 'çalım sonrası patlaması' },
  bitirici: { icon: '🦊', label: 'Ceza Sahası Tilkisi', desc: 'Ceza sahası içinden şutlarda soğukkanlılık ve isabet bonusu.', call: 'ceza sahası tilkiliği' },
  roket: { icon: '🚀', label: 'Uzaktan Füze', desc: 'Sert şutlar daha hızlı; 20 m dışından isabet bonusu.', call: 'uzaktan füzesi' },
};

export const SIG_FOR_ARCHETYPE: Record<string, SigKey> = { bitirici: 'bitirici', kanat: 'calim', oyunkurucu: 'uzunpas', fizik: 'kafa', savunmaci: 'kafa' };

/** Oyuncunun özelliklerine göre en uygun imza. */
export function bestSig(p: Player): SigKey {
  const a = p.a;
  const cand: [SigKey, number][] = [
    ['plase', a[A.technique] * 0.6 + a[A.shooting] * 0.4],
    ['kafa', a[A.heading] * 0.7 + a[A.strength] * 0.3],
    ['penalti', a[A.composure] * 0.6 + a[A.shooting] * 0.4 - 4],
    ['uzunpas', a[A.passing] * 0.8 + a[A.technique] * 0.2 - (p.pos === 'ST' ? 10 : 0)],
    ['frikik', a[A.technique] * 0.8 + a[A.shooting] * 0.2 - 3],
    ['calim', a[A.dribbling] * 0.6 + a[A.pace] * 0.4],
    ['bitirici', a[A.shooting] * 0.5 + a[A.composure] * 0.5 + (p.pos === 'ST' ? 4 : 0)],
    ['roket', a[A.shooting] * 0.6 + a[A.strength] * 0.4 - 2],
  ];
  if (p.pos === 'CB' || p.pos === 'GK') return 'kafa';
  cand.sort((x, y) => y[1] - x[1]);
  return cand[0][0];
}

/** İmza atanması: iyi oyuncuların hepsi, diğerlerinin bir kısmı (deterministik). */
export function assignSignatures(w: World): void {
  for (const p of Object.values(w.players)) {
    if (p.sig || p.pos === 'GK') continue;
    const h = (hashStr(`${p.id}-${p.ln}`) >>> 0) % 100;
    if (p.user || ovr(p) >= 74 || (p.real && ovr(p) >= 68) || h < 14) p.sig = bestSig(p);
  }
}

// ---------------------------------------------------------------- hiyerarşi
const captainScore = (w: World, p: Player) =>
  p.a[A.leadership] * 1.3 + Math.min(p.age, 33) * 1.6 + ovr(p) * 0.6 + (p.user ? (w.user.managerRel - 50) * 0.35 + (w.user.teamRel - 50) * 0.35 + w.user.fans * 0.1 : 0);

export function captainOf(w: World, club: Club): Player | null {
  const ps = club.squad.map((id) => w.players[id]).filter(Boolean);
  if (!ps.length) return null;
  return ps.reduce((b, p) => (captainScore(w, p) > captainScore(w, b) ? p : b));
}

/** Penaltı / frikik / korner sırası. Kullanıcının hocayla ilişkisi ve imzası etkiler. */
export function setPieceOrder(w: World, pool: Player[], kind: 'pen' | 'fk' | 'corner'): Player[] {
  const diff = { kolay: 6, normal: 0, zor: -4 }[w.user.difficulty];
  const sc = (p: Player) => {
    const a = p.a;
    let s = kind === 'pen' ? a[A.shooting] * 0.55 + a[A.composure] * 0.45 : kind === 'fk' ? a[A.technique] * 0.7 + a[A.shooting] * 0.3 : a[A.passing] * 0.5 + a[A.technique] * 0.5;
    if (kind === 'pen' && p.sig === 'penalti') s += 8;
    if (kind === 'fk' && p.sig === 'frikik') s += 9;
    if (kind === 'corner' && p.sig === 'uzunpas') s += 5;
    s += Math.min(p.age, 32) * 0.15 + p.a[A.leadership] * 0.05;
    if (p.user) s += (w.user.managerRel - 50) * 0.12 + diff + (w.user.captain ? 3 : 0);
    if (p.pos === 'GK') s -= 40;
    return s;
  };
  return pool.slice().sort((a, b) => sc(b) - sc(a));
}

/** Haftalık: kullanıcının kaptanlık durumunu günceller. */
export function updateCaptaincy(w: World): string | null {
  const p = w.players[w.user.playerId];
  if (!p?.club) { w.user.captain = false; return null; }
  const cap = captainOf(w, w.clubs[p.club]);
  const was = !!w.user.captain;
  w.user.captain = cap?.id === p.id;
  if (!was && w.user.captain) return 'Teknik direktör seni takım kaptanı ilan etti! Pazubent artık sende.';
  if (was && !w.user.captain) return `Kaptanlık pazubendi ${cap ? `${cap.fn} ${cap.ln}` : 'başka bir oyuncuya'} geçti.`;
  return null;
}

/** Kullanıcının duran top sırası (1 = birinci tercih). */
export function userSetPieceRank(w: World, kind: 'pen' | 'fk' | 'corner'): number {
  const p = w.players[w.user.playerId];
  if (!p?.club) return 0;
  const pool = w.clubs[p.club].squad.map((id) => w.players[id]).filter((x) => x && !x.inj);
  return setPieceOrder(w, pool, kind).findIndex((x) => x.id === p.id) + 1;
}
