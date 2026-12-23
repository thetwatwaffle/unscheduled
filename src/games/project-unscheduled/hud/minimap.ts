/** What the minimap shows, worked out with no Phaser: only rooms the player has found, and the doors leading on. */
import type { RoomType } from "../dungeon/generator";
import type { RoomPhase } from "../rooms/waves";

export interface MapRoom { id: number; gx: number; gy: number; type: RoomType; phase: RoomPhase; links: number[]; /** Holds a chest nobody has opened. */ chest: boolean }
export interface MapState { stage: string; rooms: MapRoom[]; /** Room the player is in (or was last in). */ current: number; vendorRoom: number | null; portalOpen: boolean }

export type MiniIcon = "vendor" | "exit" | "boss" | "chest";
export interface MiniRoom { id: number; gx: number; gy: number; look: "current" | "visited" | "unvisited"; icon: MiniIcon | null; kind: RoomType; cleared: boolean }
/** A corridor, placed halfway between the two rooms it joins (grid units). */
export interface MiniLink { gx: number; gy: number; orient: "h" | "v" }

export function minimapView(state: MapState): { rooms: MiniRoom[]; links: MiniLink[] } {
  const byId = new Map(state.rooms.map((r) => [r.id, r]));
  const found = (r: MapRoom) => r.phase !== "unvisited" || r.id === state.current;
  // Found rooms, plus their neighbours shown as "not visited yet".
  const shown = state.rooms.filter((r) => found(r) || r.links.some((id) => { const n = byId.get(id); return n !== undefined && found(n); }));
  const rooms = shown.map((r): MiniRoom => ({
    id: r.id, gx: r.gx, gy: r.gy,
    look: r.id === state.current ? "current" : found(r) ? "visited" : "unvisited",
    icon: state.vendorRoom === r.id ? "vendor" : r.type === "exit" && state.portalOpen ? "exit" : r.type === "boss" ? "boss" : r.chest ? "chest" : null,
    kind: r.type, cleared: r.phase === "cleared",
  }));
  const links: MiniLink[] = [];
  for (const a of shown) {
    for (const id of a.links) {
      const b = byId.get(id);
      // Each corridor once, and only when the player has stood at one of its ends.
      if (!b || b.id < a.id || !(found(a) || found(b))) continue;
      links.push({ gx: (a.gx + b.gx) / 2, gy: (a.gy + b.gy) / 2, orient: a.gy === b.gy ? "h" : "v" });
    }
  }
  return { rooms, links };
}

/** Run time as m:ss. */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
