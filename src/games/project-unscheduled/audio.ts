/**
 * Recorded audio: sound effects, ability cues and music, all listed by the three
 * manifest.json files under public/ (ogg first, mp3 as the fallback; never wav).
 * Nothing plays before the browser unlocks audio on the first tap, click or key.
 * Effects and cues load at boot; music tracks load the first time they are wanted.
 */
import * as Phaser from "phaser";
import { assetUrl, onAssetUrls } from "./assetUrls";
import { ASSET_ROOT } from "./config";

interface Entry { ogg?: string; mp3?: string; volume?: number; pitchVariance?: number; loop?: boolean }
type Group = "sfx" | "cues" | "music";

/** Where each manifest lives, the JSON field that holds its entries, and the prefix of its sound keys. */
const PACKS: Record<Group, { dir: string; field: string; prefix: string }> = {
  sfx: { dir: "audio", field: "events", prefix: "sfx:" },
  cues: { dir: "audio_abilities", field: "cues", prefix: "cue:" },
  music: { dir: "audio_music", field: "tracks", prefix: "bgm:" },
};
const manifestKey = (group: Group) => `pu.audio.${group}`;

/** Which track plays where. */
export type MusicContext = "title" | "city" | "swamp" | "office" | "boss";
const TRACK: Record<MusicContext, string> = { title: "bgm_title", city: "bgm_city", swamp: "bgm_swamp", office: "bgm_office", boss: "bgm_boss" };
export const CROSSFADE_MS = 600;

// ------------------------------------------------------------------ volume settings (remembered on this device)

export type VolumeKind = "music" | "sfx";
const VOLUME_KEY: Record<VolumeKind, string> = { music: "project-unscheduled:musicVolume", sfx: "project-unscheduled:sfxVolume" };
const DEFAULT_VOLUME: Record<VolumeKind, number> = { music: 0.7, sfx: 0.8 };
/** The steps the pause menu cycles through. */
export const VOLUME_STEPS = [0, 0.25, 0.5, 0.75, 1] as const;
const volumes: Record<VolumeKind, number | null> = { music: null, sfx: null };

export function getVolume(kind: VolumeKind): number {
  const known = volumes[kind];
  if (known !== null) return known;
  let v = DEFAULT_VOLUME[kind];
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY[kind]);
    const n = raw === null ? NaN : Number(raw);
    if (Number.isFinite(n)) v = Math.min(1, Math.max(0, n));
  } catch {
    /* private browsing: the default */
  }
  volumes[kind] = v;
  return v;
}

export function setVolume(game: Phaser.Game, kind: VolumeKind, value: number): void {
  const v = Math.min(1, Math.max(0, value));
  volumes[kind] = v;
  try {
    window.localStorage.setItem(VOLUME_KEY[kind], String(v));
  } catch {
    /* lasts for this visit only */
  }
  if (kind === "music") applyMusicVolume(game);
}

/** The next step up, wrapping back to off after 100%. */
export function nextVolume(current: number): number {
  const i = VOLUME_STEPS.findIndex((s) => s > current + 0.001);
  return VOLUME_STEPS[i === -1 ? 0 : i] ?? 0;
}

// ------------------------------------------------------------------ loading

function entries(game: Phaser.Game, group: Group): Record<string, Entry> {
  const json = game.cache.json.get(manifestKey(group)) as Record<string, unknown> | undefined;
  return (json?.[PACKS[group].field] as Record<string, Entry> | undefined) ?? {};
}

function urls(group: Group, e: Entry): string[] {
  const base = `${ASSET_ROOT}/${PACKS[group].dir}/`;
  return [e.ogg, e.mp3].filter((p): p is string => typeof p === "string").map((p) => assetUrl(base + p)).filter((u) => u !== "");
}

/** Call in a scene's preload: the manifests, then every effect and cue they list. Music waits until it is wanted. */
export function preloadAudio(scene: Phaser.Scene): void {
  for (const group of Object.keys(PACKS) as Group[]) {
    const key = manifestKey(group);
    const manifest = assetUrl(`${ASSET_ROOT}/${PACKS[group].dir}/manifest.json`);
    if (!manifest) continue;
    scene.load.json(key, manifest);
    if (group === "music") continue;
    scene.load.once(`filecomplete-json-${key}`, () => {
      for (const [name, e] of Object.entries(entries(scene.game, group))) {
        const files = urls(group, e);
        if (files.length > 0) scene.load.audio(PACKS[group].prefix + name, files);
      }
    });
  }
}

// ------------------------------------------------------------------ effects and cues

const lastAt = new Map<string, number>();

function playOne(game: Phaser.Game, group: Group, name: string, minGapMs: number): boolean {
  try {
    const key = PACKS[group].prefix + name;
    if (game.sound.locked || game.sound.mute || !game.cache.audio.exists(key)) return false;
    const now = performance.now();
    // The same sound never stacks into a roar; a throttled play still counts as handled.
    if (now - (lastAt.get(key) ?? -Infinity) < minGapMs) return true;
    lastAt.set(key, now);
    const e = entries(game, group)[name];
    const volume = (e?.volume ?? 0.7) * getVolume("sfx");
    if (volume <= 0) return true;
    const spread = e?.pitchVariance ?? 0;
    game.sound.play(key, { volume, detune: spread ? (Math.random() * 2 - 1) * spread * 1200 : 0 });
    return true;
  } catch {
    return false;
  }
}

/** Plays a sound effect by its manifest key (gun_pistol, hit_impact...). Returns false when there is no such file loaded. */
export function playSfx(scene: Phaser.Scene, name: string, minGapMs = 45): boolean {
  return playOne(scene.game, "sfx", name, minGapMs);
}

/** Plays an ability, summon or sting cue: the key as written in the manifest, or without its ability_ / sfx_ prefix. */
export function playCue(scene: Phaser.Scene, name: string, minGapMs = 220): boolean {
  const cues = entries(scene.game, "cues");
  const key = [name, `ability_${name}`, `sfx_${name}`].find((k) => cues[k] !== undefined);
  if (key) return playOne(scene.game, "cues", key, minGapMs);
  // A weapon may name a plain effect instead.
  return playOne(scene.game, "sfx", name, minGapMs);
}

// ------------------------------------------------------------------ music

interface Playing { name: string; sound: Phaser.Sound.BaseSound; base: number }
interface Fade { sound: Phaser.Sound.BaseSound; from: number; to: number; start: number; ms: number; stop: boolean }

let current: Playing | null = null;
let wanted: string | null = null;
let fades: Fade[] = [];
let hooked: Phaser.Game | null = null;
/** A looping track that was asked for before its files had arrived; it starts as soon as they do. */
let missed: { name: string; fadeMs: number } | null = null;

const setVol = (sound: Phaser.Sound.BaseSound, v: number) => { (sound as Phaser.Sound.WebAudioSound).setVolume(Math.max(0, v)); };
const getVol = (sound: Phaser.Sound.BaseSound) => (sound as Phaser.Sound.WebAudioSound).volume;

function hook(game: Phaser.Game): void {
  if (hooked === game) return;
  hooked = game;
  current = null;
  wanted = null;
  fades = [];
  missed = null;
  // Music is downloaded after the game opens: replay the track that was wanted while it was still on its way.
  const stopListening = onAssetUrls(() => {
    const late = missed;
    if (hooked === game && late && wanted === late.name) request(game, late.name, true, late.fadeMs);
  });
  const step = () => {
    if (fades.length === 0) return;
    const now = performance.now();
    fades = fades.filter((f) => {
      const t = Math.min(1, (now - f.start) / f.ms);
      try {
        setVol(f.sound, f.from + (f.to - f.from) * t);
        if (t >= 1 && f.stop) {
          f.sound.stop();
          f.sound.destroy();
        }
      } catch {
        return false;
      }
      return t < 1;
    });
  };
  game.events.on(Phaser.Core.Events.STEP, step);
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    game.events.off(Phaser.Core.Events.STEP, step);
    stopListening();
    if (hooked === game) {
      missed = null;
      hooked = null;
      current = null;
      wanted = null;
      fades = [];
    }
  });
}

function fade(sound: Phaser.Sound.BaseSound, to: number, ms: number, stop: boolean): void {
  fades = fades.filter((f) => f.sound !== sound);
  fades.push({ sound, from: getVol(sound), to, start: performance.now(), ms, stop });
}

function applyMusicVolume(game: Phaser.Game): void {
  if (hooked !== game || !current) return;
  fades = fades.filter((f) => f.sound !== current?.sound);
  setVol(current.sound, current.base * getVolume("music"));
}

/** Loads a music track if needed (through any running scene's loader), then calls back. False = its files are not here yet. */
function ensureTrack(game: Phaser.Game, name: string, done: () => void): boolean {
  const key = PACKS.music.prefix + name;
  if (game.cache.audio.exists(key)) {
    done();
    return true;
  }
  const e = entries(game, "music")[name];
  const scene = game.scene.getScenes(true)[0];
  const files = e ? urls("music", e) : [];
  if (!scene || files.length === 0) return false;
  scene.load.once(`filecomplete-audio-${key}`, done);
  scene.load.audio(key, files);
  scene.load.start();
  return true;
}

function start(game: Phaser.Game, name: string, loop: boolean, fadeMs: number): void {
  const key = PACKS.music.prefix + name;
  if (!game.cache.audio.exists(key)) return;
  const e = entries(game, "music")[name];
  const base = e?.volume ?? 0.5;
  const old = current;
  const sound = game.sound.add(key, { loop, volume: 0 });
  sound.play();
  current = { name, sound, base };
  fade(sound, base * getVolume("music"), fadeMs, false);
  if (old) fade(old.sound, 0, fadeMs, true);
  if (!loop) sound.once(Phaser.Sound.Events.COMPLETE, () => { if (current?.sound === sound) current = null; sound.destroy(); });
}

function request(game: Phaser.Game, name: string, loop: boolean, fadeMs: number): void {
  hook(game);
  if (loop && current?.name === name && current.sound.isPlaying) {
    wanted = name;
    return;
  }
  wanted = name;
  missed = null;
  const go = () => {
    const found = ensureTrack(game, name, () => { if (wanted === name && hooked === game) start(game, name, loop, fadeMs); });
    // A jingle that missed its moment is not replayed late; background music is.
    if (!found && loop && wanted === name) missed = { name, fadeMs };
  };
  // Nothing before the first gesture: the track starts the moment the browser unlocks audio.
  if (game.sound.locked) game.sound.once(Phaser.Sound.Events.UNLOCKED, go);
  else go();
}

/** Switches the background music with a short crossfade. Asking for the track already playing does nothing. */
export function playMusic(game: Phaser.Game, context: MusicContext): void {
  request(game, TRACK[context], true, CROSSFADE_MS);
}

/** The victory or game-over jingle: the music fades out and the jingle plays once. */
export function playJingle(game: Phaser.Game, which: "victory" | "gameover"): void {
  request(game, `jingle_${which}`, false, 300);
}

/** What is playing right now (for tests and the dev panel). */
export function musicState(): { name: string | null; wanted: string | null } {
  return { name: current?.sound.isPlaying ? current.name : null, wanted };
}
