import type { Club } from '../core/types';
import type { Rng } from '../core/rng';
import { clamp } from '../core/util';

/**
 * MAÇ KOŞULLARI — hava, zemin, rüzgâr, saat.
 * Takvim: 1. hafta ≈ Ağustos ortası; ~15–25. haftalar kış (Aralık–Şubat).
 * Etkiler:
 *  - Yağmur: top zeminde hızlanır ve kayar (sürtünme ↓), pas/kontrol hatası ↑, kaleci topu seker
 *  - Çamur/ağır zemin: top yavaşlar, yorgunluk ve kas sakatlığı riski ↑, gol beklentisi ↓
 *  - Kar/donmuş zemin: top yavaş, kayma, kas sakatlığı riski ↑↑
 *  - Rüzgâr: havadaki topu (şut/orta/frikik) sürükler
 *  - Gece: projektör ışıkları; görüş etkisi yok, atmosfer +
 */
export type Weather = 'acik' | 'bulutlu' | 'yagmur' | 'saganak' | 'kar' | 'sis';
export type Pitch = 'iyi' | 'islak' | 'agir' | 'camur' | 'karli' | 'donmus';
export type KickOff = 'gunduz' | 'aksam' | 'gece';

export interface Conditions {
  weather: Weather;
  pitch: Pitch;
  kickoff: KickOff;
  tempC: number;
  wind: { x: number; y: number }; // m/s² etkisi (dünya koordinatında)
  windKmh: number;
  /** zemindeki topun sürtünme çarpanı (1 = normal; <1 kayar/hızlı, >1 yavaş) */
  friction: number;
  /** oyuncu ivme/hız çarpanı */
  footing: number;
  /** pas/kontrol hatası ekleme (radyan sapma) */
  passErr: number;
  /** kaleci topu tutamama/sektirme eğilimi */
  gkSlip: number;
  goalMul: number;
  fatigueMul: number;
  injuryMul: number;
  label: string;
  icon: string;
}

export const WEATHER_TR: Record<Weather, string> = { acik: 'Açık', bulutlu: 'Bulutlu', yagmur: 'Yağmurlu', saganak: 'Sağanak', kar: 'Karlı', sis: 'Sisli' };
export const PITCH_TR: Record<Pitch, string> = { iyi: 'İyi zemin', islak: 'Islak zemin', agir: 'Ağır zemin', camur: 'Çamurlu zemin', karli: 'Karla kaplı zemin', donmus: 'Donmuş zemin' };
export const KICKOFF_TR: Record<KickOff, string> = { gunduz: 'Gündüz', aksam: 'Akşam', gece: 'Gece (ışıklar altında)' };
const ICON: Record<Weather, string> = { acik: '☀️', bulutlu: '⛅', yagmur: '🌧️', saganak: '⛈️', kar: '🌨️', sis: '🌫️' };

const COLD_TR = ['erzurum', 'kars', 'sivas', 'ağrı', 'agri', 'van', 'erzincan', 'ardahan', 'bayburt', 'gümüşhane', 'gumushane', 'kayseri', 'iğdır', 'igdir', 'bitlis', 'muş', 'hakkari', 'yozgat', 'kastamonu', 'bolu', 'karabük', 'çorum', 'tokat', 'amed', 'diyarbakır'];
const RAINY_TR = ['trabzon', 'rize', 'giresun', 'ordu', 'samsun', 'artvin', 'zonguldak', 'kocaeli', 'sakarya', 'düzce', 'bartın'];
const WARM_TR = ['antalya', 'alanya', 'mersin', 'adana', 'hatay', 'bodrum', 'muğla', 'aydın', 'izmir', 'göztepe', 'gaziantep', 'kahramanmaraş', 'şanlıurfa'];

/** Sezon haftasından takvim ayı (1–12). */
export function monthOf(week: number, maxWeek: number): number {
  const t = clamp((week - 1) / Math.max(1, maxWeek - 1), 0, 1);
  const m = 8 + t * 9.6; // Ağustos ortası → Mayıs sonu
  return ((Math.floor(m) - 1) % 12) + 1;
}

type Climate = 'cold' | 'rainy' | 'warm' | 'temperate' | 'continental' | 'mediterranean' | 'atlantic';
function climateOf(c: Club): Climate {
  const n = `${c.name} ${c.stadium}`.toLocaleLowerCase('tr-TR');
  if (c.country === 'TR') {
    if (COLD_TR.some((k) => n.includes(k))) return 'cold';
    if (RAINY_TR.some((k) => n.includes(k))) return 'rainy';
    if (WARM_TR.some((k) => n.includes(k))) return 'warm';
    return 'temperate';
  }
  if (['ENG', 'EN', 'NED', 'NL', 'BEL', 'BE'].includes(c.country)) return 'atlantic';
  if (['GER', 'DE', 'CZE', 'CZ'].includes(c.country)) return 'continental';
  if (['ESP', 'ES', 'POR', 'PT', 'ITA', 'IT'].includes(c.country)) return 'mediterranean';
  return 'temperate';
}

export function matchConditions(home: Club, week: number, maxWeek: number, rng: Rng, importance = 0): Conditions {
  const month = monthOf(week, maxWeek);
  const winter = month === 12 || month <= 2;
  const shoulder = month === 11 || month === 3;
  const cl = climateOf(home);
  const base: Record<Climate, number[]> = { // [yaz, ilkbahar/sonbahar, kış] sıcaklık
    cold: [24, 6, -9], rainy: [25, 13, 7], warm: [33, 20, 13], temperate: [29, 13, 4],
    continental: [23, 9, 0], mediterranean: [30, 17, 10], atlantic: [20, 10, 5],
  };
  const [ts, , tw] = base[cl];
  // yumuşak yıllık eğri: Temmuz sonu zirve, Ocak sonu dip; akşam/gece maçları daha serin
  const mc = 8 + clamp((week - 1) / Math.max(1, maxWeek - 1), 0, 1) * 9.6;
  const seasonal = Math.cos(((mc - 7.6) / 12) * Math.PI * 2);
  const kickoff: KickOff = importance > 0.45 || home.rep > 70 ? (rng.chance(0.75) ? 'gece' : 'aksam') : rng.pick(['gunduz', 'gunduz', 'aksam', 'gece']);
  const temp = Math.round((ts + tw) / 2 + ((ts - tw) / 2) * seasonal - (kickoff === 'gece' ? 3 : kickoff === 'aksam' ? 1.5 : 0) + rng.normal(0, 2.5));
  const rainP = ({ cold: 0.18, rainy: 0.42, warm: 0.12, temperate: 0.22, continental: 0.27, mediterranean: 0.16, atlantic: 0.4 } as const)[cl] * (winter || shoulder ? 1.3 : 0.7) * (temp >= 27 ? 0.4 : 1);
  let weather: Weather = 'acik';
  const r = rng.next();
  if (temp <= 1 && r < rainP * 1.4) weather = 'kar';
  else if (r < rainP * 0.3) weather = 'saganak';
  else if (r < rainP) weather = 'yagmur';
  else if (r < rainP + 0.05 && (winter || shoulder)) weather = 'sis';
  else if (r < rainP + 0.3) weather = 'bulutlu';
  let pitch: Pitch = 'iyi';
  const lowerLeague = home.rep < 45;
  if (weather === 'kar') pitch = rng.chance(0.55) ? 'karli' : 'donmus';
  else if (temp <= -3 && rng.chance(0.5)) pitch = 'donmus';
  else if (weather === 'saganak') pitch = lowerLeague || rng.chance(0.45) ? 'camur' : 'islak';
  else if (weather === 'yagmur') pitch = lowerLeague && rng.chance(0.55) ? 'agir' : 'islak';
  else if (lowerLeague && (winter || shoulder) && rng.chance(0.35)) pitch = 'agir';
  const windKmh = Math.max(0, Math.round(rng.normal(cl === 'atlantic' || cl === 'rainy' ? 17 : 11, 7) + (weather === 'saganak' ? 14 : 0)));
  const ang = rng.range(0, Math.PI * 2);
  const windAcc = windKmh / 3.6 * 0.16; // havadaki top için yaklaşık yanal ivme
  const fx: Record<Pitch, [number, number, number, number, number, number, number]> = {
    //            friction footing passErr gkSlip goalMul fatigue injury
    iyi: [1, 1, 0, 0, 1, 1, 1],
    islak: [0.82, 0.97, 0.012, 0.1, 1.07, 1.03, 1.05],
    agir: [1.35, 0.93, 0.02, 0.04, 0.9, 1.15, 1.2],
    camur: [1.7, 0.86, 0.04, 0.1, 0.84, 1.25, 1.3],
    karli: [1.5, 0.88, 0.035, 0.08, 0.88, 1.18, 1.35],
    donmus: [0.9, 0.84, 0.03, 0.12, 0.95, 1.1, 1.55],
  };
  const [friction, footing, passErr, gkSlip, goalMul, fatigueMul, injuryMul] = fx[pitch];
  const heat = temp >= 30 ? 1.12 : 1;
  const cold = temp <= 0 ? 1.15 : 1;
  const label = `${ICON[weather]} ${WEATHER_TR[weather]} ${temp}°C · ${PITCH_TR[pitch]} · 💨 ${windKmh} km/s · ${KICKOFF_TR[kickoff]}`;
  return {
    weather, pitch, kickoff, tempC: temp, wind: { x: Math.cos(ang) * windAcc, y: Math.sin(ang) * windAcc }, windKmh,
    friction, footing, passErr, gkSlip, goalMul, fatigueMul: fatigueMul * heat, injuryMul: injuryMul * cold, label, icon: ICON[weather],
  };
}

export const NEUTRAL_CONDITIONS: Conditions = {
  weather: 'acik', pitch: 'iyi', kickoff: 'aksam', tempC: 18, wind: { x: 0, y: 0 }, windKmh: 0, friction: 1, footing: 1, passErr: 0, gkSlip: 0,
  goalMul: 1, fatigueMul: 1, injuryMul: 1, label: '☀️ Açık 18°C · İyi zemin', icon: '☀️',
};
