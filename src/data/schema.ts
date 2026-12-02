/**
 * VERİ ŞEMASI (genişletilebilir)
 * Bir kulüp tohumu: isim, kısa ad, itibar (1-100), renkler ve opsiyonel gerçek oyuncu listesi.
 * Gerçek oyuncu satırı formatı:  "Ad Soyad|POZ|DoğumYılı|ÜlkeKodu|Genel(OVR)"
 *   POZ: GK, CB, FB, DM, CM, AM, W, ST
 * Kadro 24 kişiye kadar, kulüp itibarına uygun prosedürel oyuncularla tamamlanır.
 * Yeni kulüp/oyuncu eklemek için ilgili lig dizisine yeni bir satır eklemeniz yeterlidir.
 */
export interface ClubSeed {
  name: string;
  short: string;
  rep: number;
  col: [string, string];
  players?: string[];
  stadium?: string;
  cap?: number;
}

export const c = (name: string, short: string, rep: number, c1: string, c2: string, players?: string[]): ClubSeed => ({
  name, short, rep, col: [c1, c2], players,
});

/** Gerçek stadyum bilgisi eklemek için: withStadium(c(...), 'Ad', kapasite) */
export const withStadium = (cs: ClubSeed, stadium: string, cap: number): ClubSeed => ({ ...cs, stadium, cap });

/** Ezeli rakipler / derbiler — maç önemi ve tribün koreografisini etkiler. */
export const DERBIES: [string, string][] = [
  ['galatasaray', 'fenerbahce'], ['galatasaray', 'besiktas'], ['fenerbahce', 'besiktas'], ['trabzonspor', 'fenerbahce'],
  ['trabzonspor', 'galatasaray'], ['trabzonspor', 'besiktas'], ['goztepe', 'karsiyaka'], ['bursaspor', 'trabzonspor'],
  ['ankaragucu', 'genclerbirligi'], ['kocaelispor', 'sakaryaspor'], ['samsunspor', 'trabzonspor'],
  ['liverpool', 'everton'], ['manchester-united', 'manchester-city'], ['arsenal', 'tottenham-hotspur'], ['liverpool', 'manchester-united'],
  ['inter', 'milan'], ['roma', 'lazio'], ['juventus', 'inter'], ['real-madrid', 'barcelona'], ['real-madrid', 'atletico-madrid'],
  ['sevilla', 'real-betis'], ['bayern-munchen', 'borussia-dortmund'], ['borussia-dortmund', 'schalke-04'], ['paris-saint-germain', 'olympique-de-marseille'],
  ['ajax', 'feyenoord'], ['ajax', 'psv'], ['benfica', 'sporting-cp'], ['benfica', 'fc-porto'], ['club-brugge', 'anderlecht'], ['slavia-praha', 'sparta-praha'],
];
