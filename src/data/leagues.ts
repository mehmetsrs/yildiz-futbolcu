import type { League } from '../core/types';
import type { ClubSeed } from './schema';
import { SUPER_LIG, TFF1, TFF2_BEYAZ, TFF2_KIRMIZI, TFF3, BAL } from './clubsTurkey';
import { PREMIER, SERIEA, LALIGA, BUNDES, LIGUE1, EREDIV, PORTUGAL, BELGIUM, CZECH } from './clubsEurope';

/** 2026 UEFA ülke sıralamasına göre ilk 10 lig + Türkiye piramidi (5 basamak). */
export interface LeagueSeed extends League { clubs: ClubSeed[] }

const L = (o: Omit<LeagueSeed, 'size'>): LeagueSeed => ({ ...o, size: o.clubs.length });

export const LEAGUE_SEEDS: LeagueSeed[] = [
  // --- Türkiye piramidi ---
  L({ id: 'tr1', name: 'Trendyol Süper Lig', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 1, promote: 0, playoff: null, relegate: 3, coefRank: 10, europeSpots: 4, clubs: SUPER_LIG }),
  L({ id: 'tr2', name: 'Trendyol 1. Lig', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 2, promote: 2, playoff: [3, 6], relegate: 4, clubs: TFF1 }),
  L({ id: 'tr3b', name: 'Nesine 2. Lig Beyaz Grup', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 3, promote: 1, playoff: [2, 5], relegate: 4, clubs: TFF2_BEYAZ }),
  L({ id: 'tr3k', name: 'Nesine 2. Lig Kırmızı Grup', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 3, promote: 1, playoff: [2, 5], relegate: 4, clubs: TFF2_KIRMIZI }),
  L({ id: 'tr4a', name: 'Nesine 3. Lig 1. Grup', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 4, promote: 1, playoff: [2, 5], relegate: 2, clubs: TFF3[0] }),
  L({ id: 'tr4b', name: 'Nesine 3. Lig 2. Grup', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 4, promote: 1, playoff: [2, 5], relegate: 2, clubs: TFF3[1] }),
  L({ id: 'tr4c', name: 'Nesine 3. Lig 3. Grup', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 4, promote: 1, playoff: [2, 5], relegate: 2, clubs: TFF3[2] }),
  L({ id: 'tr4d', name: 'Nesine 3. Lig 4. Grup', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 4, promote: 1, playoff: [2, 5], relegate: 2, clubs: TFF3[3] }),
  L({ id: 'tr5a', name: 'Bölgesel Amatör Lig A', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 5, promote: 4, playoff: null, relegate: 0, clubs: BAL[0] }),
  L({ id: 'tr5b', name: 'Bölgesel Amatör Lig B', country: 'TR', flag: '🇹🇷', pyramid: 'TR', tier: 5, promote: 4, playoff: null, relegate: 0, clubs: BAL[1] }),
  // --- Avrupa ilk 10 (en üst klasman) ---
  L({ id: 'eng', name: 'Premier League', country: 'EN', flag: '🏴', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 1, europeSpots: 5, clubs: PREMIER }),
  L({ id: 'ita', name: 'Serie A', country: 'IT', flag: '🇮🇹', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 2, europeSpots: 5, clubs: SERIEA }),
  L({ id: 'esp', name: 'La Liga', country: 'ES', flag: '🇪🇸', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 3, europeSpots: 5, clubs: LALIGA }),
  L({ id: 'ger', name: 'Bundesliga', country: 'DE', flag: '🇩🇪', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 4, europeSpots: 4, clubs: BUNDES }),
  L({ id: 'fra', name: 'Ligue 1', country: 'FR', flag: '🇫🇷', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 5, europeSpots: 4, clubs: LIGUE1 }),
  L({ id: 'ned', name: 'Eredivisie', country: 'NL', flag: '🇳🇱', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 6, europeSpots: 3, clubs: EREDIV }),
  L({ id: 'por', name: 'Liga Portugal', country: 'PT', flag: '🇵🇹', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 7, europeSpots: 3, clubs: PORTUGAL }),
  L({ id: 'bel', name: 'Pro League', country: 'BE', flag: '🇧🇪', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 8, europeSpots: 3, clubs: BELGIUM }),
  L({ id: 'cze', name: 'Chance Liga', country: 'CZ', flag: '🇨🇿', pyramid: null, tier: 1, promote: 0, playoff: null, relegate: 0, coefRank: 9, europeSpots: 2, clubs: CZECH }),
];
