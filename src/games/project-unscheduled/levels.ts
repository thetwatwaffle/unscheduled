/**
 * Level registry. levels.ts drives the whole flow: adding level 2 = adding an
 * entry to LEVELS. Each level is a list of maps played in order, then its boss.
 */
import type { ThemeId } from "./themes";

export interface MapDef {
  theme: ThemeId;
  /** Rooms on the map, counting the start, chest and exit rooms. */
  rooms: [number, number];
  /** Combat rooms wanted. The map gets as many as fit inside `rooms`. */
  combatRooms: [number, number];
  /** Waves in each combat room. */
  waves: [number, number];
  /** A wave's budget = waveBudgetBase + level*2 + map index + wave index (see rooms/waves.ts). */
  waveBudgetBase: number;
  /** Chance (0-1) that the Dark Web Vendor shows up each time his visit comes round (see VENDOR in config.ts). */
  vendorChance: number;
  /** The vendor always visits this map, right at the start. */
  guaranteedVendor?: boolean;
  /** Chance that a cleared room leaves a wood chest. */
  chestChance: number;
  /** Small reward dropped when a room is cleared. */
  reward: { coins: [number, number]; energy: [number, number] };
}

export interface BossSlot { id: string; theme: ThemeId }

/** The boss that follows the last map of every level, unless the level's entry names another. */
export const DEFAULT_BOSS: BossSlot = { id: "health_czar", theme: "office" };

export interface LevelDef {
  id: number;
  name: string;
  /** One entry per map (floor) of the level, played in order. */
  maps: MapDef[];
  /** The level's boss (an id from bosses.ts) and the look of its room. Left out = DEFAULT_BOSS. */
  boss?: BossSlot;
}

/** Rules shared by every room's waves. */
export const WAVE_RULES = {
  /** The next wave starts early when this few enemies are left for this long. */
  stragglerCount: 2,
  stragglerMs: 12000,
  /** Pause between the doors closing and the first wave, and between waves. */
  firstWaveDelayMs: 500,
  nextWaveDelayMs: 700,
  /** Most enemies one wave may hold, whatever its budget. */
  maxEnemies: 12,
  /** Enemies appear at least this many tiles from the player. */
  spawnMinTiles: 4,
} as const;

/** Rooms that are not combat rooms: start, chest and exit. */
export const SPECIAL_ROOMS = 3;

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: "Operation Schedule One",
    maps: [
      { theme: "city", rooms: [7, 8], combatRooms: [4, 5], waves: [2, 2], waveBudgetBase: 2, vendorChance: 0.6, chestChance: 0.25, reward: { coins: [2, 4], energy: [1, 1] } },
      { theme: "swamp", rooms: [7, 9], combatRooms: [4, 6], waves: [2, 3], waveBudgetBase: 3, vendorChance: 0.7, chestChance: 0.25, reward: { coins: [3, 5], energy: [1, 2] } },
      { theme: "office", rooms: [8, 9], combatRooms: [5, 6], waves: [2, 3], waveBudgetBase: 4, vendorChance: 0.7, guaranteedVendor: true, chestChance: 0.3, reward: { coins: [3, 6], energy: [1, 2] } },
    ],
    // No `boss` here: The Health Czar (DEFAULT_BOSS) follows the last map.
  },
];

export function getLevel(id: number): LevelDef {
  const found = LEVELS.find((l) => l.id === id) ?? LEVELS[0];
  if (!found) throw new Error("No levels registered");
  return found;
}

/** The boss a level ends with. */
export function levelBoss(level: Pick<LevelDef, "boss">): BossSlot {
  return level.boss ?? DEFAULT_BOSS;
}

/** Total rooms to generate for a map: the wanted combat rooms plus the special rooms, kept inside `rooms`. */
export function roomRange(map: Pick<MapDef, "rooms" | "combatRooms">): [number, number] {
  const fit = (combat: number) => Math.min(map.rooms[1], Math.max(map.rooms[0], combat + SPECIAL_ROOMS));
  return [fit(map.combatRooms[0]), fit(map.combatRooms[1])];
}

/** The boss stage has no waves, vendor or room rewards: one arena, built from the boss entry. */
export function bossMapDef(level: LevelDef): MapDef {
  return { theme: levelBoss(level).theme, rooms: [2, 2], combatRooms: [0, 0], waves: [0, 0], waveBudgetBase: 0, vendorChance: 0, chestChance: 0, reward: { coins: [0, 0], energy: [0, 0] } };
}

/** True when another level follows this one. */
export function hasNextLevel(levelId: number): boolean {
  return LEVELS.some((l) => l.id === levelId + 1);
}

/** Where the run is: a map of the level (0 = first), or its boss room. */
export type Stage = number | "boss";

/** HUD label: "1-1", "1-2", "1-3", "1-BOSS". */
export function stageLabel(levelId: number, stage: Stage): string {
  return `${levelId}-${stage === "boss" ? "BOSS" : stage + 1}`;
}

/** The card shown while a stage loads: "1-2 · SWAMP", "1-BOSS · THE HEALTH CZAR". */
export function stageCard(levelId: number, stage: Stage, name: string): string {
  return `${stageLabel(levelId, stage)} · ${name.toUpperCase()}`;
}

/** What the portal leads to: the next map, or the boss room after the last one. */
export function nextStage(level: LevelDef, mapIndex: number): Stage {
  return mapIndex + 1 < level.maps.length ? mapIndex + 1 : "boss";
}
