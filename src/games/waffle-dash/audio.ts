// Tiny WebAudio synth: every sound effect is generated, plus recorded voice clips for a few characters.

import { DEFAULT_CHARACTER_ID, SECRET_CHARACTER_ID } from "@/games/waffle-dash/characters";
import derpaCheefVoice from "@/assets/games/derpa-cheef.mp3.asset.json";
import funkySkunkyVoice from "@/assets/games/funky-skunky.mp3.asset.json";
import joeBVoice from "@/assets/games/joe-b.mp3.asset.json";
import syrupVoice from "@/assets/games/syrup.mp3.asset.json";
import tromVoice from "@/assets/games/trom.mp3.asset.json";
import santaVoice from "@/assets/games/waffle-santa.mp3.asset.json";
import krypticVoice from "@/assets/games/kryptic.mp3.asset.json";
import pseyesjayVoice from "@/assets/games/pseyesjay.mp3.asset.json";
import jayDaRastaVoice from "@/assets/games/jay-da-rasta.mp3.asset.json";
import thinklikeh20Voice from "@/assets/games/thinklikeh20.mp3.asset.json";
import nymphmareVoice from "@/assets/games/nymphmare.mp3.asset.json";
import provoloneVoice from "@/assets/games/professor-provolone.mp3.asset.json";
import waffleVoice from "@/assets/games/the-twat-waffler.mp3.asset.json";
import crusaderVoiceUrl from "@/assets/games/crusader_voice.mp3";
import humanVoiceUrl from "@/assets/games/human_the_alien_voice.mp3";
import teejmoVoiceUrl from "@/assets/games/teejmo_voice.mp3";

/** Recorded voices keyed by character id: picking that character plays its clip. */
const VOICE_CLIPS: ReadonlyMap<string, string> = new Map([
  [DEFAULT_CHARACTER_ID, waffleVoice.url],
  ["nymphmare", nymphmareVoice.url],
  ["waffle-professor", provoloneVoice.url],
  ["rasta-scientist", jayDaRastaVoice.url],
  ["thinklikeh20", thinklikeh20Voice.url],
  ["kryptic", krypticVoice.url],
  ["masked-operative", pseyesjayVoice.url],
  ["tentacle-wizard", derpaCheefVoice.url],
  ["funky-skunky", funkySkunkyVoice.url],
  ["joe-b", joeBVoice.url],
  ["syrup", syrupVoice.url],
  ["straw-hat", tromVoice.url],
  ["grey-alien", humanVoiceUrl],
  ["dj-speaker", teejmoVoiceUrl],
  ["crusader", crusaderVoiceUrl],
  [SECRET_CHARACTER_ID, santaVoice.url],
]);

type Wave = OscillatorType;

/** Stops one cue from stacking on itself (a syrup puddle re-entered, a double tap). Pure, so it is testable. */
export class SoundGate {
  private last = new Map<string, number>();

  allow(name: string, now: number, gap: number): boolean {
    const t = this.last.get(name);
    if (t !== undefined && now >= t && now - t < gap) return false;
    this.last.set(name, now);
    return true;
  }
}

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private clips = new Map<string, HTMLAudioElement>();
  private gate = new SoundGate();
  private on = true;

  get enabled(): boolean {
    return this.on;
  }

  /** Switching sound off also cuts whatever is still sounding: a long voice clip must not outlive the mute. */
  set enabled(value: boolean) {
    this.on = value;
    if (value) return;
    this.stopVoices();
    this.pause();
  }

  /** Call from a user gesture so mobile browsers allow audio. With sound off, nothing is created. */
  unlock() {
    if (typeof window === "undefined" || !this.enabled) return;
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
      this.master.gain.value = 0.55;
      // A gentle limiter: overlapping cues (a finish fanfare over a boost) never clip.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.knee.value = 12;
      limiter.ratio.value = 6;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      this.master.connect(limiter).connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    this.resume();
    this.prepareClips();
  }

  /** Silence anything still ringing while the race is paused or the tab is in the background. */
  pause() {
    if (this.ctx?.state === "running") void this.ctx.suspend().catch(() => undefined);
  }

  resume() {
    if (this.ctx?.state === "suspended") void this.ctx.resume().catch(() => undefined);
  }

  /** True when this cue may sound now: sound is on, audio is unlocked and it is not repeating itself. */
  private can(name: string, gap = 0.05): boolean {
    if (!this.ctx || !this.master || !this.enabled) return false;
    return this.gate.allow(name, this.ctx.currentTime, gap);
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

  // Menu taps stay quiet; pickups are bright and short; hazards are low and dull, so the two
  // families are told apart by ear without either drowning the other.
  click() {
    if (!this.can("click", 0.04)) return;
    this.tone(560, 0.06, "triangle", 0.14, 780);
  }
  tick() {
    if (!this.can("tick", 0.2)) return;
    this.tone(523, 0.13, "triangle", 0.26);
    this.tone(523, 0.08, "square", 0.05);
  }
  go() {
    if (!this.can("go", 0.5)) return;
    this.tone(1047, 0.42, "triangle", 0.26);
    this.tone(1047, 0.3, "square", 0.07);
    this.tone(1568, 0.36, "triangle", 0.12, undefined, 0.04);
  }
  jam() {
    if (!this.can("jam")) return;
    this.tone(660, 0.09, "triangle", 0.26);
    this.tone(990, 0.12, "triangle", 0.26, undefined, 0.07);
  }
  baconPick() {
    if (!this.can("baconPick")) return;
    this.tone(523, 0.08, "triangle", 0.22);
    this.tone(784, 0.08, "triangle", 0.22, undefined, 0.07);
    this.tone(1047, 0.14, "triangle", 0.22, undefined, 0.14);
    this.tone(1047, 0.1, "square", 0.05, undefined, 0.14);
  }
  boost() {
    if (!this.can("boost", 0.15)) return;
    this.tone(180, 0.42, "sawtooth", 0.14, 900);
    this.noise(0.35, 0.11, 1800, "highpass");
  }
  bacon() {
    if (!this.can("bacon", 0.15)) return;
    this.noise(0.5, 0.12, 5200, "highpass");
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, "square", 0.1, undefined, i * 0.06));
  }
  baconEnd() {
    if (!this.can("baconEnd", 0.2)) return;
    this.tone(660, 0.09, "triangle", 0.2);
    this.tone(440, 0.16, "triangle", 0.2, undefined, 0.09);
  }
  syrup() {
    if (!this.can("syrup", 0.6)) return;
    this.tone(160, 0.28, "sine", 0.3, 70);
    this.noise(0.18, 0.07, 400, "lowpass");
  }
  fork() {
    if (!this.can("fork", 0.2)) return;
    this.tone(120, 0.28, "square", 0.22, 45);
    this.noise(0.2, 0.2, 2600);
    this.tone(1900, 0.16, "triangle", 0.09, 1500);
  }
  butter() {
    if (!this.can("butter", 0.2)) return;
    this.tone(900, 0.45, "sine", 0.22, 220);
  }
  smash() {
    if (!this.can("smash", 0.08)) return;
    this.noise(0.14, 0.18, 3200);
    this.tone(1400, 0.1, "triangle", 0.14, 2000);
  }
  /** The final lap gets one extra, higher note. */
  lap(final = false) {
    if (!this.can("lap", 0.3)) return;
    this.tone(660, 0.1, "triangle", 0.22);
    this.tone(880, 0.16, "triangle", 0.22, undefined, 0.1);
    if (final) this.tone(1175, 0.24, "triangle", 0.22, undefined, 0.2);
  }
  finish() {
    if (!this.can("finish", 1)) return;
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => {
      this.tone(f, i === 6 ? 0.5 : 0.14, "triangle", 0.22, undefined, i * 0.11);
      this.tone(f, i === 6 ? 0.3 : 0.1, "square", 0.05, undefined, i * 0.11);
    });
  }
  /** A short sparkle when a run takes the lead. */
  best() {
    if (!this.can("best", 1)) return;
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, i === 3 ? 0.32 : 0.1, "triangle", 0.2, undefined, i * 0.08));
  }
  /** Podium fanfare. */
  podium() {
    if (!this.can("podium", 2)) return;
    [523, 523, 523, 659, 784, 659, 784].forEach((f, i) => {
      const at = [0, 0.14, 0.28, 0.42, 0.6, 0.86, 1][i] ?? 0;
      this.tone(f, i === 6 ? 0.7 : 0.13, "triangle", 0.22, undefined, at);
      if (i >= 4) this.tone(f / 2, i === 6 ? 0.6 : 0.2, "square", 0.05, undefined, at);
    });
  }

  /**
   * The owner's recorded voices, played when their character is picked. They go through the
   * browser's own audio element rather than the synth, and stay silent while sound is off.
   */
  voice(characterId: string) {
    if (!this.enabled) return;
    const clip = this.prepareClip(characterId);
    if (!clip) return;
    this.stopVoices();
    try {
      clip.currentTime = 0;
      const started = clip.play();
      if (started && typeof started.catch === "function") started.catch(() => undefined);
    } catch {
      // A browser that refuses the clip must never break picking a character.
    }
  }

  /** Cuts every recorded voice, so two never talk over each other and none plays on after a mute. */
  private stopVoices() {
    for (const clip of this.clips.values()) {
      try {
        clip.pause();
        clip.currentTime = 0;
      } catch {
        // nothing was playing
      }
    }
  }

  /** Readies every recorded clip once, so the first pick is not left waiting on a download. */
  private prepareClips() {
    for (const id of VOICE_CLIPS.keys()) this.prepareClip(id);
  }

  /** The clip for one character, or null when that character has no recorded voice. */
  private prepareClip(characterId: string): HTMLAudioElement | null {
    if (typeof window === "undefined" || typeof window.Audio !== "function") return null;
    const url = VOICE_CLIPS.get(characterId);
    if (!url) return null;
    const ready = this.clips.get(characterId);
    if (ready) return ready;
    const clip = new window.Audio(url);
    clip.preload = "auto";
    clip.volume = 0.9;
    this.clips.set(characterId, clip);
    return clip;
  }
}

export const sfx = new Sfx();
