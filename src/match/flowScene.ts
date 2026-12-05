import type { Ent } from './moment';
import type { Renderer } from './render';

/**
 * MAÇ AKIŞI SAHNELERİ
 * Kontrol sende değilken saha boş durmasın: 22 oyuncu dizilişte kıpırdar, top dolaşır ve
 * maçtaki olaylara göre senaryolu sahneler oynanır — ara pas, kontra atak, kanattan orta + kafa,
 * çalım, hızlı koşu, defansa yardım (kayarak müdahale). Hücum eden takım her zaman yukarı (y=0 kalesine) oynar.
 */
export type SceneKind = 'buildup' | 'through' | 'counter' | 'cross' | 'dribble' | 'defend' | 'sprint';
type Side = 'home' | 'away';

interface P extends Ent { bx: number; by: number; tx: number; ty: number; mul: number; sprint: number }

interface BallBeat { to: P | [number, number]; kind: 'pass' | 'dribble' | 'cross' | 'shot' | 'through' | 'loose' }
interface Beat {
  dur: number;
  ball?: BallBeat;
  moves?: [P, number, number, number?][]; // oyuncu, x, y, hız çarpanı
  pose?: [P, NonNullable<Ent['pose']>, number];
  caption?: string;
  onEnd?: () => void;
}

const ATT_BASE: [number, number][] = [[8, 40], [26, 46], [42, 46], [60, 40], [10, 28], [28, 32], [40, 30], [58, 28], [30, 16], [40, 18]];
const DEF_BASE: [number, number][] = [[12, 10], [27, 9], [41, 9], [56, 10], [12, 22], [28, 24], [40, 24], [56, 22], [30, 36], [40, 38]];
const ROLE_IDX: Record<string, number> = { ST: 8, W: 7, AM: 6, CM: 5, DM: 5, FB: 3, CB: 2, GK: -1 };
const CAPTIONS: Record<SceneKind, string> = {
  buildup: '', through: 'ARA PAS!', counter: 'KONTRA ATAK!', cross: 'KANATTAN ORTA!', dribble: 'ÇALIM!', defend: 'DEFANSA YARDIM!', sprint: 'HIZLI KOŞU!',
};

export class FlowScene {
  att: P[] = [];
  def: P[] = [];
  agk!: P;
  dgk!: P;
  ball = { x: 30, y: 30, z: 0, fx: 30, fy: 30, fz: 0, t: 0, dur: 0, kind: 'dribble' as BallBeat['kind'], to: null as P | null, tx: 0, ty: 0 };
  holder: P | null = null;
  attTeam: Side = 'home';
  beats: Beat[] = [];
  beatT = 0;
  caption = '';
  captionT = 0;
  trail: { x: number; y: number; z: number }[] = [];
  /** Kullanıcı: takımı, sahada mı, dizilişteki yeri. */
  user: { team: Side; on: boolean; idx: number; num: number } = { team: 'home', on: false, idx: 8, num: 9 };
  kind: SceneKind = 'buildup';
  private seed = 1;

  constructor(user: { team: Side; on: boolean; pos: string; num: number }) {
    this.user = { team: user.team, on: user.on, idx: ROLE_IDX[user.pos] ?? 8, num: user.num };
    this.reset('home');
    this.start('buildup', 'home');
  }

  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed % 10000) / 10000; }

  private mk(id: number, x: number, y: number, side: Ent['side'], num: number): P {
    return { id, x, y, vx: 0, vy: 0, side, num, name: '', skill: 70, speed: 6.5, stun: 0, bx: x, by: y, tx: x, ty: y, mul: 1, sprint: 0 };
  }

  /** Dizilişe döner (sahne başında). */
  private reset(attTeam: Side, shiftAtt = 0, shiftDef = 0): void {
    const keepA = this.att.length && this.attTeam === attTeam;
    this.attTeam = attTeam;
    const nums = [3, 4, 5, 2, 11, 8, 6, 7, 9, 10];
    const mkTeam = (base: [number, number][], side: Ent['side'], shift: number, idBase: number, old: P[]) =>
      base.map(([x, y], i) => {
        const p = old[i] && keepA ? old[i] : this.mk(idBase + i, x, y + shift, side, nums[i]);
        p.bx = x; p.by = y + shift; p.tx = x; p.ty = y + shift; p.mul = 1; p.sprint = 0; p.pose = null; p.stun = 0;
        return p;
      });
    this.att = mkTeam(ATT_BASE, 'att', shiftAtt, attTeam === 'home' ? 100 : 200, this.att);
    this.def = mkTeam(DEF_BASE, 'def', shiftDef, attTeam === 'home' ? 200 : 100, this.def);
    this.dgk = this.dgk ?? this.mk(301, 34, 1.5, 'gk', 1);
    this.dgk.x = 34; this.dgk.y = 1.5; this.dgk.tx = 34; this.dgk.ty = 1.5; this.dgk.pose = null;
    this.agk = this.agk ?? this.mk(302, 34, 60, 'gk', 1);
    // kullanıcının numarası
    const ui = this.user.idx;
    if (ui >= 0) {
      const mine = this.user.team === attTeam ? this.att : this.def;
      mine[ui].num = this.user.num;
    }
  }

  /** Kullanıcının sahnedeki oyuncusu (sahadaysa). */
  userP(): P | null {
    if (!this.user.on || this.user.idx < 0) return null;
    return (this.user.team === this.attTeam ? this.att : this.def)[this.user.idx];
  }

  setUser(on: boolean): void { this.user.on = on; }

  /** Yeni sahne. goal: sahne golle biter. */
  start(kind: SceneKind, attTeam: Side, opts: { goal?: boolean } = {}): void {
    this.kind = kind;
    const counter = kind === 'counter';
    this.reset(attTeam, counter ? 14 : kind === 'defend' ? 0 : 0, counter ? 12 : 0);
    const A = this.att, D = this.def;
    const me = this.userP();
    const uAtt = me && this.user.team === attTeam;
    // sahnede topu kullanacak oyuncular (kullanıcı hücumdaysa çoğu zaman o)
    const striker = uAtt && this.user.idx >= 6 ? me! : A[this.rnd() < 0.5 ? 8 : 9];
    const mate = A[striker === A[8] ? 9 : 8];
    const goal = !!opts.goal;
    const shotX = 34 + (this.rnd() < 0.5 ? -1 : 1) * (goal ? 2.6 : 3.2 + this.rnd() * 2);
    const finish = (shooter: P): Beat[] => [
      { dur: 0.5, ball: { to: [shotX, goal ? -0.6 : -0.4], kind: 'shot' }, moves: [[this.dgk, 34 + (shotX - 34) * (goal ? 0.6 : 0.95), 1.4, 2.2]], pose: [this.dgk, 'dive', 0.9], caption: goal ? 'GOOOL!' : '' },
      goal
        ? { dur: 2.2, pose: [shooter, 'celebrate', 2.2], moves: [[shooter, shooter.x + (shooter.x < 34 ? -8 : 8), shooter.y + 6, 1.3]] }
        : { dur: 0.8, ball: { to: [shotX + (shotX < 34 ? -4 : 4), 6], kind: 'loose' }, caption: this.rnd() < 0.5 ? 'KURTARIŞ!' : 'AZ FARKLA DIŞARI!' },
    ];
    this.holder = null;
    let beats: Beat[] = [];
    if (kind === 'buildup') {
      const seq = [5, 6, 7, 6, 5, 4];
      this.giveBall(A[seq[0]]);
      let prev = A[seq[0]];
      for (let i = 1; i < seq.length; i++) {
        const to = A[seq[i]];
        const adv = -2 - this.rnd() * 3;
        beats.push({ dur: 0.7 + this.rnd() * 0.4, moves: [[prev, prev.x + (this.rnd() - 0.5) * 4, prev.y + adv, 0.6]], ball: { to: prev, kind: 'dribble' } });
        beats.push({ dur: 0.75, ball: { to, kind: 'pass' } });
        prev = to;
      }
    } else if (kind === 'through') {
      const mid = A[6];
      this.giveBall(mid);
      beats = [
        { dur: 0.7, ball: { to: mid, kind: 'dribble' }, moves: [[mid, mid.x - 2, mid.y - 3, 0.7]] },
        { dur: 0.9, caption: CAPTIONS.through, moves: [[striker, 37, 11, 1.7]], ball: { to: [37, 11.5], kind: 'through' } },
        { dur: 0.5, moves: [[striker, 36, 8, 1.4]], ball: { to: striker, kind: 'dribble' } },
        ...finish(striker),
      ];
    } else if (kind === 'counter') {
      const start = A[5];
      this.giveBall(start);
      const runs: [P, number, number, number?][] = A.slice(4).map((p) => [p, p.bx + (this.rnd() - 0.5) * 6, p.by - 22, 1.7]);
      beats = [
        { dur: 0.9, caption: CAPTIONS.counter, moves: runs, ball: { to: [striker.bx, striker.by - 14], kind: 'pass' } },
        { dur: 1.0, moves: [[striker, 33, 15, 1.7], [mate, 42, 12, 1.7]], ball: { to: striker, kind: 'dribble' } },
        { dur: 0.55, ball: { to: mate, kind: 'pass' } },
        ...finish(mate),
      ];
    } else if (kind === 'cross') {
      const wing = uAtt && this.user.idx === 7 ? me! : A[7];
      const target = wing === A[7] ? striker : A[8];
      this.giveBall(wing);
      beats = [
        { dur: 1.0, caption: CAPTIONS.cross, moves: [[wing, 63, 8, 1.6], [target, 33, 9, 1.2], [mate, 40, 12, 1.2]], ball: { to: wing, kind: 'dribble' } },
        { dur: 1.0, ball: { to: [34, 7.5], kind: 'cross' }, moves: [[target, 34, 7.5, 1.3], [D[1], 32, 6, 1.1]] },
        { dur: 0.05, pose: [target, 'header', 0.9], caption: 'KAFA!' },
        ...finish(target),
      ];
    } else if (kind === 'dribble') {
      const runner = striker;
      this.giveBall(runner);
      const dfd = D[1];
      beats = [
        { dur: 0.8, moves: [[runner, 32, 18, 0.9], [dfd, 32, 15, 1.2]], ball: { to: runner, kind: 'dribble' } },
        { dur: 0.7, caption: CAPTIONS.dribble, pose: [runner, 'skill', 0.7], ball: { to: runner, kind: 'dribble' } },
        { dur: 0.7, moves: [[runner, 36, 10, 1.5]], pose: [dfd, 'slide', 1.2], ball: { to: runner, kind: 'dribble' }, onEnd: () => { dfd.stun = 1.2; } },
        ...finish(runner),
      ];
    } else if (kind === 'sprint') {
      const runner = me && uAtt ? me : striker;
      const passer = A[5];
      this.giveBall(passer);
      beats = [
        { dur: 1.1, caption: CAPTIONS.sprint, moves: [[runner, runner.x + 4, 12, 1.9]], ball: { to: passer, kind: 'dribble' } },
        { dur: 0.8, ball: { to: [runner.x + 4, 12.5], kind: 'through' }, moves: [[runner, runner.x + 4, 11, 1.9]] },
        { dur: 0.4, ball: { to: runner, kind: 'dribble' }, moves: [[runner, 35, 8, 1.3]] },
        ...finish(runner),
      ];
    } else if (kind === 'defend') {
      // kullanıcının takımı savunmada: rakip ilerliyor, kullanıcı geriye koşup kayarak topu alıyor
      const carrier = A[6];
      this.giveBall(carrier);
      const helper = me && this.user.team !== attTeam ? me : D[5];
      beats = [
        { dur: 1.1, caption: CAPTIONS.defend, moves: [[carrier, 35, 19, 1.0], [helper, 34, 16, 1.9]], ball: { to: carrier, kind: 'dribble' } },
        { dur: 0.6, pose: [helper, 'slide', 0.9], moves: [[helper, 35, 18.5, 1.6]], ball: { to: [30, 14], kind: 'loose' }, caption: me && helper === me ? 'TOPU KAPTIN!' : 'TOP KAZANILDI!', onEnd: () => { carrier.stun = 1; } },
        { dur: 0.9, moves: [[helper, 30, 14, 1.2]] },
      ];
    }
    this.beats = beats;
    this.beatT = 0;
    this.beginBeat();
  }

  private giveBall(p: P): void { this.holder = p; this.ball.x = p.x; this.ball.y = p.y - 0.8; this.ball.z = 0; }

  private beginBeat(): void {
    const b = this.beats[0];
    if (!b) return;
    for (const [p, x, y, m] of b.moves ?? []) { p.tx = x; p.ty = y; p.mul = m ?? 1; p.sprint = (m ?? 1) >= 1.5 ? b.dur + 0.3 : 0; }
    if (b.pose) { b.pose[0].pose = b.pose[1]; b.pose[0].poseT = b.pose[2]; }
    if (b.caption) { this.caption = b.caption; this.captionT = 1.6; }
    if (b.ball) {
      const B = this.ball;
      B.fx = B.x; B.fy = B.y; B.fz = B.z; B.t = 0; B.dur = b.dur; B.kind = b.ball.kind;
      if (Array.isArray(b.ball.to)) { B.to = null; B.tx = b.ball.to[0]; B.ty = b.ball.to[1]; }
      else { B.to = b.ball.to; B.tx = b.ball.to.tx; B.ty = b.ball.to.ty - 0.8; }
      if (B.kind !== 'dribble') this.holder = null;
      this.trail = [];
    }
  }

  update(dt: number): void {
    // sahne akışı
    if (this.beats.length) {
      this.beatT += dt;
      if (this.beatT >= this.beats[0].dur) {
        const b = this.beats.shift()!;
        b.onEnd?.();
        if (b.ball && b.ball.kind !== 'shot' && b.ball.kind !== 'loose' && b.ball.kind !== 'cross' && !Array.isArray(b.ball.to)) this.holder = b.ball.to;
        else if (b.ball && Array.isArray(b.ball.to) && b.ball.kind === 'through') this.holder = null;
        this.beatT = 0;
        this.beginBeat();
      }
    } else {
      // boşta: yeni bir oyun kurma sahnesi
      this.start('buildup', this.rnd() < 0.5 ? this.attTeam : this.attTeam === 'home' ? 'away' : 'home');
    }
    // top
    const B = this.ball;
    if (this.holder && (!this.beats[0]?.ball || this.beats[0].ball.kind === 'dribble')) {
      const h = this.holder;
      B.x += (h.x + Math.cos(this.time * 9) * 0.25 - B.x) * Math.min(1, dt * 12);
      B.y += (h.y - 0.8 - B.y) * Math.min(1, dt * 12);
      B.z = 0;
    } else if (B.dur > 0) {
      B.t = Math.min(B.dur, B.t + dt);
      const k = B.t / B.dur;
      const tx = B.to ? B.to.x : B.tx, ty = B.to ? B.to.y - 0.8 : B.ty;
      const e = B.kind === 'loose' ? 1 - (1 - k) * (1 - k) : k;
      B.x = B.fx + (tx - B.fx) * e;
      B.y = B.fy + (ty - B.fy) * e;
      const h = B.kind === 'cross' ? 5.5 : B.kind === 'shot' ? 1.4 : B.kind === 'through' ? 0.4 : B.kind === 'loose' ? 1.2 : 0;
      B.z = Math.sin(Math.PI * k) * h + (B.kind === 'cross' ? k * 1.6 : 0); // orta kafa yüksekliğinde biter
      this.trail.push({ x: B.x, y: B.y, z: B.z });
      if (this.trail.length > 18) this.trail.shift();
    }
    // oyuncular: hedefe yürü/koş, savunma topa göre kayar, hafif salınım
    const all = [...this.att, ...this.def, this.dgk];
    for (const p of this.def) {
      if (this.beats[0]?.moves?.some(([q]) => q === p)) continue;
      p.tx = p.bx + (B.x - 34) * 0.35;
      p.ty = Math.max(4, p.by + (B.y - 26) * 0.3);
    }
    for (const p of this.att) {
      if (this.beats[0]?.moves?.some(([q]) => q === p) || p === this.holder) continue;
      if (Math.hypot(p.tx - p.x, p.ty - p.y) < 0.3) { p.tx = p.bx + (B.x - 34) * 0.2 + (this.rnd() - 0.5) * 3; p.ty = p.by + (B.y - 30) * 0.25 + (this.rnd() - 0.5) * 3; }
    }
    this.dgk.tx = this.dgk.pose ? this.dgk.tx : 34 + (B.x - 34) * 0.12;
    for (const p of all) {
      if (p.poseT && p.poseT > 0) p.poseT -= dt; else p.pose = null;
      if (p.stun > 0) { p.stun -= dt; p.vx *= 0.8; p.vy *= 0.8; continue; }
      if (p.sprint > 0) p.sprint -= dt;
      const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy);
      const v = Math.min(d / Math.max(dt, 1e-3), 4.2 * p.mul);
      if (d > 0.05) { p.vx = (dx / d) * v; p.vy = (dy / d) * v; p.x += p.vx * dt; p.y += p.vy * dt; }
      else { p.vx *= 0.7; p.vy *= 0.7; }
    }
    if (this.captionT > 0) this.captionT -= dt;
    this.time += dt;
  }

  time = 0;

  draw(r: Renderer, colors: { home: [string, string]; away: [string, string] }): void {
    // TV kamerası topu takip eder
    const me = this.userP();
    r.follow(me ? this.ball.x * 0.75 + me.x * 0.25 : this.ball.x, me ? (this.ball.y - 3) * 0.75 + me.y * 0.25 : this.ball.y - 3, r.canvas.height > r.canvas.width * 1.05 ? 40 : 56);
    r.drawWorld();
    const ctx = r.ctx;
    const ac = this.attTeam === 'home' ? colors.home : colors.away;
    const dc = this.attTeam === 'home' ? colors.away : colors.home;
    // hızlı koşu izleri
    for (const p of [...this.att, ...this.def]) {
      if (p.sprint <= 0) continue;
      const sp = Math.hypot(p.vx, p.vy) || 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(1.5, r.s * 0.18);
      for (let i = -1; i <= 1; i++) {
        const ox = (-p.vy / sp) * i * 0.5, oy = (p.vx / sp) * i * 0.5;
        ctx.beginPath();
        const a = r.P(p.x - (p.vx / sp) * 1.4 + ox, p.y - (p.vy / sp) * 1.4 + oy, 0.3), b = r.P(p.x - (p.vx / sp) * 3.2 + ox, p.y - (p.vy / sp) * 3.2 + oy, 0.3);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    const ordered = [...this.def, ...this.att].sort((a, b) => a.y - b.y);
    r.drawPlayer(this.dgk, '#b8f03c', '#1d2a10');
    for (const p of ordered) {
      const isAtt = p.side === 'att';
      r.drawPlayer(p, isAtt ? ac[0] : dc[0], isAtt ? ac[1] : dc[1], p === me, p === me ? 'SEN' : undefined);
    }
    r.drawBall(this.ball.x, this.ball.y, this.ball.z, this.ball.kind === 'shot' || this.ball.kind === 'cross' || this.ball.kind === 'through' ? this.trail : undefined);
    r.drawParticles();
    r.drawInvader();
    r.drawWeatherFx();
    // başlık
    if (this.captionT > 0 && this.caption) {
      const a = Math.min(1, this.captionT * 2);
      const fs = Math.max(16 * r.dpr, r.baseS * 2.4);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `900 ${fs}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(this.caption).width + fs;
      const cx = r.canvas.width / 2, cy = r.canvas.height * 0.2;
      ctx.fillStyle = 'rgba(8,14,10,0.78)';
      ctx.fillRect(cx - w / 2, cy - fs * 0.75, w, fs * 1.5);
      ctx.fillStyle = this.caption.startsWith('GO') ? '#ffd400' : '#ffffff';
      ctx.fillText(this.caption, cx, cy + fs * 0.05);
      ctx.restore();
    }
  }
}

/** Olaya göre sahne seçimi. */
export function pickScene(rand: number, opts: { userTeamAttacking: boolean; userOn: boolean; role?: string }): SceneKind {
  const list: SceneKind[] = ['through', 'counter', 'cross', 'dribble'];
  if (opts.userTeamAttacking && opts.userOn) list.push('sprint', 'sprint');
  return list[Math.floor(rand * list.length) % list.length];
}
