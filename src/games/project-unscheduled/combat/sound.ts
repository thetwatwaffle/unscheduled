/**
 * The game's sound effects. Each one plays its recorded file from the SFX manifest (audio.ts);
 * the few with no file (explosions, doors, the room-clear chime) and anything that failed to
 * load fall back to the tiny synthesized sounds below. Everything is silent until the browser
 * allows audio (the first tap, click or key press), when sound is switched off,
 * or when the browser has no Web Audio.
 */
import type * as Phaser from "phaser";
import { getVolume, playCue as playCueFile, playSfx } from "../audio";

function context(scene: Phaser.Scene): AudioContext | null {
  const ctx = (scene.sound as Phaser.Sound.WebAudioSoundManager).context as AudioContext | undefined;
  return ctx && ctx.state === "running" && !scene.sound.mute ? ctx : null;
}

/** A short square-wave beep. */
export function blip(scene: Phaser.Scene, frequency: number, ms = 50, volume = 0.05): void {
  tone(scene, frequency, frequency, ms, volume, "square");
}

function tone(scene: Phaser.Scene, from: number, to: number, ms: number, volume: number, type: OscillatorType): void {
  try {
    const ctx = context(scene);
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const end = ctx.currentTime + ms / 1000;
    osc.type = type;
    osc.frequency.setValueAtTime(from, ctx.currentTime);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), end);
    gain.gain.setValueAtTime(Math.max(0.0001, volume * scene.sound.volume * getVolume("sfx")), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(end + 0.01);
  } catch {
    /* sound is optional */
  }
}

let noiseBuffer: AudioBuffer | null = null;

/** A burst of filtered noise (explosions, door slams). */
function noise(scene: Phaser.Scene, ms: number, volume: number, cutoff: number): void {
  try {
    const ctx = context(scene);
    if (!ctx) return;
    if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const end = ctx.currentTime + ms / 1000;
    src.buffer = noiseBuffer;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(80, end);
    gain.gain.setValueAtTime(Math.max(0.0001, volume * scene.sound.volume * getVolume("sfx")), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    src.stop(end + 0.01);
  } catch {
    /* sound is optional */
  }
}

export type SfxName = "shot" | "hit" | "explosion" | "coin" | "door" | "clear" | "swing" | "hurt" | "death" | "pickup" | "chest" | "click" | "confirm" | "stamp";

/** Shortest gap between two plays of the same sound, so a burst never stacks into a roar. */
const GAP_MS: Record<SfxName, number> = { shot: 45, hit: 50, explosion: 90, coin: 40, door: 200, clear: 500, swing: 80, hurt: 150, death: 70, pickup: 60, chest: 200, click: 40, confirm: 80, stamp: 200 };
/** The SFX manifest key of each sound (a shot names its own through the weapon). null = synthesized only. */
const FILE: Record<SfxName, string | null> = {
  shot: "gun_pistol", hit: "hit_impact", explosion: null, coin: "pickup_coin", door: null, clear: null, swing: "melee_swing", hurt: "player_hurt",
  death: "enemy_death", pickup: "pickup", chest: "chest_open", click: "ui_click", confirm: "ui_confirm", stamp: "boss_stamp",
};
const lastAt: Partial<Record<SfxName, number>> = {};

/** Plays an ability or summon cue by its manifest key (with or without the ability_ / sfx_ prefix). */
export function playCue(scene: Phaser.Scene, key: string): void {
  playCueFile(scene, key);
}

/** key = a manifest key that replaces the sound's usual file (a weapon's own shot sound). */
export function sfx(scene: Phaser.Scene, name: SfxName, key?: string): void {
  const file = key ?? FILE[name];
  // A weapon may name an ability cue as its shot sound.
  if (file && (playSfx(scene, file, GAP_MS[name]) || (key !== undefined && playCueFile(scene, key, GAP_MS[name])))) return;
  const now = performance.now();
  if (now - (lastAt[name] ?? -Infinity) < GAP_MS[name]) return;
  lastAt[name] = now;
  switch (name) {
    case "shot": tone(scene, 880, 220, 70, 0.035, "square"); break;
    case "hit": tone(scene, 320, 140, 60, 0.04, "triangle"); break;
    case "explosion": noise(scene, 420, 0.22, 1800); tone(scene, 120, 40, 300, 0.12, "sine"); break;
    case "coin": case "pickup": tone(scene, 1320, 1760, 90, 0.035, "square"); break;
    case "door": noise(scene, 180, 0.16, 700); tone(scene, 90, 50, 160, 0.14, "sine"); break;
    case "stamp": noise(scene, 200, 0.2, 900); tone(scene, 110, 45, 220, 0.14, "sine"); break;
    case "swing": noise(scene, 120, 0.06, 2400); break;
    case "hurt": tone(scene, 200, 70, 180, 0.08, "sawtooth"); break;
    case "death": tone(scene, 520, 90, 260, 0.05, "square"); break;
    case "click": tone(scene, 900, 900, 30, 0.03, "square"); break;
    case "chest": case "confirm": [880, 1320].forEach((f, i) => window.setTimeout(() => tone(scene, f, f, 120, 0.04, "triangle"), i * 90)); break;
    case "clear":
      // A rising three-note chime.
      [660, 880, 1320].forEach((f, i) => window.setTimeout(() => tone(scene, f, f, 160, 0.05, "triangle"), i * 110));
      break;
  }
}
