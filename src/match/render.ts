import { GOAL_L, GOAL_R, GOAL_C, GOAL_H, predictShot, type MomentState, type Ent } from './moment';
import type { VarScene } from '../engine/var';
import type { Atmosphere } from '../engine/atmosphere';
import type { StadiumProfile } from '../data/stadiums';
import type { Conditions } from '../engine/conditions';

/**
 * CANVAS RENDERER — saha, tribünler (taraftar, koreografi, meşale, duman), saha işgalcisi,
 * oyuncular/top ve VAR donmuş karesi. Dünya koordinatı: x −9..77, y −10..44 (0 = kale çizgisi).
 */
const VX0 = -9, VX1 = 77, VY0 = -10;
const VW = VX1 - VX0;
let VY1 = 44; // ekran oranına göre uzar (dikey telefonda daha derin saha)
let VH = VY1 - VY0;
/** Kaleci forması: fosforlu yeşil + koyu şort. */
const GK_KIT: [string, string] = ['#b8f03c', '#1d2a10'];
/** Yükseklik (z, metre) → ekranda yukarı kayma çarpanı (3/4 kamera). */
const ZK = 1.05;

interface Fan { x: number; y: number; c: string; ph: number; away: boolean }
interface Seat { x: number; y: number; c: string }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; kind: 'flare' | 'smoke' | 'confetti'; c: string }

export interface SceneColors { home: [string, string]; away: [string, string]; homeShort: string; awayShort: string; userTeam: 'home' | 'away'; stadium: StadiumProfile; stadiumName: string }

export class Renderer {
  ctx: CanvasRenderingContext2D;
  s = 1; ox = 0; oy = 0; dpr = 1;
  fans: Fan[] = [];
  seats: Seat[] = [];
  parts: Particle[] = [];
  ballSpin = 0;
  excite = 0; // 0-1 tribün coşkusu
  time = 0;
  invader: { t: number; x: number; y: number; sx: number[]; sy: number[] } | null = null;
  cheerTeam: 'home' | 'away' = 'home';
  builtFor = 44;
  cond: Conditions | null = null;
  wx: { x: number; y: number; l: number; r: number }[] = []; // yağış parçacıkları (0-1 ekran)
  armband = false;
  tense = 0; // 0-1: gerginlikte nişan titrer
  private mud: { x: number; y: number; r: number }[] = [];

  setConditions(c: Conditions): void {
    this.cond = c;
    const n = c.weather === 'saganak' ? 260 : c.weather === 'yagmur' ? 140 : c.weather === 'kar' ? 170 : 0;
    this.wx = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), l: 0.5 + Math.random() * 0.5, r: Math.random() }));
    // çamur/kar izleri: kale ağzı ve penaltı noktası çevresinde yoğun
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // aşınma, gerçekte kale ağzı (5 m kutusu), penaltı noktası ve orta koridorda yoğunlaşır
    const k = c.pitch === 'camur' ? 40 : c.pitch === 'agir' ? 22 : c.pitch === 'karli' ? 30 : 0;
    this.mud = Array.from({ length: k }, () => {
      const zone = rnd();
      if (zone < 0.45) return { x: 34 + (rnd() - 0.5) * 14, y: rnd() * 6.5, r: 0.6 + rnd() * 1.4 };
      if (zone < 0.7) return { x: 34 + (rnd() - 0.5) * 6, y: 9 + rnd() * 4, r: 0.5 + rnd() * 1.1 };
      return { x: 34 + (rnd() - 0.5) * 22, y: 14 + rnd() * 40, r: 0.4 + rnd() * 1.2 };
    });
  }

  /** Penaltı atışlarında YZ atıcının adı (null: kullanıcı). */
  takerLabel: string | null = null;
  /** Pozisyon başında "topu kaleye sürükle" ipucu animasyonu. */
  hint = false;
  constructor(public canvas: HTMLCanvasElement, public atm: Atmosphere, public col: SceneColors) {
    this.ctx = canvas.getContext('2d')!;
    this.buildCrowd();
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    const W = this.canvas.width, H = this.canvas.height;
    VY1 = Math.max(44, Math.min(82, VY0 + (H / W) * VW));
    VH = VY1 - VY0;
    if (this.builtFor !== VY1) { this.fans = []; this.seats = []; this.buildCrowd(); this.builtFor = VY1; this.fans3 = null; this.ground = null; }
    this.s = Math.min(W / VW, H / VH);
    this.ox = (W - VW * this.s) / 2;
    this.oy = (H - VH * this.s) / 2;
    this.baseS = this.s; this.baseOx = this.ox; this.baseOy = this.oy;
    if (this.camOn) this.applyCam();
  }

  // --- 3B PERSPEKTİF KAMERA (oyuncunun arkasından, yukarıdan kaleye bakar)
  persp = true;
  want3d = true;
  private c3 = { x: 34, y: 20, h: 15, back: 15, f: 900, cos: 0.7, sin: 0.7, tx: 34, ty: 20, tf: 900, cy: 0.5 };
  private ground: HTMLCanvasElement | null = null;
  private groundKey = '';
  private static GX0 = -14; private static GY0 = -14; private static GR = 14;
  /** Dünya (x, y, z metre) → ekran (px) ve o derinlikte metre başına piksel (k). */
  P(x: number, y: number, z = 0): { x: number; y: number; k: number } {
    if (!this.persp) return { x: this.X(x), y: this.Y(y) - z * ZK * this.s, k: this.s };
    const c = this.c3;
    const camY = c.y + c.back;
    const Yd = camY - y, Zd = c.h - z;
    const depth = Math.max(0.6, Yd * c.cos + Zd * c.sin);
    const up = Zd * c.cos - Yd * c.sin;
    const W = this.canvas.width, H = this.canvas.height;
    const k = c.f / depth;
    return { x: W / 2 + (x - c.x) * k, y: H * this.c3.cy + up * k, k };
  }
  private groundToWorld(sx: number, sy: number): { x: number; y: number } {
    const c = this.c3;
    const W = this.canvas.width, H = this.canvas.height;
    const kk = (sy - H * this.c3.cy) / c.f;
    const den = c.sin + kk * c.cos;
    const Yd = den > 0.02 ? (c.h * (c.cos - kk * c.sin)) / den : 400;
    const depth = Yd * c.cos + c.h * c.sin;
    return { x: c.x + ((sx - W / 2) * depth) / c.f, y: c.y + c.back - Yd };
  }
  private standZ(x: number, y: number): number {
    return Math.max(0, (-2.9 - y) * 0.8, (-2.7 - x) * 0.8, (x - 70.7) * 0.8);
  }
  private buildGround(): void {
    const key = `${VY1}|${this.cond?.pitch}|${this.col.stadium.track}`;
    if (this.ground && key === this.groundKey) return;
    this.groundKey = key;
    const R = Renderer.GR, GX0 = Renderer.GX0, GY0 = Renderer.GY0;
    const gw = Math.round((82 - GX0) * R), gh = Math.round((VY1 + 8 - GY0) * R);
    const c = this.ground ?? document.createElement('canvas');
    c.width = gw; c.height = gh;
    const g = c.getContext('2d')!;
    const save = { ctx: this.ctx, s: this.s, ox: this.ox, oy: this.oy, persp: this.persp };
    this.ctx = g; this.s = R; this.ox = (VX0 - GX0) * R; this.oy = (VY0 - GY0) * R; this.persp = false;
    g.fillStyle = '#2b7a33'; g.fillRect(0, 0, gw, gh);
    if (this.col.stadium.track) { g.fillStyle = '#b5553c'; g.fillRect(this.X(-5.6), this.Y(-5.8), 79.2 * R, (VY1 + 6) * R); }
    this.skipGoal = true;
    this.drawPitch();
    this.skipGoal = false;
    Object.assign(this, save);
    this.ground = c;
  }
  private skipGoal = false;
  /** Zemin: üstten çizilmiş sahayı satır satır perspektife sarar (mode-7). */
  private drawGround3d(): void {
    this.buildGround();
    const { ctx } = this;
    const c = this.c3, gnd = this.ground!;
    const W = this.canvas.width, H = this.canvas.height;
    const R = Renderer.GR, GX0 = Renderer.GX0, GY0 = Renderer.GY0;
    const st = this.col.stadium;
    // gökyüzü / çatı
    const night = this.cond?.kickoff === 'gece';
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.4);
    sky.addColorStop(0, night ? '#05070f' : '#7fb4e6'); sky.addColorStop(1, night ? '#141a2e' : '#cfe3f5');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    const step = Math.max(1, Math.round(this.dpr));
    const hor = H * this.c3.cy - c.f * (c.sin / c.cos);
    ctx.imageSmoothingEnabled = true;
    for (let sy = Math.max(0, Math.floor(hor) + 1); sy < H; sy += step) {
      const kk = (sy - H * this.c3.cy) / c.f;
      const den = c.sin + kk * c.cos;
      if (den <= 0.01) continue;
      const Yd = (c.h * (c.cos - kk * c.sin)) / den;
      if (Yd < 0.3) continue;
      const depth = Yd * c.cos + c.h * c.sin;
      const wy = c.y + c.back - Yd;
      const row = (wy - GY0) * R;
      if (row < 0 || row >= gnd.height - 1) continue;
      const x0 = c.x - (W / 2) * depth / c.f, x1 = c.x + (W / 2) * depth / c.f;
      ctx.drawImage(gnd, (x0 - GX0) * R, row, (x1 - x0) * R, 1, 0, sy, W, step + 0.6);
    }
    // tribünler: basamaklı beton + koltuk rengi (arka ve yanlar)
    const quad = (pts: { x: number; y: number }[], col: string) => { ctx.fillStyle = col; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill(); };
    const seat = st.seats[0] ?? '#444';
    const topZ = this.standZ(34, VY0) + 1.5;
    quad([this.P(VX0, -2.9, 0), this.P(VX1, -2.9, 0), this.P(VX1, VY0, topZ), this.P(VX0, VY0, topZ)], darken(seat, 0.35));
    for (const side of [-1, 1]) {
      const xe = side < 0 ? -2.7 : 70.7, xo = side < 0 ? VX0 : VX1;
      quad([this.P(xe, -2.9, 0), this.P(xe, VY1 + 30, 0), this.P(xo, VY1 + 30, this.standZ(xo, 10) + 1.5), this.P(xo, -2.9, this.standZ(xo, 10) + 1.5)], darken(seat, 0.42));
    }
    // seyirciler (uzaktan yakına)
    const fans = this.fans3 ?? (this.fans3 = [...this.fans].sort((a, b) => (a.y - b.y) || Math.abs(34 - b.x) - Math.abs(34 - a.x)));
    for (const f of fans) {
      const z = this.standZ(f.x, f.y);
      const cheering = !f.away === (this.cheerTeam === 'home');
      const amp = (cheering ? this.excite : this.excite * 0.35) * 0.45;
      const wave = Math.sin(this.time * 9 + f.ph);
      const p = this.P(f.x, f.y, z + Math.max(0, wave) * amp);
      if (p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10) continue;
      const r = Math.max(0.8, p.k * 0.3);
      ctx.fillStyle = f.c;
      ctx.fillRect(p.x - r, p.y - r * 2.4, r * 2, r * 2.2);
      if (r > 1.6) {
        const kq = (f.ph * 1000) | 0;
        ctx.fillStyle = FAN_SKINS[kq % FAN_SKINS.length];
        ctx.beginPath(); ctx.arc(p.x, p.y - r * 2.9, r * 0.6, 0, 7); ctx.fill();
        if (amp > 0.12 && wave > -0.3) {
          ctx.strokeStyle = f.c; ctx.lineWidth = Math.max(1, r * 0.45);
          ctx.beginPath(); ctx.moveTo(p.x - r * 0.8, p.y - r * 2.2); ctx.lineTo(p.x - r * 1.2, p.y - r * 3.6); ctx.moveTo(p.x + r * 0.8, p.y - r * 2.2); ctx.lineTo(p.x + r * 1.2, p.y - r * 3.6); ctx.stroke();
        }
      }
    }
    // reklam panoları (dikey)
    const ads = ['YILDIZ FUTBOLCU', 'TRİBÜN POSTASI', 'ANADOLU ENERJİ', 'BOĞAZ BANK'];
    for (let i = 0; i < 6; i++) {
      const xa = -2.4 + i * 12.13, xb = xa + 12.13;
      const a = this.P(xa, -2.5, 0), b = this.P(xb, -2.5, 0), bt = this.P(xb, -2.5, 0.95), at = this.P(xa, -2.5, 0.95);
      quad([a, b, bt, at], i % 2 ? '#0d3b6e' : '#f2f2f2');
      const m = this.P((xa + xb) / 2, -2.5, 0.47);
      ctx.fillStyle = i % 2 ? '#ffd400' : '#c8102e';
      ctx.font = `900 ${Math.max(6, m.k * 0.62)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ads[(i + Math.floor(this.time / 6)) % 4], m.x, m.y);
    }
    for (const side of [-1, 1]) {
      const xs = side < 0 ? -2.3 : 70.3;
      for (let y = -2.5; y < VY1 + 20; y += 10) {
        quad([this.P(xs, y, 0), this.P(xs, y + 10, 0), this.P(xs, y + 10, 0.95), this.P(xs, y, 0.95)], ((y + 2.5) / 10) % 2 ? '#0d3b6e' : '#e9e9e9');
      }
    }
  }
  private fans3: Fan[] | null = null;
  /** Saha + tribün (2B ya da 3B). */
  drawWorld(): void {
    if (this.persp) { this.drawGround3d(); this.drawGoal3d(); }
    else { this.drawStadium(); this.drawPitch(); }
  }

  // --- TV kamerası: topu takip eder, yakınlaşır (telefonda daha yakın)
  baseS = 1; baseOx = 0; baseOy = 0;
  camOn = false; camX = 34; camY = 20; camZ = 1;
  private camLast = 0;
  /** Kamerayı tüm sahaya geri al. */
  camOff(): void {
    this.camOn = false;
    this.persp = false;
    this.s = this.baseS; this.ox = this.baseOx; this.oy = this.baseOy;
  }
  /** (x,y) noktasını takip et. visW: dikey ekranda görünen genişlik (m); yatayda yükseklik. */
  follow(x: number, y: number, visW: number, snap = false): void {
    const W = this.canvas.width, H = this.canvas.height;
    this.persp = this.want3d;
    if (this.persp) {
      const c = this.c3;
      const portrait = H > W * 1.05;
      const vis = portrait ? visW * 0.95 : H > W * 0.72 ? visW * 1.05 : visW * 1.25;
      const tall = H > W * 0.72;
      c.h = tall ? 16 : 12; c.back = tall ? 11.5 : 15; c.cy = tall ? 0.52 : 0.5;
      const L = Math.hypot(c.h, c.back); c.cos = c.back / L; c.sin = c.h / L;
      const depth = c.back * c.cos + c.h * c.sin;
      const now = performance.now();
      const dt = Math.min(0.1, this.camLast ? (now - this.camLast) / 1000 : 1);
      this.camLast = now;
      const tx = Math.min(56, Math.max(12, x)), ty = Math.min(VY1 - 6, Math.max(2, y));
      const tf = W * depth / vis;
      const kp = snap || !this.camOn ? 1 : Math.min(1, dt * 3);
      c.x += (tx - c.x) * kp; c.y += (ty - c.y) * kp; c.f += (tf - c.f) * kp;
      this.camOn = true;
      this.s = c.f / depth; // odak noktasındaki ölçek (dokunma toleransları için)
      return;
    }
    const portrait = H > W * 1.05;
    const sT = portrait ? W / visW : H / (visW * 0.78);
    const zT = Math.max(1, sT / this.baseS);
    const now = performance.now();
    const dt = Math.min(0.1, this.camLast ? (now - this.camLast) / 1000 : 1);
    this.camLast = now;
    const k = snap || !this.camOn ? 1 : Math.min(1, dt * 3.2);
    this.camX += (x - this.camX) * k;
    this.camY += (y - this.camY) * k;
    this.camZ += (zT - this.camZ) * (snap || !this.camOn ? 1 : Math.min(1, dt * 2));
    this.camOn = true;
    this.applyCam();
  }
  private applyCam(): void {
    const W = this.canvas.width, H = this.canvas.height;
    const s = this.baseS * this.camZ;
    const hw = W / 2 / s, hh = H / 2 / s;
    const cx = hw * 2 >= VW ? (VX0 + VX1) / 2 : Math.min(VX1 - hw, Math.max(VX0 + hw, this.camX));
    const cy = hh * 2 >= VH ? (VY0 + VY1) / 2 : Math.min(VY1 - hh, Math.max(VY0 + hh, this.camY));
    this.camX = cx; this.camY = cy;
    this.s = s;
    this.ox = W / 2 - (cx - VX0) * s;
    this.oy = H / 2 - (cy - VY0) * s;
  }

  X = (x: number) => this.ox + (x - VX0) * this.s;
  Y = (y: number) => this.oy + (y - VY0) * this.s;
  /** Ekran (CSS px) → dünya koordinatı */
  toWorld(cx: number, cy: number): { x: number; y: number } {
    if (this.persp && this.camOn) return this.groundToWorld(cx * this.dpr, cy * this.dpr);
    return { x: (cx * this.dpr - this.ox) / this.s + VX0, y: (cy * this.dpr - this.oy) / this.s + VY0 };
  }

  private buildCrowd(): void {
    const fill = this.atm.fill;
    const seedRand = mulberry(this.atm.attendance + 17);
    const add = (x: number, y: number, away: boolean) => {
      if (seedRand() > fill) return;
      const cols = away ? this.col.away : this.col.home;
      const c = seedRand() < 0.62 ? cols[0] : seedRand() < 0.7 ? cols[1] : '#d9d4c7';
      this.fans.push({ x, y, c, ph: seedRand() * Math.PI * 2, away });
    }; 
    const st = this.col.stadium;
    const step = 0.85;
    const inner = st.track ? 3.2 : 0; // pist varsa tribün geride başlar
    const corner = (x: number) => !st.corners && (x < -2.4 || x > 70.4);
    const seatCol = (x: number, y: number) => {
      const cs = st.seats;
      switch (st.pattern) {
        case 'solid': return cs[0];
        case 'stripes': return cs[Math.floor((y - VY0) / 2.2) % cs.length];
        case 'blocks': return cs[(Math.floor(x / 7) + Math.floor(y / 7)) % cs.length];
        case 'scatter': return cs[Math.floor(seedRand() * cs.length)];
        default: return cs[0];
      }
    };
    const place = (x: number, y: number, away: boolean) => {
      if (corner(x) && y < -2.6) return;
      this.seats.push({ x, y, c: seatCol(x, y) });
      add(x, y, away);
    };
    for (let x = VX0 + 0.5; x < VX1; x += step) for (let y = VY0 + 0.5; y < -2.6 - inner; y += step) place(x, y, x > 52);
    for (let y = -2.6 - inner; y < VY1; y += step) {
      for (let x = VX0 + 0.5; x < -2.4 - inner; x += step) place(x, y, false);
      for (let x = 70.4 + inner; x < VX1; x += step) place(x, y, false);
    }
  }

  // ---------------------------------------------------------- efektler
  flares(team: 'home' | 'away', n = 14): void {
    for (let i = 0; i < n; i++) {
      const away = team === 'away';
      const x = away ? 54 + Math.random() * 22 : Math.random() < 0.5 ? -8 + Math.random() * 5 : VX0 + 2 + Math.random() * 50;
      const y = away ? -9 + Math.random() * 6 : x < -3 ? Math.random() * 40 : -9 + Math.random() * 6;
      this.parts.push({ x, y, vx: 0, vy: 0, life: 0, max: 5 + Math.random() * 4, r: 0.5, kind: 'flare', c: Math.random() < 0.7 ? '#ff3b1f' : '#ffb000' });
    }
  }
  confetti(team: 'home' | 'away'): void {
    const cols = team === 'home' ? this.col.home : this.col.away;
    for (let i = 0; i < 80; i++) this.parts.push({ x: VX0 + Math.random() * VW, y: -9 + Math.random() * 7, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, life: 0, max: 3 + Math.random() * 2, r: 0.35, kind: 'confetti', c: cols[i % 2] });
    this.excite = 1;
    this.cheerTeam = team;
  }
  startInvader(): void {
    this.invader = { t: 0, x: -3, y: 20, sx: [-5, -6], sy: [18, 23] };
    this.excite = Math.max(this.excite, 0.7);
  }

  update(dt: number): void {
    this.time += dt;
    this.excite = Math.max(0.15 + this.atm.fill * 0.2, this.excite - dt * 0.12);
    for (const p of this.parts) {
      p.life += dt;
      if (p.kind === 'flare' && Math.random() < dt * 6) {
        this.parts.push({ x: p.x, y: p.y, vx: 0.6 + Math.random() * 0.8, vy: 0.4 + Math.random() * 0.8, life: 0, max: 7 + Math.random() * 5, r: 0.8, kind: 'smoke', c: p.c === '#ffb000' ? '#c9bfae' : '#d8c6c0' });
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'smoke') p.r += dt * 0.9;
    }
    this.parts = this.parts.filter((p) => p.life < p.max).slice(-900);
    if (this.cond && this.wx.length) {
      const snow = this.cond.weather === 'kar';
      const wind = this.cond.wind.x * (snow ? 0.06 : 0.03);
      for (const q of this.wx) {
        q.y += dt * (snow ? 0.06 + q.l * 0.05 : 0.9 + q.l * 0.6);
        q.x += dt * (wind + (snow ? Math.sin(this.time * 1.5 + q.r * 9) * 0.01 : 0.05));
        if (q.y > 1) { q.y -= 1; q.x = Math.random(); }
        if (q.x > 1) q.x -= 1; else if (q.x < 0) q.x += 1;
      }
    }
    const inv = this.invader;
    if (inv) {
      inv.t += dt;
      const tx = 34 + Math.sin(inv.t * 1.3) * 18;
      const ty = 18 + Math.cos(inv.t * 0.9) * 10;
      const sp = 6.5;
      const d = Math.hypot(tx - inv.x, ty - inv.y) || 1;
      inv.x += ((tx - inv.x) / d) * sp * dt; inv.y += ((ty - inv.y) / d) * sp * dt;
      for (let i = 0; i < 2; i++) {
        const dd = Math.hypot(inv.x - inv.sx[i], inv.y - inv.sy[i]) || 1;
        const ss = 6.2 + inv.t * 0.35;
        inv.sx[i] += ((inv.x - inv.sx[i]) / dd) * ss * dt; inv.sy[i] += ((inv.y - inv.sy[i]) / dd) * ss * dt;
      }
      if (inv.t > 9) this.invader = null;
    }
  }

  // ---------------------------------------------------------- çizim
  drawStadium(): void {
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.fillStyle = '#16181d';
    ctx.fillRect(0, 0, W, H);
    // tribün beton basamakları
    ctx.fillStyle = '#23262e';
    ctx.fillRect(this.X(VX0), this.Y(VY0), VW * this.s, 7.4 * this.s);
    ctx.fillRect(this.X(VX0), this.Y(-2.6), 6.6 * this.s, (VY1 + 2.6) * this.s);
    ctx.fillRect(this.X(70.4), this.Y(-2.6), 6.6 * this.s, (VY1 + 2.6) * this.s);
    const st = this.col.stadium;
    // atletizm pisti
    if (st.track) {
      ctx.fillStyle = '#b5553c';
      ctx.fillRect(this.X(-5.6), this.Y(-5.8), 79.2 * this.s, (VY1 + 6) * this.s);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) { ctx.strokeRect(this.X(-5.6 + i * 0.8), this.Y(-5.8 + i * 0.8), (79.2 - i * 1.6) * this.s, (VY1 + 6) * this.s); }
    }
    // koltuklar (boş koltuklar seyirci azsa görünür)
    const sr = Math.max(1, this.s * 0.34);
    for (const se of this.seats) { ctx.fillStyle = se.c; ctx.fillRect(this.X(se.x) - sr, this.Y(se.y) - sr, sr * 2, sr * 2); }
    // kat ayrımı (tier) çizgileri
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let t = 1; t < st.tiers; t++) {
      const d = (7.4 / st.tiers) * t;
      ctx.fillRect(this.X(VX0), this.Y(VY0 + d), VW * this.s, this.s * 0.35);
      ctx.fillRect(this.X(VX0 + (6.6 / st.tiers) * t), this.Y(-2.6), this.s * 0.35, (VY1 + 2.6) * this.s);
      ctx.fillRect(this.X(VX1 - (6.6 / st.tiers) * t), this.Y(-2.6), this.s * 0.35, (VY1 + 2.6) * this.s);
    }
    if (st.seatText && this.atm.fill < 0.85) {
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = st.seats[st.seats.length - 1] === st.seats[0] ? '#ffffff' : st.seats[1] ?? '#fff';
      ctx.font = `900 ${this.s * 2.4}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(st.seatText, this.X(34), this.Y(VY0 + 3.8));
      ctx.restore();
    }
    // taraftarlar: gövde (forma rengi) + kafa; coşkuda kollar havaya, bazıları atkı açar
    const r = Math.max(1, this.s * 0.32);
    const detail = r >= 1.6;
    for (const f of this.fans) {
      const cheering = !f.away === (this.cheerTeam === 'home');
      const amp = (cheering ? this.excite : this.excite * 0.35) * 0.35;
      const wave = Math.sin(this.time * 9 + f.ph);
      const jump = Math.max(0, wave) * amp;
      const fx = this.X(f.x), fy = this.Y(f.y - jump);
      ctx.fillStyle = f.c;
      if (!detail) { ctx.fillRect(fx - r, fy - r, r * 2, r * 2.4); continue; }
      ctx.fillRect(fx - r * 0.9, fy - r * 0.2, r * 1.8, r * 1.5);
      const k = (f.ph * 1000) | 0;
      ctx.fillStyle = FAN_SKINS[k % FAN_SKINS.length];
      ctx.beginPath(); ctx.arc(fx, fy - r * 0.55, r * 0.55, 0, 7); ctx.fill();
      if (amp > 0.12 && wave > -0.3) {
        // kollar havada (ya da atkı gerili)
        ctx.strokeStyle = k % 5 === 0 ? (f.away ? this.col.away[1] : this.col.home[1]) : f.c;
        ctx.lineWidth = Math.max(1, r * 0.45);
        ctx.beginPath();
        if (k % 5 === 0) { ctx.moveTo(fx - r * 1.4, fy - r * 1.5); ctx.lineTo(fx + r * 1.4, fy - r * 1.5); }
        else { ctx.moveTo(fx - r * 0.8, fy); ctx.lineTo(fx - r * 1.2, fy - r * 1.4); ctx.moveTo(fx + r * 0.8, fy); ctx.lineTo(fx + r * 1.2, fy - r * 1.4); }
        ctx.stroke();
      }
    }
    this.drawFlags();
    this.drawChoreo();
    // çatı kenarı + ışıklar
    ctx.fillStyle = st.roof;
    ctx.fillRect(this.X(VX0), this.Y(VY0), VW * this.s, this.s * 0.7);
    ctx.fillRect(this.X(VX0), this.Y(VY0), this.s * 0.7, VH * this.s);
    ctx.fillRect(this.X(VX1) - this.s * 0.7, this.Y(VY0), this.s * 0.7, VH * this.s);
    if (st.roofLights) {
      for (let x = VX0 + 2; x < VX1; x += 4) {
        ctx.fillStyle = 'rgba(255,250,220,0.9)';
        ctx.beginPath(); ctx.arc(this.X(x), this.Y(VY0 + 0.35), this.s * 0.25, 0, 7); ctx.fill();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `700 ${Math.max(9, this.s * 0.75)}px system-ui, sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(this.col.stadiumName.toLocaleUpperCase('tr-TR'), this.X(VX0 + 1.2), this.Y(VY0 + 0.35));
    // reklam panoları
    ctx.fillStyle = '#0d0f13';
    ctx.fillRect(this.X(-2.4), this.Y(-2.6), 72.8 * this.s, 0.9 * this.s);
    ctx.fillRect(this.X(-2.4), this.Y(-2.6), 0.9 * this.s, (VY1 + 3) * this.s);
    ctx.fillRect(this.X(69.5), this.Y(-2.6), 0.9 * this.s, (VY1 + 3) * this.s);
    void st;
    ctx.font = `bold ${Math.max(8, this.s * 0.7)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ads = ['YILDIZ FUTBOLCU', 'TRİBÜN POSTASI', 'ANADOLU ENERJİ', 'BOĞAZ BANK'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#ffd400' : '#7fe0ff';
      ctx.fillText(ads[(i + Math.floor(this.time / 6)) % 4], this.X(8.5 + i * 17), this.Y(-2.15));
    }
  }

  /** Tribünlerde dalgalanan dev bayraklar (ev sahibi kale arkası + deplasman köşesi). */
  private drawFlags(): void {
    const { ctx } = this;
    if (this.atm.fill < 0.25) return;
    const spots: [number, number, boolean][] = [[12, VY0 + 2.2, false], [26, VY0 + 3.6, false], [44, VY0 + 2.6, false], [60, VY0 + 3.2, true]];
    for (const [fx, fy, away] of spots) {
      const [c1, c2] = away ? this.col.away : this.col.home;
      const w = 4.2 * this.s, hgt = 2.4 * this.s;
      const x0 = this.X(fx), y0 = this.Y(fy);
      // direk
      ctx.strokeStyle = '#cfcfcf'; ctx.lineWidth = Math.max(1, this.s * 0.15);
      ctx.beginPath(); ctx.moveTo(x0, y0 + hgt * 0.9); ctx.lineTo(x0, y0 - hgt * 0.6); ctx.stroke();
      // dalgalanan kumaş: iki renkli şerit
      for (let i = 0; i < 2; i++) {
        ctx.fillStyle = i ? c2 : c1;
        ctx.beginPath();
        const top = y0 - hgt * 0.6 + (hgt / 2) * i;
        ctx.moveTo(x0, top);
        for (let t = 0; t <= 1.001; t += 0.25) ctx.lineTo(x0 + w * t, top + Math.sin(this.time * 4 + t * 5 + fx) * hgt * 0.12 * t);
        for (let t = 1; t >= -0.001; t -= 0.25) ctx.lineTo(x0 + w * t, top + hgt / 2 + Math.sin(this.time * 4 + t * 5 + fx) * hgt * 0.12 * t);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  private drawChoreo(): void {
    const { ctx } = this;
    for (const ch of this.atm.choreo) {
      const cols = ch.team === 'home' ? this.col.home : this.col.away;
      const short = ch.team === 'home' ? this.col.homeShort : this.col.awayShort;
      if (ch.team === 'home') {
        // sol yan tribün: dikey mozaik/bayrak
        const x0 = this.X(VX0 + 0.3), y0 = this.Y(2), w = 6 * this.s, h = 36 * this.s;
        if (ch.kind === 'mozaik') {
          const n = 12;
          for (let i = 0; i < n; i++) {
            ctx.fillStyle = cols[i % 2];
            ctx.fillRect(x0, y0 + (h / n) * i, w, h / n + 1);
          }
        } else if (ch.kind === 'bayrak') {
          ctx.save();
          ctx.beginPath();
          for (let i = 0; i <= 30; i++) {
            const yy = y0 + (h / 30) * i;
            ctx.lineTo(x0 + Math.sin(this.time * 2 + i * 0.4) * this.s * 0.6, yy);
          }
          for (let i = 30; i >= 0; i--) {
            const yy = y0 + (h / 30) * i;
            ctx.lineTo(x0 + w + Math.sin(this.time * 2 + i * 0.4) * this.s * 0.6, yy);
          }
          ctx.closePath();
          const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
          g.addColorStop(0, cols[0]); g.addColorStop(0.5, cols[1]); g.addColorStop(1, cols[0]);
          ctx.fillStyle = g;
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = cols[0];
          ctx.fillRect(x0, y0, w, h);
        }
        ctx.save();
        ctx.translate(x0 + w / 2, y0 + h / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = ch.kind === 'mozaik' ? '#ffffff' : cols[1] === '#ffffff' && ch.kind === 'pankart' ? '#ffffff' : cols[1];
        ctx.font = `900 ${this.s * 3.6}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch.kind === 'pankart' ? `SONSUZA DEK ${short}` : short, 0, 0);
        ctx.restore();
      } else {
        // deplasman tribünü (kale arkası sağ): pankart
        const x0 = this.X(54), y0 = this.Y(VY0 + 0.6), w = 22 * this.s, h = 5.5 * this.s;
        ctx.fillStyle = cols[0];
        ctx.fillRect(x0, y0, w, h);
        ctx.fillStyle = cols[1];
        ctx.font = `900 ${this.s * 2.6}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch.kind === 'bayrak' ? short : `${short} BURADA!`, x0 + w / 2, y0 + h / 2 + Math.sin(this.time * 3) * this.s * 0.2);
      }
    }
  }

  drawPitch(): void {
    const { ctx, s } = this;
    const depth = VY1 + 1.6;
    const stripes = Math.round(depth / 5.7);
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 ? '#2f8f3a' : '#2a8434';
      ctx.fillRect(this.X(-1.6), this.Y(-1.6 + (depth / stripes) * i), 71.2 * s, (depth / stripes) * s + 1);
    }
    const gp = grassPattern(ctx);
    if (gp) { ctx.fillStyle = gp; ctx.fillRect(this.X(-1.6), this.Y(-1.6), 71.2 * s, depth * s); }
    // kenarlara doğru hafif kararma (stadyum gölgesi)
    {
      const vg = ctx.createLinearGradient(this.X(-1.6), 0, this.X(69.6), 0);
      vg.addColorStop(0, 'rgba(0,0,0,0.16)'); vg.addColorStop(0.18, 'rgba(0,0,0,0)'); vg.addColorStop(0.82, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = vg; ctx.fillRect(this.X(-1.6), this.Y(-1.6), 71.2 * s, depth * s);
    }
    const pc = this.cond?.pitch;
    if (pc && pc !== 'iyi') {
      const tint: Record<string, string> = { islak: 'rgba(10,40,70,0.22)', agir: 'rgba(70,50,20,0.16)', camur: 'rgba(80,55,25,0.26)', karli: 'rgba(240,244,250,0.72)', donmus: 'rgba(215,232,250,0.38)' };
      ctx.fillStyle = tint[pc];
      ctx.fillRect(this.X(-1.6), this.Y(-1.6), 71.2 * s, depth * s);
      const mudA = pc === 'camur' ? 0.5 : pc === 'karli' ? 0.42 : 0.3;
      const mudC = pc === 'karli' ? '62,118,60' : '96,68,34';
      for (const m of this.mud) {
        const x = this.X(m.x), y = this.Y(m.y), r = m.r * s;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${mudC},${mudA})`); g.addColorStop(0.6, `rgba(${mudC},${mudA * 0.55})`); g.addColorStop(1, `rgba(${mudC},0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, m.x, 0, 7); ctx.fill();
      }
      if (pc === 'islak') {
        const g = ctx.createLinearGradient(0, this.Y(0), 0, this.Y(VY1));
        g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(this.X(-1.6), this.Y(-1.6), 71.2 * s, depth * s);
      }
    }
    ctx.strokeStyle = pc === 'karli' ? 'rgba(70,120,255,0.95)' : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1, s * 0.12);
    const line = (pts: [number, number][]) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(this.X(x), this.Y(y)) : ctx.moveTo(this.X(x), this.Y(y)))); ctx.stroke(); };
    line([[0, VY1], [0, 0], [68, 0], [68, VY1]]);
    if (VY1 > 52.5) {
      line([[0, 52.5], [68, 52.5]]);
      ctx.beginPath(); ctx.arc(this.X(34), this.Y(52.5), 9.15 * s, Math.PI, 0); ctx.stroke();
    }
    line([[13.84, 0], [13.84, 16.5], [54.16, 16.5], [54.16, 0]]);
    line([[24.84, 0], [24.84, 5.5], [43.16, 5.5], [43.16, 0]]);
    ctx.beginPath();
    ctx.arc(this.X(34), this.Y(11), 9.15 * s, Math.PI * 0.205, Math.PI * 0.795);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(this.X(34), this.Y(11), s * 0.2, 0, 7); ctx.fill();
    for (const cx of [0, 68]) { ctx.beginPath(); ctx.arc(this.X(cx), this.Y(0), s, cx ? Math.PI / 2 : 0, cx ? Math.PI : Math.PI / 2); ctx.stroke(); }
    if (!this.skipGoal && !this.persp) this.drawGoal3d();
  }

  /** Kale: arkaya doğru ağ kutusu, dikey direkler, üst direk (2B ve 3B kamerada ortak). */
  drawGoal3d(): void {
    const { ctx } = this;
    const D = 1.9, TB = GOAL_H * 0.75;
    const P = (x: number, y: number, z: number) => this.P(x, y, z);
    const k0 = this.P(GOAL_C, 0, 0).k;
    const quad = (pts: { x: number; y: number }[]) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill(); };
    ctx.fillStyle = 'rgba(235,240,245,0.18)';
    quad([P(GOAL_L, -D, 0), P(GOAL_R, -D, 0), P(GOAL_R, -D, TB), P(GOAL_L, -D, TB)]);
    quad([P(GOAL_L, 0, GOAL_H), P(GOAL_R, 0, GOAL_H), P(GOAL_R, -D, TB), P(GOAL_L, -D, TB)]);
    ctx.strokeStyle = 'rgba(240,244,248,0.55)';
    ctx.lineWidth = Math.max(1, k0 * 0.03);
    ctx.beginPath();
    const line = (a: { x: number; y: number }, b: { x: number; y: number }) => { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); };
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const x = GOAL_L + ((GOAL_R - GOAL_L) * i) / n;
      line(P(x, -D, 0), P(x, -D, TB)); line(P(x, -D, TB), P(x, 0, GOAL_H));
    }
    for (let j = 1; j <= 6; j++) { const z = (TB * j) / 7; line(P(GOAL_L, -D, z), P(GOAL_R, -D, z)); }
    for (let j = 1; j <= 3; j++) { const f = j / 4; line(P(GOAL_L, -D * f, GOAL_H + (TB - GOAL_H) * f), P(GOAL_R, -D * f, GOAL_H + (TB - GOAL_H) * f)); }
    for (const x of [GOAL_L, GOAL_R]) {
      for (let j = 0; j <= 5; j++) { const z = (TB * j) / 5; line(P(x, 0, z * GOAL_H / TB), P(x, -D, z)); }
      for (let j = 1; j <= 4; j++) { const f = j / 5; line(P(x, -D * f, 0), P(x, -D * f, GOAL_H + (TB - GOAL_H) * f)); }
    }
    ctx.stroke();
    // direk gölgesi
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = Math.max(2, k0 * 0.12);
    ctx.beginPath(); line(P(GOAL_L, 0, 0), P(GOAL_L + 1.2, 0.6, 0)); line(P(GOAL_R, 0, 0), P(GOAL_R + 1.2, 0.6, 0)); line(P(GOAL_L + 1.2, 0.6, 0), P(GOAL_R + 1.2, 0.6, 0)); ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, k0 * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const a1 = P(GOAL_L, 0, 0), a2 = P(GOAL_L, 0, GOAL_H), a3 = P(GOAL_R, 0, GOAL_H), a4 = P(GOAL_R, 0, 0);
    ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.lineTo(a3.x, a3.y); ctx.lineTo(a4.x, a4.y); ctx.stroke();
    ctx.lineCap = 'butt';
  }

  drawParticles(): void {
    const { ctx } = this;
    for (const p of this.parts) {
      const a = 1 - p.life / p.max;
      const pp = this.P(p.x, p.y, this.standZ(p.x, p.y) + (p.kind === 'confetti' ? 3 : 1));
      if (p.kind === 'smoke') {
        ctx.fillStyle = hexA(p.c, 0.22 * a);
        ctx.beginPath(); ctx.arc(pp.x, pp.y, p.r * pp.k, 0, 7); ctx.fill();
      } else if (p.kind === 'flare') {
        const fl = 0.6 + Math.random() * 0.4;
        const g = ctx.createRadialGradient(pp.x, pp.y, 0, pp.x, pp.y, pp.k * 1.6 * fl);
        g.addColorStop(0, 'rgba(255,255,220,0.95)');
        g.addColorStop(0.3, hexA(p.c, 0.85));
        g.addColorStop(1, hexA(p.c, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(pp.x, pp.y, pp.k * 1.6 * fl, 0, 7); ctx.fill();
      } else {
        ctx.fillStyle = p.c;
        ctx.fillRect(pp.x, pp.y, pp.k * 0.4, pp.k * 0.25);
      }
    }
  }

  drawInvader(): void {
    const inv = this.invader;
    if (!inv) return;
    this.person(inv.x, inv.y, '#f5f5f5', '#c0392b', 'Taraftar');
    for (let i = 0; i < 2; i++) this.person(inv.sx[i], inv.sy[i], '#f2e600', '#222', 'Güvenlik');
  }

  private person(x: number, y: number, body: string, edge: string, label: string): void {
    const { ctx, s } = this;
    ctx.fillStyle = body;
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(1, s * 0.15);
    const pp = this.P(x, y, 0.9);
    ctx.beginPath(); ctx.arc(pp.x, pp.y, pp.k * 0.7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${Math.max(9, pp.k * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, pp.x, pp.y - pp.k * 1.4);
    void s;
  }

  drawPlayer(e: Ent, fill: string, edge: string, highlight = false, label?: string): void {
    const { ctx } = this;
    // 3/4 açılı figür: u = boy birimi (boy ≈ 2u). Gerçek boyuttan biraz büyük; küçük ekranda alt sınır var.
    const pp = this.P(e.x, e.y, 0);
    const kk = this.persp ? pp.k * 0.95 : this.s * 1.25;
    const u = highlight ? Math.max(kk * 1.1, 13 * this.dpr) : Math.max(kk, (this.persp ? 5 : 12) * this.dpr);
    const x = pp.x, y = pp.y;
    if (x < -u * 3 || x > this.canvas.width + u * 3 || y < -u * 3 || y > this.canvas.height + u * 4) return;
    if (highlight) {
      // hareket alanı: yarı saydam büyük daire + ayak altında dolu disk
      const zr = Math.max(u * 2.2, pp.k * 5);
      const zg = ctx.createRadialGradient(x, y, zr * 0.2, x, y, zr);
      zg.addColorStop(0, 'rgba(255,255,255,0.10)'); zg.addColorStop(0.85, 'rgba(255,255,255,0.16)'); zg.addColorStop(1, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = zg;
      ctx.beginPath(); ctx.ellipse(x, y, zr, zr * 0.62, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,61,127,0.55)';
      ctx.beginPath(); ctx.ellipse(x, y, u * 0.55, u * 0.27, 0, 0, 7); ctx.fill();
      // ayağının altında parlayan halka + başının üstünde zıplayan ok
      const r = u * 0.75 + Math.sin(this.time * 6) * u * 0.06;
      ctx.fillStyle = 'rgba(255,212,0,0.22)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.5, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = Math.max(2 * this.dpr, u * 0.1);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.5, 0, 0, 7); ctx.stroke();
      const a = u * 0.32;
      const ay = y - u * 2.55 - Math.abs(Math.sin(this.time * 5)) * a * 0.8;
      ctx.fillStyle = '#ff3d7f';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1.5, this.dpr);
      ctx.beginPath(); ctx.moveTo(x - a, ay - a); ctx.lineTo(x + a, ay - a); ctx.lineTo(x, ay + a * 0.4); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    this.figure(e, x, y, u, e.stun > 0 ? '#8a8a8a' : fill, edge, highlight);
    if (label) {
      const fs = Math.max(10 * this.dpr, Math.min(u * 0.42, 15 * this.dpr));
      ctx.font = `700 ${fs}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      const tw = ctx.measureText(label).width + 8;
      const ly = y - u * (highlight ? 3.15 : 2.35);
      ctx.fillRect(x - tw / 2, ly - fs * 0.65, tw, fs * 1.3);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x, ly);
    }
  }

  /**
   * Yukarıdan eğik (3/4) bakan kameraya göre ayakta duran insan figürü: zemine düşen gölge, kramponlar,
   * tozluk, şort, gölgeli forma, sallanan kollar, ten rengi ve saç. Yöne göre yüz ya da sırt (numara) görünür.
   * Kafa, balıklama, rövaşata, kayma, çalım ve sevinç pozları.
   */
  private figure(e: Ent, x: number, y: number, u: number, shirt: string, trim: string, user: boolean): void {
    const { ctx } = this;
    const sp = Math.hypot(e.vx || 0, e.vy || 0);
    if (sp > 0.4) e.face = Math.atan2(e.vy, e.vx);
    const ang = e.face ?? (e.side === 'att' ? -Math.PI / 2 : Math.PI / 2);
    const fx = Math.cos(ang), fy = Math.sin(ang);
    const h = Math.abs(e.id * 2654435761) >>> 0;
    const skin = SKINS[h % SKINS.length];
    const hair = HAIRS[(h >>> 4) % HAIRS.length];
    const pose = e.pose && (e.poseT ?? 0) > 0 ? e.pose : null;
    const run = pose ? 0 : Math.min(1, sp / 5.5);
    const ph = this.time * (5 + sp * 1.7) + (h % 11);
    const sw = Math.sin(ph) * run;
    const back = fy < -0.2; // kameradan uzaklaşıyor: sırtı görünür
    const side = Math.abs(fx) > 0.75; // profilden
    const dir = fx >= 0 ? 1 : -1;
    // zıplama yüksekliği
    let lift = 0, rot = 0;
    if (pose === 'header') lift = u * 0.55 * Math.sin(Math.min(1, (0.9 - (e.poseT ?? 0)) / 0.9) * Math.PI) + u * 0.1;
    else if (pose === 'bicycle') { lift = u * 0.9; rot = dir * Math.PI * 0.9; }
    else if (pose === 'dive') { lift = u * 0.45; rot = dir * Math.PI * 0.5; }
    else if (pose === 'slide') { rot = dir * Math.PI * 0.42; }
    else if (pose === 'celebrate') lift = Math.abs(Math.sin(this.time * 7)) * u * 0.3;
    else lift = run * Math.abs(Math.sin(ph)) * u * 0.05;
    // gölge (güneş sağ-arkadan): zıplayınca küçülür
    const shK = 1 - Math.min(0.5, lift / (u * 2));
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(x + u * 0.28, y + u * 0.02, u * 0.55 * shK * (rot ? 1.6 : 1), u * 0.17 * shK, -0.25, 0, 7);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y - lift);
    if (rot) { ctx.translate(0, -u * 0.95); ctx.rotate(rot); ctx.translate(0, u * 0.95); }
    const limb = (x1: number, y1: number, x2: number, y2: number, w: number, c: string) => {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    };
    const hipY = -u * 0.92;
    // bacaklar (arka bacak önce)
    const legs = [-1, 1].map((sd) => {
      let lx = sd * u * 0.11, ly = 0;
      const stride = (sd === -1 ? sw : -sw);
      if (side) { lx = sd * u * 0.05 + stride * dir * u * 0.38; ly = -Math.max(0, -stride) * u * 0.16; }
      else { lx = sd * u * 0.12; ly = -Math.max(0, stride) * u * 0.22 + (back ? 0 : 0); }
      if (pose === 'skill' && sd === 1) { lx = Math.sin(this.time * 18) * u * 0.35; ly = -u * 0.12; }
      if (pose === 'bicycle') { lx = sd * u * 0.1 + (sd === 1 ? dir * u * 0.3 : 0); ly = sd === 1 ? -u * 0.15 : 0; }
      if (pose === 'header' || pose === 'celebrate') { lx = sd * u * 0.14; ly = sd === -1 ? -u * 0.18 : 0; }
      const kx = (sd * u * 0.1 + lx) / 2 + (side ? dir * u * 0.06 * Math.abs(stride) : 0);
      const ky = (hipY + ly) / 2 + u * 0.02;
      return { sd, lx, ly, kx, ky };
    });
    for (const L of legs) {
      limb(L.sd * u * 0.1, hipY + u * 0.06, L.kx, L.ky, u * 0.17, skin); // baldır
      limb(L.kx, L.ky, L.lx, L.ly - u * 0.06, u * 0.15, trim === shirt ? '#f2f2f2' : shirt); // tozluk
      ctx.fillStyle = '#121418';
      ctx.beginPath(); ctx.ellipse(L.lx + (side ? dir * u * 0.05 : 0), L.ly - u * 0.03, u * (side ? 0.13 : 0.09), u * 0.06, 0, 0, 7); ctx.fill();
    }
    // şort
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.roundRect(-u * 0.24, hipY - u * 0.1, u * 0.48, u * 0.3, u * 0.06); ctx.fill();
    // kollar
    const sh = -u * 1.5;
    const arms = [-1, 1].map((sd) => {
      let hx = sd * u * 0.3 + (side ? -sw * sd * dir * u * 0.28 : 0), hy = -u * 1.02 + (side ? 0 : sw * sd * u * 0.1);
      if (pose === 'header') { hx = sd * u * 0.48; hy = -u * 1.35; }
      else if (pose === 'celebrate') { hx = sd * u * 0.42; hy = -u * 2.15 - Math.abs(Math.sin(this.time * 10)) * u * 0.1; }
      else if (pose === 'dive') { hx = sd * u * 0.18; hy = -u * 2.1; }
      else if (pose === 'bicycle' || pose === 'slide') { hx = sd * u * 0.55; hy = -u * 1.3; }
      else if (e.side === 'gk') { hx = sd * u * 0.42; hy = -u * 1.15; }
      return { sd, hx, hy };
    });
    const drawArm = (A: { sd: number; hx: number; hy: number }) => {
      const sx = A.sd * u * 0.24;
      const ex = (sx + A.hx) / 2, ey = (sh + A.hy) / 2;
      limb(sx, sh + u * 0.04, ex, ey, u * 0.14, shirt);
      limb(ex, ey, A.hx, A.hy, u * 0.11, skin);
      if (e.side === 'gk') { ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.arc(A.hx, A.hy, u * 0.085, 0, 7); ctx.fill(); }
      if (user && A.sd === -1) limb(sx + (ex - sx) * 0.3, sh + (ey - sh) * 0.3, sx + (ex - sx) * 0.55, sh + (ey - sh) * 0.55, u * 0.16, '#ff3d7f');
    };
    if (back) arms.forEach(drawArm);
    // gövde (forma) – soldan ışık
    const tg = ctx.createLinearGradient(-u * 0.3, 0, u * 0.3, 0);
    tg.addColorStop(0, lighten(shirt, 0.18)); tg.addColorStop(1, darken(shirt, 0.22));
    ctx.fillStyle = tg;
    const tw = side ? u * 0.36 : u * 0.5;
    ctx.beginPath(); ctx.roundRect(-tw / 2, -u * 1.6, tw, u * 0.72, [u * 0.14, u * 0.14, u * 0.07, u * 0.07]); ctx.fill();
    ctx.strokeStyle = darken(shirt, 0.35); ctx.lineWidth = Math.max(1, u * 0.025); ctx.stroke();
    // yaka
    ctx.fillStyle = trim;
    ctx.fillRect(-u * 0.1, -u * 1.6, u * 0.2, u * 0.05);
    // sırt numarası
    if (back && u > 14) {
      ctx.font = `800 ${u * 0.32}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = luminance(shirt) > 0.55 ? '#111' : '#fff';
      ctx.fillText(String(e.num), 0, -u * 1.24);
    } else if (!back && u > 18) {
      ctx.font = `800 ${u * 0.16}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = luminance(shirt) > 0.55 ? '#111' : '#fff';
      ctx.fillText(String(e.num), u * 0.1, -u * 1.42);
    }
    if (!back) arms.forEach(drawArm);
    // boyun + kafa
    limb(0, -u * 1.6, 0, -u * 1.68, u * 0.12, darken(skin, 0.12));
    const hx = side ? dir * u * 0.03 : 0, hy = -u * 1.84;
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.ellipse(hx, hy, u * 0.17, u * 0.2, 0, 0, 7); ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    if (back) ctx.ellipse(hx, hy - u * 0.02, u * 0.175, u * 0.19, 0, 0, 7);
    else if (side) ctx.ellipse(hx - dir * u * 0.04, hy - u * 0.07, u * 0.16, u * 0.13, 0, 0, 7);
    else ctx.ellipse(hx, hy - u * 0.1, u * 0.17, u * 0.11, 0, Math.PI, 0);
    ctx.fill();
    if (!back && u > 22) {
      ctx.fillStyle = '#1a1a1a';
      if (side) { ctx.beginPath(); ctx.arc(hx + dir * u * 0.09, hy - u * 0.01, u * 0.022, 0, 7); ctx.fill(); }
      else for (const ex of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + ex * u * 0.06, hy - u * 0.01, u * 0.022, 0, 7); ctx.fill(); }
    }
    ctx.restore();
    // uzak/küçük çizimde numara figürün üstünde okunur kalsın
    if (u <= 14) {
      ctx.font = `800 ${Math.max(8, u * 0.5)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(String(e.num), x, y - lift - u * 1.24);
      ctx.fillStyle = '#fff';
      ctx.fillText(String(e.num), x, y - lift - u * 1.24);
    }
  }

  drawBall(bx: number, by: number, bz: number, trail?: { x: number; y: number; z: number }[], spin = 0, hot = 0): void {
    const { ctx, s } = this;
    if (trail && trail.length > 1) {
      // kuyruklu yıldız izi: sona doğru incelir, sert şutta turuncuya döner
      const n = trail.length;
      ctx.save();
      ctx.lineCap = 'round';
      if (hot > 0.5) { ctx.shadowColor = 'rgba(255,150,40,0.9)'; ctx.shadowBlur = s * 0.8; }
      for (let i = 1; i < n; i++) {
        const a = trail[i - 1], b = trail[i];
        const k = i / n;
        ctx.strokeStyle = hot > 0.5 ? `rgba(255,${Math.round(230 - 120 * k * hot)},${Math.round(160 - 140 * k)},${0.15 + k * 0.6})` : `rgba(255,255,255,${0.08 + k * 0.5})`;
        ctx.lineWidth = Math.max(1, s * (0.08 + k * (0.32 + hot * 0.25)));
        ctx.beginPath();
        const pa = this.P(a.x, a.y, a.z), pb = this.P(b.x, b.y, b.z);
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    // gölge: top yükseldikçe küçülür ve soluklaşır
    const sh = Math.max(0.45, 1 - bz * 0.12);
    ctx.fillStyle = `rgba(0,0,0,${0.38 * sh})`;
    const pg = this.P(bx, by, 0), pc = this.P(bx, by, bz);
    const kb = this.persp ? pc.k : s;
    ctx.beginPath(); ctx.ellipse(pg.x + bz * pg.k * 0.15, pg.y, Math.max(2.5 * this.dpr, pg.k * 0.24) * sh, Math.max(1.5 * this.dpr, pg.k * 0.11) * sh, 0, 0, 7); ctx.fill();
    const r = Math.max(3 * this.dpr, kb * (this.persp ? 0.24 : 0.21 + bz * 0.025));
    const cx = pc.x, cy = pc.y - (this.persp ? r * 0.9 : 0);
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    const snowBall = this.cond?.pitch === 'karli' || this.cond?.weather === 'kar';
    g.addColorStop(0, snowBall ? '#ffd08a' : '#ffffff'); g.addColorStop(1, snowBall ? '#ff7a1a' : '#bfc5cc');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    // klasik futbol topu: ortada siyah beşgen + çevresinde dönen beşgenler, aralarında dikiş çizgileri
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
    const pent = (px: number, py: number, pr: number, rot: number) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = rot + (i * Math.PI * 2) / 5 - Math.PI / 2; const qx = px + Math.cos(a) * pr, qy = py + Math.sin(a) * pr; if (i) ctx.lineTo(qx, qy); else ctx.moveTo(qx, qy); }
      ctx.closePath(); ctx.fill();
    };
    const roll = spin % (Math.PI * 2);
    const off = Math.sin(roll) * r * 0.35;
    ctx.fillStyle = '#16181c';
    pent(cx + off, cy, r * 0.36, roll * 0.3);
    if (r > 3.5 * this.dpr) {
      ctx.strokeStyle = 'rgba(40,40,46,0.55)'; ctx.lineWidth = Math.max(0.6, r * 0.06);
      for (let i = 0; i < 5; i++) {
        const a = roll * 0.3 + (i * Math.PI * 2) / 5 - Math.PI / 2;
        const ix = cx + off + Math.cos(a) * r * 0.36, iy = cy + Math.sin(a) * r * 0.36;
        const ox2 = cx + off + Math.cos(a) * r * 0.78, oy2 = cy + Math.sin(a) * r * 0.78;
        ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ox2, oy2); ctx.stroke();
        const b2 = a + Math.PI / 5;
        pent(cx + off + Math.cos(b2) * r * 1.02, cy + Math.sin(b2) * r * 1.02, r * 0.3, b2);
      }
    }
    ctx.restore();
    // parlama
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(cx - r * 0.35, cy - r * 0.4, r * 0.28, r * 0.18, -0.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#333'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  }

  /** Gol: arka ağ topun çarptığı yerde geriye doğru esner, dalgalanır. */
  private drawNetBulge(net: { x: number; z: number; t: number }): void {
    const { ctx, s } = this;
    const k = Math.min(1, net.t / 0.18);
    const wob = Math.exp(-net.t * 2.2) * Math.cos(net.t * 16);
    const depth = (0.9 * k + 0.5 * wob) * s; // ekranda yukarı (geriye) itme
    const D = 1.9, top = GOAL_H * 0.75;
    const pt = (x: number, z: number) => {
      const pull = Math.max(0, 1 - ((x - net.x) / 2.4) ** 2 - ((z - net.z * 0.75) / 1.3) ** 2);
      const q = this.P(x, -D - (depth / s) * pull, z);
      return [q.x, q.y] as const;
    };
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, s * 0.04);
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const x = GOAL_L + ((GOAL_R - GOAL_L) * i) / 16;
      for (let j = 0; j <= 8; j++) { const [px, py] = pt(x, (top * j) / 8); if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    }
    for (let j = 0; j <= 6; j++) {
      const z = (top * j) / 6;
      for (let i = 0; i <= 24; i++) { const [px, py] = pt(GOAL_L + ((GOAL_R - GOAL_L) * i) / 24, z); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Vuruş anı: çarpma halkası ve kıvılcım. */
  private drawKickFx(fx: { x: number; y: number; t: number; kind: string }): void {
    const { ctx } = this;
    const k = fx.t / 0.6;
    const pk = this.P(fx.x, fx.y, fx.kind === 'shot' ? 0.1 : 1.7);
    const u = Math.max(pk.k, 9 * this.dpr);
    const cx = pk.x, cy = pk.y;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.strokeStyle = fx.kind === 'shot' ? '#ffffff' : '#ffd400';
    ctx.lineWidth = Math.max(2 * this.dpr, u * 0.25 * (1 - k));
    ctx.beginPath(); ctx.arc(cx, cy, u * (0.6 + k * 2.6), 0, 7); ctx.stroke();
    // kıvılcım çizgileri
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const r0 = u * (0.8 + k * 1.5), r1 = u * (1.4 + k * 2.6);
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
    }
    ctx.restore();
  }

  /** Gol başlığı: büyüyerek gelen, parlayan yazı. */
  private drawGoalBanner(text: string, t: number): void {
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    const k = Math.min(1, t / 0.35);
    const sc = 0.4 + 0.6 * (1 - Math.pow(1 - k, 3)) + Math.sin(t * 6) * 0.02;
    const fs = Math.min(W / (text.length * 0.62), H * 0.13);
    ctx.save();
    ctx.translate(W / 2, H * 0.3);
    ctx.scale(sc, sc);
    ctx.rotate(-0.05);
    ctx.font = `900 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = fs * 0.16;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(text, 0, 0);
    const g = ctx.createLinearGradient(0, -fs / 2, 0, fs / 2);
    g.addColorStop(0, '#fff6a8'); g.addColorStop(0.5, '#ffd400'); g.addColorStop(1, '#ff8a00');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(255,200,0,0.8)'; ctx.shadowBlur = fs * 0.4;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  /** Gece ışıkları, yağmur, kar ve sis katmanı (en üstte çizilir). */
  drawWeatherFx(): void {
    const c = this.cond;
    if (!c) return;
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    if (c.kickoff === 'gece' || c.kickoff === 'aksam') {
      if (this.persp) { ctx.fillStyle = c.kickoff === 'gece' ? 'rgba(5,10,35,0.18)' : 'rgba(40,20,40,0.08)'; ctx.fillRect(0, 0, W, H); }
      else {
      ctx.fillStyle = c.kickoff === 'gece' ? 'rgba(5,10,35,0.34)' : 'rgba(40,20,40,0.14)';
      ctx.fillRect(0, 0, W, H);
      if (c.kickoff === 'gece') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const [fx, fy] of [[-6, -8], [74, -8], [-6, VY1 - 2], [74, VY1 - 2]]) {
          const x = this.X(fx), y = this.Y(fy);
          const g = ctx.createRadialGradient(x, y, 0, x, y, this.s * 30);
          g.addColorStop(0, 'rgba(255,250,220,0.35)'); g.addColorStop(0.15, 'rgba(255,250,220,0.08)'); g.addColorStop(1, 'rgba(255,250,220,0)');
          ctx.fillStyle = g; ctx.fillRect(x - this.s * 30, y - this.s * 30, this.s * 60, this.s * 60);
          ctx.fillStyle = 'rgba(255,255,240,0.9)';
          ctx.fillRect(x - this.s * 1.2, y - this.s * 0.4, this.s * 2.4, this.s * 0.8);
        }
        ctx.restore();
      }
      }
    }
    if (c.weather === 'yagmur' || c.weather === 'saganak') {
      ctx.strokeStyle = c.weather === 'saganak' ? 'rgba(190,210,235,0.45)' : 'rgba(190,210,235,0.32)';
      ctx.lineWidth = Math.max(1, this.dpr * 0.8);
      const slant = c.wind.x * 0.02 + 0.015;
      ctx.beginPath();
      for (const q of this.wx) {
        const x = q.x * W, y = q.y * H, L = H * 0.03 * q.l;
        ctx.moveTo(x, y); ctx.lineTo(x + slant * L * 8, y + L);
      }
      ctx.stroke();
      if (c.weather === 'saganak') { ctx.fillStyle = 'rgba(30,40,60,0.12)'; ctx.fillRect(0, 0, W, H); }
    } else if (c.weather === 'kar') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const q of this.wx) { ctx.beginPath(); ctx.arc(q.x * W, q.y * H, (1 + q.l * 2) * this.dpr, 0, 7); ctx.fill(); }
    } else if (c.weather === 'sis') {
      // uzak taraf (tribün/kale arkası) daha sisli + yavaş sürüklenen sis bantları
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(205,210,216,0.62)'); g.addColorStop(0.45, 'rgba(205,210,216,0.3)'); g.addColorStop(1, 'rgba(205,210,216,0.18)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 4; i++) {
        const y = H * (0.15 + i * 0.22) + Math.sin(this.time * 0.2 + i) * H * 0.03;
        const x = ((this.time * 12 * (i % 2 ? 1 : -1) + i * 300) % (W * 1.5)) - W * 0.25;
        const bg = ctx.createRadialGradient(x, y, 0, x, y, W * 0.4);
        bg.addColorStop(0, 'rgba(225,228,232,0.22)'); bg.addColorStop(1, 'rgba(225,228,232,0)');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      }
    }
  }

  /** Kontrol edilen pozisyonu çizer. */
  drawMoment(st: MomentState, aim: { active: boolean; x: number; y: number; power: number; curve: number; chip: boolean; lift?: number; spin?: number } | null): void {
    const { ctx } = this;
    const [uc, ue] = this.col.userTeam === 'home' ? this.col.home : this.col.away;
    const [oc, oe] = this.col.userTeam === 'home' ? this.col.away : this.col.home;
    {
      const b = st.ball;
      const portrait = this.canvas.height > this.canvas.width * 1.05;
      let tx = b.x, ty = b.y, vis = portrait ? 30 : 44;
      if (st.net) { tx = (b.x + GOAL_C) / 2; ty = 3; vis *= 0.8; }
      else if (st.kind === 'penalty' || st.kind === 'freekick') { tx = (b.x + GOAL_C) / 2; ty = b.y * 0.5 + 0.5; vis = Math.max(vis, Math.min(60, Math.hypot(b.x - GOAL_C, b.y) * 1.6 + 12)); }
      else if (st.kind === 'header') { const ct = st.crossTarget ?? st.user; tx = (b.x + ct.x * 2) / 3; ty = (b.y + ct.y * 2) / 3 - 2; vis *= 1.1; }
      else { ty = Math.min(b.y - 3, b.y * 0.55 + 1); tx = b.x * 0.8 + GOAL_C * 0.2; }
      this.follow(tx, ty, vis, st.t < 0.05);
    }
    const s = this.s;
    const shake = st.shake * s * 0.4;
    ctx.save();
    if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    this.drawWorld();
    if (st.net) this.drawNetBulge(st.net);
    // ofsayt çizgisi ipucu (hafif)
    if (st.kind === 'open') {
      const ys = [...st.defs.map((d) => d.y), st.gk.y].sort((a, b) => a - b);
      const ly = ys[1] ?? ys[0];
      ctx.strokeStyle = 'rgba(120,200,255,0.25)';
      ctx.setLineDash([s * 0.6, s * 0.6]);
      const o1 = this.P(0, ly), o2 = this.P(68, ly);
      ctx.beginPath(); ctx.moveTo(o1.x, o1.y); ctx.lineTo(o2.x, o2.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    // uzaktan yakına sıralı çizim (derinlik)
    const list: [Ent, () => void][] = [
      ...st.defs.map((d) => [d, () => this.drawPlayer(d, oc, oe)] as [Ent, () => void]),
      [st.gk, () => this.drawPlayer(st.gk, GK_KIT[0], GK_KIT[1])],
      ...st.mates.map((m, i) => [m, () => this.drawPlayer(m, uc, ue, false, `${i + 1} · ${m.name}`)] as [Ent, () => void]),
      [st.user, () => this.drawPlayer(st.user, uc, ue, !this.takerLabel, this.takerLabel ?? (this.armband ? 'SEN ©' : 'SEN'))],
    ];
    list.sort((a, b) => a[0].y - b[0].y).forEach(([, f]) => f());
    // ortanın düşeceği yer
    if (st.kind === 'header' && st.crossTarget && st.ball.kind === 'cross') {
      const pq = this.P(st.crossTarget.x, st.crossTarget.y);
      const cx = pq.x, cy = pq.y;
      const u = Math.max(pq.k, 10 * this.dpr);
      const pr = u * (1.3 + 0.25 * Math.sin(this.time * 8));
      ctx.fillStyle = 'rgba(255,61,127,0.25)';
      ctx.beginPath(); ctx.arc(cx, cy, pr, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ff3d7f';
      ctx.lineWidth = Math.max(2 * this.dpr, u * 0.2);
      ctx.beginPath(); ctx.arc(cx, cy, pr, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - pr * 0.5, cy); ctx.lineTo(cx + pr * 0.5, cy); ctx.moveTo(cx, cy - pr * 0.5); ctx.lineTo(cx, cy + pr * 0.5); ctx.stroke();
    }
    // kafa nişanı
    if (st.kind === 'header') {
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = 2;
      const ph = this.P(st.headerAim.x, 0, st.headerAim.z);
      const hx = ph.x, hy = ph.y;
      ctx.beginPath(); ctx.moveTo(hx - s * 0.6, hy); ctx.lineTo(hx + s * 0.6, hy); ctx.moveTo(hx, hy - s * 0.6); ctx.lineTo(hx, hy + s * 0.6); ctx.stroke();
    }
    if (st.kickFx) this.drawKickFx(st.kickFx);
    const bsp = Math.hypot(st.ball.vx, st.ball.vy);
    this.ballSpin += bsp * 0.016 * (st.ball.owner ? 0.5 : 1);
    const showTrail = st.ball.kind === 'shot' || st.ball.kind === 'header' || !!st.net;
    this.drawBall(st.ball.x, st.ball.y, st.ball.z, showTrail ? st.trail : undefined, this.ballSpin, st.ball.kind === 'header' ? 0.7 : Math.max(0, Math.min(1, (bsp - 18) / 10)));
    if (aim && aim.active) this.drawAim(st, aim);
    else if (this.hint && !st.done && !st.ball.kind && st.ball.owner === st.user && st.t < 6) this.drawHint(st);
    if (st.moveTarget) {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.5;
      const pm = this.P(st.moveTarget.x, st.moveTarget.y);
      ctx.beginPath(); ctx.ellipse(pm.x, pm.y, pm.k * 0.6, pm.k * 0.3, 0, 0, 7); ctx.stroke();
    }
    this.drawParticles();
    this.drawInvader();
    this.drawWeatherFx();
    ctx.restore();
    if (st.net && st.goalLabel) this.drawGoalBanner(st.goalLabel, st.net.t);
  }

  /** Hayalet parmak: toptan kaleye doğru sürükleme hareketini gösterir. */
  private drawHint(st: MomentState): void {
    const { ctx } = this;
    const pb = this.P(st.ball.x, st.ball.y), pt = this.P(GOAL_C, 1);
    const u = Math.min(22 * this.dpr, Math.max(pb.k, 10 * this.dpr));
    const bx = pb.x, by = pb.y;
    const tx = pt.x, ty = pt.y;
    const dx = tx - bx, dy = ty - by, L = Math.hypot(dx, dy) || 1;
    const len = Math.min(L * 0.7, u * 9);
    const ex = bx + (dx / L) * len, ey = by + (dy / L) * len;
    const k = (this.time % 1.6) / 1.6;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2 * this.dpr, u * 0.22);
    ctx.setLineDash([u * 0.6, u * 0.45]);
    ctx.lineDashOffset = -this.time * u * 3;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);
    const fx = bx + (ex - bx) * k, fy = by + (ey - by) * k;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(fx, fy, u * 0.75, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ff3d7f';
    ctx.lineWidth = Math.max(2, u * 0.18);
    ctx.stroke();
    const txt = 'Topu kaleye sürükle';
    ctx.font = `700 ${Math.round(Math.max(12 * this.dpr, u * 0.9))}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(txt).width + u;
    const lx = Math.min(Math.max(bx, tw / 2 + 4), this.canvas.width - tw / 2 - 4), ly = by + u * 3.2;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(lx - tw / 2, ly - u * 0.8, tw, u * 1.6);
    ctx.fillStyle = '#fff';
    ctx.fillText(txt, lx, ly);
    ctx.restore();
  }

  /** Nişan: topun izleyeceği yol (havadaki yay + yerdeki gölgesi) ve güç göstergesi. */
  private drawAim(st: MomentState, aim: { x: number; y: number; power: number; curve: number; chip: boolean; lift?: number; spin?: number }): void {
    const { ctx, s } = this;
    const bx = st.ball.x, by = st.ball.y;
    if (this.tense > 0) aim = { ...aim, x: aim.x + (Math.random() - 0.5) * this.tense * 1.2, y: aim.y + (Math.random() - 0.5) * this.tense * 1.2 };
    const pts = predictShot(st, { dirX: aim.x - bx, dirY: aim.y - by, power: aim.power, curve: aim.curve, chip: aim.chip, lift: aim.lift, spin: aim.spin });
    const col = aim.power > 0.85 ? '#ff4d4d' : aim.power > 0.55 ? '#ffd400' : '#7CFC8A';
    const n = pts.length;
    // yerdeki gölge yolu
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = Math.max(2 * this.dpr, s * 0.12);
    ctx.setLineDash([s * 0.5, s * 0.35]);
    ctx.beginPath();
    pts.forEach((p, i) => { const q = this.P(p.x, p.y, 0); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
    ctx.stroke();
    ctx.setLineDash([]);
    // havadaki yay: noktalar, uzaklaştıkça solar
    for (let i = 0; i < n; i += 3) {
      const p = pts[i];
      const a = Math.max(0.15, 1 - i / n);
      ctx.globalAlpha = a;
      ctx.fillStyle = col;
      const q = this.P(p.x, p.y, p.z);
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(2.2 * this.dpr, q.k * 0.13), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // hedef işareti (kale çizgisine/son noktaya)
    const e = pts[n - 1];
    const pe = this.P(e.x, e.y, e.z);
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(2 * this.dpr, pe.k * 0.12);
    ctx.beginPath(); ctx.arc(pe.x, pe.y, Math.max(6 * this.dpr, pe.k * 0.55), 0, 7); ctx.stroke();
    // güç çubuğu (topun yanında)
    const pb = this.P(bx, by, 0);
    const gx = pb.x + Math.max(16 * this.dpr, pb.k * 1.2), gy = pb.y - pb.k * 0.2;
    const gh = Math.max(46 * this.dpr, Math.min(90 * this.dpr, pb.k * 2.8)), gw = Math.max(8 * this.dpr, Math.min(16 * this.dpr, pb.k * 0.35));
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(gx, gy - gh, gw, gh);
    const pg = ctx.createLinearGradient(0, gy, 0, gy - gh);
    pg.addColorStop(0, '#7CFC8A'); pg.addColorStop(0.6, '#ffd400'); pg.addColorStop(1, '#ff4d4d');
    ctx.fillStyle = pg; ctx.fillRect(gx, gy - gh * aim.power, gw, gh * aim.power);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(gx, gy - gh, gw, gh);
  }


  /** Maç akışı sırasında (kontrol dışı) temsili oyun görünümü. */
  drawOverview(phase: number, homeAttacking: boolean): void {
    this.camOff();
    this.drawStadium();
    this.drawPitch();
    const { ctx, s } = this;
    const atk = homeAttacking ? this.col.home : this.col.away;
    const def = homeAttacking ? this.col.away : this.col.home;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x = 8 + (52 / (n - 1)) * i + Math.sin(phase * 0.7 + i) * 3;
      const y = 20 + Math.cos(phase * 0.5 + i * 1.3) * 6 + (i % 2) * 8;
      this.drawPlayer({ x, y, num: [9, 10, 7, 11, 8, 6, 4][i], stun: 0 } as Ent, atk[0], atk[1]);
      this.drawPlayer({ x: x + Math.sin(phase + i) * 1.5, y: y - 3 - (i % 3), num: [4, 5, 3, 2, 6, 8, 10][i], stun: 0 } as Ent, def[0], def[1]);
    }
    this.drawPlayer({ x: GOAL_C + Math.sin(phase) * 2, y: 1.2, num: 1, stun: 0 } as Ent, '#1fb5a8', '#0b4a44');
    const bi = Math.floor(phase / 1.4) % n;
    const bx = 8 + (52 / (n - 1)) * bi + Math.sin(phase * 0.7 + bi) * 3;
    this.drawBall(bx + 0.8, 20 + Math.cos(phase * 0.5 + bi * 1.3) * 6 + (bi % 2) * 8 - 0.8, 0);
    this.drawParticles();
    this.drawInvader();
    this.drawWeatherFx();
    void ctx; void s;
  }

  /** VAR donmuş karesi: hücum/savunma oyuncuları, ofsayt çizgileri, temas noktası büyüteci. */
  drawVar(scene: VarScene, progress: number, attackSide: 'home' | 'away'): void {
    this.camOff();
    const { ctx, s } = this;
    this.drawPitch();
    ctx.fillStyle = 'rgba(10,20,40,0.45)';
    ctx.fillRect(this.X(-1.6), this.Y(-1.6), 71.2 * s, 47 * s);
    const [ac, ae] = attackSide === 'home' ? this.col.home : this.col.away;
    const [dc, de] = attackSide === 'home' ? this.col.away : this.col.home;
    scene.defenders.forEach((p, i) => this.drawPlayer({ x: p.x, y: p.y, num: i + 2, stun: 0 } as Ent, i === scene.defenders.length - 1 ? '#1fb5a8' : dc, de));
    scene.attackers.forEach((p, i) => this.drawPlayer({ x: p.x, y: p.y, num: i + 9, stun: 0 } as Ent, ac, ae));
    this.drawBall(scene.ball.x, scene.ball.y, 0);
    if (scene.lineY && progress > 0.25) {
      const a = Math.min(1, (progress - 0.25) * 3);
      const draw = (y: number, c: string, label: string) => {
        ctx.strokeStyle = c;
        ctx.globalAlpha = a;
        ctx.lineWidth = Math.max(2, s * 0.22);
        ctx.beginPath(); ctx.moveTo(this.X(-1.5), this.Y(y)); ctx.lineTo(this.X(69.5), this.Y(y)); ctx.stroke();
        ctx.fillStyle = c;
        ctx.font = `700 ${Math.max(10, s * 0.9)}px system-ui`;
        ctx.textAlign = 'left';
        ctx.fillText(label, this.X(0.5), this.Y(y) - s * 0.5);
        ctx.globalAlpha = 1;
      };
      draw(scene.lineY.defender, '#3da9ff', 'Son savunmacı');
      draw(scene.lineY.attacker, '#ff4d6d', 'Hücumcu');
    } else if (!scene.lineY && progress > 0.25) {
      const r = s * (3 + Math.sin(this.time * 4) * 0.3);
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = Math.max(2, s * 0.25);
      ctx.beginPath(); ctx.arc(this.X(scene.focus.x), this.Y(scene.focus.y), r, 0, 7); ctx.stroke();
    }
    // tarama çizgisi (kamera hissi)
    const scanY = this.Y(-1.6) + ((this.time * 0.4) % 1) * 47 * s;
    ctx.fillStyle = 'rgba(120,200,255,0.10)';
    ctx.fillRect(this.X(-1.6), scanY, 71.2 * s, s * 1.2);
  }
}

const FAN_SKINS = ['#f1c9a5', '#e0ac85', '#c68863', '#9a6542', '#6e4529'];
const SKINS = ['#f1c9a5', '#e0ac85', '#c68863', '#9a6542', '#6e4529', '#f5d3b8'];
const HAIRS = ['#1d1612', '#3b2618', '#6b4423', '#c9a24a', '#151515', '#8a3b1d', '#d8d2c4'];

function mulberry(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function shade(hex: string, k: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const lighten = (hex: string, k: number) => shade(hex, k);
const darken = (hex: string, k: number) => shade(hex, -k);
let grassPat: CanvasPattern | null = null;
function grassPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (grassPat) return grassPat;
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  const g = c.getContext('2d');
  if (!g) return null;
  let seed = 99;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * 192, y = rnd() * 192, l = 2 + rnd() * 4;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.07)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 1.5, y - l); g.stroke();
  }
  for (let i = 0; i < 14; i++) {
    const x = rnd() * 192, y = rnd() * 192, r = 12 + rnd() * 30;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,200,0.05)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grassPat = ctx.createPattern(c, 'repeat');
  return grassPat;
}
