// Tiny WebAudio synth: every sound effect is generated, no audio files.

type Wave = OscillatorType;

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  enabled = true;

  /** Call from a user gesture so mobile browsers allow audio. */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: Wave, vol: number, slideTo?: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private noise(dur: number, vol: number, freq: number, type: BiquadFilterType = "bandpass", delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf || !this.enabled) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  click() {
    this.tone(520, 0.07, "square", 0.12, 760);
  }
  tick() {
    this.tone(440, 0.14, "square", 0.2);
  }
  go() {
    this.tone(880, 0.35, "square", 0.22);
    this.tone(1320, 0.35, "triangle", 0.18);
  }
  jam() {
    this.tone(660, 0.09, "triangle", 0.3);
    this.tone(990, 0.12, "triangle", 0.3, undefined, 0.07);
  }
  baconPick() {
    this.tone(520, 0.08, "square", 0.16);
    this.tone(780, 0.08, "square", 0.16, undefined, 0.07);
    this.tone(1040, 0.14, "square", 0.16, undefined, 0.14);
  }
  boost() {
    this.tone(180, 0.45, "sawtooth", 0.2, 900);
    this.noise(0.4, 0.18, 1800, "highpass");
  }
  bacon() {
    this.noise(0.6, 0.22, 5200, "highpass");
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, "square", 0.14, undefined, i * 0.06));
  }
  baconEnd() {
    this.tone(700, 0.18, "triangle", 0.18, 350);
  }
  syrup() {
    this.tone(160, 0.3, "sine", 0.35, 70);
    this.noise(0.2, 0.1, 400, "lowpass");
  }
  fork() {
    this.tone(120, 0.3, "square", 0.3, 45);
    this.noise(0.25, 0.3, 2600);
    this.tone(1900, 0.2, "triangle", 0.12, 1500);
  }
  butter() {
    this.tone(900, 0.5, "sine", 0.28, 220);
  }
  smash() {
    this.noise(0.15, 0.25, 3200);
    this.tone(1400, 0.1, "triangle", 0.16, 2000);
  }
  lap() {
    this.tone(660, 0.1, "square", 0.16);
    this.tone(880, 0.18, "square", 0.16, undefined, 0.1);
  }
  finish() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
      this.tone(f, i === 6 ? 0.5 : 0.14, "square", 0.18, undefined, i * 0.11),
    );
  }
}

export const sfx = new Sfx();
