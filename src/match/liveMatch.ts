import { A, type Club, type MatchReport, type Player, type Pos, type Referee, type VarLogItem, type World } from '../core/types';
import { chronicleMatch } from '../engine/chronicle';
import { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { selectLineup, expectedGoals, pickScorer, pickAssister, recordMatch, type CardEvent, type Goal, type Lineup } from '../engine/quickSim';
import { matchConditions, type Conditions } from '../engine/conditions';
import { assignReferee, cardRatePerMin, dissent, refereeAftermath, refStyle, serveSuspensions } from '../engine/referee';
import { SIGS, setPieceOrder } from '../engine/identity';
import { reviewIncident, randomIncident, logItem, offsideScene, boxScene, type VarDecision, type VarIncident } from '../engine/var';
import { applyRunToMatch, afterUserMatch, chemistry } from '../engine/locker';
import { injuryMul, userInjury, chronicSignal, lifeAfterMatch, momentSkills, type MomentLogItem } from '../engine/life';
import { skillsOf, type UserSkills } from './moment';
import { buildAtmosphere, matchImportance, type Atmosphere, type Importance, type CompKind } from '../engine/atmosphere';
import { applyResult } from '../engine/fixtures';
import { punditComments, userHeadline } from '../engine/drama';
import { addNews } from '../engine/career';
import { ovr } from '../engine/ratings';
import type { MomentKind, MomentResult, MateInfo, DefInfo, MomentCond } from './moment';

/** Takım taktiği (saha kenarı) */
export type Tactic = 'dengeli' | 'vakit' | 'kontra' | 'pres' | 'yuklen';
export const TACTIC_TR: Record<Tactic, string> = { dengeli: 'Dengeli', vakit: 'Vakit eritme', kontra: 'Kontra atak', pres: 'Yüksek pres', yuklen: 'Tüm hatlarla hücum' };
/** [kendi gol çarpanı, rakip gol çarpanı, yorgunluk çarpanı] */
const TACTIC_FX: Record<Tactic, [number, number, number]> = { dengeli: [1, 1, 1], vakit: [0.72, 0.78, 0.9], kontra: [0.92, 0.84, 1], pres: [1.1, 1.05, 1.3], yuklen: [1.3, 1.28, 1.15] };
/** Kullanıcının geçici rolü */
export type Role = 'normal' | 'ceza' | 'kanat' | 'derin' | 'serbest';
export const ROLE_TR: Record<Role, string> = { normal: 'Normal görev', ceza: 'Ceza sahasına gir', kanat: 'Kanada aç', derin: 'Geriye yardıma gel', serbest: 'Serbest rol' };

/**
 * CANLI MAÇ KONTROLCÜSÜ
 * Dakika dakika ilerler; arka plan olayları (goller, kartlar, VAR, taraftar) üretir ve
 * kullanıcının kontrol edeceği anlarda (moment) durur. UI bu sınıfın olay kuyruğunu tüketir.
 */
export type Side = 'home' | 'away';
export type LiveEvent =
  | { type: 'text'; minute: number; text: string; team?: Side; important?: boolean }
  | { type: 'goal'; minute: number; team: Side; scorer: string; byUser: boolean }
  | { type: 'moment'; minute: number; kind: MomentKind }
  | { type: 'var'; minute: number; incident: VarIncident; decision: VarDecision }
  | { type: 'invader'; minute: number }
  | { type: 'flares'; minute: number; team: Side }
  | { type: 'card'; minute: number; team: Side; kind: 'Y' | 'R'; user: boolean }
  | { type: 'chance'; minute: number; team: Side }
  | { type: 'half' | 'full' | 'et' | 'shootout'; minute: number };

/** Kupa / Avrupa / milli maç seçenekleri. */
export interface MatchOpts {
  kind?: CompKind;
  knockout?: boolean; // berabere biterse uzatma + penaltılar
  neutral?: boolean; // tarafsız saha (final)
  label?: string; // ör. "Türkiye Kupası · Son 16"
  homeClub?: Club; awayClub?: Club; // milli maç için geçici takım nesneleri
  lineups?: [Lineup, Lineup];
  userSide?: Side;
  national?: boolean;
  jubilee?: boolean; // veda maçı: dolu tribün, numara dakikasında ayakta alkış, son penaltı
}

export interface ShootoutKick { side: Side; name: string; scored: boolean; user: boolean }
export interface Shootout { first: Side; order: Record<Side, Player[]>; idx: Record<Side, number>; kicks: ShootoutKick[]; score: [number, number]; done: boolean }

export class LiveMatch {
  readonly rng: Rng;
  readonly home: Club;
  readonly away: Club;
  readonly hl: Lineup;
  readonly al: Lineup;
  readonly user: Player;
  readonly userSide: Side;
  readonly imp: Importance;
  readonly atm: Atmosphere;
  status: 'start' | 'sub' | 'out';
  minute = 0;
  added = [0, 0, 0, 0];
  readonly opts: MatchOpts;
  shootout: Shootout | null = null;
  /** Hızlı mod: penaltı yerine frikik düellosu. */
  fkDuel = false;
  /** Maç anahtarı (röportaj eşleşmesi). */
  key = '';
  momentLog: MomentLogItem[] = [];
  half = 1;
  hg = 0;
  ag = 0;
  goals: Goal[] = [];
  varLog: VarLogItem[] = [];
  events: { minute: number; text: string; team?: Side }[] = [];
  red: Record<Side, number> = { home: 0, away: 0 };
  userOn: boolean;
  userEnter = 0;
  userLeave = 0;
  userFit: number;
  momentMinutes: number[] = [];
  jubileeMinute = -1;
  queue: LiveEvent[] = [];
  us = { goals: 0, assists: 0, shots: 0, onTarget: 0, dribbles: 0, lost: 0, passes: 0, adj: 0, moments: 0 };
  lambdas: [number, number];
  finished = false;
  private fired = new Set<string>();
  private once(key: string): boolean { if (this.fired.has(key)) return false; this.fired.add(key); return true; }
  isPenTaker: boolean;
  isFkTaker: boolean;
  readonly cond: Conditions;
  readonly ref: Referee;
  cards: CardEvent[] = [];
  booked = new Set<number>();
  userCard: 'Y' | 'R' | null = null;
  /** Akış (flow): −100 gergin … +100 akışta */
  flow = 0;
  flowPeak = 0;
  xg: [number, number] = [0, 0];
  shots: [number, number] = [0, 0];
  userXg = 0;
  sigGoals = 0;
  tactic: Record<Side, Tactic> = { home: 'dengeli', away: 'dengeli' };
  role: Role = 'normal';
  tacticLog: string[] = [];
  refLean = 0; // itiraz/baskı sonrası hakemin kullanıcı takımına eğilimi
  lastAgainst = -99; // kullanıcı takımının aleyhine son olay dakikası
  lastDissent = -99;
  lastTalk = -99;
  readonly captain: boolean;
  readonly tier: number;

  constructor(readonly w: World, homeId: string, awayId: string, readonly comp: string, opts: MatchOpts = {}) {
    this.opts = opts;
    this.rng = new Rng(w.rng ^ (w.week * 2654435761));
    this.home = opts.homeClub ?? w.clubs[homeId];
    this.away = opts.awayClub ?? w.clubs[awayId];
    this.user = w.players[w.user.playerId];
    this.userSide = opts.userSide ?? (this.user.club === homeId ? 'home' : 'away');
    this.hl = opts.lineups?.[0] ?? selectLineup(w, this.home);
    this.al = opts.lineups?.[1] ?? selectLineup(w, this.away);
    if (!opts.national) { serveSuspensions(w, this.home); serveSuspensions(w, this.away); }
    const myL = this.userSide === 'home' ? this.hl : this.al;
    const inXI = myL.xi.some((p) => p.id === this.user.id);
    const benchIdx = myL.bench.findIndex((p) => p.id === this.user.id);
    this.status = this.user.inj || (!opts.national && (this.user.susp ?? 0) > 0) ? 'out' : inXI ? 'start' : benchIdx >= 0 && benchIdx < 7 ? 'sub' : 'out';
    this.userOn = this.status === 'start';
    this.userFit = this.user.fit;
    if (this.status === 'sub') this.userEnter = this.rng.int(55, 70);
    this.imp = matchImportance(w, this.home, this.away, opts.kind ?? (comp === 'league' ? 'league' : 'final'));
    if (opts.neutral && !this.imp.tags.includes('FİNAL')) { this.imp.tags.push('FİNAL'); this.imp.score = Math.min(1, this.imp.score + 0.4); }
    this.atm = buildAtmosphere(this.home, this.imp, this.rng);
    const runLines = opts.national ? [] : applyRunToMatch(w, this.home, this.imp, this.atm);
    this.tier = w.leagues.find((l) => l.id === this.home.league)?.tier ?? 1;
    this.cond = matchConditions(this.home, w.week, w.maxWeek, this.rng, this.imp.score);
    this.ref = assignReferee(w, this.home, this.tier, this.imp.score, this.rng, opts.kind === 'euro' || opts.kind === 'national' ? this.away : undefined);
    this.captain = !!w.user.captain;
    if (opts.neutral) this.atm.homeBoost = 0;
    const [lh, la] = expectedGoals(this.hl, this.al, !!opts.neutral);
    this.lambdas = [lh * (1 + this.atm.homeBoost) * this.cond.goalMul, la * (1 - this.atm.homeBoost * 0.5) * this.cond.goalMul];
    // kullanıcı anları
    const posBase: Record<string, number> = { ST: 7, W: 7, AM: 6, CM: 5, DM: 4, FB: 4, CB: 4, GK: 0 };
    const diffBonus = { kolay: 1, normal: 0, zor: -1 }[w.user.difficulty];
    let n = posBase[this.user.pos] + Math.round((w.user.teamRel - 50) / 25) + diffBonus;
    const startMin = this.status === 'sub' ? this.userEnter : 1;
    // yedekten girince de oynayacak pozisyon olsun: kalan süreye göre ama en az 3
    if (this.status === 'sub') n = Math.max(3, Math.round(n * (90 - startMin) / 60));
    if (this.status !== 'out') {
      const set = new Set<number>();
      while (set.size < Math.max(1, n)) set.add(this.rng.int(startMin + 1, 89));
      this.momentMinutes = [...set].sort((a, b) => a - b);
    }
    // kullanıcının katkısı arka plandan düşülür
    const ui = this.userSide === 'home' ? 0 : 1;
    this.lambdas[ui] = Math.max(0.2, this.lambdas[ui] - this.momentMinutes.length * 0.15);
    const onPitch = [...myL.xi, this.user];
    this.isPenTaker = setPieceOrder(w, onPitch, 'pen')[0]?.id === this.user.id;
    this.isFkTaker = setPieceOrder(w, onPitch, 'fk')[0]?.id === this.user.id;
    this.added = [this.rng.int(1, 3), this.rng.int(3, 6), this.rng.int(0, 1), this.rng.int(1, 2)];
    if (opts.jubilee) {
      this.atm.attendance = this.home.cap; this.atm.fill = 1; this.atm.flareIntensity = 0.8; this.atm.invaderMinute = null;
      this.atm.choreo = [{ team: 'home', kind: 'mozaik' }, { team: 'away', kind: 'pankart' }];
      this.status = 'start'; this.userOn = true;
      const nums = new Set(this.momentMinutes);
      for (const m of [12, 33, 57, 74, 88]) nums.add(m);
      this.momentMinutes = [...nums].sort((a, b) => a - b);
      this.jubileeMinute = clamp(this.user.id % 30 + 1, 2, 89);
      this.say(0, `VEDA GECESİ: ${this.home.name} — Yıldızlar Karması. Tribünlerde dev pankart: "TEŞEKKÜRLER ${this.user.ln.toLocaleUpperCase('tr-TR')}!"`, 'home', true);
    }
    if (opts.label) this.say(0, opts.label);
    this.say(0, `${this.home.stadium} — ${this.atm.attendance.toLocaleString('tr-TR')} seyirci. ${this.imp.tags.join(' · ') || 'Lig maçı'}`);
    for (const t of runLines) this.say(0, t);
    if (this.status !== 'out') { const sig = chronicSignal(w, ['agir', 'camur', 'donmus', 'karli'].includes(this.cond.pitch)); if (sig) this.say(0, `⚠️ ${sig}`); }
    if (this.status !== 'out' && w.life?.rehab && w.life.rehab.fear > 0) this.say(0, `Sakatlık sonrası ilk maçlarından biri — ${w.life.rehab.zone.toLocaleLowerCase('tr-TR')} için içinde hâlâ bir çekince var (korku %${Math.round(w.life.rehab.fear)}).`);
    if (this.atm.choreo.length) this.say(0, `Tribünlerde muhteşem ${this.atm.choreo.map((c) => c.kind).join(' ve ')} koreografisi!`);
    this.say(0, `Hava: ${this.cond.label}`);
    this.say(0, `Hakem: ${this.ref.name} (${refStyle(this.ref)})`);
    if (this.captain && this.status === 'start') this.say(0, 'Kaptan pazubendi kolunda — takımı sahaya sen çıkarıyorsun.');
    if (this.status === 'out') this.say(0, this.user.inj ? `Sakatsın (${this.user.inj.name}). Maçı tribünden izliyorsun.` : (this.user.susp ?? 0) > 0 ? 'Cezalısın — bu maçı tribünden izliyorsun.' : 'Teknik direktör seni maç kadrosuna almadı.');
    else if (this.status === 'sub') this.say(0, 'Yedek kulübesindesin. Hocanın işaretini bekle.');
  }

  get userName() { return `${this.user.fn} ${this.user.ln}`.trim(); }
  get myLineup() { return this.userSide === 'home' ? this.hl : this.al; }
  get oppLineup() { return this.userSide === 'home' ? this.al : this.hl; }
  get maxMinute() { return [45, 90, 105, 120][this.half - 1] + this.added[this.half - 1]; }
  /** Dakikanın ait olduğu devre (uzatmalar 3 ve 4). */
  halfOf(eff: number) { return eff <= 45 ? 1 : eff <= 90 ? 2 : eff <= 105 ? 3 : 4; }

  minuteLabel(m = this.minute): string {
    const base = [45, 90, 105, 120][this.half - 1];
    if (m > base) return `${base}+${m - base}'`;
    return `${m}'`;
  }
  get inExtraTime() { return this.half >= 3; }

  private say(minute: number, text: string, team?: Side, important = false) {
    this.events.push({ minute, text, team });
    this.queue.push({ type: 'text', minute, text, team, important });
  }

  /** 1 dakika ilerletir; yeni olaylar kuyruğa eklenir. */
  tick(): void {
    if (this.finished) return;
    this.minute++;
    const m = this.minute;
    if (this.half === 1 && m > this.maxMinute) {
      this.half = 2;
      this.minute = 45;
      this.queue.push({ type: 'half', minute: 45 });
      this.say(45, `İlk yarı sona erdi: ${this.home.short} ${this.hg}-${this.ag} ${this.away.short}`);
      return;
    }
    if (this.shootout) return;
    if (this.half === 2 && m > this.maxMinute) {
      if (this.opts.knockout && this.hg === this.ag) {
        this.half = 3; this.minute = 90;
        this.queue.push({ type: 'et', minute: 90 });
        this.say(90, `Normal süre ${this.hg}-${this.ag} bitti — UZATMALAR oynanacak!`, undefined, true);
        if (this.userOn && this.rng.chance(0.75)) this.momentMinutes.push(this.rng.int(93, 117));
        return;
      }
      this.finish(); return;
    }
    if (this.half === 3 && m > this.maxMinute) {
      this.half = 4; this.minute = 105;
      this.queue.push({ type: 'half', minute: 105 });
      this.say(105, `Uzatmaların ilk yarısı bitti: ${this.home.short} ${this.hg}-${this.ag} ${this.away.short}`);
      return;
    }
    if (this.half === 4 && m > this.maxMinute) {
      if (this.hg === this.ag) { this.startShootout(); return; }
      this.finish(); return;
    }
    const eff = Math.min(m, [45, 90, 105, 120][this.half - 1]);
    // oyuncu girişi / çıkışı
    if (this.status === 'sub' && !this.userOn && !this.userLeave && eff >= this.userEnter) {
      this.userOn = true;
      this.say(m, `${this.userName} oyuna giriyor! Hoca son talimatları verdi.`, this.userSide, true);
    }
    if (this.userOn) {
      this.userFit = clamp(this.userFit - 0.32 * (1.35 - this.user.a[A.stamina] / 160) * this.cond.fatigueMul * TACTIC_FX[this.tactic[this.userSide]][2] * (this.role === 'serbest' || this.role === 'derin' ? 1.08 : 1), 5, 100);
      if (this.userFit < 28 && eff > 60 && this.rng.chance(0.08)) this.subOff(m, 'Yorgunluk nedeniyle oyundan alındın.');
      else if (!this.opts.jubilee && this.rng.chance(0.0011 * this.cond.injuryMul * injuryMul(this.w) * (1 + (60 - Math.min(60, this.userFit)) / 20))) {
        this.user.inj = userInjury(this.w, this.rng);
        this.subOff(m, `Sakatlandın: ${this.user.inj.name} (${this.user.inj.weeks} hafta). Sedyeyle oyundan çıkıyorsun...`);
      }
    }
    this.flow *= 0.985;
    if (m % 5 === 0) this.coachAI(eff);
    // taraftar olayları
    if (this.atm.invaderMinute === eff && this.half === this.halfOf(eff) && this.once('inv')) {
      this.queue.push({ type: 'invader', minute: m });
      this.say(m, 'Bir taraftar sahaya girdi! Güvenlik görevlileri peşinde, oyun durdu.', undefined, true);
      this.added[this.half - 1]++;
    }
    if (this.atm.flareIntensity > 0.35 && this.rng.chance(this.atm.flareIntensity * 0.05)) {
      const t: Side = this.rng.chance(0.65) ? 'home' : 'away';
      this.queue.push({ type: 'flares', minute: m, team: t });
      this.say(m, `${(t === 'home' ? this.home : this.away).short} tribününde meşaleler yakıldı! Duman sahayı kapladı.`, t);
    }
    if (this.opts.jubilee && eff === this.jubileeMinute && this.once('jub')) this.say(m, `${this.jubileeMinute}. dakika: forma numaran! Bütün stadyum ayağa kalktı, alkışlar dakikalarca sürüyor...`, 'home', true);
    // kullanıcı anı
    if (this.userOn && this.momentMinutes.includes(eff) && this.half === this.halfOf(eff) && this.once('m' + eff)) {
      const kind = this.opts.jubilee && eff === 88 ? 'penalty' : this.pickMomentKind();
      this.us.moments++;
      this.queue.push({ type: 'moment', minute: m, kind });
      this.say(m, kind === 'freekick' ? 'Tehlikeli bölgede serbest vuruş — top sende!' : kind === 'header' ? 'Kanattan orta geliyor... kafa vuruşuna hazırlan!' : 'Top ayağında! Pozisyonu değerlendir.', this.userSide);
    }
    // arka plan şutları (xG) → goller
    for (const side of ['home', 'away'] as const) {
      const i = side === 'home' ? 0 : 1;
      const other: Side = side === 'home' ? 'away' : 'home';
      const own = this.red[side];
      const opp = this.red[other];
      const tf = TACTIC_FX[this.tactic[side]][0] * TACTIC_FX[this.tactic[other]][1];
      const p = (this.lambdas[i] / 90) * Math.pow(0.72, own) * Math.pow(1.2, opp) * tf;
      const MEAN_XG = 0.11;
      if (this.rng.chance(Math.min(0.9, p / MEAN_XG))) {
        const xg = Math.min(0.92, -Math.log(1 - this.rng.next() * 0.999) * MEAN_XG);
        this.xg[i] += xg;
        this.shots[i]++;
        if (this.rng.chance(xg)) this.backgroundGoal(side, m);
        else if (xg > 0.35) {
          const lu = side === 'home' ? this.hl : this.al;
          const pl = lu.xi.length ? pickScorer(lu, this.rng, this.user.id) : null;
          this.queue.push({ type: 'chance', minute: m, team: side });
          this.say(m, `Büyük fırsat! ${pl ? `${pl.fn} ${pl.ln}` : ''} (${(side === 'home' ? this.home : this.away).short}) kaleciyi geçemedi. (xG ${xg.toFixed(2)})`, side);
        }
      }
    }
    // arka plan VAR olayı / kartlar
    if (this.rng.chance(0.0012)) {
      const team: Side = this.rng.chance(0.5) ? 'home' : 'away';
      this.runVar(randomIncident(m, team, this.rng, false), null);
    }
    const cr = cardRatePerMin(this.ref, this.imp.score) * (this.tactic.home === 'vakit' || this.tactic.away === 'vakit' ? 1.15 : 1);
    if (this.rng.chance(cr)) {
      const side: Side = this.rng.chance(0.5) ? 'home' : 'away';
      const lu = side === 'home' ? this.hl : this.al;
      const pl = this.rng.weighted(lu.xi, (p) => (['CB', 'DM', 'FB'].includes(p.pos) ? 2 : 1) * (100 - p.a[A.composure] / 2));
      if (pl && pl.id !== this.user.id) this.bookNpc(pl, side, m, this.rng.chance(0.03 + this.ref.strict * 0.03));
    }
    // kullanıcıya kart (müdahale/faul) — savunmacılar daha riskli
    if (this.userOn && this.rng.chance(cr * 0.06 * (['CB', 'DM', 'FB'].includes(this.user.pos) ? 1.6 : 0.6) * (this.role === 'derin' ? 1.4 : 1))) {
      this.bookUser(m, `Sert müdahale — hakem ${this.ref.name} sana sarı kart gösterdi.`);
    }
  }

  private pickMomentKind(): MomentKind {
    const r = this.rng.next();
    const pos = this.momentPos;
    let head = pos === 'CB' || pos === 'ST' ? 0.28 : pos === 'FB' ? 0.1 : 0.12;
    if (this.role === 'ceza') head += 0.1;
    if (this.user.sig === 'kafa') head += 0.06;
    if (r < head) return 'header';
    if (r < head + (this.isFkTaker ? (this.user.sig === 'frikik' ? 0.2 : 0.14) : 0.03)) return 'freekick';
    return 'open';
  }

  /** Rol değişince pozisyon senaryosu da değişir. */
  get momentPos(): Pos {
    return ({ normal: this.user.pos, ceza: 'ST', kanat: 'W', derin: 'CM', serbest: 'AM' } as Record<Role, Pos>)[this.role];
  }

  /** Hava/zemin → pozisyon fiziği. */
  get momentCond(): MomentCond {
    return { friction: this.cond.friction, footing: this.cond.footing, passErr: this.cond.passErr, gkSlip: this.cond.gkSlip, wind: this.cond.wind };
  }

  get flowLabel(): string {
    return this.flow >= 50 ? '🔥 AKIŞTA' : this.flow >= 20 ? '⬆️ Ritim yakaladın' : this.flow <= -40 ? '😰 GERGİN' : this.flow <= -15 ? '⬇️ Baskı hissediyorsun' : 'Normal';
  }

  private addFlow(d: number, why?: string) {
    const before = this.flow;
    this.flow = clamp(this.flow + d, -100, 100);
    this.flowPeak = Math.max(this.flowPeak, this.flow);
    if (before < 50 && this.flow >= 50) this.say(this.minute, `🔥 ${this.user.ln} AKIŞA GİRDİ! ${why ?? ''}`, this.userSide, true);
    if (before > -40 && this.flow <= -40) this.say(this.minute, `😰 ${this.user.ln} gergin görünüyor. ${why ?? ''}`, this.userSide);
  }

  /** Tribün gerilimi 0–1: son dakikalar, yakın skor, önem. */
  get tension(): number {
    const eff = this.half === 1 ? Math.min(this.minute, 45) : this.minute;
    const gd = Math.abs(this.hg - this.ag);
    const late = eff >= 80 ? (eff - 75) / 15 : 0;
    return clamp(0.25 + this.atm.fill * 0.25 + this.imp.score * 0.25 + (gd <= 1 ? late * 0.45 : late * 0.1), 0, 1);
  }

  private bookNpc(pl: Player, side: Side, m: number, straightRed: boolean) {
    const club = side === 'home' ? this.home : this.away;
    if (straightRed || this.booked.has(pl.id)) {
      const second = !straightRed;
      this.cards.push({ pid: pl.id, kind: second ? 'YR' : 'R', minute: m });
      this.red[side]++;
      this.queue.push({ type: 'card', minute: m, team: side, kind: 'R', user: false });
      this.say(m, `${second ? 'İkinci sarıdan ' : ''}KIRMIZI KART: ${pl.fn} ${pl.ln} (${club.short}) oyundan atıldı!`, side, true);
      if (side === this.userSide) this.lastAgainst = m;
      const lu = side === 'home' ? this.hl : this.al;
      lu.xi = lu.xi.filter((p) => p.id !== pl.id);
      lu.bench.push(pl); // kart kaydı için erişilebilir kalsın
      return;
    }
    this.booked.add(pl.id);
    this.cards.push({ pid: pl.id, kind: 'Y', minute: m });
    this.queue.push({ type: 'card', minute: m, team: side, kind: 'Y', user: false });
    this.say(m, `Sarı kart: ${pl.fn} ${pl.ln} (${club.short})`, side);
    if (side === this.userSide) this.lastAgainst = m;
  }

  private bookUser(m: number, why: string, kind: 'Y' | 'R' = 'Y') {
    if (!this.userOn) return;
    if (kind === 'R' || this.userCard === 'Y') {
      this.cards.push({ pid: this.user.id, kind: kind === 'R' && this.userCard !== 'Y' ? 'R' : 'YR', minute: m });
      this.userCard = 'R';
      this.red[this.userSide]++;
      this.queue.push({ type: 'card', minute: m, team: this.userSide, kind: 'R', user: true });
      this.us.adj -= 1.2;
      this.w.user.managerRel = clamp(this.w.user.managerRel - 6, 0, 100);
      this.w.user.teamRel = clamp(this.w.user.teamRel - 4, 0, 100);
      this.subOff(m, `${why} KIRMIZI KART! Takımını 10 kişi bıraktın.`);
      return;
    }
    this.userCard = 'Y';
    this.cards.push({ pid: this.user.id, kind: 'Y', minute: m });
    this.queue.push({ type: 'card', minute: m, team: this.userSide, kind: 'Y', user: true });
    this.us.adj -= 0.2;
    this.addFlow(-8);
    this.say(m, why, this.userSide, true);
  }

  /** Teknik direktör yapay zekâsı: skora ve dakikaya göre taktik. */
  private coachAI(eff: number) {
    for (const side of ['home', 'away'] as const) {
      const gd = side === 'home' ? this.hg - this.ag : this.ag - this.hg;
      if (side === this.userSide && this.minute - this.lastTalk < 15) continue; // senin önerin uygulanıyor
      let t: Tactic = 'dengeli';
      if (eff >= 75 && gd > 0) t = gd === 1 ? 'vakit' : 'kontra';
      else if (eff >= 70 && gd < 0) t = 'yuklen';
      else if (eff >= 55 && gd < 0) t = 'pres';
      else if (gd >= 2) t = 'kontra';
      if (t !== this.tactic[side]) {
        this.tactic[side] = t;
        const c = side === 'home' ? this.home : this.away;
        this.say(this.minute, `${c.short} teknik direktörü taktik değiştirdi: ${TACTIC_TR[t]}.`, side);
        if (side === this.userSide) this.tacticLog.push(`${this.minuteLabel()} Hoca: ${TACTIC_TR[t]}`);
      }
    }
  }

  /** Saha kenarı: hocaya taktik önerisi. Kabul ihtimali ilişkiye, kaptanlığa, liderliğe bağlı. */
  suggestTactic(t: Tactic): { ok: boolean; text: string } {
    if (!this.userOn) return { ok: false, text: 'Sahada değilsin.' };
    if (this.minute - this.lastTalk < 8) return { ok: false, text: 'Hoca az önce talimat verdi; biraz bekle.' };
    this.lastTalk = this.minute;
    const u = this.w.user;
    const p = clamp(0.2 + u.managerRel / 160 + (this.captain ? 0.2 : 0) + this.user.a[A.leadership] / 400, 0.1, 0.95);
    if (this.rng.chance(p)) {
      this.tactic[this.userSide] = t;
      this.tacticLog.push(`${this.minuteLabel()} Öneri kabul: ${TACTIC_TR[t]}`);
      this.say(this.minute, `Saha kenarına koştun — hoca önerini kabul etti: ${TACTIC_TR[t]}!`, this.userSide, true);
      u.managerRel = clamp(u.managerRel + 0.5, 0, 100);
      return { ok: true, text: `Takım artık: ${TACTIC_TR[t]}` };
    }
    u.managerRel = clamp(u.managerRel - 1, 0, 100);
    this.say(this.minute, 'Hoca önerini reddetti: "Sen işine bak!"', this.userSide);
    this.lastTalk = this.minute - 10;
    return { ok: false, text: 'Hoca önerini reddetti.' };
  }

  /** Geçici rol değişikliği (oyuncunun kendi kararı; hoca beğenmezse ilişki düşer). */
  changeRole(r: Role): string {
    if (!this.userOn) return 'Sahada değilsin.';
    this.role = r;
    this.tacticLog.push(`${this.minuteLabel()} Rol: ${ROLE_TR[r]}`);
    const eff = this.half === 1 ? Math.min(this.minute, 45) : this.minute;
    if ((r === 'ceza' || r === 'serbest' || r === 'kanat') && eff < 88 && this.rng.chance(0.65)) {
      const mm = Math.min(89, eff + this.rng.int(2, 9));
      if (!this.momentMinutes.includes(mm) && (this.half === 2 || mm <= 45)) this.momentMinutes.push(mm);
    }
    const gd = this.userSide === 'home' ? this.hg - this.ag : this.ag - this.hg;
    if (r === 'derin' && gd <= 0) this.w.user.managerRel = clamp(this.w.user.managerRel - 0.5, 0, 100);
    if (r === 'ceza' && gd > 0 && eff > 80) this.w.user.managerRel = clamp(this.w.user.managerRel - 0.5, 0, 100);
    this.say(this.minute, `${this.user.ln} rolünü değiştirdi: ${ROLE_TR[r]}.`, this.userSide);
    return ROLE_TR[r];
  }

  /** Hakeme itiraz — aleyhte bir olaydan hemen sonra mümkün. */
  get canDissent(): boolean { return this.userOn && this.minute - this.lastAgainst <= 3 && this.minute - this.lastDissent > 5; }
  doDissent(): string {
    if (!this.canDissent) return 'Şu an itiraz edecek bir durum yok.';
    this.lastDissent = this.minute;
    const d = dissent(this.ref, this.captain, this.userCard === 'Y', this.user.a[A.composure], this.rng);
    if (d.card) this.bookUser(this.minute, d.text, d.card === 'R' ? 'R' : 'Y');
    else {
      this.refLean = Math.min(0.25, this.refLean + d.lean);
      this.say(this.minute, d.text, this.userSide, true);
      this.w.user.fans = clamp(this.w.user.fans + 0.5, 0, 100);
    }
    return d.text;
  }

  private subOff(m: number, why: string) {
    this.userOn = false;
    this.userLeave = m;
    this.say(m, why, this.userSide, true);
  }

  private backgroundGoal(side: Side, m: number) {
    const lu = side === 'home' ? this.hl : this.al;
    if (!lu.xi.length) return;
    const s = pickScorer(lu, this.rng, this.user.id);
    let ast = pickAssister(lu, s.id, this.rng, this.user.id);
    let userAssist = false;
    if (side === this.userSide && this.userOn && this.rng.chance(0.18 + this.user.a[A.passing] / 600 + (this.user.sig === 'uzunpas' ? 0.08 : 0) + (this.role === 'serbest' ? 0.05 : 0))) { ast = this.user; userAssist = true; }
    // VAR kontrolü (nadir)
    if (this.rng.chance(0.05)) {
      const inc = randomIncident(m, side, this.rng, true);
      const d = this.runVar(inc, { scorer: s, ast, userAssist });
      if (d && d.outcome === 'goalCancelled') return;
      if (d) return; // gol VAR sonrası onaylandı ve işlendi
    }
    this.addGoal(side, m, s, ast?.id ?? null, userAssist);
  }

  private addGoal(side: Side, m: number, s: Player, ast: number | null, userAssist: boolean) {
    if (side === 'home') this.hg++; else this.ag++;
    this.goals.push({ minute: m, pid: s.id, ast, team: side });
    if (userAssist) { this.us.assists++; this.us.adj += 0.75; this.addFlow(12); }
    if (side !== this.userSide) { this.lastAgainst = m; if (this.userOn) this.addFlow(-6); }
    else if (s.id !== this.user.id && s.sig && this.rng.chance(0.3)) this.say(m, `İmza hareketi: ${s.ln}'in ${SIGS[s.sig].call}!`, side);
    const byUser = s.id === this.user.id;
    this.queue.push({ type: 'goal', minute: m, team: side, scorer: `${s.fn} ${s.ln}`.trim(), byUser });
    const astP = ast != null ? [...this.hl.xi, ...this.al.xi, ...this.hl.bench, ...this.al.bench, this.user].find((p) => p.id === ast) : null;
    this.say(m, `GOL! ${s.fn} ${s.ln} (${(side === 'home' ? this.home : this.away).short})${astP ? ` — asist: ${astP.fn} ${astP.ln}` : ''}  ${this.home.short} ${this.hg}-${this.ag} ${this.away.short}`, side, true);
  }

  /** VAR incelemesini çalıştırır ve kararı skora/kartlara yansıtır. */
  runVar(inc: VarIncident, goalCtx: { scorer: Player; ast: Player | null; userAssist: boolean } | null, userGoal = false): VarDecision {
    if (inc.kind === 'penalty' && inc.onField === 'noPenalty' && inc.team === this.userSide && this.refLean > 0 && this.rng.chance(this.refLean)) {
      inc.onField = 'penalty';
      this.refLean = 0;
    }
    if (inc.kind === 'penalty' && inc.onField === 'noPenalty' && this.rng.chance(this.ref.penBrave * 0.35 + (inc.team === 'home' ? this.ref.pressure * this.imp.score * 0.2 : 0))) inc.onField = 'penalty';
    const d = reviewIncident(inc, this.rng);
    const against = (d.outcome === 'goalCancelled' && inc.team === this.userSide) || (d.outcome === 'penaltyAwarded' && inc.team !== this.userSide) || ((d.outcome === 'redCard' || d.outcome === 'redStands') && inc.team !== this.userSide);
    if (against) this.lastAgainst = inc.minute;
    this.queue.push({ type: 'var', minute: inc.minute, incident: inc, decision: d });
    this.varLog.push(logItem(inc, d));
    this.added[this.half - 1] += d.checkSeconds > 90 ? 2 : 1;
    const side = inc.team;
    const other: Side = side === 'home' ? 'away' : 'home';
    switch (d.outcome) {
      case 'goalStands':
        if (goalCtx) this.addGoal(side, inc.minute, goalCtx.scorer, goalCtx.ast?.id ?? null, goalCtx.userAssist);
        break;
      case 'goalCancelled':
        this.say(inc.minute, `VAR: ${d.title}. ${d.detail}`, side, true);
        if (userGoal) { this.us.adj -= 0.3; }
        break;
      case 'penaltyAwarded': {
        this.say(inc.minute, `VAR: ${d.title}`, side, true);
        const lu = side === 'home' ? this.hl : this.al;
        if (side === this.userSide && this.userOn && this.isPenTaker) {
          this.queue.push({ type: 'moment', minute: inc.minute, kind: 'penalty' });
          this.us.moments++;
        } else {
          const taker = lu.xi.slice().sort((a, b) => b.a[A.shooting] - a.a[A.shooting])[0];
          if (taker && this.rng.chance(0.62 + taker.a[A.shooting] / 600)) this.addGoal(side, inc.minute, taker, null, false);
          else this.say(inc.minute, `Penaltı kaçtı! ${taker ? taker.ln : ''} kaleciyi geçemedi.`, side, true);
        }
        break;
      }
      case 'redCard':
        this.red[other]++;
        this.say(inc.minute, `VAR: KIRMIZI KART! ${(other === 'home' ? this.home : this.away).name} 10 kişi kaldı.`, other, true);
        break;
      case 'redStands':
        this.red[other]++;
        this.say(inc.minute, `Kırmızı kart onandı. ${(other === 'home' ? this.home : this.away).short} eksik.`, other, true);
        break;
      default:
        this.say(inc.minute, `VAR: ${d.title}`, side);
    }
    return d;
  }

  /** Bir kullanıcı anının sonucunu işler. */
  /** Kullanıcının anlık becerileri: özel yetenekler, korku eşiği, akış. */
  momentSkills(kind: MomentKind): UserSkills {
    return momentSkills(this.w, { ...skillsOf(this.user), fit: this.userFit, flow: this.flow }, kind);
  }

  applyMoment(kind: MomentKind, r: MomentResult): void {
    const m = this.minute;
    this.momentLog.push({ kind, outcome: r.outcome, scorer: r.scorer ?? undefined, dribbles: r.dribblesWon });
    const side = this.userSide;
    this.us.shots += r.shots;
    this.us.onTarget += r.onTarget;
    this.us.dribbles += r.dribblesWon;
    this.us.passes += r.passes;
    this.us.adj += r.dribblesWon * 0.1 + r.passes * 0.04 + r.onTarget * 0.12;
    const si = side === 'home' ? 0 : 1;
    this.xg[si] += r.xg + (r.mateXg ?? 0);
    this.userXg += r.xg;
    this.shots[si] += r.shots + (r.mateXg ? 1 : 0);
    // akış (flow)
    this.addFlow(r.dribblesWon * 10 + r.passes * 4 + r.onTarget * 4);
    if (r.outcome === 'goal') this.addFlow(r.scorer === 'user' ? 30 : 10, r.scorer === 'user' ? 'Gol özgüveni!' : undefined);
    else if (r.shots && r.xg >= 0.3 && r.outcome !== 'foulPenalty') this.addFlow(-20, 'Net fırsatı kaçırdın.');
    if (r.outcome === 'tackled' || r.outcome === 'intercepted' || r.outcome === 'timeout') this.addFlow(-10, 'Üst üste top kaybı…');
    if (kind === 'penalty' && r.outcome !== 'goal') this.addFlow(-30, 'Kaçan penaltı ağır geldi.');
    if (r.outcome === 'goal' && r.signature) {
      this.sigGoals++;
      const sgn = this.user.sig ? SIGS[this.user.sig] : null;
      if (sgn) this.say(m, `${sgn.icon} İMZA HAREKETİ! ${this.user.ln}'in ${sgn.call}!`, side, true);
    }
    this.w.user.teamRel = clamp(this.w.user.teamRel + r.passes * 0.6 - (r.shots && r.outcome !== 'goal' && kind === 'open' ? 0.3 : 0), 0, 100);
    const my = this.myLineup;
    if (r.outcome === 'goal') {
      const scorer = r.scorer === 'user' ? this.user : my.xi.find((p) => p.id === r.scorerMate) ?? pickScorer(my, this.rng, this.user.id);
      const astId = r.scorer === 'user' ? (r.assist === 'mate' ? r.assistMate ?? null : null) : this.user.id;
      const userAssist = r.scorer === 'mate' && r.assist === 'user';
      const offside = r.offsideMarginCm;
      if (offside != null || this.rng.chance(0.02)) {
        const inc: VarIncident = offside != null
          ? { kind: 'offside', minute: m, team: side, onField: 'goal', marginCm: offside, scene: offsideScene(offside, this.rng) }
          : { kind: 'gkFoul', minute: m, team: side, onField: 'goal', severity: this.rng.range(0, 0.7), scene: boxScene(this.rng) };
        const d = this.runVar(inc, { scorer, ast: astId != null ? [...my.xi, this.user].find((p) => p.id === astId) ?? null : null, userAssist }, r.scorer === 'user');
        if (d.outcome === 'goalStands' && r.scorer === 'user') { this.us.goals++; this.us.adj += 1.1; }
        return;
      }
      this.addGoal(side, m, scorer, astId, userAssist);
      if (r.scorer === 'user') { this.us.goals++; this.us.adj += 1.1; }
      return;
    }
    if (r.outcome === 'foulPenalty') {
      const pPen = clamp(0.35 + this.ref.penBrave * 0.4 + this.refLean - (side === 'away' ? this.ref.pressure * this.imp.score * 0.2 : 0), 0.1, 0.95);
      const onField = this.rng.chance(pPen) ? 'penalty' : 'noPenalty';
      if (onField === 'noPenalty') this.lastAgainst = m;
      this.runVar({ kind: 'penalty', minute: m, team: side, onField, severity: r.foulSeverity ?? 0.6, scene: boxScene(this.rng) }, null);
      return;
    }
    if (r.outcome === 'foulFreeKick') {
      if (this.rng.chance(this.ref.advantage * 0.25)) { this.say(m, `Hakem ${this.ref.name} avantaj uyguladı — oyun devam ediyor!`, side); return; }
      if (this.isFkTaker) { this.queue.push({ type: 'moment', minute: m, kind: 'freekick' }); this.us.moments++; }
      else this.say(m, 'Serbest vuruşu takım arkadaşın kullandı, top barajda kaldı.', side);
      return;
    }
    if (r.outcome === 'tackled' || r.outcome === 'intercepted' || r.outcome === 'timeout') this.us.lost++;
    if (r.outcome === 'tackled' || r.outcome === 'intercepted' || r.outcome === 'timeout') this.us.adj -= 0.12;
    if ((r.outcome === 'wide' || r.outcome === 'over') && kind === 'penalty') this.us.adj -= 0.6;
    if (kind === 'penalty' && r.outcome === 'saved') this.us.adj -= 0.5;
    this.say(m, r.desc, side);
  }

  get userRating(): number {
    if (!this.minutesPlayed) return 0;
    const my = this.userSide === 'home' ? this.hg - this.ag : this.ag - this.hg;
    return Math.round(clamp(6.1 + this.us.adj + Math.sign(my) * 0.3, 3, 10) * 10) / 10;
  }

  get minutesPlayed(): number {
    if (this.status === 'out') return 0;
    const start = this.status === 'sub' ? this.userEnter : 0;
    if (this.status === 'sub' && !this.userOn && !this.userLeave) return 0;
    const end = this.userLeave || (this.half >= 3 ? 120 : 90);
    return Math.max(0, end - start);
  }

  /** Maçı bitirir; istatistik, tablo, kullanıcı ilişkileri, medya ve raporu işler. */
  finish(): MatchReport {
    if (this.finished && this.w.user.lastReport) return this.w.user.lastReport;
    this.finished = true;
    this.queue.push({ type: 'full', minute: this.minute });
    this.say(this.minute, `Maç sona erdi: ${this.home.short} ${this.hg}-${this.ag} ${this.away.short}`);
    const w = this.w;
    const played = this.minutesPlayed > 0;
    const rating = this.userRating;
    if (this.opts.national) { this.user.fit = clamp(this.userFit, 10, 100); }
    else recordMatch(this.hl, this.al, this.hg, this.ag, this.goals, this.rng, { pid: this.user.id, rating, played, fitAfter: this.userFit }, this.cards);
    if (this.userCard === 'R') addNews(w, `Kırmızı kart gördün; ${this.user.susp ?? 1} maç cezalısın.`);
    else if (this.userCard === 'Y' && (this.user.susp ?? 0) > 0) addNews(w, 'Sarı kart cezası: 4. sarı kartını gördün, bir sonraki maçta yoksun.');
    if (this.sigGoals) w.user.sigGoals = (w.user.sigGoals ?? 0) + this.sigGoals;
    const ls = this.comp === 'league' ? w.ls[this.home.league] : undefined;
    const fx = ls?.fixtures.find((f) => f.w === w.week && f.h === this.home.id && f.a === this.away.id && !f.played);
    if (ls && fx) applyResult(ls, fx, this.hg, this.ag);
    // kullanıcı ilişkileri
    const u = w.user;
    const myGd = this.userSide === 'home' ? this.hg - this.ag : this.ag - this.hg;
    const p = this.user;
    p.morale = clamp(p.morale + Math.sign(myGd) * 6 + (played ? (rating - 6.5) * 3 : -3), 0, 100);
    if (played) {
      u.managerRel = clamp(u.managerRel + (rating - 6.6) * 3, 0, 100);
      u.fans = clamp(u.fans + (rating - 6.5) * 2 + this.us.goals * 2 + (this.imp.derby && myGd > 0 ? 3 : 0), 0, 100);
      u.fame = clamp(u.fame + this.us.goals * 0.8 + this.us.assists * 0.4 + Math.max(0, rating - 7.5) * (1 + this.imp.score), 0, 100);
    } else u.managerRel = clamp(u.managerRel - 0.5, 0, 100);
    if (this.us.goals) addNews(w, `${this.home.short} ${this.hg}-${this.ag} ${this.away.short}: ${this.us.goals} gol attın! (Puan ${rating})`);
    const report: MatchReport = {
      season: w.season, week: w.week, comp: this.comp, home: this.home.name, away: this.away.name, hg: this.hg, ag: this.ag,
      userRating: rating, userGoals: this.us.goals, userAssists: this.us.assists, userShots: this.us.shots, userOnTarget: this.us.onTarget,
      minutes: this.minutesPlayed, events: this.events.filter((e) => e.minute > 0).slice(-60), varLog: this.varLog,
      scorers: this.goals.map((g) => {
        const pl = w.players[g.pid] ?? [...this.hl.xi, ...this.hl.bench, ...this.al.xi, ...this.al.bench].find((x) => x.id === g.pid);
        return { minute: g.minute, name: pl ? `${pl.fn} ${pl.ln}`.trim() : '?', team: g.team };
      }),
      pundits: [], attendance: this.atm.attendance, tags: this.imp.tags,
      xg: [Math.round(this.xg[0] * 100) / 100, Math.round(this.xg[1] * 100) / 100], shots: [...this.shots] as [number, number], userXg: Math.round(this.userXg * 100) / 100,
      referee: `${this.ref.name} (${refStyle(this.ref)})`, conditions: this.cond.label, userCard: this.userCard, flowPeak: Math.round(this.flowPeak),
      sigGoals: this.sigGoals, tactics: this.tacticLog.slice(),
      et: this.half >= 3, pens: this.shootout ? [...this.shootout.score] as [number, number] : undefined,
    };
    report.pundits = punditComments(report, this.userName, this.rng);
    userHeadline(w, report, this.userName, this.rng);
    this.ref.yel += this.cards.filter((c) => c.kind === 'Y').length;
    this.ref.red += this.cards.filter((c) => c.kind !== 'Y').length;
    refereeAftermath(w, this.ref, report, this.imp.score, this.rng);
    u.lastReport = report;
    lifeAfterMatch(w, this.minutesPlayed, rating, this.momentLog);
    afterUserMatch(w, report, this.key, this.goals, this.myLineup.xi.map((x) => x.id).filter((id) => id !== this.user.id));
    if (!this.opts.jubilee) chronicleMatch(w, report, this.goals, this.userSide, !!this.opts.national);
    u.reports.unshift(report);
    if (u.reports.length > 40) u.reports.length = 40;
    w.rng = (w.rng + this.rng.s) | 0;
    return report;
  }

  // ---------------------------------------------------------------- PENALTI ATIŞLARI
  /** Hızlı mod: maç doğrudan penaltı düellosuyla başlar (kullanıcı atıcılar arasında). */
  quickShootout(freekick = false): void {
    this.fkDuel = freekick;
    this.status = 'start';
    this.userOn = true;
    this.lambdas = [0, 0];
    this.momentMinutes = [];
    this.half = 4;
    this.minute = 120;
    this.say(120, freekick ? 'HIZLI MOD — Frikik düellosu! Herkes barajın üstünden 5 atış; kazanan kupayı kaldırır.' : 'HIZLI MOD — Penaltı düellosu! Kazanan kupayı kaldırır.', undefined, true);
    this.startShootout();
  }
  private startShootout() {
    const order = (lu: Lineup, side: Side): Player[] => {
      const onPitch = lu.xi.filter((p) => p.pos !== 'GK' && !(this.cards.some((c) => c.pid === p.id && c.kind !== 'Y')));
      if (side === this.userSide && this.userOn && !onPitch.some((p) => p.id === this.user.id)) onPitch.push(this.user);
      const kind = this.fkDuel ? 'fk' : 'pen';
      if (side === this.userSide && !this.userOn) return setPieceOrder(this.w, onPitch.filter((p) => !p.user), kind);
      return setPieceOrder(this.w, onPitch, kind);
    };
    const first: Side = this.rng.chance(0.5) ? 'home' : 'away';
    this.shootout = { first, order: { home: order(this.hl, 'home'), away: order(this.al, 'away') }, idx: { home: 0, away: 0 }, kicks: [], score: [0, 0], done: false };
    this.queue.push({ type: 'shootout', minute: this.minute });
    if (this.fkDuel) this.say(this.minute, `Yazı-turayı ${(first === 'home' ? this.home : this.away).short} kazandı, ilk frikik onlarda.`, undefined, true);
    else this.say(this.minute, `Uzatmalar da ${this.hg}-${this.ag} bitti — PENALTI ATIŞLARI! Yazı-turayı ${(first === 'home' ? this.home : this.away).short} kazandı, ilk atış onlarda.`, undefined, true);
  }

  /** Sıradaki atıcı (null: atışlar bitti). */
  nextKicker(): { side: Side; taker: Player; isUser: boolean } | null {
    const so = this.shootout;
    if (!so || so.done) return null;
    const n = so.kicks.length;
    const side: Side = n % 2 === 0 ? so.first : so.first === 'home' ? 'away' : 'home';
    const list = so.order[side];
    const taker = list[so.idx[side] % Math.max(1, list.length)];
    return { side, taker, isUser: !!taker?.user && side === this.userSide };
  }

  /** Bir atışın sonucunu işler ve bitiş koşulunu kontrol eder. */
  recordKick(scored: boolean): ShootoutKick | null {
    const k = this.nextKicker();
    const so = this.shootout;
    if (!k || !so) return null;
    so.idx[k.side]++;
    const kick: ShootoutKick = { side: k.side, name: k.taker ? k.taker.ln : '?', scored, user: k.isUser };
    so.kicks.push(kick);
    if (scored) so.score[k.side === 'home' ? 0 : 1]++;
    if (k.isUser) {
      if (scored) { this.addFlow(15); this.us.adj += 0.2; } else { this.us.adj -= 0.4; this.addFlow(-25); }
    }
    this.say(this.minute, `${this.fkDuel ? 'Frikik' : 'Penaltı'} ${so.kicks.length}: ${kick.name} (${(k.side === 'home' ? this.home : this.away).short}) ${scored ? 'GOL ✓' : 'KAÇIRDI ✗'} — ${so.score[0]}-${so.score[1]}`, k.side, k.isUser);
    // bitiş: ilk 5'er atış içinde yetişilemez fark veya ani ölümde eşit atışta fark
    const kh = so.idx.home, ka = so.idx.away;
    const [sh, sa] = so.score;
    if (kh <= 5 && ka <= 5) {
      if (sh + (5 - kh) < sa || sa + (5 - ka) < sh) so.done = true;
    } else if (kh === ka && sh !== sa) so.done = true;
    if (kh === 5 && ka === 5 && sh !== sa) so.done = true;
    if (so.done) {
      const won = (sh > sa) === (this.userSide === 'home');
      this.say(this.minute, `${(sh > sa ? this.home : this.away).name} ${this.fkDuel ? 'frikik düellosunu' : 'penaltılarda'} ${Math.max(sh, sa)}-${Math.min(sh, sa)} kazandı!`, sh > sa ? 'home' : 'away', true);
      if (this.status !== 'out') this.w.user.fans = clamp(this.w.user.fans + (won ? 3 : -1), 0, 100);
    }
    return kick;
  }

  /** YZ atışı olasılığı (atıcı vs kaleci). */
  aiKickProb(side: Side, taker: Player | undefined): number {
    const gkLu = side === 'home' ? this.al : this.hl;
    const g = gkLu.xi.find((p) => p.pos === 'GK');
    const sudden = (this.shootout?.kicks.length ?? 0) >= 10 ? 0.03 : 0;
    if (this.fkDuel) {
      const f = taker ? taker.a[A.technique] + taker.a[A.shooting] + (taker.sig === 'frikik' ? 25 : 0) : 120;
      return clamp(0.24 + (f - 130) / 600 - ((g?.a[A.goalkeeping] ?? 60) - 60) / 900, 0.1, 0.5);
    }
    const t = taker ? taker.a[A.shooting] + taker.a[A.composure] + (taker.sig === 'penalti' ? 12 : 0) : 120;
    return clamp(0.75 + (t - 130) / 500 - ((g?.a[A.goalkeeping] ?? 60) - 60) / 700 - sudden, 0.5, 0.93);
  }

  /** Atışları tamamen simüle eder (otomatik oynatma / sona atla). */
  simulateShootout(userProb?: number): void {
    let guard = 0;
    while (this.shootout && !this.shootout.done && guard++ < 60) {
      const k = this.nextKicker()!;
      const p = k.isUser && userProb != null ? userProb : this.aiKickProb(k.side, k.taker);
      this.recordKick(this.rng.chance(p));
    }
  }

  /** Senaryolar için takım arkadaşı / rakip bilgisi. */
  /** Penaltı atışında savunan takımın kalecisi. */
  /** Frikik düellosunda barajı kuran savunan takım. */
  shootoutWall(kickSide: Side): DefInfo[] {
    const lu = kickSide === 'home' ? this.al : this.hl;
    return lu.xi.filter((p) => p.pos !== 'GK').slice(0, 6).map((p) => ({ num: (p.id % 30) + 1, name: p.ln, ovr: ovr(p) }));
  }
  shootoutKeeper(kickSide: Side): DefInfo {
    const lu = kickSide === 'home' ? this.al : this.hl;
    const g = lu.xi.find((p) => p.pos === 'GK') ?? lu.xi[0];
    // frikik düellosunda kaleci barajın arkasında kör kalır: atışlar daha dengeli olsun
    return { num: 1, name: g ? g.ln : 'Kaleci', ovr: Math.round((g ? ovr(g) : 50) * (this.fkDuel ? 0.5 : 1)) };
  }

  momentCast(): { mates: MateInfo[]; defs: DefInfo[]; gk: DefInfo } {
    const my = this.myLineup;
    const opp = this.oppLineup;
    const num = (p: Player, i: number) => (p.id % 30) + 1 + (i > 30 ? 0 : 0);
    const mates = my.xi.filter((p) => p.id !== this.user.id && p.pos !== 'GK').sort((a, b) => (b.pos === 'ST' || b.pos === 'W' || b.pos === 'AM' ? 1 : 0) - (a.pos === 'ST' || a.pos === 'W' || a.pos === 'AM' ? 1 : 0))
      .slice(0, 4).map((p, i) => ({ id: p.id, num: num(p, i), name: p.ln, ovr: ovr(p) + chemistry(this.w, p.id), pos: p.pos }));
    const defenders = opp.xi.filter((p) => p.pos !== 'GK');
    defenders.sort((a, b) => ['CB', 'FB', 'DM'].indexOf(a.pos) === -1 ? 1 : ['CB', 'FB', 'DM'].indexOf(b.pos) === -1 ? -1 : 0);
    const defs = defenders.slice(0, 6).map((p, i) => ({ num: num(p, i), name: p.ln, ovr: ovr(p) - this.red[this.userSide === 'home' ? 'away' : 'home'] * 3 }));
    const g = opp.xi.find((p) => p.pos === 'GK') ?? opp.xi[0];
    return { mates, defs, gk: { num: 1, name: g ? g.ln : 'Kaleci', ovr: g ? ovr(g) : 50 } };
  }
}
