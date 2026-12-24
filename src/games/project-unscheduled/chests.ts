/**
 * Soul Knight-style treasure chests. Rules only: no Phaser.
 * Spawning, the 5-frame open, stay-open, and reward pools live here so tests
 * and the live director share one source of truth.
 */
import type { RoomType } from "./dungeon/generator";
import { CHEST_ATLAS_ENTRIES, CHEST_IDS, type ChestId } from "./chestsAtlas";
import type { ChestTier } from "./weapons";
import type { Rng } from "./combat/rules";

export const CHEST_FRAME_MS = 90;
export const CHEST_OPEN_FRAMES = 5;
export const RARE_CLEAR_CHANCE = 0.18;
export const CHEST_WALK_RADIUS = 52;

/** Visual width as a share of one tile, scaled from the bottom-center foot line. */
export const CHEST_TIER_SCALE: Record<ChestId, number> = {
  lunchbox_chest: 0.80,
  breakfast_special_chest: 1.05,
  grand_slam_chest: 1.35,
};

export function chestScale(id: ChestId): number {
  return CHEST_TIER_SCALE[id];
}

export function chestWalkRadius(id: ChestId): number {
  return CHEST_WALK_RADIUS * chestScale(id);
}

export type ChestPhase = "closed" | "opening" | "open";

export interface ChestOpenState {
  phase: ChestPhase;
  frame: number;
  openedAt: number;
}

export interface TreasureLoot {
  coins: number;
  energy: number;
  heart: boolean;
  armor: boolean;
  weapon: boolean;
  rareUpgrade: boolean;
  bonus: boolean;
}

const between = (min: number, max: number, rng: Rng): number => min + Math.floor(rng() * (max - min + 1));

/** Weapon-registry tier used when a chest rolls a special weapon. */
export function weaponTierFor(id: ChestId): ChestTier {
  if (id === "grand_slam_chest") return "boss";
  if (id === "breakfast_special_chest") return "gold";
  return "wood";
}

export function rewardPool(id: ChestId): readonly string[] {
  return CHEST_ATLAS_ENTRIES[id]?.rewardPool ?? [];
}

/** Treasure rooms hold the Breakfast Special; supply (shop) rooms hold a Lunchbox. */
export function chestIdForRoom(type: RoomType): ChestId | null {
  if (type === "chest") return "breakfast_special_chest";
  if (type === "shop") return "lunchbox_chest";
  return null;
}

/** A cleared combat room always leaves a Lunchbox, or a Breakfast Special on a rare clear. */
export function chestIdForCombatClear(rare: boolean): ChestId {
  return rare ? "breakfast_special_chest" : "lunchbox_chest";
}

export function chestIdForBossVictory(): ChestId {
  return "grand_slam_chest";
}

export function isRareCombatClear(rng: Rng): boolean {
  return rng() < RARE_CLEAR_CHANCE;
}

export function closedChest(): ChestOpenState {
  return { phase: "closed", frame: 0, openedAt: 0 };
}

/** Starts the 0→4 opening. Already opening or open chests stay as they are. */
export function beginOpen(state: ChestOpenState, now: number): ChestOpenState {
  if (state.phase !== "closed") return state;
  return { phase: "opening", frame: 0, openedAt: now };
}

/** Advances the opening strip. Frame 4 stays put and cannot be opened again. */
export function tickChest(state: ChestOpenState, now: number): ChestOpenState {
  if (state.phase === "closed") return state;
  if (state.phase === "open") return { phase: "open", frame: CHEST_OPEN_FRAMES - 1, openedAt: state.openedAt };
  const frame = Math.min(CHEST_OPEN_FRAMES - 1, Math.floor((now - state.openedAt) / CHEST_FRAME_MS));
  if (frame >= CHEST_OPEN_FRAMES - 1) return { phase: "open", frame: CHEST_OPEN_FRAMES - 1, openedAt: state.openedAt };
  return { phase: "opening", frame, openedAt: state.openedAt };
}

export function chestFrameName(id: ChestId, frame: number): string {
  const frames = CHEST_ATLAS_ENTRIES[id]?.frames ?? [];
  const index = Math.max(0, Math.min(frames.length - 1, frame));
  return frames[index] ?? `${id}_0`;
}

/** Loot rolled from the chest's reward pool. */
export function rollTreasureLoot(id: ChestId, rng: Rng): TreasureLoot {
  const pool = new Set(rewardPool(id));
  switch (id) {
    case "lunchbox_chest":
      return {
        coins: between(2, 5, rng),
        energy: between(1, 2, rng),
        heart: pool.has("health_pickups") && rng() < 0.55,
        armor: pool.has("armor_pickups") && rng() < 0.55,
        weapon: false,
        rareUpgrade: false,
        bonus: false,
      };
    case "breakfast_special_chest":
      return {
        coins: between(1, 3, rng),
        energy: between(1, 2, rng),
        heart: false,
        armor: false,
        weapon: pool.has("special_weapons"),
        rareUpgrade: pool.has("rare_upgrades") || pool.has("rare_perks"),
        bonus: false,
      };
    case "grand_slam_chest":
      return {
        coins: between(10, 16, rng),
        energy: between(3, 5, rng),
        heart: true,
        armor: true,
        weapon: pool.has("special_weapons") || pool.has("legendary_loot"),
        rareUpgrade: pool.has("legendary_loot"),
        bonus: pool.has("bonus_coins") || pool.has("bonus_energy") || pool.has("boss_rewards"),
      };
    default: {
      const never: never = id;
      return never;
    }
  }
}

export function allChestIds(): readonly ChestId[] {
  return CHEST_IDS;
}
