/**
 * Harbor sound, synthesized live with the Web Audio API (no audio files, so nothing to license).
 *  - waves(): soft surf. Filtered noise with slow, randomly timed swells panned across the stereo field.
 *  - lamp(on): a heavy mechanical switch, then the lamp warming up (or cooling down).
 * Browsers only allow audio after a user gesture, so nothing plays until start() is called from a click.
 */
export class HarborAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private swellTimer: ReturnType<typeof setTimeout> | null = null;
  private hum: { osc: OscillatorNode[]; gain: GainNode } | null = null;
  private _muted = false;

  get muted() {
    return this._muted;
  }

  /** Call from a user gesture. Safe to call repeatedly. */
  start() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this._muted ? 0 : 0.9;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 3;
      this.master.connect(comp).connect(this.ctx.destination);
      this.noise = this.makeNoise(4);
      this.startSurf();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this._muted = m;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.15);
  }

  dispose() {
    if (this.swellTimer) clearTimeout(this.swellTimer);
    void this.ctx?.close();
    this.ctx = null;
  }

  // ------------------------------------------------------------ building blocks
  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      // pink-ish noise (Paul Kellet's filter): fuller and softer than white noise, like water
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    }
    return buf;
  }

  private noiseSource() {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random() * 2;
    return src;
  }

  /** A low, constant wash plus individual swells that rise and break. */
  private startSurf() {
    const ctx = this.ctx!;
    // distant bed
    const bed = this.noiseSource();
    const bedLp = ctx.createBiquadFilter();
    bedLp.type = "lowpass";
    bedLp.frequency.value = 420;
    const bedGain = ctx.createGain();
    bedGain.gain.value = 0;
    bedGain.gain.setTargetAtTime(0.16, ctx.currentTime, 1.5);
    bed.connect(bedLp).connect(bedGain).connect(this.master!);
    bed.start();
    // slow breathing on the bed
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain).connect(bedGain.gain);
    lfo.start();

    const swell = () => {
      if (!this.ctx) return;
      const t = ctx.currentTime + 0.05;
      const rise = 1.6 + Math.random() * 1.4;
      const fall = 2.6 + Math.random() * 2.2;
      const peak = 0.16 + Math.random() * 0.14;
      const src = this.noiseSource();
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 0.4;
      lp.frequency.setValueAtTime(280, t);
      lp.frequency.exponentialRampToValueAtTime(1500 + Math.random() * 900, t + rise); // the break brightens
      lp.frequency.exponentialRampToValueAtTime(300, t + rise + fall);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + rise);
      g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(Math.random() * 1.2 - 0.6, t);
      pan.pan.linearRampToValueAtTime(Math.random() * 1.2 - 0.6, t + rise + fall);
      src.connect(lp).connect(g).connect(pan).connect(this.master!);
      src.start(t);
      src.stop(t + rise + fall + 0.1);
      this.swellTimer = setTimeout(swell, (rise + fall * 0.55 + Math.random() * 2.5) * 1000);
    };
    this.swellTimer = setTimeout(swell, 600);
  }

  /** Heavy brass switch, then the lamp warming up (on) or ticking as it cools (off). */
  lamp(on: boolean) {
    this.start();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + 0.01;

    // 1. the switch: a sharp click (band-passed noise burst) and a low mechanical thunk
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = on ? 2600 : 2100;
    bp.Q.value = 1.4;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.9, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    clickSrc.connect(bp).connect(cg).connect(this.master);
    clickSrc.start(t, Math.random());
    clickSrc.stop(t + 0.06);

    const thunk = ctx.createOscillator();
    thunk.type = "sine";
    thunk.frequency.setValueAtTime(on ? 150 : 120, t);
    thunk.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.55, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    thunk.connect(tg).connect(this.master);
    thunk.start(t);
    thunk.stop(t + 0.2);

    if (on) {
      // 2. ignition: a soft airy whoomp as the lamp catches
      const air = ctx.createBufferSource();
      air.buffer = this.noise;
      const alp = ctx.createBiquadFilter();
      alp.type = "lowpass";
      alp.frequency.setValueAtTime(200, t + 0.08);
      alp.frequency.exponentialRampToValueAtTime(1200, t + 0.35);
      alp.frequency.exponentialRampToValueAtTime(250, t + 1.2);
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(0.0001, t + 0.08);
      ag.gain.exponentialRampToValueAtTime(0.32, t + 0.3);
      ag.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      air.connect(alp).connect(ag).connect(this.master);
      air.start(t + 0.08, Math.random());
      air.stop(t + 1.4);
      // 3. a warm, very quiet hum that settles while the light is on
      this.stopHum(t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.05, t + 0.9);
      gain.gain.setTargetAtTime(0.018, t + 1.2, 1.2);
      const osc = [110, 220.4, 330.9].map((f, i) => {
        const o = ctx.createOscillator();
        o.type = i === 0 ? "sine" : "triangle";
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = [1, 0.25, 0.08][i];
        o.connect(og).connect(gain);
        o.start(t + 0.1);
        return o;
      });
      gain.connect(this.master);
      this.hum = { osc, gain };
    } else {
      this.stopHum(t);
      // cooling ticks
      for (let i = 0; i < 3; i++) {
        const at = t + 0.35 + i * (0.22 + Math.random() * 0.25);
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 3800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.12 - i * 0.03, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.02);
        s.connect(f).connect(g).connect(this.master);
        s.start(at, Math.random());
        s.stop(at + 0.03);
      }
    }
  }

  // ------------------------------------------------------------ the "Without Lighthouse" story
  private env(g: GainNode, t: number, attack: number, hold: number, release: number, peak: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  }

  private noiseThrough(type: BiquadFilterType, freq: number, q: number, t: number, dur: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random() * 2);
    src.stop(t + dur + 0.1);
    return { f, g };
  }

  /** Stone grinding down into the sea. */
  rumble(seconds = 4.5) {
    this.start();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + 0.02;
    const { g } = this.noiseThrough("lowpass", 150, 0.7, t, seconds);
    this.env(g, t, 0.6, seconds - 1.8, 1.2, 0.85);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(42, t);
    o.frequency.linearRampToValueAtTime(30, t + seconds);
    const og = ctx.createGain();
    this.env(og, t, 0.8, seconds - 2, 1.2, 0.4);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + seconds + 0.1);
  }

  /** A liner's steam whistle: a clean, steady chord heard across open water. */
  horn(seconds = 2.8) {
    this.start();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + 0.02;
    const end = t + seconds + 1.6;
    // Distance: a soft echo off the water, darker on every repeat.
    const out = ctx.createGain();
    out.gain.value = 1;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.34;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const damp = ctx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 900;
    out.connect(this.master);
    out.connect(delay).connect(damp).connect(fb).connect(delay);
    damp.connect(this.master);
    const g = ctx.createGain();
    this.env(g, t, 0.45, seconds, 1.1, 0.11);
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 1400;
    tone.Q.value = 0.5;
    tone.connect(g).connect(out);
    // Three steady voices (A minor-ish chord). Sines plus a few soft
    // harmonics: no buzz, no wobble, so it reads as a whistle, not a rasp.
    const voices: [number, number][] = [
      [220, 1],
      [261.6, 0.8],
      [329.6, 0.6],
    ];
    const real = new Float32Array([0, 1, 0.42, 0.22, 0.1, 0.05]);
    const wave = ctx.createPeriodicWave(real, new Float32Array(real.length));
    for (const [f, level] of voices) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(wave);
      // Steam whistles scoop up into pitch as the valve opens.
      o.frequency.setValueAtTime(f * 0.94, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.35);
      const vg = ctx.createGain();
      vg.gain.value = level;
      o.connect(vg).connect(tone);
      o.start(t);
      o.stop(end);
    }
    // A thin hiss of steam on top.
    const { g: steam } = this.noiseThrough("bandpass", 1800, 1.4, t, seconds + 1.2);
    this.env(steam, t, 0.25, seconds, 0.9, 0.025);
  }

  /** Steel meeting ice: a heavy thump, a long tearing scrape and cracking ice. */
  impact() {
    this.start();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + 0.01;
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(75, t);
    thump.frequency.exponentialRampToValueAtTime(26, t + 0.9);
    const tg = ctx.createGain();
    this.env(tg, t, 0.01, 0.05, 1.4, 1.0);
    thump.connect(tg).connect(this.master);
    thump.start(t);
    thump.stop(t + 1.6);
    const { f: cf, g: cg } = this.noiseThrough("bandpass", 520, 0.9, t, 2.6);
    cf.frequency.setValueAtTime(900, t);
    cf.frequency.exponentialRampToValueAtTime(260, t + 2.4);
    this.env(cg, t, 0.02, 0.4, 2.0, 0.9);
    const scr = ctx.createOscillator();
    scr.type = "sawtooth";
    scr.frequency.setValueAtTime(430, t + 0.1);
    scr.frequency.exponentialRampToValueAtTime(150, t + 2.2);
    const sb = ctx.createBiquadFilter();
    sb.type = "bandpass";
    sb.frequency.value = 820;
    sb.Q.value = 5;
    const sg = ctx.createGain();
    this.env(sg, t + 0.1, 0.15, 1.0, 1.1, 0.12);
    scr.connect(sb).connect(sg).connect(this.master);
    scr.start(t + 0.1);
    scr.stop(t + 2.6);
    for (let i = 0; i < 12; i++) this.tick(t + 0.2 + Math.random() * 1.6, 2400 + Math.random() * 2000, 0.25);
  }

  /** The hull groaning as the ship lists: a deep pure tone and creaking steel. */
  groan(seconds = 3.5) {
    this.start();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + 0.02;
    // Two close sines beat slowly against each other: a deep, even moan.
    for (const [f0, f1] of [
      [58, 49],
      [59.3, 50.1],
    ]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f1, t + seconds);
      const g = ctx.createGain();
      this.env(g, t, 0.9, seconds - 1.7, 0.8, 0.22);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + seconds + 0.1);
    }
    // Steel under strain: narrow, slowly sliding resonances.
    for (let i = 0; i < 2; i++) {
      const at = t + 0.3 + i * (seconds * 0.4);
      const len = 1.1 + Math.random() * 0.5;
      const { f, g } = this.noiseThrough("bandpass", 520, 18, at, len);
      const start = 640 - i * 120;
      f.frequency.setValueAtTime(start, at);
      f.frequency.exponentialRampToValueAtTime(start * 0.72, at + len);
      this.env(g, at, 0.25, len - 0.6, 0.35, 0.5);
    }
  }

  /** The hull snapping in two. */
  crack() {
    this.start();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + 0.01;
    const { g } = this.noiseThrough("highpass", 700, 0.6, t, 0.6);
    this.env(g, t, 0.005, 0.03, 0.45, 0.8);
    const { g: low } = this.noiseThrough("lowpass", 220, 0.7, t, 2.2);
    this.env(low, t, 0.05, 0.4, 1.6, 0.7);
    this.groan(3);
  }

  /** Something falling into the water. */
  splash(level = 0.18) {
    this.start();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + Math.random() * 0.08;
    const { f, g } = this.noiseThrough("lowpass", 1800, 0.6, t, 0.6);
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(350, t + 0.45);
    this.env(g, t, 0.01, 0.04, 0.4, level);
  }

  private tick(at: number, freq: number, level: number) {
    const { g } = this.noiseThrough("highpass", freq, 0.7, at, 0.05);
    this.env(g, at, 0.002, 0.005, 0.03, level);
  }

  private stopHum(t: number) {
    if (!this.hum) return;
    const { osc, gain } = this.hum;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0.0001, t, 0.25);
    osc.forEach((o) => o.stop(t + 1.5));
    this.hum = null;
  }
}
