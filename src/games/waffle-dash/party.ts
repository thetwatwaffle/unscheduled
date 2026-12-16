// Pass-and-play party state. Pure functions; persistence is a thin localStorage wrapper.

import { DEFAULT_CHARACTER_ID, isCharacterInSeason, isPlayableCharacter, resolveCharacterId } from "./characters";
import { canWearOutfit, lookId } from "./outfits";
import { DEFAULT_TRACK_ID, getTrackDef, isTrackId } from "./tracks";

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 12;
export const MAX_NAME_LENGTH = 14;
export const STORAGE_KEY = "waffle-dash:party:v1";

export interface Player {
  id: string;
  name: string;
  /** Look only; absent means the classic waffle. Never affects the race. */
  characterId?: string;
  /** A paid outfit for that character; look only. Kept only for the signed-in member who owns the pack. */
  outfitId?: string;
}

export interface RunResult {
  /** Best elapsed time in milliseconds (lower is better). */
  timeMs: number;
  /** Order in which that best run was completed; used for tie-breaks. */
  seq: number;
}

export interface Party {
  players: Player[];
  results: Record<string, RunResult>;
  turn: number;
  phase: "lobby" | "handoff" | "podium";
  seq: number;
  /** The course this party races; absent means the first track. */
  trackId?: string;
}

export interface Ranking {
  rank: number;
  player: Player;
  timeMs: number;
}

export const emptyParty = (): Party => ({ players: [], results: {}, turn: 0, phase: "lobby", seq: 0 });

/** Account identity is supplied by the protected page, never by a typed guest name. */
export function withMemberPlayer(party: Party, member: Player): Party {
  const existing = party.players.find((player) => player.id === member.id);
  // The member's saved character choice survives a username change.
  if (existing) return { ...party, players: party.players.map((player) => player.id === member.id ? { ...player, name: member.name } : player) };
  return { ...emptyParty(), ...(party.trackId ? { trackId: party.trackId } : {}), players: [member, ...party.players.filter((player) => player.name.toLowerCase() !== member.name.toLowerCase()).slice(0, MAX_PLAYERS - 1)] };
}

export const trackIdOf = (party: Party): string => getTrackDef(party.trackId).id;

/** The track is chosen at the table, before the round starts, so every runner races the same one. */
export function setTrack(party: Party, trackId: string): Party {
  if (party.phase !== "lobby" || !isTrackId(trackId)) return party;
  const { trackId: _old, ...rest } = party;
  return trackId === DEFAULT_TRACK_ID ? rest : { ...rest, trackId };
}

export type NameCheck = { ok: true; name: string } | { ok: false; error: string };

export function checkName(party: Party, raw: string): NameCheck {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Type a name first." };
  if (name.length > MAX_NAME_LENGTH) return { ok: false, error: `Names can be up to ${MAX_NAME_LENGTH} characters.` };
  if (party.players.length >= MAX_PLAYERS) return { ok: false, error: `The table is full (${MAX_PLAYERS} players).` };
  if (party.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
    return { ok: false, error: "That name is already racing." };
  return { ok: true, name };
}

export function addPlayer(party: Party, id: string, name: string): Party {
  const check = checkName(party, name);
  if (!check.ok) return party;
  return { ...party, players: [...party.players, { id, name: check.name }] };
}

export const characterIdOf = (player: Player): string => {
  const id = resolveCharacterId(player.characterId);
  return isCharacterInSeason(id) ? id : DEFAULT_CHARACTER_ID;
};

/** What to draw for a player: their character, in their outfit when they wear one. Never use it for records. */
export const lookIdOf = (player: Player): string => {
  const characterId = characterIdOf(player);
  return canWearOutfit(characterId, player.outfitId) ? lookId(characterId, player.outfitId) : characterId;
};

/** Outfits are chosen at the table like characters; null takes the outfit off. Ownership is checked by the caller. */
export function setOutfit(party: Party, playerId: string, outfitId: string | null): Party {
  if (party.phase !== "lobby") return party;
  return {
    ...party,
    players: party.players.map((p) => {
      if (p.id !== playerId) return p;
      const { outfitId: _old, ...rest } = p;
      return outfitId !== null && canWearOutfit(characterIdOf(p), outfitId) ? { ...rest, outfitId } : rest;
    }),
  };
}

/** Takes off every outfit except the member's own on a character whose pack they own. Returns the same party when nothing changes. */
export function enforceOutfits(party: Party, memberId: string, ownedCharacterIds: ReadonlySet<string>): Party {
  const allowed = (p: Player) => p.id === memberId && ownedCharacterIds.has(characterIdOf(p)) && canWearOutfit(characterIdOf(p), p.outfitId);
  if (party.players.every((p) => p.outfitId === undefined || allowed(p))) return party;
  return { ...party, players: party.players.map((p) => { if (p.outfitId === undefined || allowed(p)) return p; const { outfitId: _off, ...rest } = p; return rest; }) };
}

/** Characters are chosen at the table, before the round starts; art-pending ones cannot be picked. */
export function setCharacter(party: Party, playerId: string, characterId: string): Party {
  if (party.phase !== "lobby" || !isPlayableCharacter(characterId) || !isCharacterInSeason(characterId)) return party;
  return {
    ...party,
    players: party.players.map((p) => {
      if (p.id !== playerId) return p;
      // A new character starts without an outfit: outfits belong to one character's pack.
      const { characterId: _old, outfitId: _outfit, ...rest } = p;
      return characterId === DEFAULT_CHARACTER_ID ? rest : { ...rest, characterId };
    }),
  };
}

export function removePlayer(party: Party, id: string): Party {
  const results = { ...party.results };
  delete results[id];
  return { ...party, players: party.players.filter((p) => p.id !== id), results };
}

export function movePlayer(party: Party, id: string, dir: -1 | 1): Party {
  const i = party.players.findIndex((p) => p.id === id);
  const j = i + dir;
  const a = party.players[i];
  const b = party.players[j];
  if (!a || !b) return party;
  const players = [...party.players];
  players[i] = b;
  players[j] = a;
  return { ...party, players };
}

export const canStart = (party: Party) => party.players.length >= MIN_PLAYERS && party.players.length <= MAX_PLAYERS;

/** Begins a fresh round: clears scores and hands the device to the first player. */
export function startParty(party: Party): Party {
  if (!canStart(party)) return party;
  return { ...party, results: {}, turn: 0, phase: "handoff", seq: 0 };
}

/** Records a finished run. Only a strictly faster time replaces a player's best. */
export function recordRun(party: Party, playerId: string, timeMs: number): Party {
  const seq = party.seq + 1;
  const prev = party.results[playerId];
  if (prev && prev.timeMs <= timeMs) return { ...party, seq };
  return { ...party, seq, results: { ...party.results, [playerId]: { timeMs, seq } } };
}

export function advanceTurn(party: Party): Party {
  const next = party.turn + 1;
  if (next >= party.players.length) return { ...party, phase: "podium" };
  return { ...party, turn: next, phase: "handoff" };
}

/** Fastest time first; equal times go to whoever completed their run earlier. */
export function rankings(party: Party): Ranking[] {
  const rows: { player: Player; r: RunResult }[] = [];
  for (const player of party.players) {
    const r = party.results[player.id];
    if (r) rows.push({ player, r });
  }
  rows.sort((a, b) => a.r.timeMs - b.r.timeMs || a.r.seq - b.r.seq);
  return rows.map((row, i) => ({ rank: i + 1, player: row.player, timeMs: row.r.timeMs }));
}

export interface RunVerdict {
  /** The player's place on the table after this run (1 = fastest). */
  place: number;
  /** The time that counts for the player: their fastest run so far. */
  bestMs: number;
  /** True when this run is the one that counts (a first run or a faster one). */
  setBest: boolean;
  /** True when this run put the player at the top of the table. */
  leads: boolean;
  /** How far the player's counting time is behind the leader (0 for the leader). */
  behindMs: number;
  leader: Player | null;
}

/** Sums up a run that has just been recorded with recordRun. */
export function runVerdict(party: Party, playerId: string, timeMs: number): RunVerdict {
  const rows = rankings(party);
  const result = party.results[playerId];
  const row = rows.find((r) => r.player.id === playerId);
  const top = rows[0];
  const bestMs = result?.timeMs ?? timeMs;
  const place = row?.rank ?? 1;
  const setBest = result !== undefined && result.seq === party.seq;
  return {
    place,
    bestMs,
    setBest,
    leads: place === 1 && setBest,
    behindMs: top ? Math.max(0, bestMs - top.timeMs) : 0,
    leader: top?.player ?? null,
  };
}

/** A gap between two times, e.g. "0.412s". */
export const formatGap = (ms: number) => `${(Math.max(0, Math.round(ms)) / 1000).toFixed(3)}s`;

export const backToLobby = (party: Party): Party => ({ ...party, results: {}, turn: 0, phase: "lobby", seq: 0 });

export function formatTime(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const milli = String(total % 1000).padStart(3, "0");
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}.${milli}` : `${s}.${milli}s`;
}

export function parseParty(raw: string | null): Party {
  if (!raw) return emptyParty();
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return emptyParty();
    const o = v as Record<string, unknown>;
    const players: Player[] = [];
    if (Array.isArray(o["players"])) {
      for (const p of o["players"] as unknown[]) {
        if (typeof p !== "object" || p === null) continue;
        const q = p as Record<string, unknown>;
        const id = q["id"];
        const name = q["name"];
        if (typeof id === "string" && typeof name === "string" && name.trim() && players.length < MAX_PLAYERS)
        {
          const characterId = q["characterId"];
          const look: { characterId?: string } = isPlayableCharacter(characterId) && isCharacterInSeason(characterId) && characterId !== DEFAULT_CHARACTER_ID ? { characterId } : {};
          const outfitId = q["outfitId"];
          const outfit = canWearOutfit(look.characterId ?? DEFAULT_CHARACTER_ID, outfitId) ? { outfitId } : {};
          players.push({ id, name: name.slice(0, MAX_NAME_LENGTH), ...look, ...outfit });
        }
      }
    }
    const results: Record<string, RunResult> = {};
    const rawResults = o["results"];
    if (typeof rawResults === "object" && rawResults !== null) {
      for (const p of players) {
        const r = (rawResults as Record<string, unknown>)[p.id];
        if (typeof r !== "object" || r === null) continue;
        const rr = r as Record<string, unknown>;
        const timeMs = rr["timeMs"];
        const seq = rr["seq"];
        if (typeof timeMs === "number" && typeof seq === "number" && timeMs > 0) results[p.id] = { timeMs, seq };
      }
    }
    let phase: Party["phase"] = o["phase"] === "handoff" || o["phase"] === "podium" ? o["phase"] : "lobby";
    let turn = typeof o["turn"] === "number" ? Math.floor(o["turn"]) : 0;
    if (players.length < MIN_PLAYERS) phase = "lobby";
    if (turn < 0 || turn >= players.length) turn = 0;
    if (phase === "podium" && players.some((p) => !results[p.id])) phase = "lobby";
    const seq = typeof o["seq"] === "number" ? o["seq"] : 0;
    const trackId = o["trackId"];
    const track = isTrackId(trackId) && trackId !== DEFAULT_TRACK_ID ? { trackId } : {};
    return { players, results, turn, phase, seq, ...track };
  } catch {
    return emptyParty();
  }
}
