// Top scores rules. Pure: the database call lives in src/lib/waffle-dash-records.ts.
// Each time was checked against the site's own race clock and the track's fastest possible time before it was saved.

import { CHARACTERS } from "./characters";
import { isRecordableTime } from "./records";

/** Must match the LIMIT in waffle_dash_top_scores. */
export const TOP_SCORES_LIMIT = 10;

export interface TopScore {
  rank: number;
  username: string;
  characterName: string;
  timeMs: number;
  achievedAt: string;
}

/** Keeps only well-formed rows, fastest first, at most TOP_SCORES_LIMIT. */
export function parseTopScores(value: unknown): TopScore[] {
  if (!Array.isArray(value)) return [];
  const rows: TopScore[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== "object" || item === null) continue;
    const row = item as Record<string, unknown>;
    const rank = row["rank"], name = row["display_name"], character = row["character_id"], time = row["best_time_ms"], at = row["achieved_at"];
    if (typeof rank !== "number" || typeof name !== "string" || typeof time !== "number" || !isRecordableTime(time) || typeof at !== "string") continue;
    const characterName = CHARACTERS.find((c) => c.id === character)?.name ?? "Unknown runner";
    rows.push({ rank, username: name, characterName, timeMs: time, achievedAt: at });
  }
  return rows.sort((a, b) => a.rank - b.rank).slice(0, TOP_SCORES_LIMIT);
}
