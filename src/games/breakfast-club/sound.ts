/** Short synthesized sounds; there are no sound files. While sound is off, no audio exists at all. */
export class Sound {
  private ctx: AudioContext | null = null;
  private enabled = true;

  get on(): boolean {
    return this.enabled;
  }
  /** Call from a tap or key press: browsers only allow sound to start there. */
  unlock(): void {
    if (!this.enabled) return;
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume().catch(() => undefined);
    } catch {
      this.ctx = null;
    }
  }
  /** Off closes the audio device at once, which also cuts any sound still playing. */
  set(on: boolean): void {
    this.enabled = on;
    if (on) this.unlock();
    else this.close();
  }
  play(
    freq: number,
    secs = 0.08,
    wave: OscillatorType = "square",
    volume = 0.05,
    to = freq * 0.5,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + secs);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + secs);
  }
  close(): void {
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }
}
