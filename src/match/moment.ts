import { A, type Player, type Pos, type SigKey } from '../core/types';
import { Rng } from '../core/rng';
import { clamp } from '../core/util';

/**
 * POZİSYON (MOMENT) MOTORU — oyuncunun maç içinde kontrol ettiği anlar.
 * Koordinatlar metre: x 0–68 (saha genişliği), y = kale çizgisinden uzaklık (0 = rakip kale çizgisi).
 * Kale: x ∈ [30.34, 37.66], yükseklik 2.44 m.
 */
export const GOAL_L = 30.34;
export const GOAL_R = 37.66;
export const GOAL_H = 2.44;
export const GOAL_C = 34;

export type MomentKind = 'open' | 'freekick' | 'penalty' | 'header';

export interface Ent {
  id: number; // -1 kullanıcı
  x: number; y: number; vx: number; vy: number;
  side: 'att' | 'def' | 'gk';
  num: number;
  name: string;
  skill: number; // genel
  speed: number; // m/s
  stun: number; // geçilmiş/yerde kalma süresi
  runTo?: { x: number; y: number };
  jump?: number;
  /** Çizim: son bakış yönü (radyan). */
  face?: number;
  /** Çizim: özel hareket (kafa, rövaşata, balıklama, çalım, kayarak müdahale, sevinç) ve kalan süresi. */
  pose?: 'header' | 'bicycle' | 'dive' | 'skill' | 'slide' | 'celebrate' | null;
  poseT?: number;
}

export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; curve: number; owner: Ent | null; kind: 'shot' | 'pass' | 'cross' | 'header' | 'loose' | null; shooter: Ent | null; t: number }

/** Hava/zemin koşullarının pozisyona etkisi. */
export interface MomentCond { friction: number; footing: number; passErr: number; gkSlip: number; wind: { x: number; y: number } }
export const CALM: MomentCond = { friction: 1, footing: 1, passErr: 0, gkSlip: 0, wind: { x: 0, y: 0 } };

export type Outcome = 'goal' | 'saved' | 'wide' | 'over' | 'post' | 'blocked' | 'tackled' | 'intercepted' | 'offside' | 'cleared' | 'timeout' | 'foulPenalty' | 'foulFreeKick';

export interface MomentResult {
  outcome: Outcome;
  scorer: 'user' | 'mate' | null;
  scorerMate?: number; // mate player id
  assist: 'user' | 'mate' | null;
  assistMate?: number;
  shots: number;
  onTarget: number;
  dribblesWon: number;
  passes: number;
  offsideMarginCm?: number; // gol öncesi pasta gözden kaçan ofsayt (VAR)
  foulSeverity?: number;
  desc: string;
  xg: number; // kullanıcının bu pozisyondaki şutlarının toplam xG'si
  mateXg?: number;
  signature?: boolean; // gol imza hareketiyle geldi
}

export interface UserSkills { pace: number; dribbling: number; passing: number; shooting: number; heading: number; technique: number; composure: number; strength: number; stamina: number; form: number; fit: number; morale: number; sig?: SigKey; flow?: number }

export interface MomentState {
  /** Ortanın düşeceği nokta (sahada işaretlenir). */
  crossTarget?: { x: number; y: number } | null;
  /** Atılan pasın hedefi (topa doğru gelir). */
  passTarget?: Ent | null;
  /** Son fizik adımının 1/60 sn'ye oranı (olasılıkları kare hızından bağımsız yapmak için). */
  dtk?: number;
  kind: MomentKind;
  t: number;
  user: Ent;
  mates: Ent[];
  defs: Ent[];
  gk: Ent;
  ball: Ball;
  sk: UserSkills;
  gkSkill: number;
  moveTarget: { x: number; y: number } | null;
  keyVel: { x: number; y: number };
  done: MomentResult | null;
  stats: { shots: number; onTarget: number; dribblesWon: number; passes: number; xg: number; mateXg: number };
  cond: MomentCond;
  burst: number; // çalım sonrası hız patlaması (sn)
  sigShot: boolean; // son şut imza hareketine uyuyor
  sigPass: boolean; // son pas imza (uzun pas) hareketi
  spilled: boolean;
  pendingOffside: number | null; // cm
  lastPasser: 'user' | 'mate' | null;
  lastPasserMate?: number;
  mateHoldT: number;
  returnRequested: boolean;
  headerAim: { x: number; z: number };
  /** Orta gelirken seçilen vuruş: normal kafa, rövaşata veya balıklama. */
  aerial?: 'header' | 'bicycle' | 'dive';
  /** Çalım bekleme süresi. */
  skillCd?: number;
  message: string;
  messageT: number;
  rng: Rng;
  keeperDive: number; // -1 sol, 0, 1 sağ (penaltı)
  timeLimit: number;
  trail: { x: number; y: number; z: number }[];
  shake: number;
  /** Gol anı: ağa çarpma noktası (ağ esnemesi için) ve golün türü. */
  net?: { x: number; z: number; t: number } | null;
  goalLabel?: string;
  /** Vuruş anı efekti (görsel). */
  kickFx?: { x: number; y: number; t: number; kind: 'shot' | 'header' | 'bicycle' | 'dive' } | null;
}

export function skillsOf(p: Player): UserSkills {
  const a = p.a;
  return {
    pace: a[A.pace], dribbling: a[A.dribbling], passing: a[A.passing], shooting: a[A.shooting], heading: a[A.heading],
    technique: a[A.technique], composure: a[A.composure], strength: a[A.strength], stamina: a[A.stamina], form: p.form, fit: p.fit, morale: p.morale, sig: p.sig,
  };
}

const ent = (id: number, x: number, y: number, side: Ent['side'], num: number, name: string, skill: number): Ent => ({
  id, x, y, vx: 0, vy: 0, side, num, name, skill, speed: 5.2 + skill / 100 * 2.6, stun: 0,
});

export interface MateInfo { id: number; num: number; name: string; ovr: number; pos: Pos }
export interface DefInfo { num: number; name: string; ovr: number }

/** Kullanıcının pozisyonuna göre senaryo üretir. */
export function createMoment(kind: MomentKind, pos: Pos, sk: UserSkills, userNum: number, userName: string, mates: MateInfo[], defs: DefInfo[], gk: DefInfo, seed: number, cond: MomentCond = CALM): MomentState {
  const rng = new Rng(seed);
  const user = ent(-1, 34, 25, 'att', userNum, userName, 0);
  user.speed = 5 + sk.pace / 100 * 3.6;
  const st: MomentState = {
    kind, t: 0, user, mates: [], defs: [], gk: ent(-2, GOAL_C, 1, 'gk', gk.num, gk.name, gk.ovr), sk, gkSkill: gk.ovr,
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, curve: 0, owner: user, kind: null, shooter: null, t: 0 },
    moveTarget: null, keyVel: { x: 0, y: 0 }, done: null, stats: { shots: 0, onTarget: 0, dribblesWon: 0, passes: 0, xg: 0, mateXg: 0 },
    cond, burst: 0, sigShot: false, sigPass: false, spilled: false,
    pendingOffside: null, lastPasser: null, mateHoldT: 0, returnRequested: false, headerAim: { x: GOAL_C + (rng.chance(0.5) ? -2.6 : 2.6), z: 0.6 },
    message: '', messageT: 0, rng, keeperDive: 0, timeLimit: 14, trail: [], shake: 0,
  };
  const ds = defs.slice(0, 6);
  if (kind === 'open') {
    const wide = pos === 'W' || pos === 'FB';
    user.x = wide ? (rng.chance(0.5) ? rng.range(7, 14) : rng.range(54, 61)) : rng.range(22, 46);
    user.y = pos === 'ST' ? rng.range(18, 26) : pos === 'CB' || pos === 'DM' ? rng.range(28, 36) : rng.range(22, 32);
    const nMates = clamp(2 + (pos === 'CM' || pos === 'AM' ? 1 : 0), 2, mates.length);
    for (let i = 0; i < nMates; i++) {
      const m = mates[i];
      const e = ent(m.id, clamp(user.x + rng.range(-20, 20), 8, 60), clamp(user.y - rng.range(2, 12), 7, 40), 'att', m.num, m.name, m.ovr);
      e.runTo = { x: clamp(e.x + rng.range(-6, 6), 12, 56), y: rng.range(6, 13) };
      st.mates.push(e);
    }
    const nDefs = clamp(3 + Math.round(rng.range(0, 1.6)), 3, ds.length);
    const lineY = rng.range(10, Math.min(user.y - 4, 17));
    for (let i = 0; i < nDefs; i++) {
      const d = ds[i];
      const presser = i === 0;
      const x = presser ? clamp(user.x + rng.range(-3, 3), 3, 65) : 14 + (40 / Math.max(1, nDefs - 2)) * (i - 1) + rng.range(-3, 3);
      const y = presser ? user.y - rng.range(5, 8) : lineY + rng.range(-1.5, 1.5);
      st.defs.push(ent(100 + i, clamp(x, 3, 65), clamp(y, 3, 40), 'def', d.num, d.name, d.ovr));
    }
    // arkadaşlar pozisyon başında ofsaytta başlamasın
    const line0 = offsideLineY(st);
    for (const m of st.mates) if (m.y < line0 + 0.4) m.y = line0 + 0.4 + rng.range(0, 1.5);
    st.ball.x = user.x; st.ball.y = user.y - 0.6;
  } else if (kind === 'freekick') {
    const dist = rng.range(18, 29);
    const ang = rng.range(-0.55, 0.55);
    st.ball.x = GOAL_C + Math.sin(ang) * dist;
    st.ball.y = Math.cos(ang) * dist;
    user.x = st.ball.x + rng.range(-1.6, -1); user.y = st.ball.y + 1.6;
    // baraj: topa 9.15 m
    const dx = GOAL_C - st.ball.x;
    const dy = 0 - st.ball.y;
    const L = Math.hypot(dx, dy);
    const ux = dx / L;
    const uy = dy / L;
    const wallN = dist < 24 ? 5 : 4;
    const offset = rng.range(-0.5, 0.5) + (st.ball.x < GOAL_C ? 0.6 : -0.6);
    for (let i = 0; i < wallN; i++) {
      const s = (i - (wallN - 1) / 2) * 0.62 + offset;
      const d = ds[i % ds.length];
      const e = ent(100 + i, st.ball.x + ux * 9.15 - uy * s, st.ball.y + uy * 9.15 + ux * s, 'def', d.num, d.name, d.ovr);
      e.jump = 0.12 + d.ovr / 800;
      st.defs.push(e);
    }
    st.gk.x = GOAL_C + (st.ball.x < GOAL_C ? 1.2 : -1.2);
    st.ball.owner = null;
    st.timeLimit = 20;
  } else if (kind === 'penalty') {
    st.ball.x = GOAL_C; st.ball.y = 11; st.ball.owner = null;
    user.x = GOAL_C - 0.4; user.y = 13.2;
    st.gk.x = GOAL_C; st.gk.y = 0.2;
    st.keeperDive = rng.pick([-1, -1, 0, 1, 1]);
    st.timeLimit = 20;
  } else {
    // header: kanattan orta
    const fromLeft = rng.chance(0.5);
    const crossX = fromLeft ? rng.range(2, 8) : rng.range(60, 66);
    const crossY = rng.range(5, 18);
    const tx = rng.range(28, 40);
    const ty = rng.range(5.5, 11);
    user.x = tx + rng.range(-5, 5); user.y = ty + rng.range(3, 7);
    const flight = rng.range(1.25, 1.6);
    st.ball = { x: crossX, y: crossY, z: 0.4, vx: (tx - crossX) / flight, vy: (ty - crossY) / flight, vz: (1.9 - 0.4 + 0.5 * 9.81 * flight * flight) / flight, curve: 0, owner: null, kind: 'cross', shooter: null, t: 0 };
    for (let i = 0; i < Math.min(3, ds.length); i++) {
      const d = ds[i];
      const e = ent(100 + i, i === 0 ? tx + rng.range(-2.5, 2.5) : rng.range(26, 42), i === 0 ? ty - rng.range(0.5, 2.5) : rng.range(3, 12), 'def', d.num, d.name, d.ovr);
      if (i === 0) e.runTo = { x: tx, y: ty };
      st.defs.push(e);
    }
    const m = mates[0];
    if (m) st.mates.push(ent(m.id, crossX, crossY + 1.2, 'att', m.num, m.name, m.ovr));
    // topun düşeceği yer işaretlenir ve oyuncu oraya kendiliğinden koşar (dokunarak değiştirilebilir)
    st.crossTarget = { x: tx, y: ty };
    st.moveTarget = { x: tx, y: ty + 0.3 };
    st.timeLimit = 6;
  }
  return st;
}

/** Ofsayt çizgisi: sondan ikinci savunmacının (kaleci dahil) y değeri. */
export function offsideLineY(st: MomentState): number {
  const ys = [...st.defs.map((d) => d.y), st.gk.y].sort((a, b) => a - b);
  return ys[1] ?? ys[0];
}

const say = (st: MomentState, m: string) => { st.message = m; st.messageT = 1.6; };
/** 1/60 sn'lik kare için verilmiş olasılığı gerçek adım süresine ölçekler (alt adım sayısı sonucu değiştirmesin). */
const chanceDt = (st: MomentState, p: number) => st.rng.chance(1 - Math.pow(1 - clamp(p, 0, 1), st.dtk ?? 1));

function end(st: MomentState, outcome: Outcome, desc: string, extra: Partial<MomentResult> = {}): void {
  if (st.done) return;
  st.done = { outcome, scorer: null, assist: null, desc, ...st.stats, ...extra };
  say(st, desc);
}

// ------------------------------------------------------------------ xG
/** Beklenen gol: mesafe + görüş açısı (+ baskı, kafa, duran top). */
export function shotXg(x: number, y: number, kind: MomentKind | 'headerShot', pressure: number): number {
  if (kind === 'penalty') return 0.76;
  const yy = Math.max(0.5, y);
  const d = Math.hypot(x - GOAL_C, yy);
  const ang = Math.abs(Math.atan2(GOAL_R - x, yy) - Math.atan2(GOAL_L - x, yy));
  if (kind === 'freekick') return Math.round(Math.max(0.02, 0.03 + Math.max(0, 30 - d) * 0.004) * 100) / 100;
  let xg = 1 / (1 + Math.exp(-(-1.1 + 1.9 * ang - 0.1 * d)));
  if (kind === 'headerShot') xg *= 0.6;
  xg *= 1 - pressure * 0.3;
  return Math.round(clamp(xg, 0.01, 0.95) * 100) / 100;
}

// ------------------------------------------------------------------ AKSİYONLAR
/** lift: topa vuruş noktası dikey (−1 üst = alçak & sert, +1 alt = havalı); spin: yatay (−1 sol, +1 sağ) → falso. */
export interface ShotInput { dirX: number; dirY: number; power: number; curve: number; chip: boolean; lift?: number; spin?: number }

/** Vuruş noktası ve güçten deterministik atış parametreleri (önizleme ve gerçek şut ortak). */
function contactParams(st: MomentState, inp: ShotInput, pw: number) {
  const lift = clamp(inp.lift ?? (inp.chip ? 0.9 : 0), -1, 1);
  const spin = clamp(inp.spin ?? 0, -1, 1);
  const chip = inp.chip || lift > 0.78;
  // üstten vuruş: hızlı ve yere yakın; alttan: yavaş ve yüksek
  const speedMul = chip ? 0.55 : 1 + (-lift) * 0.08 - Math.max(0, lift) * 0.12;
  let vz = chip ? 6 + pw * 2.8 : Math.max(0.2, 1.1 + pw * (3.4 + lift * 3.2) + lift * 1.2);
  if (st.kind === 'penalty') vz = clamp(vz * 0.55, 0.2, 4.2);
  // sağdan vurulan top sola döner (gerçek fizik)
  const curve = clamp(inp.curve - spin * 0.95, -1, 1);
  return { lift, spin, chip, speedMul, vz, curve };
}

/** Şut yörüngesi önizlemesi (rastgelelik yok): ekranda topun izleyeceği yol. */
export function predictShot(st: MomentState, inp: ShotInput): { x: number; y: number; z: number }[] {
  const b = st.ball, sk = st.sk;
  const pw = clamp(inp.power, 0.12, 1);
  const cp = contactParams(st, inp, pw);
  const ang = Math.atan2(inp.dirY, inp.dirX);
  let speed = (13 + pw * 21) * (0.78 + sk.shooting / 450) * (sk.sig === 'roket' && pw > 0.75 ? 1.08 : 1) * cp.speedMul;
  let vz = cp.vz;
  if (st.kind === 'freekick' && !cp.chip) vz = 5.6 + pw * 2.6;
  if (!isFinite(speed)) speed = 20;
  let x = b.x, y = b.y, z = Math.max(0.1, b.z), vx = Math.cos(ang) * speed, vy = Math.sin(ang) * speed;
  const curve = cp.curve * (3 + sk.technique / 100 * 9) * (sk.sig === 'plase' ? 1.2 : 1);
  const pts: { x: number; y: number; z: number }[] = [{ x, y, z }];
  const dt = 1 / 60;
  const fr = st.cond.friction;
  for (let t = 0; t < 2.6; t += dt) {
    const sp = Math.hypot(vx, vy);
    if (curve && sp > 1) { const nx = -vy / sp, ny = vx / sp; const k = curve * Math.exp(-t * 1.1) * dt; vx += nx * k; vy += ny * k; }
    if (z > 0.4) { vx += st.cond.wind.x * dt; vy += st.cond.wind.y * dt; }
    x += vx * dt; y += vy * dt; z += vz * dt;
    const dip = st.kind === 'freekick' && !cp.chip && t > 0.32 ? (1 + sk.technique / 100 * 1.1) * (sk.sig === 'frikik' ? 1.25 : 1) : 1;
    vz -= 9.81 * dip * dt;
    if (z <= 0) { z = 0; if (vz < -2) { vz = -vz * 0.45; vx *= 1 - 0.03 * fr; vy *= 1 - 0.03 * fr; } else vz = 0; }
    const drag = z > 0 ? 0.997 : 1 - 0.007 * fr;
    vx *= drag; vy *= drag;
    pts.push({ x, y, z });
    if (y < -1.5 || x < -3 || x > 71) break;
  }
  return pts;
}

/** Kullanıcı şutu: yön (dünya koordinatı), güç 0–1, falso −1..1, aşırtma. */
export function userShoot(st: MomentState, inp: ShotInput): boolean {
  const b = st.ball;
  const near = Math.hypot(b.x - st.user.x, b.y - st.user.y) < (st.kind === 'open' ? 2.2 : 3.2);
  if (st.done || b.kind === 'shot' || !near || (b.owner && b.owner !== st.user)) return false;
  if (st.kind === 'header') return false;
  const sk = st.sk;
  const skill = (sk.shooting * 0.6 + sk.composure * 0.25 + sk.technique * 0.15) / 100;
  const formMul = 0.85 + sk.form / 330 + sk.morale / 1000;
  const press = st.defs.reduce((m, d) => Math.min(m, Math.hypot(d.x - st.user.x, d.y - st.user.y)), 99);
  const pressure = press < 1.5 ? 1 : press < 3 ? 0.5 : 0;
  const fatigue = clamp((60 - sk.fit) / 60, 0, 1);
  const dist = Math.hypot(b.x - GOAL_C, b.y);
  const inBox = b.y < 16.5 && Math.abs(b.x - GOAL_C) < 20.16;
  // imza hareketi / akış (flow) çarpanları
  const sig = sk.sig;
  let sigMul = 1;
  st.sigShot = false;
  if (sig === 'plase' && !inBox && Math.abs(inp.curve) > 0.2 && st.kind === 'open') { sigMul = 0.75; st.sigShot = true; }
  if (sig === 'bitirici' && inBox && st.kind === 'open') { sigMul = 0.72; st.sigShot = true; }
  if (sig === 'roket' && dist > 20 && inp.power > 0.7 && st.kind === 'open') { sigMul = 0.85; st.sigShot = true; }
  if (sig === 'penalti' && st.kind === 'penalty') { sigMul = 0.5; st.sigShot = true; }
  if (sig === 'frikik' && st.kind === 'freekick') { sigMul = 0.7; st.sigShot = true; }
  if (sig === 'calim' && st.stats.dribblesWon > 0 && st.kind === 'open') st.sigShot = true;
  const flow = sk.flow ?? 0;
  const flowMul = flow >= 50 ? 0.82 : flow <= -40 ? 1.25 - (sk.composure - 50) / 400 : 1;
  const sd = ((0.012 + (1 - skill * formMul) * 0.085 + pressure * 0.03 + fatigue * 0.03) * (0.6 + inp.power * 0.6) * (st.kind === 'penalty' ? 0.7 : 1) + st.cond.passErr * 0.4) * sigMul * flowMul;
  const ang = Math.atan2(inp.dirY, inp.dirX) + st.rng.normal(0, sd * 0.38);
  const pw = clamp(inp.power, 0.12, 1);
  const cp = contactParams(st, inp, pw);
  let speed = (13 + pw * 21) * (0.78 + sk.shooting / 450) * (sig === 'roket' && pw > 0.75 ? 1.08 : 1) * cp.speedMul;
  st.stats.xg = Math.round((st.stats.xg + shotXg(b.x, b.y, st.spilled ? 'open' : st.kind, pressure)) * 100) / 100;
  let vz = cp.vz + st.rng.normal(0, 0.7 + (1 - skill) * 1.2) * pw * 0.35 * (st.kind === 'penalty' ? 0.55 : 1);
  if (st.kind === 'penalty') vz = clamp(vz, 0.2, 4.2);
  if (st.kind === 'freekick' && !cp.chip) vz = 5.6 + pw * 2.6 + st.rng.normal(0, 0.5 + (1 - skill)) * 0.35;
  b.owner = null;
  b.kind = 'shot';
  b.shooter = st.user;
  st.kickFx = { x: b.x, y: b.y, t: 0, kind: 'shot' };
  b.vx = Math.cos(ang) * speed;
  b.vy = Math.sin(ang) * speed;
  b.vz = vz;
  b.curve = cp.curve * (3 + sk.technique / 100 * 9) * (sig === 'plase' ? 1.2 : 1);
  b.t = 0;
  st.stats.shots++;
  st.trail = [];
  st.lastPasser = st.lastPasser === 'user' ? null : st.lastPasser;
  if (st.kind === 'penalty') { st.gk.vx = st.keeperDive * (3.8 + st.gkSkill / 60); if (st.keeperDive) { st.gk.pose = 'dive'; st.gk.poseT = 1.1; st.gk.face = st.keeperDive < 0 ? Math.PI : 0; } }
  return true;
}

function shootFrom(st: MomentState, shooter: Ent, skill: number): void {
  const b = st.ball;
  const corner = st.gk.x > GOAL_C ? GOAL_L + 0.7 : GOAL_R - 0.7;
  const ang = Math.atan2(0 - b.y, corner - b.x) + st.rng.normal(0, 0.03 + (1 - skill / 100) * 0.09);
  const speed = 18 + skill / 100 * 10;
  st.stats.mateXg = Math.round((st.stats.mateXg + shotXg(b.x, b.y, 'open', 0.3)) * 100) / 100;
  b.owner = null; b.kind = 'shot'; b.shooter = shooter;
  b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed; b.vz = 1 + st.rng.range(0, 3.2); b.curve = st.rng.range(-3, 3); b.t = 0;
  st.trail = [];
}

/** Takım arkadaşına pas (dokun/tıkla veya 1-2-3 tuşu). */
export function userPass(st: MomentState, mateIdx: number): boolean {
  const m = st.mates[mateIdx];
  const b = st.ball;
  if (!m || st.done || b.owner !== st.user) return false;
  // ofsayt kontrolü (pas anı)
  const line = offsideLineY(st);
  if (m.y < line - 0.05 && m.y < b.y) {
    const cm = Math.round((line - m.y) * 100);
    const flagged = cm > 35 ? st.rng.chance(0.9) : st.rng.chance(0.25);
    if (flagged) { end(st, 'offside', `Yan hakem bayrağı kaldırdı: ${m.name} ofsaytta.`); return true; }
    st.pendingOffside = cm;
  } else st.pendingOffside = null;
  st.sigPass = st.sk.sig === 'uzunpas' && Math.hypot(m.x - b.x, m.y - b.y) > 18;
  launchPass(st, st.user, m, st.sk.passing + (st.sigPass ? 12 : 0));
  st.stats.passes++;
  st.lastPasser = 'user';
  return true;
}

function launchPass(st: MomentState, from: Ent, to: Ent, passing: number): void {
  const b = st.ball;
  // topun varış süresine göre koşan oyuncunun önüne at
  let tx = to.x, ty = to.y, speed = 12;
  for (let k = 0; k < 3; k++) {
    const d = Math.hypot(tx - b.x, ty - b.y);
    speed = clamp(10 + d * 0.55, 11, 24);
    const lead = Math.min(1.2, d / speed);
    tx = to.x + to.vx * lead; ty = to.y + to.vy * lead;
  }
  const dist = Math.hypot(tx - b.x, ty - b.y);
  st.passTarget = to;
  const err = st.rng.normal(0, 0.02 + (1 - Math.min(99, passing) / 100) * 0.07 + st.cond.passErr);
  const ang = Math.atan2(ty - b.y, tx - b.x) + err;
  const blocked = st.defs.some((d) => segDist(d.x, d.y, b.x, b.y, tx, ty) < 1.1);
  b.owner = null; b.kind = 'pass'; b.shooter = from;
  b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
  b.vz = blocked && dist > 10 ? 5.5 : 0.3;
  b.curve = 0; b.t = 0;
}

/**
 * ÇALIM: en yakın savunmacıyı top sürme yeteneğine göre geçmeyi dener.
 * Başarı: savunmacı yerde kalır, oyuncu ileri fırlar. Başarısızlık: top kaptırılır (bazen faul).
 */
export function userDribble(st: MomentState): boolean {
  const u = st.user, b = st.ball;
  if (st.done || b.owner !== u || st.kind !== 'open' || (st.skillCd ?? 0) > 0) return false;
  let d: Ent | null = null, best = 99;
  for (const x of st.defs) { const dd = Math.hypot(x.x - u.x, x.y - u.y); if (x.stun <= 0 && dd < best) { best = dd; d = x; } }
  st.skillCd = 1.1;
  u.pose = 'skill'; u.poseT = 0.6;
  if (!d || best > 4.5) {
    // önü boş: hızlı top sürme atağı
    st.burst = 1.1;
    say(st, 'Hızlandın!');
    return true;
  }
  const sk = st.sk;
  const p = clamp(0.5 + (sk.dribbling - d.skill) / 110 + (sk.sig === 'calim' ? 0.14 : 0) + (sk.flow ?? 0) / 600 - (st.cond.footing < 0.9 ? 0.05 : 0), 0.18, 0.88);
  if (st.rng.chance(p)) {
    d.stun = 1.5; d.vx = 0; d.vy = 0; d.pose = 'slide'; d.poseT = 1.0;
    // savunmacının yanından kaleye doğru sıyrıl
    const side = u.x < d.x ? -1 : 1;
    u.x = clamp(u.x + side * 1.2, 1, 67); u.y = Math.max(2, u.y - 2.2);
    st.burst = 1.2;
    st.stats.dribblesWon++;
    st.shake = 0.35;
    say(st, `ÇALIM! ${d.name} yerde kaldı!`);
  } else {
    d.pose = 'slide'; d.poseT = 0.8;
    const foul = st.rng.chance(0.22);
    if (foul && u.y < 16.5 && Math.abs(u.x - GOAL_C) < 20.16) end(st, 'foulPenalty', `${d.name} çalım sonrası seni düşürdü — PENALTI!`, { foulSeverity: st.rng.range(0.3, 0.9) });
    else if (foul && u.y < 32) end(st, 'foulFreeKick', `${d.name} çalımı faulle durdurdu — serbest vuruş!`);
    else end(st, 'tackled', `${d.name} çalımı okudu, topu aldı.`);
  }
  return true;
}

/** Orta gelirken vuruş tipi seç (rövaşata / balıklama / kafa). */
export function setAerial(st: MomentState, mode: 'header' | 'bicycle' | 'dive'): void {
  st.aerial = mode;
  // topun bu vuruşa uygun yükseklikte olacağı noktayı bul: oyuncu oraya koşar
  const b = st.ball;
  if (b.kind !== 'cross') return;
  const zt = mode === 'dive' ? 0.7 : mode === 'bicycle' ? 2.45 : 1.75;
  const A = 4.905, disc = b.vz * b.vz + 4 * A * (b.z - zt);
  if (disc < 0) return;
  const t = (b.vz + Math.sqrt(disc)) / (2 * A);
  if (t < 0.05) return;
  const x = clamp(b.x + b.vx * t, 1, 67), y = clamp(b.y + b.vy * t, 0.5, 30);
  st.crossTarget = { x, y };
  st.moveTarget = { x, y: y + 0.25 };
}
/** Orta: topun (x,y) noktasına varmasına kalan süre ve o andaki yükseklik. */
export function crossEta(st: MomentState): { t: number; z: number } | null {
  const b = st.ball, ct = st.crossTarget;
  if (b.kind !== 'cross' || !ct) return null;
  const sp = Math.hypot(b.vx, b.vy) || 1;
  const t = Math.hypot(ct.x - b.x, ct.y - b.y) / sp;
  return { t, z: b.z + b.vz * t - 4.905 * t * t };
}

export function requestReturn(st: MomentState): void {
  if (st.ball.owner && st.ball.owner !== st.user && st.ball.owner.side === 'att') { st.returnRequested = true; say(st, 'Pas iste!'); }
}

export function setMoveTarget(st: MomentState, x: number, y: number): void {
  if ((st.kind === 'penalty' || st.kind === 'freekick') && st.ball.kind !== 'loose' && st.ball.owner !== st.user) return;
  st.moveTarget = { x: clamp(x, 0.5, 67.5), y: clamp(y, 0.5, 46) };
}

export function setHeaderAim(st: MomentState, x: number, z: number): void {
  st.headerAim = { x: clamp(x, 26, 42), z: clamp(z, 0, 3) };
}

// ------------------------------------------------------------------ SİMÜLASYON
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function moveToward(e: Ent, tx: number, ty: number, speed: number, dt: number): void {
  const dx = tx - e.x;
  const dy = ty - e.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.05) { e.vx = 0; e.vy = 0; return; }
  const s = Math.min(speed, d / dt);
  e.vx = (dx / d) * s;
  e.vy = (dy / d) * s;
  e.x += e.vx * dt;
  e.y += e.vy * dt;
}

export function step(st: MomentState, dt: number): void {
  if (st.kickFx) { st.kickFx.t += dt; if (st.kickFx.t > 0.6) st.kickFx = null; }
  if (st.net) {
    // top ağlara gömülür, file esner
    st.net.t += dt;
    const b = st.ball;
    st.t += dt; st.messageT -= dt; st.shake = Math.max(0, st.shake - dt * 2);
    b.x += b.vx * dt; b.y += b.vy * dt; b.z = Math.max(0, b.z + b.vz * dt); b.vz -= 9.8 * dt;
    if (st.net.t < 0.5) st.trail.push({ x: b.x, y: b.y, z: b.z });
    if (b.y < -1.55) { b.y = -1.55; b.vy = Math.abs(b.vy) * 0.15; b.vx *= 0.3; }
    b.vx *= 0.96; b.vy *= 0.96;
    for (const e of [st.user, st.gk, ...st.defs, ...st.mates]) if (e.poseT && e.poseT > 0) { e.poseT -= dt; if (e.poseT <= 0) e.pose = null; }
    return;
  }
  if (st.done && st.ball.kind !== 'shot') { st.t += dt; st.messageT -= dt; return; }
  st.t += dt;
  st.dtk = dt * 60;
  st.messageT -= dt;
  st.shake = Math.max(0, st.shake - dt * 3);
  const b = st.ball;
  const u = st.user;
  // --- kullanıcı hareketi
  const fatigue = 0.75 + st.sk.fit / 400;
  st.burst = Math.max(0, st.burst - dt);
  st.skillCd = Math.max(0, (st.skillCd ?? 0) - dt);
  for (const e of [u, st.gk, ...st.defs, ...st.mates]) if (e.poseT && e.poseT > 0) { e.poseT -= dt; if (e.poseT <= 0) e.pose = null; }
  const uSpeed = u.speed * fatigue * (b.owner === u ? 0.86 : 1) * st.cond.footing * (st.burst > 0 ? 1.18 : 1);
  if (st.kind === 'open' || st.kind === 'header' || st.spilled) {
    if (st.keyVel.x || st.keyVel.y) {
      const L = Math.hypot(st.keyVel.x, st.keyVel.y);
      u.vx = (st.keyVel.x / L) * uSpeed; u.vy = (st.keyVel.y / L) * uSpeed;
      u.x = clamp(u.x + u.vx * dt, 0.5, 67.5); u.y = clamp(u.y + u.vy * dt, 0.5, 46);
      st.moveTarget = null;
    } else if (st.moveTarget) {
      moveToward(u, st.moveTarget.x, st.moveTarget.y, uSpeed, dt);
      if (Math.hypot(st.moveTarget.x - u.x, st.moveTarget.y - u.y) < 0.2) st.moveTarget = null;
    } else { u.vx *= 0.8; u.vy *= 0.8; }
  }
  if (b.owner) {
    const o = b.owner;
    const hx = o.vx || o.vy ? o.vx / Math.hypot(o.vx, o.vy) : 0;
    const hy = o.vx || o.vy ? o.vy / Math.hypot(o.vx, o.vy) : -1;
    b.x = o.x + hx * 0.7; b.y = o.y + hy * 0.7; b.z = 0;
  }
  // --- takım arkadaşları koşu
  for (const m of st.mates) {
    if (b.owner === m) {
      st.mateHoldT += dt;
      moveToward(m, m.x + (GOAL_C - m.x) * 0.3, Math.max(5, m.y - 3), m.speed * 0.6, dt);
      if (st.returnRequested && st.mateHoldT > 0.35) {
        launchPass(st, m, u, m.skill);
        st.lastPasser = 'mate'; st.lastPasserMate = m.id; st.returnRequested = false; st.pendingOffside = null;
      } else if (st.mateHoldT > 1.6) {
        shootFrom(st, m, m.skill);
      }
    } else if (b.kind === 'pass' && st.passTarget === m) {
      // pası alacak oyuncu topun yoluna gelir
      moveToward(m, b.x + b.vx * 0.25, b.y + b.vy * 0.25, m.speed * 0.9, dt);
    } else if (m.runTo) {
      // top sendeyken arkadaşlar ofsayt çizgisinde bekler (koşuyu pas anına saklar)
      const ty = b.owner === u ? Math.max(m.runTo.y, offsideLineY(st) + 0.4) : m.runTo.y;
      moveToward(m, m.runTo.x, ty, m.speed * 0.75, dt);
    }
  }
  // --- savunma
  const carrier = b.owner;
  for (let i = 0; i < st.defs.length; i++) {
    const d = st.defs[i];
    if (st.kind === 'freekick' || st.kind === 'penalty') {
      if (b.kind === 'shot' && d.jump) d.jump = Math.max(0, d.jump - dt * 0.6);
      continue;
    }
    if (d.stun > 0) { d.stun -= dt; continue; }
    d.speed = (5.2 + d.skill / 100 * 2.6) * st.cond.footing;
    if (st.kind === 'header') {
      if (d.runTo && b.kind === 'cross') moveToward(d, b.x + b.vx * 0.25, b.y + b.vy * 0.25, d.speed * 0.8, dt);
      continue;
    }
    if (carrier && (i === 0 || (i === 1 && st.t > 3))) {
      const lead = carrier === u ? 0.25 : 0.1;
      moveToward(d, carrier.x + carrier.vx * lead, carrier.y + carrier.vy * lead + 0.4, d.speed * (i === 0 ? 0.92 : 0.7), dt);
      const dist = Math.hypot(d.x - carrier.x, d.y - carrier.y);
      if (dist < 1.15 && carrier === u && st.t > 2.2) tackle(st, d); // ilk 2.2 sn: oyuncuya karar verme payı
      else if (dist < 1.1 && carrier !== u && st.rng.chance(dt * 1.2)) { end(st, 'tackled', `${d.name} topu takım arkadaşından kaptı.`); return; }
    } else {
      // markaj: en yakın hücumcuyla kale arası
      const targets = [u, ...st.mates];
      let best = targets[0];
      let bd = 1e9;
      for (const t of targets) { const dd = Math.hypot(t.x - d.x, t.y - d.y); if (dd < bd) { bd = dd; best = t; } }
      moveToward(d, best.x + (GOAL_C - best.x) * 0.15, Math.max(2, best.y - 1.6), d.speed * 0.6, dt);
    }
  }
  // --- kaleci
  const gk = st.gk;
  if (b.kind === 'loose') {
    moveToward(gk, b.x, b.y, 3.2, dt);
    for (const m of st.mates) moveToward(m, b.x, b.y, m.speed * 0.8, dt);
    const d0 = st.defs.find((d) => d.stun <= 0);
    if (d0) moveToward(d0, b.x, b.y, d0.speed * 0.75, dt);
  } else if (b.kind !== 'shot') {
    if (st.kind !== 'penalty') {
      const ang = Math.atan2(b.x - GOAL_C, Math.max(1, b.y));
      const out = clamp(b.y * 0.09, 0.8, 3.2);
      moveToward(gk, GOAL_C + Math.sin(ang) * out * 1.6, Math.cos(ang) * out, 4, dt);
    }
  } else {
    keeperReact(st, dt);
  }
  // --- top uçuşu
  if (!b.owner) flight(st, dt);
  // --- süre / bekleme
  if (!st.done && st.kind === 'open' && st.t > st.timeLimit && b.owner === u) end(st, 'timeout', 'Çok bekledin, top rakibe geçti.');
}

function tackle(st: MomentState, d: Ent): void {
  const sk = st.sk;
  const u = st.user;
  const moving = Math.hypot(u.vx, u.vy) > 2;
  const pWin = clamp(0.34 + (d.skill - sk.dribbling) / 110 - (moving ? 0.06 : -0.08) + (sk.strength - 60) / -400 - (sk.sig === 'calim' ? 0.08 : 0) - (sk.flow ?? 0) / 1000 + (st.cond.footing < 0.9 ? 0.03 : 0), 0.08, 0.85);
  const r = st.rng.next();
  if (r < pWin) {
    const foul = st.rng.chance(0.16 + (60 - d.skill) / 300);
    if (foul && u.y < 16.5 && Math.abs(u.x - GOAL_C) < 20.16) {
      end(st, 'foulPenalty', `${d.name} ceza sahasında seni düşürdü!`, { foulSeverity: st.rng.range(0.25, 0.95) });
    } else if (foul && u.y < 32) {
      end(st, 'foulFreeKick', `${d.name} faul yaptı — tehlikeli bölgede serbest vuruş!`);
    } else end(st, 'tackled', `${d.name} topu kaptı.`);
  } else {
    d.stun = 1.3;
    d.vx = 0; d.vy = 0;
    st.stats.dribblesWon++;
    st.shake = 0.3;
    if (sk.sig === 'calim') st.burst = 0.9;
    say(st, `${d.name} çalımla geçildi!`);
  }
}

function keeperReact(st: MomentState, dt: number): void {
  const b = st.ball;
  const gk = st.gk;
  const react = st.kind === 'penalty' ? 0.04 : 0.36 - st.gkSkill / 1000;
  if (b.t < react) return;
  if (st.kind === 'penalty') {
    gk.x = clamp(gk.x + gk.vx * dt, GOAL_L - 0.5, GOAL_R + 0.5);
    return;
  }
  if (b.vy >= 0) return;
  const tHit = b.y / -b.vy;
  const px = b.x + b.vx * tHit;
  const target = clamp(px, GOAL_L - 0.6, GOAL_R + 0.6);
  const sp = 2.4 + st.gkSkill / 100 * 3;
  moveToward(gk, target, clamp(gk.y, 0.2, 1.5), sp, dt);
}

function flight(st: MomentState, dt: number): void {
  const b = st.ball;
  const sp = Math.hypot(b.vx, b.vy);
  // falso (Magnus): hıza dik ivme
  if (b.curve && sp > 1) {
    const nx = -b.vy / sp;
    const ny = b.vx / sp;
    const k = b.curve * Math.exp(-b.t * 1.1) * dt;
    b.vx += nx * k; b.vy += ny * k;
  }
  if (b.z > 0.4) { b.vx += st.cond.wind.x * dt; b.vy += st.cond.wind.y * dt; }
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  const dip = b.kind === 'shot' && st.kind === 'freekick' && b.t > 0.32 ? (1 + st.sk.technique / 100 * 1.1) * (st.sk.sig === 'frikik' ? 1.25 : 1) : 1;
  b.vz -= 9.81 * dip * dt;
  b.t += dt;
  if (b.z <= 0) {
    b.z = 0;
    if (b.vz < -2) {
      // sekme: hız kaybı yalnızca yere çarpma anında (her fizik adımında değil)
      b.vz = -b.vz * 0.45;
      const fr = 1 - 0.03 * st.cond.friction;
      b.vx *= fr; b.vy *= fr;
    } else b.vz = 0;
  }
  // orta topu hesaplanan noktaya düşsün diye hava sürtünmesinden muaf
  const drag = b.kind === 'cross' ? 1 : b.z > 0 ? 0.997 : 1 - 0.007 * st.cond.friction;
  b.vx *= Math.pow(drag, dt * 60); b.vy *= Math.pow(drag, dt * 60);
  if (st.trail.length > 40) st.trail.shift();
  st.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.kind === 'loose') return looseLogic(st);
  if (b.kind === 'cross') return crossLogic(st);
  if (b.kind === 'pass') return passLogic(st);
  if (b.kind === 'shot' || b.kind === 'header') return shotLogic(st);
}

function passLogic(st: MomentState): void {
  const b = st.ball;
  if (st.done) return;
  for (const d of st.defs) {
    if (d.stun > 0 || b.z > 2.3) continue;
    if (Math.hypot(d.x - b.x, d.y - b.y) < 0.9 + d.skill / 250) {
      const p = 0.03 + d.skill / 2500;
      if (chanceDt(st, p * 3.5)) { end(st, 'intercepted', `${d.name} pası kesti.`); b.vx = b.vy = 0; return; }
    }
  }
  const receivers = [st.user, ...st.mates].filter((e) => e !== b.shooter);
  for (const r of receivers) {
    if (Math.hypot(r.x - b.x, r.y - b.y) < (r === st.passTarget ? 1.8 : 1.3) && b.z < 1.6) {
      b.owner = r; b.kind = null; b.vx = b.vy = b.vz = 0;
      st.mateHoldT = 0;
      st.passTarget = null;
      if (r === st.user) {
        say(st, 'Top sende!');
        if (st.pendingOffside == null && b.shooter && b.shooter !== st.user) {
          const line = offsideLineY(st);
          if (st.user.y < line - 0.05) st.pendingOffside = Math.round((line - st.user.y) * 100);
        }
        st.timeLimit = st.t + 8;
      } else say(st, `${r.name} topu aldı — "Pas iste" ile verkaç yap!`);
      return;
    }
  }
  if (Math.hypot(b.vx, b.vy) < 1.2 || b.y < -1 || b.x < -1 || b.x > 69) end(st, 'intercepted', 'Pas isabetsiz, top dışarıda / rakipte.');
}

function crossLogic(st: MomentState): void {
  const b = st.ball;
  const u = st.user;
  const kafaSig = st.sk.sig === 'kafa';
  const mode = st.aerial ?? 'header';
  const reach = 1.2 + st.sk.heading / 100 * 0.9 + (kafaSig ? 0.25 : 0) + (mode === 'dive' ? 0.9 : mode === 'bicycle' ? 0.4 : 0);
  const du = Math.hypot(u.x - b.x, u.y - b.y);
  const zLo = mode === 'dive' ? 0.15 : mode === 'bicycle' ? 1.8 : 1.0;
  const zHi = mode === 'dive' ? 1.25 : mode === 'bicycle' ? 3.4 : 1.6 + st.sk.heading / 100 + 0.5;
  if (b.z > zLo && b.z < zHi && du < reach) {
    // savunmacı da yakınsa ikili mücadele
    const d = st.defs[0];
    const dd = d ? Math.hypot(d.x - b.x, d.y - b.y) : 99;
    if (d && dd < du && st.rng.chance(0.35 + (d.skill - (st.sk.heading + st.sk.strength) / 2) / 100)) {
      end(st, 'cleared', `${d.name} kafayla uzaklaştırdı.`);
      return;
    }
    const aim = st.headerAim;
    if (mode === 'bicycle') {
      // RÖVAŞATA: teknik + şut; isabet zor ama çok sert
      const tech = (st.sk.technique * 0.6 + st.sk.shooting * 0.4) / 100;
      const ang = Math.atan2(0 - b.y, aim.x - b.x) + st.rng.normal(0, 0.13 + (1 - tech) * 0.26);
      st.stats.xg = Math.round((st.stats.xg + shotXg(b.x, b.y, 'headerShot', dd < 1.5 ? 1 : 0) * 0.9) * 100) / 100;
      const sp = 17 + tech * 8;
      b.kind = 'header'; b.shooter = u; b.t = 0;
      b.vx = Math.cos(ang) * sp; b.vy = Math.sin(ang) * sp; b.vz = (aim.z - b.z) * 0.9 + st.rng.normal(0, 1.8 - tech) + 0.6;
      u.pose = 'bicycle'; u.poseT = 1.0;
      st.kickFx = { x: b.x, y: b.y, t: 0, kind: 'bicycle' };
      st.sigShot = true; st.stats.shots++; st.trail = []; st.shake = 0.5;
      say(st, 'RÖVAŞATA!');
      return;
    }
    const skill = st.sk.heading / 100;
    u.pose = mode === 'dive' ? 'dive' : 'header'; u.poseT = 0.9;
    st.kickFx = { x: b.x, y: b.y, t: 0, kind: mode === 'dive' ? 'dive' : 'header' };
    const ang = Math.atan2(0 - b.y, aim.x - b.x) + st.rng.normal(0, (0.04 + (1 - skill) * 0.12) * (kafaSig ? 0.75 : 1) + st.cond.passErr * 0.3);
    st.sigShot = kafaSig;
    st.stats.xg = Math.round((st.stats.xg + shotXg(b.x, b.y, 'headerShot', dd < 1.5 ? 1 : 0)) * 100) / 100;
    const speed = (9 + skill * 9) * (mode === 'dive' ? 1.25 : 1);
    b.kind = 'header'; b.shooter = u; b.t = 0;
    b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
    b.vz = (aim.z - b.z) * 1.3 + st.rng.normal(0, 1 - skill) + 0.5;
    st.stats.shots++;
    st.trail = [];
    say(st, mode === 'dive' ? 'BALIKLAMA KAFA!' : 'KAFA!');
    return;
  }
  if (b.z <= 0.05 || b.y < 0 || b.t > 3) end(st, 'cleared', 'Orta kimseye ulaşmadı, savunma uzaklaştırdı.');
}

function shotLogic(st: MomentState): void {
  const b = st.ball;
  const userShot = b.shooter === st.user;
  const finish = (o: Outcome, desc: string, extra: Partial<MomentResult> = {}) => {
    if (st.done) return;
    const goal = o === 'goal';
    const scorer = goal ? (userShot ? 'user' : 'mate') : null;
    const assist = goal ? (userShot ? (st.lastPasser === 'mate' ? 'mate' : null) : st.lastPasser === 'user' ? 'user' : null) : null;
    end(st, o, desc, {
      scorer, assist,
      scorerMate: goal && !userShot ? b.shooter?.id : undefined,
      assistMate: assist === 'mate' ? st.lastPasserMate : undefined,
      offsideMarginCm: goal && st.pendingOffside != null ? st.pendingOffside : undefined,
      signature: goal ? (userShot ? st.sigShot : st.lastPasser === 'user' && st.sigPass) : false,
      ...extra,
    });
    if (goal) st.shake = 1;
  };
  // baraj / savunmacı bloğu
  for (const d of st.defs) {
    const top = 1.85 + (d.jump ?? 0);
    if (b.z < top && Math.hypot(d.x - b.x, d.y - b.y) < 0.45 && b.t > 0.05) {
      if (chanceDt(st, st.kind === 'freekick' ? 0.92 : 0.7)) {
        b.vx *= -0.3; b.vy *= -0.3; b.vz = 2;
        finish('blocked', `${d.name} şutu blokladı!`);
        return;
      }
    }
  }
  // kaleci kurtarışı
  const gk = st.gk;
  const reach = 0.75 + st.gkSkill / 100 * 1.2;
  const dxy = Math.hypot(gk.x - b.x, gk.y - b.y);
  const tHit = b.vy < 0 ? b.y / -b.vy : 9;
  const hx = b.x + b.vx * tHit;
  const hz = b.z + b.vz * tHit - 4.9 * tHit * tHit;
  const onFrame = hx > GOAL_L - 0.25 && hx < GOAL_R + 0.25 && hz < GOAL_H + 0.25;
  if (onFrame && b.y < 3 && dxy < reach && b.z < 2.6) {
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    const pSave = clamp(0.42 + st.gkSkill / 200 - speed / 60 - (dxy / reach) * 0.35 + (st.kind === 'penalty' ? -0.1 : 0) + (b.kind === 'header' ? 0.12 : 0), 0.04, 0.95);
    if (chanceDt(st, pSave)) {
      if (b.y > 0 && b.x > GOAL_L && b.x < GOAL_R) st.stats.onTarget += userShot ? 1 : 0;
      const pSpill = clamp(st.cond.gkSlip * 1.6 + 0.05 + speed / 300 - st.gkSkill / 400, 0.02, 0.45);
      if (!st.spilled && st.kind !== 'penalty' && st.rng.chance(pSpill)) {
        st.spilled = true;
        b.kind = 'loose'; b.t = 0;
        b.vx = st.rng.range(-3, 3); b.vy = st.rng.range(2.5, 5); b.vz = 0.6;
        st.shake = 0.4;
        say(st, `${gk.name} topu tutamadı! Top sekti — dönen topa koş!`);
        return;
      }
      b.vx *= -0.25; b.vy = Math.abs(b.vy) * 0.3; b.vz = 1.5;
      if (Math.abs(b.x - gk.x) > 0.6 || b.z > 1.6) { gk.pose = 'dive'; gk.poseT = 0.9; gk.face = b.x < gk.x ? Math.PI : 0; }
      finish('saved', `${gk.name} gole izin vermiyor! Harika kurtarış.`);
      return;
    }
  }
  if (b.y <= 0) {
    const inX = b.x > GOAL_L && b.x < GOAL_R;
    const postHit = (Math.abs(b.x - GOAL_L) < 0.13 || Math.abs(b.x - GOAL_R) < 0.13) && b.z < GOAL_H;
    const barHit = inX && Math.abs(b.z - GOAL_H) < 0.12;
    if (postHit || barHit) {
      b.vy = Math.abs(b.vy) * 0.5; b.vx *= 0.6;
      finish('post', barHit ? 'Üst direk! İnanılmaz.' : 'Direkten döndü!');
      return;
    }
    if (inX && b.z < GOAL_H) {
      if (userShot) st.stats.onTarget++;
      const spd = Math.hypot(b.vx, b.vy, b.vz);
      st.goalLabel = b.kind === 'header'
        ? st.aerial === 'bicycle' ? 'RÖVAŞATA GOLÜ!' : st.aerial === 'dive' ? 'BALIKLAMA KAFA GOLÜ!' : 'KAFA GOLÜ!'
        : st.kind === 'penalty' ? 'PENALTI GOLÜ!' : st.kind === 'freekick' ? 'FRİKİK GOLÜ!'
        : spd > 27 ? 'FÜZE GİBİ!' : Math.abs(b.curve) > 4 ? 'FALSOLU GOL!' : b.z > 1.6 ? 'DOKSANA!' : 'GOOOL!';
      st.net = { x: b.x, z: Math.min(b.z, GOAL_H - 0.1), t: 0 };
      b.vx *= 0.3; b.vy = -Math.max(4, Math.abs(b.vy) * 0.45); b.vz = Math.min(b.vz, 1);
      if (userShot) { st.user.pose = 'celebrate'; st.user.poseT = 3.5; }
      finish('goal', userShot ? 'GOOOL! Ağları havalandırdın!' : `GOL! ${b.shooter?.name} attı!`);
      return;
    }
    finish(b.z >= GOAL_H ? 'over' : 'wide', b.z >= GOAL_H ? 'Top üstten auta gitti.' : 'Top direğin yanından dışarı.');
    return;
  }
  if (Math.hypot(b.vx, b.vy) < 1.5 && b.z < 0.1) {
    if (b.x > GOAL_L - 3 && b.x < GOAL_R + 3 && b.y < 12) finish('saved', `${gk.name} topu kontrol etti.`);
    else finish('wide', 'Şut çok zayıf/isabetsiz kaldı.');
  }
}

/** Kalecinin elinden kaçan top: ilk ulaşan kazanır. */
function looseLogic(st: MomentState): void {
  const b = st.ball;
  if (st.done) return;
  const u = st.user;
  if (Math.hypot(u.x - b.x, u.y - b.y) < 1.3 && b.z < 1.2) {
    b.owner = u; b.kind = null; b.vx = b.vy = b.vz = 0;
    st.pendingOffside = null; st.lastPasser = null;
    st.timeLimit = st.t + 3.5;
    say(st, 'Dönen top sende! Hemen bitir!');
    return;
  }
  for (const m of st.mates) {
    if (Math.hypot(m.x - b.x, m.y - b.y) < 1.2) { shootFrom(st, m, m.skill); st.lastPasser = null; return; }
  }
  for (const d of st.defs) {
    if (d.stun <= 0 && Math.hypot(d.x - b.x, d.y - b.y) < 1.2) { end(st, 'cleared', `${d.name} dönen topu uzaklaştırdı.`); return; }
  }
  if (Math.hypot(st.gk.x - b.x, st.gk.y - b.y) < 1 && b.t > 0.5) { end(st, 'saved', `${st.gk.name} ikinci hamlede topu kontrol etti.`); return; }
  if (b.t > 2.4) end(st, 'saved', `${st.gk.name} son anda topu kucakladı.`);
}

/** Kullanıcı yoksa (YZ) anı hızlıca sonuçlandırma — test ve otomatik oynatma için. */
export function autoPlay(st: MomentState, maxT = 12): MomentResult {
  const dt = 1 / 60;
  let shot = false;
  while (!st.done && st.t < maxT + st.timeLimit) {
    if (st.kind === 'header' && st.ball.kind === 'cross') {
      const b = st.ball;
      const tLand = (b.vz + Math.sqrt(Math.max(0, b.vz * b.vz + 2 * 9.81 * (b.z - 1.7)))) / 9.81;
      setMoveTarget(st, b.x + b.vx * tLand, b.y + b.vy * tLand);
    } else if (st.ball.kind === 'loose') {
      setMoveTarget(st, st.ball.x, st.ball.y);
    } else if ((!shot && (st.ball.owner === st.user || (st.kind !== 'open' && st.kind !== 'header'))) || (shot && st.ball.owner === st.user)) {
      if (st.kind === 'open' && st.user.y > 17) setMoveTarget(st, GOAL_C, 12);
      else {
        const tx = GOAL_C + (st.rng.chance(0.5) ? -2.6 : 2.6);
        shot = userShoot(st, { dirX: tx - st.ball.x, dirY: -st.ball.y, power: 0.7, curve: 0, chip: false });
      }
    }
    step(st, dt);
  }
  // uçuştaki top bitene kadar
  let guard = 0;
  while (!st.done && guard++ < 600) step(st, dt);
  return st.done ?? { outcome: 'timeout', scorer: null, assist: null, desc: 'Zaman doldu', ...st.stats };
}

/** Hedef noktaya (kale çizgisinde x, yükseklik z) gidecek yönü bulur: falso ve vuruş noktası hesaba katılır. */
export function solveAim(st: MomentState, tx: number, inp: Omit<ShotInput, 'dirX' | 'dirY'>): { dirX: number; dirY: number } {
  let ax = tx;
  for (let i = 0; i < 6; i++) {
    const pts = predictShot(st, { ...inp, dirX: ax - st.ball.x, dirY: -0.2 - st.ball.y });
    let hit = pts[pts.length - 1];
    for (let j = 1; j < pts.length; j++) if (pts[j].y <= 0) { const a = pts[j - 1], b = pts[j]; const f = a.y / (a.y - b.y || 1); hit = { x: a.x + (b.x - a.x) * f, y: 0, z: a.z }; break; }
    ax += (tx - hit.x) * 0.9;
  }
  return { dirX: ax - st.ball.x, dirY: -0.2 - st.ball.y };
}
