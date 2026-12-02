/**
 * STADYUM PROFİLLERİ — gerçek stadyumların kuşbakışı karakteristiği.
 * seats: koltuk renkleri (desen sırası), roof: çatı kenarı rengi, track: atletizm pisti,
 * corners: köşeler kapalı mı, tiers: kat sayısı (tribün derinliği), pattern: koltuk deseni.
 * Bilinmeyen kulüpler için kulüp renklerinden otomatik profil üretilir.
 */
export interface StadiumProfile {
  seats: string[];
  roof: string;
  track: boolean;
  corners: boolean;
  tiers: 1 | 2 | 3;
  pattern: 'solid' | 'stripes' | 'blocks' | 'scatter' | 'text';
  seatText?: string; // koltuklarla yazılmış yazı
  roofLights?: boolean;
}

export const STADIUMS: Record<string, StadiumProfile> = {
  // Türkiye
  galatasaray: { seats: ['#a90432', '#fdb912'], roof: '#d9d9d9', track: false, corners: true, tiers: 2, pattern: 'blocks', seatText: 'CİMBOM', roofLights: true },
  fenerbahce: { seats: ['#ffed00', '#0b1f5c'], roof: '#cfd3da', track: false, corners: true, tiers: 2, pattern: 'stripes', seatText: 'FENERBAHÇE' },
  besiktas: { seats: ['#111111', '#ffffff'], roof: '#c9c9c9', track: false, corners: true, tiers: 2, pattern: 'stripes', seatText: 'BJK' },
  trabzonspor: { seats: ['#7a1f35', '#5db3e4'], roof: '#b8c4cc', track: false, corners: true, tiers: 2, pattern: 'blocks', seatText: 'TRABZON' },
  basaksehir: { seats: ['#e65c00', '#1d2f5e'], roof: '#bfbfbf', track: false, corners: true, tiers: 1, pattern: 'scatter' },
  goztepe: { seats: ['#f2c500', '#d0021b'], roof: '#d0d0d0', track: false, corners: true, tiers: 1, pattern: 'stripes' },
  samsunspor: { seats: ['#d0021b', '#ffffff'], roof: '#c0c0c0', track: false, corners: true, tiers: 2, pattern: 'scatter' },
  konyaspor: { seats: ['#00843d', '#ffffff'], roof: '#e3e3e3', track: false, corners: true, tiers: 2, pattern: 'blocks' },
  kocaelispor: { seats: ['#006837', '#111111'], roof: '#c8c8c8', track: false, corners: true, tiers: 2, pattern: 'stripes' },
  // İngiltere
  'manchester-city': { seats: ['#6cabdd', '#1c2c5b'], roof: '#d0d4d8', track: false, corners: true, tiers: 3, pattern: 'solid', roofLights: true },
  liverpool: { seats: ['#c8102e', '#c8102e', '#ffffff'], roof: '#e1e1e1', track: false, corners: false, tiers: 2, pattern: 'text', seatText: "YOU'LL NEVER WALK ALONE" },
  arsenal: { seats: ['#ef0107', '#ffffff'], roof: '#d8d8d8', track: false, corners: true, tiers: 3, pattern: 'solid', seatText: 'ARSENAL' },
  chelsea: { seats: ['#034694', '#ffffff'], roof: '#d0d0d0', track: false, corners: true, tiers: 2, pattern: 'solid', seatText: 'CHELSEA' },
  'manchester-united': { seats: ['#da291c'], roof: '#cfcfcf', track: false, corners: true, tiers: 3, pattern: 'text', seatText: 'MANCHESTER UNITED' },
  'tottenham-hotspur': { seats: ['#132257', '#ffffff'], roof: '#c9ccd3', track: false, corners: true, tiers: 2, pattern: 'solid', roofLights: true },
  'newcastle-united': { seats: ['#241f20', '#ffffff'], roof: '#cfcfcf', track: false, corners: true, tiers: 2, pattern: 'stripes' },
  // İspanya
  'real-madrid': { seats: ['#e8e8e8', '#7d8fb3'], roof: '#bfc7d2', track: false, corners: true, tiers: 3, pattern: 'solid', roofLights: true },
  barcelona: { seats: ['#004d98', '#a50044'], roof: '#d1d1d1', track: false, corners: true, tiers: 3, pattern: 'text', seatText: 'MÉS QUE UN CLUB' },
  'atletico-madrid': { seats: ['#cb3524', '#ffffff'], roof: '#d4d4d4', track: false, corners: true, tiers: 2, pattern: 'stripes' },
  'athletic-club': { seats: ['#ee2523', '#ffffff'], roof: '#ececec', track: false, corners: true, tiers: 2, pattern: 'scatter' },
  // Almanya
  'bayern-munchen': { seats: ['#dc052d', '#bfbfbf'], roof: '#f2f2f2', track: false, corners: true, tiers: 3, pattern: 'solid', roofLights: true },
  'borussia-dortmund': { seats: ['#fde100', '#111111'], roof: '#fde100', track: false, corners: true, tiers: 2, pattern: 'solid', seatText: 'SÜDTRIBÜNE' },
  // İtalya (Olimpico ve San Siro)
  roma: { seats: ['#8aa0b8', '#c9c9c9'], roof: '#e6e6e6', track: true, corners: true, tiers: 2, pattern: 'solid' },
  lazio: { seats: ['#8aa0b8', '#c9c9c9'], roof: '#e6e6e6', track: true, corners: true, tiers: 2, pattern: 'solid' },
  inter: { seats: ['#cc2d2d', '#3a6fb5', '#2a8a3a'], roof: '#d2d2d2', track: false, corners: true, tiers: 3, pattern: 'blocks' },
  milan: { seats: ['#cc2d2d', '#3a6fb5', '#2a8a3a'], roof: '#d2d2d2', track: false, corners: true, tiers: 3, pattern: 'blocks' },
  juventus: { seats: ['#111111', '#ffffff'], roof: '#d0d0d0', track: false, corners: true, tiers: 2, pattern: 'stripes', seatText: 'JUVENTUS' },
  napoli: { seats: ['#12a0d7', '#ffffff'], roof: '#d3d3d3', track: true, corners: true, tiers: 2, pattern: 'scatter' },
  // Fransa/Portekiz/Hollanda
  'paris-saint-germain': { seats: ['#004170', '#da291c'], roof: '#cdd1d6', track: false, corners: true, tiers: 2, pattern: 'blocks' },
  'olympique-de-marseille': { seats: ['#2faee0', '#ffffff'], roof: '#f0f0f0', track: false, corners: true, tiers: 2, pattern: 'scatter' },
  benfica: { seats: ['#e83030'], roof: '#e1e1e1', track: false, corners: true, tiers: 3, pattern: 'solid' },
  'fc-porto': { seats: ['#003893', '#ffffff'], roof: '#d7d7d7', track: false, corners: true, tiers: 2, pattern: 'scatter' },
  'sporting-cp': { seats: ['#ffd400', '#00845b', '#e83030', '#0055a5'], roof: '#d3d3d3', track: false, corners: true, tiers: 2, pattern: 'scatter' },
  ajax: { seats: ['#d2122e', '#ffffff'], roof: '#cfcfcf', track: false, corners: true, tiers: 2, pattern: 'solid' },
  psv: { seats: ['#ed1c24', '#ffffff'], roof: '#d0d0d0', track: false, corners: true, tiers: 2, pattern: 'stripes' },
  feyenoord: { seats: ['#ee1c25', '#ffffff'], roof: '#cfcfcf', track: false, corners: true, tiers: 2, pattern: 'scatter' },
  'club-brugge': { seats: ['#0067ce', '#111111'], roof: '#cfcfcf', track: true, corners: false, tiers: 1, pattern: 'stripes' },
  'slavia-praha': { seats: ['#e2001a', '#ffffff'], roof: '#d0d0d0', track: false, corners: true, tiers: 1, pattern: 'stripes' },
};

export function stadiumFor(clubId: string, col: [string, string], cap: number): StadiumProfile {
  if (STADIUMS[clubId]) return STADIUMS[clubId];
  const big = cap > 25000;
  const small = cap < 6000;
  return {
    seats: [col[0], col[1] === '#ffffff' ? '#d9d9d9' : col[1]],
    roof: big ? '#cfcfcf' : '#8b8f96',
    track: !big && (clubId.length % 3 === 0),
    corners: big,
    tiers: big ? 2 : 1,
    pattern: small ? 'solid' : clubId.length % 2 ? 'stripes' : 'scatter',
  };
}
