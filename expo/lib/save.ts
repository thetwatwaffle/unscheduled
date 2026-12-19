// What the phone remembers between visits: the chosen runner and track, best times and the
// number of finished races. Everything stays on this phone.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

import { DEFAULT_CHARACTER_ID, isCharacterUnlocked, isPlayableCharacter } from "@/game/characters";
import { DEFAULT_TRACK_ID, isTrackId } from "@/game/tracks";

const KEY = "waffle-dash:save:v1";
/** Mirrors the longest time the original game records. */
export const MAX_TIME_MS = 60_000;

export interface Save {
  characterId: string;
  trackId: string;
  /** Best time in milliseconds, keyed "track|character". */
  bests: Record<string, number>;
  races: number;
}

export const emptySave = (): Save => ({ characterId: DEFAULT_CHARACTER_ID, trackId: DEFAULT_TRACK_ID, bests: {}, races: 0 });

export const bestKey = (trackId: string, characterId: string) => `${trackId}|${characterId}`;

export function parseSave(raw: string | null, now: Date = new Date()): Save {
  const save = emptySave();
  if (!raw) return save;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return save;
  }
  if (typeof data !== "object" || data === null) return save;
  const d = data as Record<string, unknown>;
  if (typeof d["races"] === "number" && Number.isInteger(d["races"]) && d["races"] >= 0) save.races = d["races"];
  if (isTrackId(d["trackId"])) save.trackId = d["trackId"];
  if (isPlayableCharacter(d["characterId"]) && isCharacterUnlocked(d["characterId"], save.races, now)) save.characterId = d["characterId"];
  if (typeof d["bests"] === "object" && d["bests"] !== null) {
    for (const [k, v] of Object.entries(d["bests"])) {
      if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_TIME_MS) save.bests[k] = v;
    }
  }
  return save;
}

/** A finished race: counts it and keeps the faster time. `best` is true when it beat the old one. */
export function withFinish(save: Save, trackId: string, characterId: string, timeMs: number): { save: Save; best: boolean; previous: number | null } {
  const key = bestKey(trackId, characterId);
  const previous = save.bests[key] ?? null;
  const valid = Number.isInteger(timeMs) && timeMs >= 1 && timeMs <= MAX_TIME_MS;
  const best = valid && (previous === null || timeMs < previous);
  return {
    save: { ...save, races: save.races + 1, bests: best ? { ...save.bests, [key]: timeMs } : save.bests },
    best,
    previous,
  };
}

export const formatTime = (ms: number) => `${(Math.max(0, Math.round(ms)) / 1000).toFixed(2)}s`;

let current: Save = emptySave();
let loaded = false;
const listeners = new Set<() => void>();
const loading = AsyncStorage.getItem(KEY)
  .then((raw) => {
    current = parseSave(raw);
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    listeners.forEach((l) => l());
  });

export function updateSave(change: (save: Save) => Save) {
  current = change(current);
  listeners.forEach((l) => l());
  if (loaded) AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => {});
  else void loading.then(() => AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => {}));
}

export const getSave = () => current;

export function useSave(): { save: Save; update: (change: (save: Save) => Save) => void } {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  const update = useCallback((change: (save: Save) => Save) => updateSave(change), []);
  return { save: current, update };
}
