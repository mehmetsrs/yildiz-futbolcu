import { c, withStadium as S, type ClubSeed } from './schema';

/**
 * Türkiye piramidi 2026-27. Süper Lig kadroları 2026 yaz dönemi itibarıyla bilinen en güncel
 * bilgilere göre "en iyi tahmin"dir; OVR değerleri oyun içi tahmini puanlardır. Alt lig grup
 * dağılımları yaklaşık olup bu dosyadan kolayca düzenlenebilir.
 */
export const SUPER_LIG: ClubSeed[] = [
  S(c('Galatasaray', 'GS', 86, '#a90432', '#fdb912', [
    'Uğurcan Çakır|GK|1996|TR|82', 'Günay Güvenç|GK|1991|TR|70', 'Davinson Sánchez|CB|1996|CO|80',
    'Abdülkerim Bardakcı|CB|1994|TR|79', 'Wilfried Singo|CB|2000|CI|79', 'Kaan Ayhan|CB|1994|TR|76',
    'Eren Elmalı|FB|2000|TR|76', 'Roland Sallai|W|1997|HU|78', 'Lucas Torreira|DM|1996|UY|81',
    'Gabriel Sara|CM|1999|BR|80', 'İlkay Gündoğan|CM|1990|DE|79', 'Yunus Akgün|W|2000|TR|78',
    'Barış Alper Yılmaz|W|2000|TR|80', 'Leroy Sané|W|1996|DE|83', 'Victor Osimhen|ST|1998|NG|87',
    'Ahmed Kutucu|ST|2000|TR|73', 'Metehan Baltacı|CB|2002|TR|70',
  ]), 'RAMS Park', 52223),
  S(c('Fenerbahçe', 'FB', 85, '#0b1f5c', '#ffed00', [
    'Ederson|GK|1993|BR|84', 'İrfan Can Eğribayat|GK|1998|TR|74', 'Milan Škriniar|CB|1995|SK|81',
    'Jayden Oosterwolde|CB|2001|NL|78', 'Çağlar Söyüncü|CB|1996|TR|76', 'Nélson Semedo|FB|1993|PT|78',
    'Archie Brown|FB|2002|EN|76', 'Mert Müldür|FB|1999|TR|75', 'Levent Mercan|FB|2000|TR|73',
    'Edson Álvarez|DM|1997|MX|80', 'Fred|CM|1993|BR|78', 'İsmail Yüksek|DM|1999|TR|76',
    'Marco Asensio|AM|1996|ES|81', 'Anderson Talisca|AM|1994|BR|78', 'Kerem Aktürkoğlu|W|1998|TR|80',
    'Dorgeles Nene|W|2002|ML|77', 'Oğuz Aydın|W|2000|TR|75', 'Youssef En-Nesyri|ST|1997|MA|79',
  ]), 'Chobani Stadyumu Fenerbahçe Şükrü Saracoğlu', 47430),
  S(c('Beşiktaş', 'BJK', 80, '#111111', '#ffffff', [
    'Ersin Destanoğlu|GK|2001|TR|76', 'Tiago Djaló|CB|2000|PT|76', 'Emirhan Topçu|CB|2001|TR|75',
    'Felix Uduokhai|CB|1997|DE|75', 'Amir Murillo|FB|1996|PA|75', 'Rıdvan Yılmaz|FB|2001|TR|75',
    'Wilfred Ndidi|DM|1996|NG|79', 'Orkun Kökçü|CM|2000|TR|81', 'Kartal Kayra Yılmaz|CM|2005|TR|71',
    'Salih Uçan|CM|1994|TR|73', 'Václav Černý|W|1997|CZ|77', 'Milot Rashica|W|1996|XK|75',
    'Jota Silva|W|1999|PT|76', 'Cengiz Ünder|W|1997|TR|76', 'El Bilal Touré|ST|2001|ML|76',
  ]), 'Tüpraş Stadyumu', 42445),
  S(c('Trabzonspor', 'TS', 77, '#7a1f35', '#5db3e4', [
    'André Onana|GK|1996|CM|80', 'Stefan Savić|CB|1991|ME|76', 'Arseniy Batagov|CB|2002|UA|74',
    'Mustafa Eskihellaç|FB|1997|TR|73', 'Wagner Pina|FB|2003|CV|73', 'Tim Jabol-Folcarelli|DM|2000|FR|73',
    'Benjamin Bouchouari|CM|2001|MA|76', 'Christ Inao Oulaï|CM|2006|CI|74', 'Ozan Tufan|CM|1995|TR|74',
    'Ernest Muçi|W|2001|AL|77', 'Edin Višća|W|1990|BA|72', 'Felipe Augusto|ST|2004|BR|74',
    'Paul Onuachu|ST|1994|NG|79', 'Anthony Nwakaeme|W|1989|NG|72',
  ]), 'Papara Park', 40782),
  S(c('Başakşehir', 'İBFK', 68, '#e65c00', '#1d2f5e', [
    'Muhammed Şengezer|GK|1997|TR|73', 'Léo Duarte|CB|1996|BR|74', 'Jerome Opoku|CB|1998|GH|73',
    'Miguel Crespo|CM|1996|PT|74', 'Olivier Kemen|CM|1996|FR|73', 'Abbosbek Fayzullaev|AM|2003|UZ|74',
    'Yusuf Sarı|W|1998|TR|73', 'Eldor Shomurodov|ST|1995|UZ|76', 'Krzysztof Piątek|ST|1995|PL|75',
  ]), 'Başakşehir Fatih Terim Stadyumu', 17156),
  S(c('Göztepe', 'GÖZ', 64, '#f2c500', '#d0021b', ['Mateusz Lis|GK|1997|PL|75', 'Heliton|CB|1996|BR|72', 'Novatus Miroshi|DM|2002|TZ|71', 'Anthony Dennis|CM|2004|NG|71', 'Romulo|ST|2001|BR|75']), 'Gürsel Aksel Stadyumu', 19713),
  S(c('Samsunspor', 'SAM', 66, '#d0021b', '#ffffff', ['Okan Kocuk|GK|1995|TR|73', 'Rick van Drongelen|CB|1998|NL|74', 'Olivier Ntcham|AM|1996|FR|74', 'Carlo Holse|W|1999|DK|74', 'Anthony Musaba|W|2000|NL|73', 'Marius Mouandilmadji|ST|1998|TD|74']), 'Samsun 19 Mayıs Stadyumu', 33919),
  S(c('Konyaspor', 'KON', 60, '#00843d', '#ffffff', ['Bahadır Güngördü|GK|1997|TR|69', 'Marko Jevtović|DM|1993|RS|71', 'Umut Nayir|ST|1993|TR|71']), 'Konya Büyükşehir Stadyumu', 42000),
  S(c('Kocaelispor', 'KOC', 58, '#006837', '#111111', ['Aleksandar Jovanović|GK|1992|RS|71', 'Darko Churlinov|W|2000|MK|72', 'Bruno Petković|ST|1994|HR|73']), 'Kocaeli Stadyumu', 34712),
  c('Çaykur Rizespor', 'RİZ', 59, '#00843d', '#0055a5', ['Yahia Fofana|GK|2000|CI|72', 'Valentin Mihăilă|W|2000|RO|73', 'Ibrahim Olawoyin|W|1997|NG|70', 'Ali Sowe|ST|1994|GM|72']),
  c('Kasımpaşa', 'KAS', 57, '#0d3b8c', '#ffffff', ['Andreas Gianniotis|GK|1992|GR|70', 'Mortadha Ben Ouanes|FB|1994|TN|70', 'Haris Hajradinović|AM|1994|BA|72']),
  c('Alanyaspor', 'ALN', 60, '#f7941d', '#00843d', ['Ertuğrul Taşkıran|GK|1989|TR|70', 'Fatih Aksoy|CB|1997|TR|71', 'Ianis Hagi|AM|1998|RO|74', 'Ui-jo Hwang|ST|1992|KR|72']),
  c('Gaziantep FK', 'GFK', 58, '#c8102e', '#111111', ['Mustafa Burak Bozan|GK|2000|TR|70', 'Alexandru Maxim|AM|1990|RO|72', 'Mohamed Bayo|ST|1998|GN|72']),
  c('Gençlerbirliği', 'GB', 56, '#d0021b', '#111111', ['Ricardo Velho|GK|1998|PT|71', 'Franco Tongya|AM|2002|IT|70', "M'Baye Niang|ST|1994|SN|72"]),
  c('Eyüpspor', 'EYP', 56, '#5b2a86', '#f2c500', ['Berke Özer|GK|2000|TR|72', 'Emre Akbaba|AM|1992|TR|71']),
  c('Çorum FK', 'ÇOR', 52, '#d0021b', '#ffffff'),
  c('Erzurumspor FK', 'ERZ', 53, '#0055a5', '#ffffff'),
  c('Amed SFK', 'AMED', 52, '#00843d', '#d0021b'),
];

const t = (rep: number, cols: [string, string][]) => (name: string, i: number): ClubSeed => {
  const words = name.replace(/[0-9]/g, '').trim().split(/\s+/);
  const short = (words.length > 1 ? words.map((w) => w[0]).join('') : name.slice(0, 3)).toUpperCase().slice(0, 4);
  const col = cols[i % cols.length];
  return c(name, short, rep - (i % 5), col[0], col[1]);
};
const COLS: [string, string][] = [
  ['#d0021b', '#ffffff'], ['#0055a5', '#ffffff'], ['#00843d', '#ffffff'], ['#f2c500', '#0b1f5c'], ['#111111', '#ffffff'],
  ['#7a1f35', '#f2c500'], ['#f7941d', '#111111'], ['#5b2a86', '#ffffff'], ['#d0021b', '#f2c500'], ['#0b1f5c', '#d0021b'],
];

export const TFF1: ClubSeed[] = [
  'Kayserispor', 'Antalyaspor', 'Fatih Karagümrük', 'Ankaragücü', 'Bursaspor', 'Sivasspor', 'Bodrum FK', 'Pendikspor', 'Iğdır FK', 'Bandırmaspor',
  'Keçiörengücü', 'Manisa FK', 'Ümraniyespor', 'Sakaryaspor', 'Esenler Erokspor', 'Boluspor', 'Serik Belediyespor', 'Sarıyer', 'Van Spor FK', 'Hatayspor',
].map(t(52, COLS));

export const TFF2_BEYAZ: ClubSeed[] = [
  'Adana Demirspor', 'Altay', 'Menemen FK', 'Bucaspor 1928', 'Aliağa FK', 'Somaspor', 'Kırklarelispor', 'Arnavutköy Belediye', 'Beykoz Anadolu',
  'İnegölspor', 'Bursa Yıldırımspor', 'Isparta 32 Spor', 'Kepezspor', 'Fethiyespor', 'Altınordu', 'Karaman FK', 'Beyoğlu Yeni Çarşı', 'Belediye Derincespor',
].map(t(40, COLS));

export const TFF2_KIRMIZI: ClubSeed[] = [
  'Batman Petrolspor', 'Şanlıurfaspor', 'Muşspor', 'Elazığspor', 'Mardin 1969', 'Yeni Mersin İdman Yurdu', '1461 Trabzon', 'Erbaaspor', 'Kastamonuspor',
  'Ankara Demirspor', 'Kahramanmaraş İstiklalspor', 'Sivas Belediyespor', '24 Erzincanspor', 'Bayburt Özel İdare', 'Adıyaman FK', 'İskenderunspor', 'Kırşehir FSK', 'Diyarbekirspor',
].map(t(40, COLS));

export const TFF3: ClubSeed[][] = [
  ['Karşıyaka', 'Bornova 1877', 'Muğlaspor', 'Çeşme Belediyespor', 'Akhisarspor', 'Turgutluspor', 'Nazilli Belediyespor', 'Efeler 09', 'Söke 1970', 'Kuşadasıspor', 'Bergama Belediyespor', 'Ayvalıkgücü Belediyespor', 'Uşakspor', 'Denizlispor', 'Afyonspor', 'Kütahyaspor'],
  ['Eskişehirspor', 'Bursa Nilüferspor', 'Karacabey Belediyespor', 'Yalova FK 77', 'Edremitspor', 'Çanakkale Dardanelspor', 'Balıkesirspor', 'Lüleburgazspor', 'Silivrispor', 'Çorluspor 1947', 'Edirnespor', 'Kartalspor', 'Sultanbeyli Belediyespor', 'Fatih Vatan Spor', 'Tuzlaspor', 'İnegöl Kafkasspor'],
  ['Gölcükspor', 'Darıca Gençlerbirliği', 'Kocaeli Birlikspor', 'Gebzespor', 'Düzcespor', 'Zonguldak Kömürspor', 'Karabük İdmanyurdu', 'Bartınspor', 'Amasyaspor', 'Tokat Belediye Plevnespor', '52 Orduspor', 'Pazarspor', 'Giresunspor', 'Artvin Hopaspor', 'Çorum Belediyespor', 'Ağrı 1970'],
  ['Çankaya FK', 'Polatlı 1926', 'Ankaraspor', 'Kırıkkale FK', 'Yozgat Belediye Bozokspor', 'Erciyes 38 FK', 'Nevşehir Belediyespor', 'Niğde Belediyespor', '68 Aksaray Belediyespor', 'Silifke Belediyespor', 'Osmaniyespor FK', 'Ceyhanspor', 'Tarsus İdman Yurdu', 'Malatya Yeşilyurtspor', 'Siirt İl Özel İdare', 'Cizrespor'],
].map((g) => g.map(t(30, COLS)));

/** Bölgesel Amatör Lig: temsili (kurgusal) yerel kulüpler — kariyere en alttan başlama seçeneği. */
const TOWNS = ['Akçakoca', 'Bafra', 'Ünye', 'Fatsa', 'Ereğli', 'Bozüyük', 'Gemlik', 'Mudanya', 'Biga', 'Keşan', 'Ödemiş', 'Tire', 'Salihli', 'Alaşehir', 'Milas', 'Seydişehir',
  'Akşehir', 'Elbistan', 'Kozan', 'Erdemli', 'Kızıltepe', 'Silvan', 'Ergani', 'Bismil', 'Patnos', 'Doğubayazıt', 'Sarıkamış', 'Of', 'Akçaabat', 'Sürmene', 'Görele', 'Bulancak'];
const SUFFIX = ['spor', ' Belediyespor', ' Gençlikspor', ' FK'];
export const BAL: ClubSeed[][] = [0, 1].map((g) =>
  TOWNS.slice(g * 16, g * 16 + 16).map((town, i) => t(20, COLS)(town + SUFFIX[(i + g) % SUFFIX.length], i)),
);
