import { GOAL_L, GOAL_R, GOAL_C, type MomentState, type Ent } from './moment';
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
    if (this.builtFor !== VY1) { this.fans = []; this.seats = []; this.buildCrowd(); this.builtFor = VY1; }
    this.s = Math.min(W / VW, H / VH);
    this.ox = (W - VW * this.s) / 2;
    this.oy = (H - VH * this.s) / 2;
  }

  X = (x: number) => this.ox + (x - VX0) * this.s;
  Y = (y: number) => this.oy + (y - VY0) * this.s;
  /** Ekran (CSS px) → dünya koordinatı */
  toWorld(cx: number, cy: number): { x: number; y: number } {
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
    // kale + ağ
    const gx = this.X(GOAL_L), gy = this.Y(-1.8), gw = (GOAL_R - GOAL_L) * s, gh = 1.8 * s;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 14; i++) { ctx.beginPath(); ctx.moveTo(gx + (gw / 14) * i, gy); ctx.lineTo(gx + (gw / 14) * i, gy + gh); ctx.stroke(); }
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(gx, gy + (gh / 4) * i); ctx.lineTo(gx + gw, gy + (gh / 4) * i); ctx.stroke(); }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(2, s * 0.25);
    ctx.beginPath(); ctx.moveTo(gx, this.Y(0)); ctx.lineTo(gx, gy); ctx.lineTo(gx + gw, gy); ctx.lineTo(gx + gw, this.Y(0)); ctx.stroke();
  }

  drawParticles(): void {
    const { ctx } = this;
    for (const p of this.parts) {
      const a = 1 - p.life / p.max;
      if (p.kind === 'smoke') {
        ctx.fillStyle = hexA(p.c, 0.22 * a);
        ctx.beginPath(); ctx.arc(this.X(p.x), this.Y(p.y), p.r * this.s, 0, 7); ctx.fill();
      } else if (p.kind === 'flare') {
        const fl = 0.6 + Math.random() * 0.4;
        const g = ctx.createRadialGradient(this.X(p.x), this.Y(p.y), 0, this.X(p.x), this.Y(p.y), this.s * 1.6 * fl);
        g.addColorStop(0, 'rgba(255,255,220,0.95)');
        g.addColorStop(0.3, hexA(p.c, 0.85));
        g.addColorStop(1, hexA(p.c, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(this.X(p.x), this.Y(p.y), this.s * 1.6 * fl, 0, 7); ctx.fill();
      } else {
        ctx.fillStyle = p.c;
        ctx.fillRect(this.X(p.x), this.Y(p.y), this.s * 0.4, this.s * 0.25);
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
    ctx.beginPath(); ctx.arc(this.X(x), this.Y(y), s * 0.7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${Math.max(9, s * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, this.X(x), this.Y(y - 1.4));
  }

  drawPlayer(e: Ent, fill: string, edge: string, highlight = false, label?: string): void {
    const { ctx } = this;
    // küçük ekranlarda oyuncular en az ~7 CSS px, kontrol ettiğin oyuncu ~10 CSS px ölçekle çizilir
    // oyuncular gerçek boyutun ~1.6 katı çizilir (okunurluk); küçük ekranda alt sınır var
    const s = highlight ? Math.max(this.s * 1.75, 12 * this.dpr) : Math.max(this.s * 1.6, 9 * this.dpr);
    const x = this.X(e.x), y = this.Y(e.y);
    if (highlight) {
      // telefonda da seçilsin: kalın parlayan halka + başının üstünde zıplayan ok
      const r = s * 1.5 + Math.sin(this.time * 6) * s * 0.14;
      ctx.fillStyle = 'rgba(255,212,0,0.18)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = s * 0.28;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
      const a = s * 0.8;
      const ay = y - s * 3.5 - Math.abs(Math.sin(this.time * 5)) * a * 0.6;
      ctx.fillStyle = '#ff3d7f';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - a, ay - a); ctx.lineTo(x + a, ay - a); ctx.lineTo(x, ay + a * 0.4); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    this.figure(e, x, y, s, e.stun > 0 ? '#8a8a8a' : fill, edge, highlight);
    if (label) {
      ctx.font = `600 ${Math.max(9, s * 0.78)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const tw = ctx.measureText(label).width + 8;
      ctx.fillRect(x - tw / 2, y - s * 2.6, tw, s * 1.1);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x, y - s * 2.05);
    }
  }

  /**
   * Üstten görünen insan figürü: bacaklar (şort + tozluk + krampon), sallanan kollar, gövde (forma),
   * kafa (ten rengi) ve saç. Hıza göre koşu animasyonu; özel hareketlerde poz değişir.
   */
  private figure(e: Ent, x: number, y: number, s: number, shirt: string, trim: string, user: boolean): void {
    const { ctx } = this;
    const sp = Math.hypot(e.vx || 0, e.vy || 0);
    if (sp > 0.4) e.face = Math.atan2(e.vy, e.vx);
    const ang = e.face ?? (e.side === 'att' ? -Math.PI / 2 : Math.PI / 2);
    const h = Math.abs(e.id * 2654435761) >>> 0;
    const skin = SKINS[h % SKINS.length];
    const hair = HAIRS[(h >>> 4) % HAIRS.length];
    const pose = e.pose && (e.poseT ?? 0) > 0 ? e.pose : null;
    const run = pose ? 0 : Math.min(1, sp / 5.5);
    const ph = this.time * (5 + sp * 1.7) + (h % 11);
    const sw = Math.sin(ph) * run;
    const R = s * 0.92;
    // gölge (zıplarken uzaklaşır)
    const lift = pose === 'header' || pose === 'bicycle' ? R * 0.5 : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(x + R * 0.3 + lift, y + R * 0.4 + lift, R * 0.85, R * 0.55, 0, 0, 7); ctx.fill();
    ctx.save();
    ctx.translate(x, y - lift);
    ctx.rotate(ang + Math.PI / 2); // yerel -y = bakış yönü
    if (pose === 'dive' || pose === 'slide') ctx.scale(0.8, 1.35); // yere uzanmış
    const shorts = trim;
    const sock = shirt;
    const limb = (x1: number, y1: number, x2: number, y2: number, w: number, c: string) => {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    };
    // bacaklar
    for (const side of [-1, 1]) {
      const off = side * R * 0.27;
      let fy = (side === -1 ? sw : -sw) * R * 0.85;
      let fx = off;
      if (pose === 'bicycle') { fy = side === -1 ? -R * 1.25 : -R * 0.5; fx = off * 0.6; }
      else if (pose === 'slide') { fy = side === -1 ? -R * 1.1 : R * 0.2; }
      else if (pose === 'skill') { fx = off + Math.sin(this.time * 18) * R * 0.35 * (side === -1 ? 1 : 0); fy = -R * 0.3; }
      else if (pose === 'celebrate') { fy = Math.sin(this.time * 14 + side) * R * 0.3; }
      limb(off, 0, (off + fx) / 2, fy * 0.5, R * 0.34, shorts);
      limb((off + fx) / 2, fy * 0.5, fx, fy, R * 0.26, sock);
      ctx.fillStyle = '#15171b';
      ctx.beginPath(); ctx.arc(fx, fy - Math.sign(fy || -1) * R * 0.08, R * 0.15, 0, 7); ctx.fill();
    }
    // kollar
    for (const side of [-1, 1]) {
      const sx = side * R * 0.6;
      let ex = side * R * 0.78, ey = (side === -1 ? -sw : sw) * R * 0.7;
      if (pose === 'header') { ex = side * R * 0.95; ey = R * 0.35; }
      else if (pose === 'bicycle') { ex = side * R * 1.1; ey = R * 0.1; }
      else if (pose === 'dive') { ex = side * R * 0.45; ey = -R * 0.95; }
      else if (pose === 'celebrate') { ex = side * R * 1.05; ey = -R * 0.75 - Math.abs(Math.sin(this.time * 10)) * R * 0.2; }
      limb(sx, 0, (sx + ex) / 2, ey / 2, R * 0.24, shirt); // kol (forma)
      limb((sx + ex) / 2, ey / 2, ex, ey, R * 0.19, e.side === 'gk' ? '#f2f2f2' : skin); // ön kol (kaleci eldiveni)
    }
    // gövde
    ctx.fillStyle = shirt;
    ctx.strokeStyle = trim;
    ctx.lineWidth = Math.max(1, R * 0.12);
    ctx.beginPath(); ctx.ellipse(0, 0, R * 0.66, R * 0.38, 0, 0, 7); ctx.fill(); ctx.stroke();
    if (user) {
      // kaptan / kontrol bandı: sol kolda pembe bant
      limb(-R * 0.62, -R * 0.05, -R * 0.62, R * 0.12, R * 0.3, '#ff3d7f');
    }
    // kafa + saç (saç kafanın arka yarısında)
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, -R * 0.08, R * 0.31, 0, 7); ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.arc(0, -R * 0.04, R * 0.3, -0.15, Math.PI + 0.15); ctx.fill();
    ctx.restore();
    // sırt numarası (her zaman okunur yönde)
    const nx = x - Math.cos(ang) * R * 0.38, ny = y - lift - Math.sin(ang) * R * 0.38;
    ctx.font = `800 ${Math.max(8, R * 0.62)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(1.5, R * 0.14);
    ctx.strokeStyle = luminance(shirt) > 0.55 ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.65)';
    ctx.strokeText(String(e.num), nx, ny);
    ctx.fillStyle = luminance(shirt) > 0.55 ? '#111' : '#fff';
    ctx.fillText(String(e.num), nx, ny);
  }

  drawBall(bx: number, by: number, bz: number, trail?: { x: number; y: number; z: number }[]): void {
    const { ctx, s } = this;
    if (trail && trail.length > 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = Math.max(1, s * 0.15);
      ctx.beginPath();
      trail.forEach((p, i) => (i ? ctx.lineTo(this.X(p.x), this.Y(p.y - p.z * 0.35)) : ctx.moveTo(this.X(p.x), this.Y(p.y - p.z * 0.35))));
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(this.X(bx), this.Y(by), s * 0.38, s * 0.24, 0, 0, 7); ctx.fill();
    const r = s * (0.36 + bz * 0.05);
    const cx = this.X(bx), cy = this.Y(by - bz * 0.35);
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    const snowBall = this.cond?.pitch === 'karli' || this.cond?.weather === 'kar';
    g.addColorStop(0, snowBall ? '#ffd08a' : '#ffffff'); g.addColorStop(1, snowBall ? '#ff7a1a' : '#bfc5cc');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#333'; ctx.lineWidth = 1; ctx.stroke();
  }

  /** Gece ışıkları, yağmur, kar ve sis katmanı (en üstte çizilir). */
  drawWeatherFx(): void {
    const c = this.cond;
    if (!c) return;
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    if (c.kickoff === 'gece' || c.kickoff === 'aksam') {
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
  drawMoment(st: MomentState, aim: { active: boolean; x: number; y: number; power: number; curve: number; chip: boolean } | null): void {
    const { ctx, s } = this;
    const [uc, ue] = this.col.userTeam === 'home' ? this.col.home : this.col.away;
    const [oc, oe] = this.col.userTeam === 'home' ? this.col.away : this.col.home;
    const shake = st.shake * s * 0.4;
    ctx.save();
    if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    this.drawStadium();
    this.drawPitch();
    // ofsayt çizgisi ipucu (hafif)
    if (st.kind === 'open') {
      const ys = [...st.defs.map((d) => d.y), st.gk.y].sort((a, b) => a - b);
      const ly = ys[1] ?? ys[0];
      ctx.strokeStyle = 'rgba(120,200,255,0.25)';
      ctx.setLineDash([s * 0.6, s * 0.6]);
      ctx.beginPath(); ctx.moveTo(this.X(0), this.Y(ly)); ctx.lineTo(this.X(68), this.Y(ly)); ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const d of st.defs) this.drawPlayer(d, oc, oe);
    this.drawPlayer(st.gk, '#1fb5a8', '#0b4a44');
    st.mates.forEach((m, i) => this.drawPlayer(m, uc, ue, false, `${i + 1} · ${m.name}`));
    this.drawPlayer(st.user, uc, ue, !this.takerLabel, this.takerLabel ?? (this.armband ? 'SEN ©' : 'SEN'));
    // ortanın düşeceği yer
    if (st.kind === 'header' && st.crossTarget && st.ball.kind === 'cross') {
      const cx = this.X(st.crossTarget.x), cy = this.Y(st.crossTarget.y);
      const u = Math.max(s, 10 * this.dpr);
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
      const hx = this.X(st.headerAim.x), hy = this.Y(-0.2);
      ctx.beginPath(); ctx.moveTo(hx - s * 0.6, hy); ctx.lineTo(hx + s * 0.6, hy); ctx.moveTo(hx, hy - s * 0.6); ctx.lineTo(hx, hy + s * 0.6); ctx.stroke();
    }
    this.drawBall(st.ball.x, st.ball.y, st.ball.z, st.ball.kind === 'shot' || st.ball.kind === 'header' ? st.trail : undefined);
    if (aim && aim.active) this.drawAim(st.ball.x, st.ball.y, aim);
    else if (this.hint && !st.done && !st.ball.kind && st.ball.owner === st.user && st.t < 6) this.drawHint(st);
    if (st.moveTarget) {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(this.X(st.moveTarget.x), this.Y(st.moveTarget.y), s * 0.5, 0, 7); ctx.stroke();
    }
    this.drawParticles();
    this.drawInvader();
    this.drawWeatherFx();
    ctx.restore();
  }

  /** Hayalet parmak: toptan kaleye doğru sürükleme hareketini gösterir. */
  private drawHint(st: MomentState): void {
    const { ctx } = this;
    const u = Math.max(this.s, 10 * this.dpr);
    const bx = this.X(st.ball.x), by = this.Y(st.ball.y);
    const tx = this.X(GOAL_C), ty = this.Y(1);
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

  private drawAim(bx: number, by: number, aim: { x: number; y: number; power: number; curve: number; chip: boolean }): void {
    const { ctx, s } = this;
    if (this.tense > 0) aim = { ...aim, x: aim.x + (Math.random() - 0.5) * this.tense * 1.2, y: aim.y + (Math.random() - 0.5) * this.tense * 1.2 };
    const dx = aim.x - bx, dy = aim.y - by;
    const L = Math.hypot(dx, dy) || 1;
    const len = 6 + aim.power * 22;
    const ex = bx + (dx / L) * len, ey = by + (dy / L) * len;
    const mx = (bx + ex) / 2 + (-dy / L) * aim.curve * len * 0.35;
    const my = (by + ey) / 2 + (dx / L) * aim.curve * len * 0.35;
    const col = aim.power > 0.85 ? '#ff4d4d' : aim.power > 0.55 ? '#ffd400' : '#7CFC8A';
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(3 * this.dpr, s * 0.3);
    ctx.setLineDash(aim.chip ? [s * 0.5, s * 0.4] : []);
    ctx.beginPath(); ctx.moveTo(this.X(bx), this.Y(by)); ctx.quadraticCurveTo(this.X(mx), this.Y(my), this.X(ex), this.Y(ey)); ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(this.Y(ey) - this.Y(my), this.X(ex) - this.X(mx));
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(this.X(ex) + Math.cos(ang) * s, this.Y(ey) + Math.sin(ang) * s);
    ctx.lineTo(this.X(ex) + Math.cos(ang + 2.5) * s, this.Y(ey) + Math.sin(ang + 2.5) * s);
    ctx.lineTo(this.X(ex) + Math.cos(ang - 2.5) * s, this.Y(ey) + Math.sin(ang - 2.5) * s);
    ctx.fill();
  }

  /** Maç akışı sırasında (kontrol dışı) temsili oyun görünümü. */
  drawOverview(phase: number, homeAttacking: boolean): void {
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
