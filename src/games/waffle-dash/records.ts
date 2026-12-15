// Account record rules. Pure: the database call lives in src/lib/waffle-dash-records.ts.
// Times come from the member's browser, so a record is a personal best, not a verified result.

/** Keys for the only track and character playable today; new ones get their own records. */
export const TRACK_ID = "breakfast-table";
export const CHARACTER_ID = "classic-waffle";
/** Must match the limit in record_waffle_dash_run. */
export const MAX_RECORD_MS = 60_000;

export type SaveState =
  | { status: "idle" }
  | { status: "saving"; timeMs: number }
  | { status: "saved"; bestMs: number }
  | { status: "kept"; bestMs: number }
  | { status: "view-as" }
  | { status: "failed"; timeMs: number };

export type SaveReply = { status: "saved" | "kept"; bestMs: number } | { status: "view-as" };

export const isRecordableTime = (timeMs: number) => Number.isInteger(timeMs) && timeMs >= 1 && timeMs <= MAX_RECORD_MS;

/** An unsaved time waits for a retry; a faster run replaces it, a slower one does not. */
export const fasterOf = (pendingMs: number | null, timeMs: number) => (pendingMs === null ? timeMs : Math.min(pendingMs, timeMs));

/** Only a reply the database actually confirmed counts; anything else is treated as a failed save. */
export function parseSaveReply(value: unknown): SaveReply | null {
  if (typeof value !== "object" || value === null) return null;
  const reply = value as Record<string, unknown>;
  const status = reply["status"];
  if (status === "view_as") return { status: "view-as" };
  const bestMs = reply["best_time_ms"];
  if ((status === "saved" || status === "kept") && typeof bestMs === "number" && isRecordableTime(bestMs)) return { status, bestMs };
  return null;
}

/** What the screens need to show the signed-in member's account record. */
export interface AccountRecord {
  load: "loading" | "error" | "ready";
  bestMs: number | null;
  save: SaveState;
  /** Call only for the signed-in member's own finished run. */
  submit: (timeMs: number) => void;
  retryLoad: () => void;
  retrySave: () => void;
}
