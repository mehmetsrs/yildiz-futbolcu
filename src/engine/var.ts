import type { VarKind, VarLogItem } from '../core/types';
import type { Rng } from '../core/rng';

/**
 * VAR SİSTEMİ
 * Olay (incident) → AVAR kontrolü → (gerekirse) hakemin saha kenarı monitörüne gitmesi (OFR) → karar.
 *  - offside : objektif çizgi kararı; monitöre gidilmez. margin>0 ⇒ ofsayt (gol iptal).
 *  - penalty : temas şiddeti 0–1. Açık hata eşikleri: verilmediyse ≥0.55 ⇒ penaltı, verildiyse ≤0.30 ⇒ iptal.
 *  - handball: kol pozisyonu doğal değil + mesafe ⇒ penaltı.
 *  - redCard : faul şiddeti ≥0.72 ⇒ kırmızı (sarı → kırmızı yükseltme) ; kırmızı verildi ama ≤0.45 ⇒ sarıya iner.
 *  - gkFoul  : gol öncesi kaleciye faul ⇒ gol iptal.
 */
export interface VarIncident {
  kind: VarKind;
  minute: number;
  team: 'home' | 'away'; // olaydan FAYDALANAN (atak yapan) takım
  onField: 'goal' | 'noPenalty' | 'penalty' | 'yellow' | 'red' | 'play';
  marginCm?: number; // ofsayt mesafesi (+ ofsayt, - değil)
  severity?: number; // 0-1 temas/faul şiddeti
  armUnnatural?: boolean;
  distance?: number; // elle oynamada top mesafesi (m)
  scene?: VarScene; // ekranda gösterilecek donmuş kare
}

export interface VarScene {
  attackers: { x: number; y: number }[];
  defenders: { x: number; y: number }[];
  ball: { x: number; y: number };
  focus: { x: number; y: number }; // temas/kritik nokta
  lineY?: { attacker: number; defender: number }; // ofsayt çizgileri
}

export type VarOutcome = 'goalCancelled' | 'goalStands' | 'penaltyAwarded' | 'penaltyCancelled' | 'noPenalty' | 'redCard' | 'yellowStands' | 'downgradedYellow' | 'redStands';

export interface VarDecision {
  outcome: VarOutcome;
  overturned: boolean;
  ofr: boolean; // on-field review (monitör)
  checkSeconds: number;
  title: string;
  detail: string;
  camera: string;
}

const CAMS = ['Kamera 4 — Ters açı', 'Kamera 7 — Yüksek taktik', 'Kamera 12 — Kale arkası', 'Kamera 2 — Ana yayın', 'Ofsayt kamerası 3D'];

export function reviewIncident(inc: VarIncident, rng: Rng): VarDecision {
  const camera = inc.kind === 'offside' ? 'Ofsayt kamerası 3D — kalibre çizgi' : rng.pick(CAMS);
  switch (inc.kind) {
    case 'offside': {
      const m = inc.marginCm ?? 0;
      const off = m > 0;
      return {
        outcome: off ? 'goalCancelled' : 'goalStands', overturned: off, ofr: false, checkSeconds: Math.round(40 + Math.min(120, 400 / (Math.abs(m) + 3))), camera,
        title: off ? 'GOL İPTAL — OFSAYT' : 'GOL GEÇERLİ',
        detail: off ? `Hücum oyuncusu son savunmacının ${m.toFixed(0)} cm önünde.` : `Pozisyon temiz: oyuncu ${Math.abs(m).toFixed(0)} cm geride.`,
      };
    }
    case 'gkFoul': {
      const s = inc.severity ?? 0;
      const foul = s >= 0.5;
      return {
        outcome: foul ? 'goalCancelled' : 'goalStands', overturned: foul, ofr: foul, checkSeconds: rng.int(50, 110), camera,
        title: foul ? 'GOL İPTAL — KALECİYE FAUL' : 'GOL GEÇERLİ', detail: foul ? 'Gol öncesi kaleciye engelleme/itme tespit edildi.' : 'Kaleciye yapılan temas faul için yeterli değil.',
      };
    }
    case 'penalty': {
      const s = inc.severity ?? 0;
      if (inc.onField === 'penalty') {
        const cancel = s <= 0.3;
        return { outcome: cancel ? 'penaltyCancelled' : 'penaltyAwarded', overturned: cancel, ofr: cancel, checkSeconds: rng.int(40, 120), camera,
          title: cancel ? 'PENALTI İPTAL' : 'PENALTI KARARI ONANDI', detail: cancel ? 'Görüntülerde temas yok; oyuncu kendini attı.' : 'Savunmacının ayağa açık teması var.' };
      }
      const give = s >= 0.55;
      return { outcome: give ? 'penaltyAwarded' : 'noPenalty', overturned: give, ofr: give, checkSeconds: rng.int(40, 130), camera,
        title: give ? 'PENALTI!' : 'DEVAM — PENALTI YOK', detail: give ? 'Ceza sahası içinde açık ve net faul.' : 'Temas var ama faul eşiğinde değil.' };
    }
    case 'handball': {
      const give = !!inc.armUnnatural && (inc.distance ?? 5) > 1.5;
      return { outcome: give ? 'penaltyAwarded' : 'noPenalty', overturned: give, ofr: give, checkSeconds: rng.int(50, 140), camera,
        title: give ? 'PENALTI — ELLE OYNAMA' : 'ELLE OYNAMA YOK', detail: give ? 'Kol doğal olmayan pozisyonda, vücut siluetini büyütüyor.' : 'Kol vücuda yakın / top çok yakından geldi.' };
    }
    case 'redCard': {
      const s = inc.severity ?? 0;
      if (inc.onField === 'red') {
        const down = s <= 0.45;
        return { outcome: down ? 'downgradedYellow' : 'redStands', overturned: down, ofr: down, checkSeconds: rng.int(40, 100), camera,
          title: down ? 'KIRMIZI KART SARIYA ÇEVRİLDİ' : 'KIRMIZI KART ONANDI', detail: down ? 'Müdahale dikkatsiz ama aşırı sert değil.' : 'Rakibin güvenliğini tehlikeye atan müdahale.' };
      }
      const up = s >= 0.72;
      return { outcome: up ? 'redCard' : 'yellowStands', overturned: up, ofr: up, checkSeconds: rng.int(40, 110), camera,
        title: up ? 'KIRMIZI KART!' : 'SARI KART YETERLİ', detail: up ? 'Krampon tabanıyla bilekten sert müdahale — ciddi faul.' : 'Faul var, ihraç gerektirmiyor.' };
    }
  }
}

export const VAR_KIND_TR: Record<VarKind, string> = { offside: 'Olası ofsayt', penalty: 'Olası penaltı', handball: 'Olası elle oynama', redCard: 'Olası kırmızı kart', gkFoul: 'Kaleciye faul kontrolü' };

export function logItem(inc: VarIncident, d: VarDecision): VarLogItem {
  const onFieldTr: Record<VarIncident['onField'], string> = { goal: 'Gol', noPenalty: 'Devam', penalty: 'Penaltı', yellow: 'Sarı kart', red: 'Kırmızı kart', play: 'Devam' };
  return { minute: inc.minute, kind: inc.kind, team: inc.team, onField: onFieldTr[inc.onField], final: d.title, overturned: d.overturned, ofr: d.ofr, detail: d.detail };
}

/** Rastgele (arka plan) VAR olayları üretir — maç motoru her dakikada çağırır. */
export function randomIncident(minute: number, team: 'home' | 'away', rng: Rng, afterGoal: boolean): VarIncident {
  if (afterGoal) {
    if (rng.chance(0.75)) {
      const m = rng.normal(-8, 22);
      return { kind: 'offside', minute, team, onField: 'goal', marginCm: Math.round(m), scene: offsideScene(m, rng) };
    }
    return { kind: 'gkFoul', minute, team, onField: 'goal', severity: rng.range(0.1, 0.9), scene: boxScene(rng) };
  }
  const r = rng.next();
  if (r < 0.45) return { kind: 'penalty', minute, team, onField: rng.chance(0.3) ? 'penalty' : 'noPenalty', severity: rng.range(0, 1), scene: boxScene(rng) };
  if (r < 0.7) return { kind: 'handball', minute, team, onField: 'noPenalty', armUnnatural: rng.chance(0.5), distance: rng.range(0.5, 8), scene: boxScene(rng) };
  return { kind: 'redCard', minute, team, onField: rng.chance(0.2) ? 'red' : 'yellow', severity: rng.range(0.2, 1), scene: boxScene(rng) };
}

/** Ofsayt için donmuş kare (koordinatlar: x 0-68, y 0 = kale çizgisi). */
export function offsideScene(marginCm: number, rng: Rng): VarScene {
  const defY = rng.range(9, 20);
  const attY = defY - marginCm / 100;
  return {
    attackers: [{ x: rng.range(22, 46), y: attY }, { x: rng.range(10, 58), y: defY + rng.range(6, 14) }],
    defenders: [{ x: rng.range(18, 50), y: defY }, { x: rng.range(15, 55), y: defY - rng.range(-1, -4) + 2 }, { x: 34, y: 1 }],
    ball: { x: rng.range(15, 55), y: defY + rng.range(12, 22) },
    focus: { x: 34, y: attY },
    lineY: { attacker: attY, defender: defY },
  };
}

export function boxScene(rng: Rng): VarScene {
  const fx = rng.range(24, 44);
  const fy = rng.range(5, 15);
  return {
    attackers: [{ x: fx + 0.6, y: fy - 0.4 }, { x: rng.range(15, 55), y: rng.range(8, 20) }],
    defenders: [{ x: fx - 0.5, y: fy + 0.5 }, { x: rng.range(20, 48), y: rng.range(4, 16) }, { x: 34, y: 1 }],
    ball: { x: fx + 1, y: fy - 1 },
    focus: { x: fx, y: fy },
  };
}
