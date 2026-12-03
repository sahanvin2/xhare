'use client';

/**
 * Procedural WebAudio synthesizer for Xhare Arcade games.
 * Uses a single shared AudioContext routed through a dynamics compressor
 * and warm tone shaping so every cue sounds crisp, musical, and never harsh.
 */

class XhareWebGameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private _muted = false;

  get muted(): boolean {
    return this._muted;
  }

  setMuted(next: boolean): void {
    this._muted = next;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(next ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
  }

  private ensure(): { ctx: AudioContext; out: AudioNode } | null {
    if (typeof window === 'undefined' || this._muted) return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.72;
      comp.connect(gain);
      gain.connect(this.ctx.destination);
      this.master = gain;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, out: this.master! };
  }

  private getNoise(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) {
      return this.noiseBuf;
    }
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
    return buf;
  }

  /** Soft marimba/rhodes tonal note with low-pass warmth and exponential release. */
  private tone(
    freq: number,
    delay: number,
    dur: number,
    opts: {
      type?: OscillatorType;
      vol?: number;
      slideTo?: number;
      cutoff?: number;
    } = {},
  ): void {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const start = ctx.currentTime + delay;
    const vol = opts.vol ?? 0.14;

    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slideTo), start + dur);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.cutoff ?? 2800, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  /** Short percussive wooden knock (filtered noise transient + hollow wood body). */
  private woodTap(delay: number, pitchHz: number, vol = 0.16): void {
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, out } = audio;
    const start = ctx.currentTime + delay;

    // Bandpass noise burst simulates wooden click against the board
    const src = ctx.createBufferSource();
    src.buffer = this.getNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(pitchHz * 3.1, start);
    bp.Q.value = 3.2;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.9, start);
    nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.028);

    src.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    src.start(start);
    src.stop(start + 0.032);

    // Resonant wood body thump
    this.tone(pitchHz, delay, 0.048, {
      type: 'sine',
      vol: vol * 0.75,
      slideTo: pitchHz * 0.68,
      cutoff: 1600,
    });
  }

  /** Realistic wooden cup shake & board tumble for Ludo dice rolls. */
  playDiceRoll(): void {
    try {
      const hits: Array<[number, number, number]> = [
        [0.0, 260, 0.14],
        [0.045, 340, 0.16],
        [0.088, 285, 0.15],
        [0.138, 390, 0.17],
        [0.185, 310, 0.13],
        [0.245, 235, 0.19], // Final solid board settle tap
      ];
      for (const [d, p, v] of hits) {
        this.woodTap(d, p + (Math.random() - 0.5) * 28, v);
      }
    } catch {}
  }

  /** Crisp ceramic/wooden piece placement or card flip. */
  playMove(): void {
    try {
      this.tone(420, 0, 0.065, { type: 'sine', vol: 0.14, slideTo: 540, cutoff: 2400 });
      this.woodTap(0, 320, 0.08);
    } catch {}
  }

  /** Punchy opponent token knockout, checkers jump, or card pair match. */
  playCapture(): void {
    try {
      this.tone(440, 0, 0.09, { type: 'triangle', vol: 0.17, slideTo: 660, cutoff: 3200 });
      this.tone(784, 0.06, 0.14, { type: 'sine', vol: 0.16, cutoff: 3600 });
    } catch {}
  }

  /** Rolled a 6, token reached Home, or streak combo sparkle. */
  playBonus(): void {
    try {
      [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
        this.tone(f, idx * 0.052, 0.18, { type: 'sine', vol: 0.12, cutoff: 4200 });
      });
    } catch {}
  }

  /** Food pickup, Pong goal, or Racing coin chime. */
  playPoint(): void {
    try {
      this.tone(740, 0, 0.085, { type: 'sine', vol: 0.13, cutoff: 3600 });
      this.tone(1108.73, 0.055, 0.14, { type: 'sine', vol: 0.14, cutoff: 4200 });
    } catch {}
  }

  /** Tight table-tennis paddle/wall pop or steer click. */
  playBounce(pitchMul = 1): void {
    try {
      const f = Math.max(220, Math.min(900, 480 * pitchMul));
      this.tone(f, 0, 0.042, { type: 'sine', vol: 0.12, slideTo: f * 0.72, cutoff: 2200 });
    } catch {}
  }

  /** Smooth damped low impact thud for crashes/misses (no harsh buzz). */
  playCrash(): void {
    try {
      const audio = this.ensure();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;

      this.tone(145, 0, 0.24, { type: 'sine', vol: 0.24, slideTo: 48, cutoff: 420 });
      const src = ctx.createBufferSource();
      src.buffer = this.getNoise(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, now);
      lp.frequency.exponentialRampToValueAtTime(110, now + 0.18);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      src.connect(lp);
      lp.connect(g);
      g.connect(out);
      src.start(now);
      src.stop(now + 0.22);
    } catch {}
  }

  /** Uplifting, warm studio victory fanfare. */
  playWin(): void {
    try {
      this.tone(130.81, 0, 0.28, { type: 'sine', vol: 0.18, slideTo: 98, cutoff: 600 });
      const melody = [523.25, 659.25, 783.99, 1046.5];
      melody.forEach((f, idx) => {
        this.tone(f, idx * 0.095, 0.34, { type: 'triangle', vol: 0.14, cutoff: 3400 });
      });
      // Lush final major-9th swell
      [523.25, 659.25, 783.99, 1174.66].forEach((f) => {
        this.tone(f, 0.4, 0.85, { type: 'sine', vol: 0.085, cutoff: 2800 });
      });
    } catch {}
  }

  /** Gentle, warm acoustic marimba sigh on defeat — never harsh or grating. */
  playLose(): void {
    try {
      const notes = [392.0, 349.23, 311.13, 261.63];
      notes.forEach((f, idx) => {
        this.tone(f, idx * 0.14, 0.36, { type: 'sine', vol: 0.13, cutoff: 1400 });
        this.tone(f * 0.5, idx * 0.14, 0.34, { type: 'triangle', vol: 0.05, cutoff: 700 });
      });
    } catch {}
  }

  /** Friendly balanced bell cadence on draw. */
  playDraw(): void {
    try {
      this.tone(440, 0, 0.24, { type: 'sine', vol: 0.12, cutoff: 2200 });
      this.tone(523.25, 0.16, 0.26, { type: 'sine', vol: 0.12, cutoff: 2400 });
      this.tone(587.33, 0.32, 0.42, { type: 'sine', vol: 0.11, cutoff: 2400 });
    } catch {}
  }
}

export const gameAudio = new XhareWebGameAudio();
