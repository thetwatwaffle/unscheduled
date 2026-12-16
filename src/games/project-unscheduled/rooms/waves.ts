/**
 * Room and wave rules with no Phaser: which enemies make up a wave, when the
 * next wave starts, and each room's state (unvisited -> fighting -> cleared).
 */
import type { Rng } from "../combat/rules";
import type { RoomType } from "../dungeon/generator";
import type { EnemyDef } from "../enemies";

export type RoomPhase = "unvisited" | "fighting" | "cleared";

/** Where a wave is: level id, map number (1 = first map) and wave number (1 = first wave). */
export interface WaveSlot { level: number; map: number; wave: number }

export function waveBudget(base: number, level: number, mapIndex: number, waveIndex: number): number {
  return base + level * 2 + mapIndex + waveIndex;
}

export function allowedIn(def: EnemyDef, slot: WaveSlot): boolean {
  const s = def.spawn;
  if (s.levels.length > 0 && !s.levels.includes(slot.level)) return false;
  if (s.maps && !s.maps.includes(slot.map)) return false;
  return slot.wave >= (s.minWave ?? 1);
}

/** Picks weighted random enemy types for a wave until the budget is spent. Returns enemy ids. */
export function composeWave(defs: readonly EnemyDef[], slot: WaveSlot, budget: number, rng: Rng, maxEnemies = Infinity): string[] {
  const allowed = defs.filter((d) => allowedIn(d, slot) && d.spawn.weight > 0 && d.spawn.cost > 0);
  const picked: string[] = [];
  const counts = new Map<string, number>();
  let left = budget;
  while (picked.length < maxEnemies) {
    const options = allowed.filter((d) => d.spawn.cost <= left && (counts.get(d.id) ?? 0) < (d.spawn.maxPerWave ?? Infinity));
    const total = options.reduce((sum, d) => sum + d.spawn.weight, 0);
    if (total <= 0) break;
    let roll = rng() * total;
    const def = options.find((d) => (roll -= d.spawn.weight) < 0) ?? options[options.length - 1];
    if (!def) break;
    picked.push(def.id);
    counts.set(def.id, (counts.get(def.id) ?? 0) + 1);
    left -= def.spawn.cost;
  }
  return picked;
}

/**
 * Is the current wave finished? Yes when everything is dead. Before the last
 * wave it also ends early when only a few stragglers have been left for a while.
 */
export function waveOver(alive: number, elapsedMs: number, isLastWave: boolean, rules: { stragglerCount: number; stragglerMs: number }): boolean {
  if (alive === 0) return true;
  return !isLastWave && alive <= rules.stragglerCount && elapsedMs >= rules.stragglerMs;
}

/** Each room's state. Only combat rooms fight; any other room is cleared the moment it is entered. */
export class RoomTracker {
  private readonly phases = new Map<number, RoomPhase>();
  private readonly combat: number[];

  constructor(rooms: readonly { id: number; type: RoomType }[]) {
    for (const r of rooms) this.phases.set(r.id, r.type === "start" ? "cleared" : "unvisited");
    this.combat = rooms.filter((r) => r.type === "combat").map((r) => r.id);
  }

  phase(roomId: number): RoomPhase {
    return this.phases.get(roomId) ?? "unvisited";
  }

  /** The player walked in. Returns the room's new state. */
  enter(roomId: number): RoomPhase {
    if (this.phase(roomId) === "unvisited") this.phases.set(roomId, this.combat.includes(roomId) ? "fighting" : "cleared");
    return this.phase(roomId);
  }

  /** The last wave is dead. */
  clear(roomId: number): void {
    if (this.phase(roomId) === "fighting") this.phases.set(roomId, "cleared");
  }

  get allCombatCleared(): boolean {
    return this.combat.every((id) => this.phase(id) === "cleared");
  }

  /** Room id -> state, for the minimap. */
  snapshot(): Record<number, RoomPhase> {
    return Object.fromEntries(this.phases);
  }
}
