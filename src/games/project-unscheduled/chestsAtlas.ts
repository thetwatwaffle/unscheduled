/**
 * D2's treasure-chest atlas. Frames are {x,y,w,h} in atlas pixels.
 * Phaser-free so the preview and the live game share the same rectangles.
 */
import chestsAtlas from "./assets/chests/chests_atlas.json";
import chestsAtlasUrl from "./assets/chests/chests_atlas.png";

export interface ChestFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ChestAtlasEntry {
  tier: number;
  name: string;
  frames: string[];
  rewardPool: string[];
}

export const CHESTS_ATLAS_KEY = "chests.d2";
export const CHESTS_ATLAS_URL = chestsAtlasUrl;
export const CHEST_ATLAS_FRAMES = chestsAtlas.frames as Record<string, ChestFrame>;
export const CHEST_ATLAS_ENTRIES = chestsAtlas.chests as Record<string, ChestAtlasEntry>;

export const CHEST_IDS = ["lunchbox_chest", "breakfast_special_chest", "grand_slam_chest"] as const;
export type ChestId = (typeof CHEST_IDS)[number];

export function chestAtlasFrame(name: string): ChestFrame | undefined {
  return CHEST_ATLAS_FRAMES[name];
}

export function chestEntry(id: string): ChestAtlasEntry | undefined {
  return CHEST_ATLAS_ENTRIES[id];
}

export function isChestId(id: string): id is ChestId {
  return (CHEST_IDS as readonly string[]).includes(id);
}
