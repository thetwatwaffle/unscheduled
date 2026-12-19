// Account record rules. Pure: the database call lives in src/lib/waffle-dash-records.ts.
// The race runs in the member's browser, but the site times it too: a save needs a race start the
// database noted itself, and it refuses times faster than the track allows or than really passed.

import { BOOST_MULT, BOOST_SECONDS, createGame, NO_EVENT_TIME } from "./engine";
import { DEFAULT_TRACK_ID } from "./tracks";

/** The first track. Bests are kept per track id (see tracks.ts) and per character id (see characters.ts). */
export const TRACK_ID = DEFAULT_TRACK_ID;
/** Must match the limit in record_waffle_dash_run. */
export const MAX_RECORD_MS = 60_000;

/**
 * The fastest time the rules allow: a clean run, minus what every boost pickup on the course can save.
 * Nothing in the engine is faster than a boost, so no honest run can beat it.
 * Must match waffle_dash_min_time_ms in the database.
 */
export function minPossibleMs(trackId: string): number {
  const boosts = createGame({ trackId }).objs.filter((o) => o.kind === "jam").length;
  return Math.round((NO_EVENT_TIME - boosts * BOOST_SECONDS * (BOOST_MULT - 1)) * 1000);
}

export type SaveState =
  | { status: "idle" }
  | { status: "saving"; timeMs: number }
  | { status: "saved"; bestMs: number }
  | { status: "kept"; bestMs: number }
  | { status: "view-as" }
  /** The site could not confirm the run's timing; trying again cannot change that. */
  | { status: "rejected" }
  | { status: "failed"; timeMs: number };

export type SaveReply = { status: "saved" | "kept"; bestMs: number } | { status: "view-as" } | { status: "rejected" };

/** The site's own note that a race began; a run is saved only against one. */
export type StartReply = { status: "started"; raceId: string } | { status: "view-as" };

export function parseStartReply(value: unknown): StartReply | null {
  if (typeof value !== "object" || value === null) return null;
  const reply = value as Record<string, unknown>;
  if (reply["status"] === "view_as") return { status: "view-as" };
  const raceId = reply["race_id"];
  if (reply["status"] === "started" && typeof raceId === "string" && /^[0-9a-f-]{36}$/i.test(raceId)) return { status: "started", raceId };
  return null;
}

export const isRecordableTime = (timeMs: number) => Number.isInteger(timeMs) && timeMs >= 1 && timeMs <= MAX_RECORD_MS;

/** An unsaved time waits for a retry; a faster run replaces it, a slower one does not. */
export const fasterOf = (pendingMs: number | null, timeMs: number) => (pendingMs === null ? timeMs : Math.min(pendingMs, timeMs));

/** Only a reply the database actually confirmed counts; anything else is treated as a failed save. */
export function parseSaveReply(value: unknown): SaveReply | null {
  if (typeof value !== "object" || value === null) return null;
  const reply = value as Record<string, unknown>;
  const status = reply["status"];
  if (status === "view_as") return { status: "view-as" };
  if (status === "rejected") return { status: "rejected" };
  const bestMs = reply["best_time_ms"];
  if ((status === "saved" || status === "kept") && typeof bestMs === "number" && isRecordableTime(bestMs)) return { status, bestMs };
  return null;
}

/** What the screens need to show the signed-in member's account record. */
export interface AccountRecord {
  load: "loading" | "error" | "ready";
  bestMs: number | null;
  save: SaveState;
  /** Call when the signed-in member's own race begins, so the site can time it. */
  begin: () => void;
  /** Call only for the signed-in member's own finished run. */
  submit: (timeMs: number) => void;
  retryLoad: () => void;
  retrySave: () => void;
}

/** "not-counted": the site saw no race start old enough to have been run, so nothing moved. */
export type RaceReply = { status: "counted"; racesFinished: number } | { status: "view-as" } | { status: "not-counted" };

/** Only a count the database confirmed moves a member towards an unlock. */
export function parseRaceReply(value: unknown): RaceReply | null {
  if (typeof value !== "object" || value === null) return null;
  const reply = value as Record<string, unknown>;
  if (reply["status"] === "view_as") return { status: "view-as" };
  if (reply["status"] === "not_counted") return { status: "not-counted" };
  const count = reply["races_finished"];
  if (reply["status"] === "counted" && typeof count === "number" && Number.isInteger(count) && count >= 1) return { status: "counted", racesFinished: count };
  return null;
}

/** What the screens need to know about the member's finished races and the secret character. */
export interface RaceProgress {
  /** Null until the member's count has loaded. */
  racesFinished: number | null;
  secretUnlocked: boolean;
  /** Call only for the signed-in member's own finished run. */
  countRace: () => void;
  /** True from the race that unlocks the secret character until the pop-up is closed. */
  celebrate: boolean;
  dismissCelebration: () => void;
}
