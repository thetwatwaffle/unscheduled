/**
 * Character voice lines. playVoice never throws: an empty list, a missing file
 * or a clip the browser cannot decode simply stays silent.
 */
import { CHARACTERS, type VoiceEvent } from "./characters";

/** Clips that failed once are never requested again. */
const broken = new Set<string>();
const loaded = new Map<string, HTMLAudioElement>();

let volume = 0.9;
export function setVoiceVolume(v: number): void {
  volume = Math.min(1, Math.max(0, v));
}

export function playVoice(characterId: string, event: VoiceEvent): void {
  try {
    if (typeof Audio === "undefined") return;
    const list = CHARACTERS.find((c) => c.id === characterId)?.voices?.[event];
    const usable = list?.filter((url) => !broken.has(url)) ?? [];
    const url = usable[Math.floor(Math.random() * usable.length)];
    if (!url) return;
    let clip = loaded.get(url);
    if (!clip) {
      // Lazy preload: the file is only fetched the first time it is needed.
      clip = new Audio(url);
      clip.preload = "auto";
      clip.addEventListener("error", () => { broken.add(url); loaded.delete(url); });
      loaded.set(url, clip);
    }
    clip.volume = volume;
    clip.currentTime = 0;
    void clip.play()?.catch(() => { /* blocked autoplay or bad file: stay silent */ });
  } catch {
    /* never let a voice line break the game */
  }
}
