import { A, type Club, type MatchReport, type Player, type VarLogItem, type World } from '../core/types';
import { Rng } from '../core/rng';
import { clamp } from '../core/util';
import { selectLineup, expectedGoals, pickScorer, pickAssister, recordMatch, rollInjury, type Goal, type Lineup } from '../engine/quickSim';
import { reviewIncident, randomIncident, logItem, offsideScene, boxScene, type VarDecision, type VarIncident } from '../engine/var';
import { buildAtmosphere, matchImportance, type Atmosphere, type Importance } from '../engine/atmosphere';
import { applyResult } from '../engine/fixtures';
import { punditComments, userHeadline } from '../engine/drama';
import { addNews } from '../engine/career';
import { ovr } from '../engine/ratings';
import type { MomentKind, MomentResult, MateInfo, DefInfo } from './moment';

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
  | { type: 'half' | 'full'; minute: number };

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
  added = [0, 0];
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
  queue: LiveEvent[] = [];
  us = { goals: 0, assists: 0, shots: 0, onTarget: 0, dribbles: 0, lost: 0, passes: 0, adj: 0, moments: 0 };
  lambdas: [number, number];
  finished = false;
  private fired = new Set<string>();
  private once(key: string): boolean { if (this.fired.has(key)) return false; this.fired.add(key); return true; }
  isPenTaker: boolean;
  isFkTaker: boolean;

  constructor(readonly w: World, homeId: string, awayId: string, readonly comp: string) {
    this.rng = new Rng(w.rng ^ (w.week * 2654435761));
    this.home = w.clubs[homeId];
    this.away = w.clubs[awayId];
    this.user = w.players[w.user.playerId];
    this.userSide = this.user.club === homeId ? 'home' : 'away';
    this.hl = selectLineup(w, this.home);
    this.al = selectLineup(w, this.away);
    const myL = this.userSide === 'home' ? this.hl : this.al;
    const inXI = myL.xi.some((p) => p.id === this.user.id);
    const benchIdx = myL.bench.findIndex((p) => p.id === this.user.id);
    this.status = this.user.inj ? 'out' : inXI ? 'start' : benchIdx >= 0 && benchIdx < 7 ? 'sub' : 'out';
    this.userOn = this.status === 'start';
    this.userFit = this.user.fit;
    if (this.status === 'sub') this.userEnter = this.rng.int(58, 78);
    this.imp = matchImportance(w, this.home, this.away, comp === 'league' ? 'league' : 'final');
    this.atm = buildAtmosphere(this.home, this.imp, this.rng);
    const [lh, la] = expectedGoals(this.hl, this.al);
    this.lambdas = [lh * (1 + this.atm.homeBoost), la * (1 - this.atm.homeBoost * 0.5)];
    // kullanıcı anları
    const posBase: Record<string, number> = { ST: 5, W: 5, AM: 5, CM: 4, DM: 3, FB: 3, CB: 3, GK: 0 };
    const diffBonus = { kolay: 1, normal: 0, zor: -1 }[w.user.difficulty];
    let n = posBase[this.user.pos] + Math.round((w.user.teamRel - 50) / 25) + diffBonus;
    const startMin = this.status === 'sub' ? this.userEnter : 1;
    if (this.status === 'sub') n = Math.max(1, Math.round(n * (90 - startMin) / 90));
    if (this.status !== 'out') {
      const set = new Set<number>();
      while (set.size < Math.max(1, n)) set.add(this.rng.int(startMin + 1, 89));
      this.momentMinutes = [...set].sort((a, b) => a - b);
    }
    // kullanıcının katkısı arka plandan düşülür
    const ui = this.userSide === 'home' ? 0 : 1;
    this.lambdas[ui] = Math.max(0.2, this.lambdas[ui] - this.momentMinutes.length * 0.15);
    const takers = myL.xi.slice().sort((a, b) => b.a[A.shooting] + b.a[A.composure] - a.a[A.shooting] - a.a[A.composure]);
    this.isPenTaker = takers[0]?.id === this.user.id || w.user.managerRel >= 70 || (this.user.a[A.shooting] >= (takers[0]?.a[A.shooting] ?? 99) - 3);
    const fk = myL.xi.slice().sort((a, b) => b.a[A.technique] - a.a[A.technique]);
    this.isFkTaker = fk[0]?.id === this.user.id || w.user.managerRel >= 65 || this.user.a[A.technique] >= (fk[0]?.a[A.technique] ?? 99) - 3;
    this.added = [this.rng.int(1, 3), this.rng.int(3, 6)];
    this.say(0, `${this.home.stadium} — ${this.atm.attendance.toLocaleString('tr-TR')} seyirci. ${this.imp.tags.join(' · ') || 'Lig maçı'}`);
    if (this.atm.choreo.length) this.say(0, `Tribünlerde muhteşem ${this.atm.choreo.map((c) => c.kind).join(' ve ')} koreografisi!`);
    if (this.status === 'out') this.say(0, this.user.inj ? `Sakatsın (${this.user.inj.name}). Maçı tribünden izliyorsun.` : 'Teknik direktör seni maç kadrosuna almadı.');
    else if (this.status === 'sub') this.say(0, 'Yedek kulübesindesin. Hocanın işaretini bekle.');
  }

  get userName() { return `${this.user.fn} ${this.user.ln}`.trim(); }
  get myLineup() { return this.userSide === 'home' ? this.hl : this.al; }
  get oppLineup() { return this.userSide === 'home' ? this.al : this.hl; }
  get maxMinute() { return this.half === 1 ? 45 + this.added[0] : 90 + this.added[1]; }

  minuteLabel(m = this.minute): string {
    if (this.half === 1 && m > 45) return `45+${m - 45}'`;
    if (this.half === 2 && m > 90) return `90+${m - 90}'`;
    return `${m}'`;
  }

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
    if (this.half === 2 && m > this.maxMinute) { this.finish(); return; }
    const eff = this.half === 1 ? Math.min(m, 45) : Math.min(m, 90);
    // oyuncu girişi / çıkışı
    if (this.status === 'sub' && !this.userOn && !this.userLeave && eff >= this.userEnter) {
      this.userOn = true;
      this.say(m, `${this.userName} oyuna giriyor! Hoca son talimatları verdi.`, this.userSide, true);
    }
    if (this.userOn) {
      this.userFit = clamp(this.userFit - 0.32 * (1.35 - this.user.a[A.stamina] / 160), 5, 100);
      if (this.userFit < 28 && eff > 60 && this.rng.chance(0.08)) this.subOff(m, 'Yorgunluk nedeniyle oyundan alındın.');
      else if (this.rng.chance(0.0012 * (1 + (60 - Math.min(60, this.userFit)) / 20))) {
        this.user.inj = rollInjury(this.rng);
        this.subOff(m, `Sakatlandın: ${this.user.inj.name} (${this.user.inj.weeks} hafta). Sedyeyle oyundan çıkıyorsun...`);
      }
    }
    // taraftar olayları
    if (this.atm.invaderMinute === eff && this.half === (eff <= 45 ? 1 : 2) && this.once('inv')) {
      this.queue.push({ type: 'invader', minute: m });
      this.say(m, 'Bir taraftar sahaya girdi! Güvenlik görevlileri peşinde, oyun durdu.', undefined, true);
      this.added[this.half - 1]++;
    }
    if (this.atm.flareIntensity > 0.35 && this.rng.chance(this.atm.flareIntensity * 0.05)) {
      const t: Side = this.rng.chance(0.65) ? 'home' : 'away';
      this.queue.push({ type: 'flares', minute: m, team: t });
      this.say(m, `${(t === 'home' ? this.home : this.away).short} tribününde meşaleler yakıldı! Duman sahayı kapladı.`, t);
    }
    // kullanıcı anı
    if (this.userOn && this.momentMinutes.includes(eff) && this.half === (eff <= 45 ? 1 : 2) && this.once('m' + eff)) {
      const kind = this.pickMomentKind();
      this.us.moments++;
      this.queue.push({ type: 'moment', minute: m, kind });
      this.say(m, kind === 'freekick' ? 'Tehlikeli bölgede serbest vuruş — top sende!' : kind === 'header' ? 'Kanattan orta geliyor... kafa vuruşuna hazırlan!' : 'Top ayağında! Pozisyonu değerlendir.', this.userSide);
    }
    // arka plan goller
    for (const side of ['home', 'away'] as const) {
      const i = side === 'home' ? 0 : 1;
      const own = this.red[side];
      const opp = this.red[side === 'home' ? 'away' : 'home'];
      const p = (this.lambdas[i] / 90) * Math.pow(0.72, own) * Math.pow(1.2, opp);
      if (this.rng.chance(p)) this.backgroundGoal(side, m);
    }
    // arka plan VAR olayı / kartlar
    if (this.rng.chance(0.0045)) {
      const team: Side = this.rng.chance(0.5) ? 'home' : 'away';
      this.runVar(randomIncident(m, team, this.rng, false), null);
    }
    if (this.rng.chance(0.035)) {
      const side: Side = this.rng.chance(0.5) ? 'home' : 'away';
      const lu = side === 'home' ? this.hl : this.al;
      const pl = this.rng.pick(lu.xi);
      if (pl && pl.id !== this.user.id) this.say(m, `Sarı kart: ${pl.fn} ${pl.ln} (${(side === 'home' ? this.home : this.away).short})`, side);
    }
  }

  private pickMomentKind(): MomentKind {
    const r = this.rng.next();
    const pos = this.user.pos;
    const head = pos === 'CB' || pos === 'ST' ? 0.28 : pos === 'FB' ? 0.1 : 0.12;
    if (r < head) return 'header';
    if (r < head + (this.isFkTaker ? 0.14 : 0.03)) return 'freekick';
    return 'open';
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
    if (side === this.userSide && this.userOn && this.rng.chance(0.18 + this.user.a[A.passing] / 600)) { ast = this.user; userAssist = true; }
    // VAR kontrolü
    if (this.rng.chance(0.13)) {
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
    if (userAssist) { this.us.assists++; this.us.adj += 0.75; }
    const byUser = s.id === this.user.id;
    this.queue.push({ type: 'goal', minute: m, team: side, scorer: `${s.fn} ${s.ln}`.trim(), byUser });
    const astP = ast != null ? [...this.hl.xi, ...this.al.xi, this.user].find((p) => p.id === ast) : null;
    this.say(m, `GOL! ${s.fn} ${s.ln} (${(side === 'home' ? this.home : this.away).short})${astP ? ` — asist: ${astP.fn} ${astP.ln}` : ''}  ${this.home.short} ${this.hg}-${this.ag} ${this.away.short}`, side, true);
  }

  /** VAR incelemesini çalıştırır ve kararı skora/kartlara yansıtır. */
  runVar(inc: VarIncident, goalCtx: { scorer: Player; ast: Player | null; userAssist: boolean } | null, userGoal = false): VarDecision {
    const d = reviewIncident(inc, this.rng);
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
  applyMoment(kind: MomentKind, r: MomentResult): void {
    const m = this.minute;
    const side = this.userSide;
    this.us.shots += r.shots;
    this.us.onTarget += r.onTarget;
    this.us.dribbles += r.dribblesWon;
    this.us.passes += r.passes;
    this.us.adj += r.dribblesWon * 0.1 + r.passes * 0.04 + r.onTarget * 0.12;
    this.w.user.teamRel = clamp(this.w.user.teamRel + r.passes * 0.6 - (r.shots && r.outcome !== 'goal' && kind === 'open' ? 0.3 : 0), 0, 100);
    const my = this.myLineup;
    if (r.outcome === 'goal') {
      const scorer = r.scorer === 'user' ? this.user : my.xi.find((p) => p.id === r.scorerMate) ?? pickScorer(my, this.rng, this.user.id);
      const astId = r.scorer === 'user' ? (r.assist === 'mate' ? r.assistMate ?? null : null) : this.user.id;
      const userAssist = r.scorer === 'mate' && r.assist === 'user';
      const offside = r.offsideMarginCm;
      if (offside != null || this.rng.chance(0.06)) {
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
      this.runVar({ kind: 'penalty', minute: m, team: side, onField: this.rng.chance(0.6) ? 'penalty' : 'noPenalty', severity: r.foulSeverity ?? 0.6, scene: boxScene(this.rng) }, null);
      return;
    }
    if (r.outcome === 'foulFreeKick') {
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
    const end = this.userLeave || 90;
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
    recordMatch(this.hl, this.al, this.hg, this.ag, this.goals, this.rng, { pid: this.user.id, rating, played, fitAfter: this.userFit });
    const ls = w.ls[this.home.league];
    const fx = ls?.fixtures.find((f) => f.w === w.week && f.h === this.home.id && f.a === this.away.id && !f.played);
    if (fx) applyResult(ls, fx, this.hg, this.ag);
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
        const pl = w.players[g.pid];
        return { minute: g.minute, name: pl ? `${pl.fn} ${pl.ln}`.trim() : '?', team: g.team };
      }),
      pundits: [], attendance: this.atm.attendance, tags: this.imp.tags,
    };
    report.pundits = punditComments(report, this.userName, this.rng);
    userHeadline(w, report, this.userName, this.rng);
    u.lastReport = report;
    u.reports.unshift(report);
    if (u.reports.length > 40) u.reports.length = 40;
    w.rng = (w.rng + this.rng.s) | 0;
    return report;
  }

  /** Senaryolar için takım arkadaşı / rakip bilgisi. */
  momentCast(): { mates: MateInfo[]; defs: DefInfo[]; gk: DefInfo } {
    const my = this.myLineup;
    const opp = this.oppLineup;
    const num = (p: Player, i: number) => (p.id % 30) + 1 + (i > 30 ? 0 : 0);
    const mates = my.xi.filter((p) => p.id !== this.user.id && p.pos !== 'GK').sort((a, b) => (b.pos === 'ST' || b.pos === 'W' || b.pos === 'AM' ? 1 : 0) - (a.pos === 'ST' || a.pos === 'W' || a.pos === 'AM' ? 1 : 0))
      .slice(0, 4).map((p, i) => ({ id: p.id, num: num(p, i), name: p.ln, ovr: ovr(p), pos: p.pos }));
    const defenders = opp.xi.filter((p) => p.pos !== 'GK');
    defenders.sort((a, b) => ['CB', 'FB', 'DM'].indexOf(a.pos) === -1 ? 1 : ['CB', 'FB', 'DM'].indexOf(b.pos) === -1 ? -1 : 0);
    const defs = defenders.slice(0, 6).map((p, i) => ({ num: num(p, i), name: p.ln, ovr: ovr(p) - this.red[this.userSide === 'home' ? 'away' : 'home'] * 3 }));
    const g = opp.xi.find((p) => p.pos === 'GK') ?? opp.xi[0];
    return { mates, defs, gk: { num: 1, name: g ? g.ln : 'Kaleci', ovr: g ? ovr(g) : 50 } };
  }
}
