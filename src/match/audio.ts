/**
 * TRİBÜN SESİ — tamamen çevrimdışı, ses dosyası kullanmadan Web Audio ile sentezlenir.
 *  - Uğultu: filtrelenmiş kahverengi gürültü; şiddeti gerilim (son dakikalar, yakın skor, önem) ile artar
 *  - Gol kükremesi, "uuuh" (kaçan fırsat), ıslık (aleyhte karar), hakem düdüğü
 *  - Ritmik tezahürat: davul vuruşları + nabız gibi yükselen uğultu
 */
export class CrowdAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bed: GainNode | null = null;
  private bedFilter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private chantT = 0;
  muted = false;
  level = 0.3;

  /** Kullanıcı etkileşiminden sonra çağrılmalı (tarayıcı otomatik oynatma kuralı). */
  start(): void {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      this.noise = buf;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(ctx.destination);
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      this.bedFilter = ctx.createBiquadFilter();
      this.bedFilter.type = 'bandpass'; this.bedFilter.frequency.value = 500; this.bedFilter.Q.value = 0.6;
      this.bed = ctx.createGain();
      this.bed.gain.value = 0.15;
      src.connect(this.bedFilter).connect(this.bed).connect(this.master);
      src.start();
    } catch { this.ctx = null; }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.1);
  }

  /** Her karede: 0–1 gerilim. */
  update(dt: number, tension: number, chanting: boolean): void {
    if (!this.ctx || !this.bed || !this.bedFilter) return;
    this.level += (tension - this.level) * Math.min(1, dt * 0.8);
    const t = this.ctx.currentTime;
    this.bed.gain.setTargetAtTime(0.08 + this.level * 0.35, t, 0.25);
    this.bedFilter.frequency.setTargetAtTime(380 + this.level * 520, t, 0.3);
    if (chanting) {
      this.chantT += dt;
      if (this.chantT > 0.62) { this.chantT = 0; this.drum(0.35 + this.level * 0.4); }
    }
  }

  private burst(dur: number, gain: number, f0: number, f1: number, q = 0.8): void {
    if (!this.ctx || !this.noise || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.linearRampToValueAtTime(f1, t + dur * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.1);
  }

  roar(): void { this.burst(4.2, 1.1, 600, 1100, 0.5); this.burst(3.5, 0.5, 1500, 1900, 1.2); }
  groan(): void { this.burst(1.6, 0.55, 700, 300, 1.4); }
  whistles(): void {
    if (!this.ctx || !this.master) return;
    for (let i = 0; i < 14; i++) this.tone(2400 + Math.random() * 1600, 0.4 + Math.random() * 0.5, 0.025, Math.random() * 0.6, 'sine');
  }
  referee(n = 1, long = false): void {
    for (let i = 0; i < n; i++) this.tone(3150, long && i === n - 1 ? 0.9 : 0.22, 0.12, i * 0.32, 'square', 3300);
  }
  drum(gain: number): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(gain * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.3);
  }
  private tone(freq: number, dur: number, gain: number, delay: number, type: OscillatorType, freq2?: number): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freq2) { const lfo = ctx.createOscillator(); const lg = ctx.createGain(); lfo.frequency.value = 28; lg.gain.value = freq2 - freq; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + dur); }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  stop(): void {
    try { void this.ctx?.close(); } catch { /* yok say */ }
    this.ctx = null;
  }
}
