export type Pos = 'GK' | 'CB' | 'FB' | 'DM' | 'CM' | 'AM' | 'W' | 'ST';
export const POSITIONS: Pos[] = ['GK', 'CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST'];
export const POS_TR: Record<Pos, string> = {
  GK: 'Kaleci', CB: 'Stoper', FB: 'Bek', DM: 'Ön Libero', CM: 'Merkez OS', AM: 'On Numara', W: 'Kanat', ST: 'Santrfor',
};

export const ATTRS = [
  'pace', 'stamina', 'strength', 'dribbling', 'passing', 'shooting',
  'heading', 'technique', 'composure', 'defending', 'goalkeeping', 'leadership',
] as const;
export type AttrKey = (typeof ATTRS)[number];
export const A = Object.fromEntries(ATTRS.map((k, i) => [k, i])) as Record<AttrKey, number>;
export const ATTR_TR: Record<AttrKey, string> = {
  pace: 'Hız', stamina: 'Dayanıklılık', strength: 'Güç', dribbling: 'Çalım', passing: 'Pas', shooting: 'Şut',
  heading: 'Kafa', technique: 'Teknik/Falso', composure: 'Soğukkanlılık', defending: 'Savunma', goalkeeping: 'Kalecilik', leadership: 'Liderlik',
};

export interface Injury { name: string; weeks: number; severe: boolean }
export interface StatLine { apps: number; goals: number; assists: number; rSum: number; yel: number; red: number }
export const emptyStats = (): StatLine => ({ apps: 0, goals: 0, assists: 0, rSum: 0, yel: 0, red: 0 });

export interface Player {
  id: number;
  fn: string;
  ln: string;
  nat: string;
  age: number;
  pos: Pos;
  a: number[]; // ATTRS sırasıyla 1-99
  pot: number;
  club: string | null;
  value: number;
  wage: number; // haftalık €
  contract: number; // sözleşme bitiş sezonu (yıl)
  form: number; // 0-100
  morale: number; // 0-100
  fit: number; // 0-100 kondisyon
  inj: Injury | null;
  real: boolean;
  s: StatLine; // bu sezon
  c: StatLine; // kariyer
  trophies: string[];
  user?: boolean;
  sig?: SigKey; // imza hareketi
  susp?: number; // kalan ceza (maç)
  yc?: number; // ceza sayacındaki sarı kart (4'te 1 maç)
}

/** İmza hareketleri — oyuncunun sahadaki karakter kimliği. */
export type SigKey = 'plase' | 'kafa' | 'penalti' | 'uzunpas' | 'frikik' | 'calim' | 'bitirici' | 'roket';

export interface Referee {
  id: string;
  name: string;
  country: string;
  rating: number; // kalite 40-95 (üst lig hakemleri yüksek)
  strict: number; // 0-1 kart eğilimi
  advantage: number; // 0-1 avantaj uygulama
  penBrave: number; // 0-1 penaltı vermeye cesaret
  pressure: number; // 0-1 büyük maç / ev sahibi baskısından etkilenme
  apps: number; yel: number; red: number; pens: number; errors: number;
}

export interface Club {
  id: string;
  name: string;
  short: string;
  league: string;
  country: string;
  rep: number; // 1-100
  col: [string, string];
  budget: number;
  squad: number[];
  stadium: string;
  cap: number; // stadyum kapasitesi
  staff: ClubStaff;
  unpaid: number; // ödenmeyen maaş haftası
  crisis: boolean; // mali kriz
  fac?: ClubFacilities;
  goal?: ClubGoal;
}

// ---------------------------------------------------------------- Aşama 6: transfer pazarı ve kulüp dünyası
/** Tesis seviyeleri 1-5: antrenman (gelişim), sağlık (iyileşme/sakatlık), altyapı (genç potansiyeli). */
export interface ClubFacilities { train: number; med: number; youth: number }
export type GoalKind = 'sampiyonluk' | 'avrupa' | 'ilkyari' | 'kumede' | 'terfi' | 'genc';
export interface ClubGoal { kind: GoalKind; text: string; target: number; met?: boolean }

export interface ClubStaff { president: string; coach: string; coachSince: number; security: number; presidentSince: number }

export interface Headline { season: number; week: number; paper: string; title: string; sub: string; tone: 'good' | 'bad' | 'neutral'; aboutUser?: boolean }
export interface Pundit { name: string; role: string; text: string }

export interface League {
  id: string;
  name: string;
  country: string;
  flag: string;
  pyramid: string | null; // piramit (ülke kodu) — aynı piramitteki basamaklar arasında terfi/düşme
  tier: number;
  size: number;
  promote: number; // direkt çıkan
  playoff: [number, number] | null; // play-off sıra aralığı (kazanan çıkar)
  relegate: number;
  coefRank?: number; // UEFA ülke sıralaması
  europeSpots?: number;
}

export interface Fixture { w: number; h: string; a: string; hg: number; ag: number; played: boolean }

// ---------------------------------------------------------------- KUPALAR
export type CupKind = 'domestic' | 'ucl' | 'uel' | 'uecl';
export interface CupTie { h: string; a: string; hg: number; ag: number; played: boolean; et?: boolean; pens?: [number, number]; winner?: string; neutral?: boolean }
export interface CupRound { name: string; week: number; ties: CupTie[]; phase: 'league' | 'ko' }
export interface Cup {
  id: string; name: string; short: string; kind: CupKind; country?: string; icon: string;
  season: number;
  rounds: CupRound[];
  /** sonraki turların haftaları (kura çekilince tura dönüşür) */
  plan: { name: string; week: number }[];
  byes: string[]; // ilk turu pas geçenler (ikinci tura eklenir)
  table?: TableRow[]; // Avrupa lig aşaması
  champion?: string;
  prize: number; // tur başı ödül (€)
}

// ---------------------------------------------------------------- MİLLİ TAKIM
export interface IntlFixture { week: number; opp: string; comp: string; home: boolean; played: boolean; gf: number; ga: number; userPlayed?: boolean; userGoals?: number; pens?: [number, number]; stage?: string }
export interface Tournament { name: string; year: number; host: string; stage: 'group' | 'ko' | 'done'; group: string[]; groupTable: TableRow[]; fixtures: IntlFixture[]; result?: string; champion?: string }
export interface NationalState {
  nat: string;
  coach: string;
  caps: number; goals: number; assists: number;
  called: boolean;
  squad: number[];
  firstCall?: string;
  qualPts: number; qualPlayed: number;
  fixtures: IntlFixture[];
  tournament: Tournament | null;
  log: string[];
}

export interface Award { title: string; league: string; name: string; club: string; value: string; pid: number }
export interface TableRow { club: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number; form: string }
export interface LeagueState { id: string; fixtures: Fixture[]; table: TableRow[]; rounds: number }

export interface SeasonRecord {
  season: string;
  club: string;
  league: string;
  apps: number;
  goals: number;
  assists: number;
  avg: number;
  ovr: number;
  trophies: string[];
}
export interface RetiredRecord { id: number; name: string; nat: string; pos: Pos; retiredAt: number; age: number; lastClub: string; c: StatLine; trophies: string[]; peakOvr: number }

export interface Offer {
  id: number;
  club: string;
  type: 'transfer' | 'loan' | 'renew';
  wage: number;
  years: number;
  fee: number;
  expires: number; // hafta
  bosman?: boolean; // sözleşme bitimine 6 ay kala bonservissiz ön anlaşma
  signOn?: number; // imza parası
  goalBonus?: number; // gol başı prim
  appBonus?: number; // maç başı prim
  release?: number; // serbest kalma bedeli (0 = yok)
  buyOption?: number; // kiralık + satın alma opsiyonu bedeli
  sellOn?: number; // satan kulübün sonraki satıştan payı (%)
  swap?: number; // takasa eklenen oyuncu
  rounds?: number; // pazarlık turu
  patience?: number; // kulübün sabrı
  status?: 'open' | 'clubRejected';
  forced?: boolean; // oyuncu bastırdı, kulüp onay verdi
  note?: string;
}
// ---------------------------------------------------------------- Aşama 7: modlar ve tarihçe
export type Scenario = 'genc' | 'yetenek' | 'tecrubeli' | 'kendi';
export interface AlbumCard {
  id: string; season: number; week: number; kind: string; icon: string; title: string; text: string; opp: string; score: string;
  /** mini tekrar: maçtaki goller (dakika, bizim mi, kullanıcı mı) */
  timeline: { m: number; mine: boolean; me: boolean }[];
}
export interface ChronicleState {
  album: AlbumCard[];
  firsts: Record<string, { season: number; week: number; text: string }>;
  diary: { season: number; entries: { week: number; text: string; tone: 'good' | 'bad' | 'neutral' }[] }[];
  clippings: Headline[];
  badges: Record<string, string>;
  formLog: { season: number; week: number; r: number }[];
  records: { seasonGoals: number; matchGoals: number; bestRating: number; maxValue: number; maxFee: number; scoringStreak: number; curStreak: number; derbyGoals: number; euroGoals: number; finals: number };
  startTier: number; startPyramid: string | null; startClub: string;
  seenMedia: number;
  scenario?: Scenario;
}
// ---------------------------------------------------------------- Aşama 8: efsane statüsü ve futbol sonrası
export interface LegacyState {
  jubilee: string | null; // jübile yapılan sezon etiketi
  retiredNumber: number | null;
  honours: string[];
  card: { club: string; clubScore: number; leagueScore: number; nationScore: number; tier: string } | null;
  post: { role: 'teknik' | 'sportif' | 'altyapi' | 'yorumcu' | 'elci' | 'emekli'; club: string | null; since: number; seasons: { season: number; text: string; ok: boolean }[]; rating: number; phil?: string } | null;
}

export interface MarketState {
  valueHist: { season: number; week: number; v: number }[];
  preAgreed: { club: string; wage: number; years: number; signOn: number; goalBonus: number; appBonus: number; release: number } | null;
  bonus: { goal: number; app: number };
  release: number;
  sellOn: { club: string; pct: number } | null;
  buyOption: { club: string; fee: number } | null;
  paid: { apps: number; goals: number };
  coef: Record<string, number[]>; // ülke → son 5 sezon katsayı puanı
  goalsLog: string[];
  bosmanNoticed: number;
}
export interface Sponsor { id: string; brand: string; weekly: number; until: number; req: string }

export type VarKind = 'offside' | 'penalty' | 'handball' | 'redCard' | 'gkFoul';
export interface VarLogItem { minute: number; kind: VarKind; team: 'home' | 'away'; onField: string; final: string; overturned: boolean; ofr: boolean; detail: string }

export interface MatchReport {
  season: number; week: number; comp: string;
  home: string; away: string; hg: number; ag: number;
  userRating: number; userGoals: number; userAssists: number; userShots: number; userOnTarget: number;
  minutes: number;
  events: { minute: number; text: string; team?: 'home' | 'away' }[];
  varLog: VarLogItem[];
  scorers: { minute: number; name: string; team: 'home' | 'away' }[];
  pundits: Pundit[];
  attendance: number;
  tags: string[];
  xg?: [number, number];
  pens?: [number, number];
  et?: boolean;
  shots?: [number, number];
  userXg?: number;
  referee?: string;
  conditions?: string;
  userCard?: 'Y' | 'R' | null;
  flowPeak?: number;
  sigGoals?: number;
  tactics?: string[];
}

export interface CareerUser {
  playerId: number;
  money: number;
  fame: number; // 0-100
  fans: number; // taraftar sevgisi 0-100
  managerRel: number; // 0-100
  teamRel: number; // 0-100
  lifestyle: string[];
  sponsors: Sponsor[];
  sponsorOffers: Sponsor[];
  offers: Offer[];
  history: SeasonRecord[];
  lastReport: MatchReport | null;
  reports: MatchReport[];
  trainedThisWeek: boolean;
  xp: number[]; // antrenman ilerlemesi (özellik bazında)
  news: { week: number; season: number; text: string }[];
  retired: boolean;
  loanFrom: string | null;
  unpaidOwed: number; // kulübün sana borcu (€)
  skipped: number; // asılan antrenman sayısı (sezon)
  difficulty: 'kolay' | 'normal' | 'zor';
  captain?: boolean;
  sigGoals?: number; // kariyer boyunca imza hareketiyle atılan gol
}

// ---------------------------------------------------------------- Aşama 4: soyunma odası ve medya
export type GroupKey = 'veteran' | 'genc' | 'yerli' | 'yabanci';
export interface LockerGroup { key: GroupKey; name: string; leader: number | null; members: number[]; mood: number; stance: number }
export type PromiseKind = 'sure' | 'mevki';
export interface CoachPromise { kind: PromiseKind; text: string; season: number; due: number; target: number; progress: number; status: 'open' | 'kept' | 'broken'; data?: string }
export type Tone = 'humble' | 'bold' | 'defend' | 'fans';
export interface LockerChoice { key: string; label: string; hint: string }
export interface LockerEvent { id: string; kind: string; title: string; text: string; choices: LockerChoice[]; week: number; season: number; pid?: number; def: string }
export interface SocialPost { season: number; week: number; author: string; handle: string; text: string; likes: number; tone: 'good' | 'bad' | 'neutral'; kind: 'fan' | 'rival' | 'press' | 'mate' | 'user' }
export interface LockerState {
  club: string | null;
  groups: LockerGroup[];
  rel: Record<number, number>; // takım arkadaşlarıyla ilişki (-100..100)
  names: Record<number, string>; // ayrılan arkadaşların adları
  formerMates: number[]; // ayrılan yakın arkadaşlar (yeniden buluşma)
  promises: CoachPromise[];
  benchStreak: number;
  lastApps: number;
  lastMeeting: number; // mutlak hafta (sezon*100+hafta)
  event: LockerEvent | null;
  log: string[];
  pre: { tone: Tone; key: string; claim: boolean } | null;
  postDone: string;
  social: SocialPost[];
  trends: string[];
  followers: number;
  rushed: boolean;
  protest: number;
  listed: boolean; // transfer listesinde
}

// ---------------------------------------------------------------- Aşama 5: yaşam dengesi ve gelişim
export type TraitKey = 'plase' | 'frikik' | 'pres' | 'patlama' | 'hava' | 'buz' | 'lider' | 'demir';
export type InvestKind = 'bank' | 'gayrimenkul' | 'isletme' | 'fon';
export interface Investment { id: string; kind: InvestKind; name: string; cost: number; value: number; since: number; failed?: boolean }
export interface LifeState {
  load: number; // birikmiş fiziksel yük 0-100
  stress: number; // 0-100
  nightlife: number; // 0-100
  focus: number; // 0-100 odak
  chronic: { zone: string; level: number }[]; // eski sakatlık bölgeleri (1-3)
  rehab: { left: number; fear: number; zone: string } | null;
  savings: number; // vadeli hesap
  investments: Investment[];
  traits: TraitKey[];
  traitXp: Partial<Record<TraitKey, number>>;
  mentor: number | null; // seni çalıştıran ağabey
  mentee: number | null; // senin çalıştırdığın genç
  offDone: string; // son seçilen sezon arası anahtarı (sezon-yaz/kış)
  sponsorStrikes: Record<string, number>;
  friendlies: string[]; // hazırlık maçları sonuçları
  incomeLog: number; // son hafta pasif gelir
}

export interface World {
  version: number;
  seed: number;
  rng: number;
  season: number; // sezon başlangıç yılı (2026 => 2026-27)
  week: number; // 1..maxWeek, maxWeek+1 => sezon sonu
  maxWeek: number;
  players: Record<number, Player>;
  clubs: Record<string, Club>;
  leagues: League[];
  ls: Record<string, LeagueState>;
  nextId: number;
  freeAgents: number[];
  archive: RetiredRecord[];
  honours: { season: string; league: string; club: string }[];
  media: Headline[];
  refs?: Referee[];
  cups?: Cup[];
  national?: NationalState;
  locker?: LockerState;
  life?: LifeState;
  market?: MarketState;
  chronicle?: ChronicleState;
  legacy?: LegacyState;
  awards?: { season: string; list: Award[]; ballon: { name: string; club: string; score: number; pid: number }[] }[];
  user: CareerUser;
}

export const seasonLabel = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
