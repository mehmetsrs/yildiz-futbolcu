/**
 * Avrupa'nın ilk 10 liginin (Türkiye hariç) ikinci basamakları — 2026-27 için "en iyi tahmin" kulüp listeleri.
 * Kadrolar prosedüreldir. Listedeki bir kulüp zaten birinci ligde ise atlanır; lig boyutu `size` ile sınırlanır.
 * Yeni kulüp eklemek için ilgili diziye isim eklemeniz yeterlidir.
 */
export interface SecondTierSeed {
  id: string; // lig kimliği
  parent: string; // üst lig kimliği
  name: string;
  country: string;
  flag: string;
  size: number;
  /** üst ligden düşen = bu ligden çıkan takım sayısı */
  swap: number;
  baseRep: number;
  clubs: string[];
}

export const SECOND_TIERS: SecondTierSeed[] = [
  {
    id: 'eng2', parent: 'eng', name: 'EFL Championship', country: 'EN', flag: '🏴', size: 20, swap: 3, baseRep: 62,
    clubs: ['Wolverhampton Wanderers', 'Burnley', 'Leicester City', 'Southampton', 'Sheffield United', 'West Ham United', 'Norwich City', 'West Bromwich Albion',
      'Hull City', 'Stoke City', 'Watford', 'Bristol City', 'Millwall', 'Swansea City', 'Preston North End', 'Queens Park Rangers', 'Blackburn Rovers',
      'Derby County', 'Portsmouth', 'Wrexham', 'Birmingham City', 'Charlton Athletic', 'Sheffield Wednesday', 'Oxford United'],
  },
  {
    id: 'ita2', parent: 'ita', name: 'Serie B', country: 'IT', flag: '🇮🇹', size: 20, swap: 3, baseRep: 58,
    clubs: ['Palermo', 'Sampdoria', 'Empoli', 'Monza', 'Venezia', 'Spezia', 'Bari', 'Modena', 'Catanzaro', 'Cesena', 'Frosinone', 'Reggiana',
      'Südtirol', 'Juve Stabia', 'Carrarese', 'Padova', 'Mantova', 'Avellino', 'Virtus Entella', 'Pescara', 'Salernitana', 'Brescia'],
  },
  {
    id: 'esp2', parent: 'esp', name: 'LaLiga Hypermotion', country: 'ES', flag: '🇪🇸', size: 20, swap: 3, baseRep: 58,
    clubs: ['Deportivo La Coruña', 'Racing Santander', 'Sporting Gijón', 'Real Zaragoza', 'Málaga', 'Granada', 'Almería', 'Las Palmas', 'Real Valladolid',
      'Leganés', 'Cádiz', 'Huesca', 'Burgos', 'Albacete', 'Eibar', 'Córdoba', 'Castellón', 'Mirandés', 'Andorra', 'Cultural Leonesa', 'Ceuta'],
  },
  {
    id: 'ger2', parent: 'ger', name: '2. Bundesliga', country: 'DE', flag: '🇩🇪', size: 18, swap: 2, baseRep: 58,
    clubs: ['Hertha BSC', 'Schalke 04', 'Fortuna Düsseldorf', 'Hannover 96', '1. FC Nürnberg', 'Karlsruher SC', 'SC Paderborn', 'Darmstadt 98',
      '1. FC Kaiserslautern', 'Holstein Kiel', 'VfL Bochum', 'Greuther Fürth', '1. FC Magdeburg', 'Eintracht Braunschweig', 'Preußen Münster',
      'Arminia Bielefeld', 'Dynamo Dresden', 'SV Elversberg', 'Hamburger SV', 'St. Pauli'],
  },
  {
    id: 'fra2', parent: 'fra', name: 'Ligue 2', country: 'FR', flag: '🇫🇷', size: 18, swap: 2, baseRep: 55,
    clubs: ['Saint-Étienne', 'Montpellier', 'Reims', 'Bastia', 'Guingamp', 'Amiens', 'Grenoble', 'Pau', 'Rodez', 'Clermont', 'Annecy', 'Laval',
      'Red Star', 'Troyes', 'Dunkerque', 'Le Mans', 'Boulogne', 'Nancy', 'Angers', 'Le Havre'],
  },
  {
    id: 'ned2', parent: 'ned', name: 'Keuken Kampioen Divisie', country: 'NL', flag: '🇳🇱', size: 18, swap: 2, baseRep: 45,
    clubs: ['Willem II', 'Vitesse', 'Roda JC', 'De Graafschap', 'Cambuur', 'FC Den Bosch', 'FC Dordrecht', 'FC Eindhoven', 'Helmond Sport',
      'MVV Maastricht', 'ADO Den Haag', 'VVV-Venlo', 'TOP Oss', 'FC Emmen', 'Almere City', 'RKC Waalwijk', 'Jong Ajax', 'Jong PSV', 'Heracles Almelo'],
  },
  {
    id: 'por2', parent: 'por', name: 'Liga Portugal 2', country: 'PT', flag: '🇵🇹', size: 18, swap: 2, baseRep: 44,
    clubs: ['Marítimo', 'Académico de Viseu', 'Vizela', 'Chaves', 'Feirense', 'Portimonense', 'Leixões', 'Penafiel', 'Oliveirense', 'Paços de Ferreira',
      'Benfica B', 'FC Porto B', 'Torreense', 'Felgueiras', 'Lusitânia Lourosa', 'Farense', 'Boavista', 'União de Leiria', 'Belenenses'],
  },
  {
    id: 'bel2', parent: 'bel', name: 'Challenger Pro League', country: 'BE', flag: '🇧🇪', size: 16, swap: 2, baseRep: 42,
    clubs: ['Beveren', 'Lommel', 'Patro Eisden', 'RWDM', 'Lierse', 'KAS Eupen', 'Club NXT', 'Jong Genk', 'Francs Borains', 'Seraing', 'Olympic Charleroi',
      'Beerschot', 'Kortrijk', 'Lokeren', 'RFC Liège', 'Deinze', 'Virton'],
  },
  {
    id: 'cze2', parent: 'cze', name: 'Chance Národní Liga', country: 'CZ', flag: '🇨🇿', size: 16, swap: 2, baseRep: 38,
    clubs: ['Zbrojovka Brno', 'Vysočina Jihlava', 'Táborsko', 'Líšeň', 'Prostějov', 'Vlašim', 'Chrudim', 'Opava', 'Příbram', 'Ústí nad Labem',
      'Viktoria Žižkov', 'Kroměříž', 'Sparta Praha B', 'Slavia Praha B', 'Artis Brno', 'Zlín', 'Dukla Praha', 'Teplice'],
  },
];

const PALETTE: [string, string][] = [
  ['#c8102e', '#ffffff'], ['#003399', '#ffffff'], ['#000000', '#ffffff'], ['#ffd200', '#00205b'], ['#007a33', '#ffffff'], ['#6a1b9a', '#ffffff'],
  ['#ff6f00', '#000000'], ['#0d47a1', '#ffeb3b'], ['#b71c1c', '#000000'], ['#4fc3f7', '#ffffff'], ['#1b5e20', '#ffd54f'], ['#880e4f', '#81d4fa'],
];
export const colorsFor = (i: number): [string, string] => PALETTE[i % PALETTE.length];
export const shortFor = (name: string) => {
  const words = name.replace(/[^\p{L}\d ]/gu, '').split(' ').filter((x) => x.length > 2 && !/^(FC|SC|SV|VfL|Real|Club|Jong|de|der)$/i.test(x));
  const base = (words[0] ?? name).toLocaleUpperCase('tr-TR');
  return base.slice(0, 3);
};
