// Hosted tournaments: every racer gets three races, one racer at a time, and the fastest single race wins.
// Pure helpers; the site keeps the running order, the turns and the times.
import { DEFAULT_CHARACTER_ID, resolveCharacterId } from "./characters";
import { canWearOutfit, lookId } from "./outfits";
import { isTrackId } from "./tracks";

export const RACES_EACH = 3;
export const MAX_TITLE_LENGTH = 60;

export type TournamentStatus = "open" | "running" | "finished" | "cancelled";

export interface Entrant {
  /** Place in the running order (joining order). Also how the page names a racer: account ids are never sent. */
  position: number;
  name: string;
  characterId: string | null;
  /** The paid outfit the racer wore in their latest race; the site keeps it only for a pack they own. */
  outfitId: string | null;
  racesUsed: number;
  timesMs: number[];
  bestMs: number | null;
  /** When the best time was set, for tie-breaks. */
  bestAt: string | null;
  done: boolean;
  /** A race is under way right now. */
  racing: boolean;
  /** It is this racer's turn. */
  current: boolean;
  me: boolean;
}

export interface Tournament {
  id: string;
  title: string;
  trackId: string;
  status: TournamentStatus;
  hostName: string;
  isHost: boolean;
  canWatch: boolean;
  entrants: Entrant[];
}

export interface TournamentSummary {
  id: string;
  title: string;
  trackId: string;
  status: TournamentStatus;
  hostName: string;
  racers: number;
  joined: boolean;
}

export interface Standing {
  /** 1 for the fastest; null until the racer has a time. */
  place: number | null;
  entrant: Entrant;
}

/**
 * The leaderboard: each racer's best single race, shortest first and longest last. Racers without a time
 * come after everyone who has one, in running order. Equal times go to whoever set theirs first.
 */
export function standings(entrants: readonly Entrant[]): Standing[] {
  const timed = entrants.filter((e) => e.bestMs !== null).sort((a, b) =>
    (a.bestMs ?? 0) - (b.bestMs ?? 0) || (a.bestAt ?? "").localeCompare(b.bestAt ?? "") || a.position - b.position);
  const untimed = entrants.filter((e) => e.bestMs === null).sort((a, b) => a.position - b.position);
  return [...timed.map((entrant, i) => ({ place: i + 1, entrant })), ...untimed.map((entrant) => ({ place: null, entrant }))];
}

/** What to draw for a racer: their character, in the outfit the site recorded for them. Looks only. */
export function entrantLook(entrant: Pick<Entrant, "characterId" | "outfitId">): string {
  const characterId = entrant.characterId ? resolveCharacterId(entrant.characterId) : DEFAULT_CHARACTER_ID;
  return canWearOutfit(characterId, entrant.outfitId) ? lookId(characterId, entrant.outfitId) : characterId;
}

/** The outfit pictures a tournament's watchers need: one per outfit worn by a racer while it runs. */
export function outfitsOnShow(t: Pick<Tournament, "status" | "entrants"> | null | undefined): { characterId: string; outfitId: string }[] {
  if (!t || t.status !== "running") return [];
  const seen = new Map<string, { characterId: string; outfitId: string }>();
  for (const e of t.entrants) {
    const characterId = e.characterId ? resolveCharacterId(e.characterId) : DEFAULT_CHARACTER_ID;
    if (canWearOutfit(characterId, e.outfitId)) seen.set(`${characterId}@${e.outfitId}`, { characterId, outfitId: e.outfitId });
  }
  return [...seen.values()];
}

export const racesLeft = (entrant: Entrant): number => (entrant.done ? 0 : Math.max(0, RACES_EACH - entrant.racesUsed));

/** Whose turn it is, if anyone's. */
export const currentRacer = (t: Tournament): Entrant | null => (t.status === "running" ? t.entrants.find((e) => e.current) ?? null : null);

/** Who races after the current racer. */
export function nextRacer(t: Tournament): Entrant | null {
  const now = currentRacer(t);
  if (!now) return null;
  return t.entrants.filter((e) => !e.done && e.position > now.position).sort((a, b) => a.position - b.position)[0] ?? null;
}

const STATUSES: readonly string[] = ["open", "running", "finished", "cancelled"];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const whole = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

function parseEntrant(v: unknown): Entrant | null {
  if (!isRecord(v)) return null;
  const position = whole(v["position"]);
  if (position === null) return null;
  const times = Array.isArray(v["times_ms"]) ? v["times_ms"].filter((t): t is number => whole(t) !== null) : [];
  return {
    position,
    name: text(v["name"], "Member"),
    characterId: typeof v["character_id"] === "string" ? v["character_id"] : null,
    outfitId: typeof v["outfit_id"] === "string" ? v["outfit_id"] : null,
    racesUsed: Math.min(RACES_EACH, whole(v["races_used"]) ?? 0),
    timesMs: times.slice(0, RACES_EACH),
    bestMs: whole(v["best_time_ms"]),
    bestAt: typeof v["best_at"] === "string" ? v["best_at"] : null,
    done: v["done"] === true,
    racing: v["racing"] === true,
    current: v["current"] === true,
    me: v["me"] === true,
  };
}

/** Null when the tournament does not exist or the reply is not one. */
export function parseTournament(v: unknown): Tournament | null {
  if (!isRecord(v)) return null;
  const id = text(v["id"]);
  const status = text(v["status"]);
  const trackId = v["track_id"];
  if (!id || !STATUSES.includes(status) || !isTrackId(trackId)) return null;
  const entrants = Array.isArray(v["entrants"]) ? v["entrants"].map(parseEntrant).filter((e): e is Entrant => e !== null) : [];
  return {
    id,
    title: text(v["title"], "Tournament"),
    trackId,
    status: status as TournamentStatus,
    hostName: text(v["host_name"], "Member"),
    isHost: v["is_host"] === true,
    canWatch: v["can_watch"] === true,
    entrants: entrants.sort((a, b) => a.position - b.position),
  };
}

export function parseTournamentList(v: unknown): TournamentSummary[] {
  if (!Array.isArray(v)) return [];
  const out: TournamentSummary[] = [];
  for (const row of v) {
    if (!isRecord(row)) continue;
    const id = text(row["id"]);
    const status = text(row["status"]);
    const trackId = row["track_id"];
    if (!id || !STATUSES.includes(status) || !isTrackId(trackId)) continue;
    out.push({ id, title: text(row["title"], "Tournament"), trackId, status: status as TournamentStatus, hostName: text(row["host_name"], "Member"), racers: whole(row["racers"]) ?? 0, joined: row["joined"] === true });
  }
  return out;
}

export type RaceStart = { status: "started"; raceId: string; raceNo: number } | { status: "done" };

export function parseRaceStart(v: unknown): RaceStart | null {
  if (!isRecord(v)) return null;
  if (v["status"] === "done") return { status: "done" };
  const raceId = v["race_id"];
  const raceNo = whole(v["race_no"]);
  return v["status"] === "started" && typeof raceId === "string" && raceNo !== null ? { status: "started", raceId, raceNo } : null;
}

export type RaceClose = "recorded" | "forfeited" | "unverified" | "not_your_turn" | "no_race";

export function parseRaceClose(v: unknown): RaceClose | null {
  const status = isRecord(v) ? v["status"] : null;
  return status === "recorded" || status === "forfeited" || status === "unverified" || status === "not_your_turn" || status === "no_race" ? status : null;
}
