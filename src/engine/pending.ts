import type { Cup, CupRound, CupTie, IntlFixture, World } from '../core/types';
import { Rng } from '../core/rng';
import { userFixture, isSeasonOver } from './season';
import { userCupTie, completeTie, simTie } from './cups';
import { userIntlFixture, nextTournamentFixture, completeIntl, advanceTournament, simIntl, nationClub, nationLineup, nationName, nationFlag, NATIONS } from './national';
import { LiveMatch, type MatchOpts } from '../match/liveMatch';
import { preMatchFlow } from './locker';
import { clamp } from '../core/util';
import { allStars, completeJubilee } from './legacy';

/** Son jübile maçının sonuç satırları (ekranda gösterilir). */
export let jubileeLines: string[] = [];

/**
 * HAFTANIN SIRADAKİ MAÇI
 * Bir hafta içinde kullanıcının birden fazla maçı olabilir: milli maç(lar) → kupa → lig.
 * Sezon bittiğinde (yaz) milli turnuva maçları oynanır.
 */
export type PendingMatch =
  | { kind: 'league'; title: string; homeId: string; awayId: string }
  | { kind: 'cup'; title: string; homeId: string; awayId: string; cup: Cup; round: CupRound; tie: CupTie }
  | { kind: 'intl'; title: string; fx: IntlFixture; tournament: boolean }
  | { kind: 'jubilee'; title: string; homeId: string; awayId: string };

export function pendingMatch(w: World): PendingMatch | null {
  const ns = w.national;
  if (isSeasonOver(w)) {
    const t = ns?.tournament;
    if (ns?.called && t && t.stage !== 'done' && t.year === w.season + 1) {
      const fx = nextTournamentFixture(w);
      if (fx) return { kind: 'intl', title: `${t.name} · ${fx.stage}`, fx, tournament: true };
    }
    return null;
  }
  const ifx = userIntlFixture(w);
  if (ifx) return { kind: 'intl', title: `${nationFlag(ns!.nat)} ${ifx.comp}`, fx: ifx, tournament: false };
  const ct = userCupTie(w);
  if (ct) return { kind: 'cup', title: `${ct.cup.icon} ${ct.cup.name} · ${ct.round.name}`, homeId: ct.tie.h, awayId: ct.tie.a, cup: ct.cup, round: ct.round, tie: ct.tie };
  const uf = userFixture(w);
  if (uf) return { kind: 'league', title: `${uf.league.name} · ${w.week}. hafta`, homeId: uf.fx.h, awayId: uf.fx.a };
  return null;
}

/** Ekranda gösterilecek eşleşme adları. */
export function pendingTeams(w: World, pm: PendingMatch): [string, string] {
  if (pm.kind === 'jubilee') return [w.clubs[pm.homeId].name, 'Yıldızlar Karması'];
  if (pm.kind !== 'intl') return [w.clubs[pm.homeId].name, w.clubs[pm.awayId].name];
  const me = `${nationFlag(w.national!.nat)} ${nationName(w.national!.nat)}`;
  const op = `${nationFlag(pm.fx.opp)} ${nationName(pm.fx.opp)}`;
  return pm.fx.home ? [me, op] : [op, me];
}

/** Maçın benzersiz anahtarı (röportajlar için). */
export function matchKey(w: World, pm: PendingMatch): string {
  const tail = pm.kind === 'jubilee' ? 'jubile' : pm.kind === 'intl' ? `${pm.fx.stage ?? pm.fx.comp}-${pm.fx.opp}` : pm.kind === 'cup' ? `${pm.cup.id}-${pm.round.name}` : 'lig';
  return `${w.season}-${w.week}-${tail}`;
}

/** Canlı maç nesnesini kurar (basın toplantısı etkisiyle). */
export function createLiveMatch(w: World, pm: PendingMatch): LiveMatch {
  const lm = buildLive(w, pm);
  lm.key = matchKey(w, pm);
  lm.flow = clamp(lm.flow + preMatchFlow(w, lm.key, lm.userSide === 'home'), -100, 100);
  return lm;
}

function buildLive(w: World, pm: PendingMatch): LiveMatch {
  if (pm.kind === 'league') return new LiveMatch(w, pm.homeId, pm.awayId, 'league');
  if (pm.kind === 'jubilee') {
    const home = w.clubs[pm.homeId];
    const as = allStars(w, home);
    return new LiveMatch(w, home.id, as.club.id, 'jubilee', { kind: 'final', national: true, jubilee: true, homeClub: home, awayClub: as.club, lineups: [as.homeLineup, as.lineup], userSide: 'home', label: pm.title });
  }
  if (pm.kind === 'cup') {
    const opts: MatchOpts = {
      kind: pm.cup.kind === 'domestic' ? 'cup' : 'euro',
      knockout: pm.round.phase === 'ko', neutral: !!pm.tie.neutral, label: pm.title,
    };
    return new LiveMatch(w, pm.homeId, pm.awayId, pm.cup.id, opts);
  }
  const ns = w.national!;
  const me = nationClub(ns.nat, w), op = nationClub(pm.fx.opp, w);
  const ml = nationLineup(w, ns.nat), ol = nationLineup(w, pm.fx.opp);
  const t = ns.tournament;
  const knockout = pm.tournament && t?.stage === 'ko';
  // turnuva: ev sahibi ülke kendi sahasında, diğerleri tarafsız
  const neutral = pm.tournament && !(t && t.host.includes(NATIONS[ns.nat]?.name ?? '§'));
  const home = pm.fx.home || (pm.tournament && !neutral);
  const opts: MatchOpts = {
    kind: 'national', national: true, knockout, neutral, label: pm.title,
    homeClub: home ? me : op, awayClub: home ? op : me,
    lineups: home ? [ml, ol] : [ol, ml], userSide: home ? 'home' : 'away',
  };
  return new LiveMatch(w, (home ? me : op).id, (home ? op : me).id, pm.tournament ? 'tournament' : 'intl', opts);
}

/** Canlı maç bittikten sonra kupa / milli maç sonucu işlenir. Lig için haftayı oynatmak çağırana kalır. */
export function completePending(w: World, pm: PendingMatch, lm: LiveMatch): void {
  if (!lm.finished) lm.finish();
  const rng = new Rng(w.rng ^ 0x5bd1);
  const pens = lm.shootout ? ([...lm.shootout.score] as [number, number]) : undefined;
  if (pm.kind === 'jubilee') { w.legacy = w.legacy ?? { jubilee: null, retiredNumber: null, honours: [], card: null, post: null }; jubileeLines = completeJubilee(w, lm.us.goals, lm.hg > lm.ag); }
  else if (pm.kind === 'cup') {
    const { tie } = pm;
    if (!tie.played) {
      tie.hg = lm.hg; tie.ag = lm.ag; tie.et = lm.half >= 3; tie.pens = pens;
      completeTie(w, pm.cup, pm.round, tie, rng);
    }
  } else if (pm.kind === 'intl' && !pm.fx.played) {
    const mine = lm.userSide === 'home' ? [lm.hg, lm.ag] : [lm.ag, lm.hg];
    if (pens) pm.fx.pens = (lm.userSide === 'home' ? pens : [pens[1], pens[0]]) as [number, number];
    completeIntl(w, pm.fx, mine[0], mine[1], { played: lm.minutesPlayed > 0, goals: lm.us.goals, assists: lm.us.assists, rating: lm.userRating }, rng);
    if (pm.tournament) advanceTournament(w, rng);
  }
  w.rng = rng.s;
}

/** Kullanıcı maçı oynamadan simüle etmeyi seçerse (kupa / milli maç). Lig için playWeek kullanılır. */
export function simPending(w: World, pm: PendingMatch): void {
  const rng = new Rng(w.rng ^ 0x77e1);
  if (pm.kind === 'cup') simTie(w, pm.cup, pm.round, pm.tie, rng);
  else if (pm.kind === 'intl') {
    const t = w.national?.tournament;
    simIntl(w, pm.fx, rng, pm.tournament && t?.stage === 'ko', pm.tournament);
    if (pm.tournament) advanceTournament(w, rng);
  }
  w.rng = rng.s;
}
