/**
 * Map themes. Each theme is one tile atlas (PNG + JSON) under
 * public/game/project-unscheduled/tiles/<theme>/. The JSON's "tileset" block
 * names every tile and prop, so new art usually needs no code change; this
 * file only says how each theme likes its rooms dressed.
 */
import { ASSET_ROOT } from "./config";

export type ThemeId = "city" | "swamp" | "office";

export interface ThemeDef {
  id: ThemeId;
  name: string;
  /** Texture key of the atlas (also listed in assetManifest.ts). */
  atlasKey: string;
  image: string;
  json: string;
  /**
   * How often each scattered prop appears (higher = more). Props in the atlas
   * that are not listed here still appear, with weight 1; a weight of 0 hides one.
   */
  scatterWeights: Record<string, number>;
  /** Ponds in some rooms (needs water_* tiles). */
  water: boolean;
  /** Props that float on water. */
  waterDecor: string[];
  /** Farm plots: crop_row_* floor with these props planted in rows. Empty = no farms. */
  farmPlants: string[];
  /** Props that frame the middle of a chest or exit room (the first one the atlas has is used). */
  pillars: string[];
}

const theme = (id: ThemeId, name: string, rest: Omit<ThemeDef, "id" | "name" | "atlasKey" | "image" | "json">): ThemeDef => ({
  id, name, atlasKey: `tiles.${id}`,
  image: `${ASSET_ROOT}/tiles/${id}/tiles_${id}_atlas.png`,
  json: `${ASSET_ROOT}/tiles/${id}/tiles_${id}_atlas.json`,
  ...rest,
});

export const THEMES: Record<ThemeId, ThemeDef> = {
  city: theme("city", "City", {
    scatterWeights: { crate: 4, barrel: 3, pallet_stack: 3, trash_bags: 3, traffic_cone: 2, plant: 2, desk: 1, dumpster: 2 },
    water: false, waterDecor: [], farmPlants: [], pillars: ["traffic_cone"],
  }),
  swamp: theme("swamp", "Swamp", {
    // "plant" and the kratom_* props are farm crops here, so they are not scattered.
    scatterWeights: { crate: 3, barrel: 3, stump: 3, cattails: 4, powder_sacks: 3, lantern_post: 2, desk: 1, plant: 0, kratom_plant_red: 0, kratom_plant_young: 0 },
    water: true, waterDecor: ["lily_pads"], farmPlants: ["plant", "kratom_plant_red", "kratom_plant_young"], pillars: ["lantern_post"],
  }),
  office: theme("office", "Office", {
    scatterWeights: { desk: 3, crate: 2, barrel: 2, office_chair: 3, plant: 3, filing_cabinet: 3, water_cooler: 2, copier: 2 },
    water: false, waterDecor: [], farmPlants: [], pillars: ["plant"],
  }),
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && value in THEMES;
}

/** The parts of an atlas JSON's "tileset" block the game reads. */
export interface TilesetData {
  tileSize: number;
  floorVariants: string[];
  tiles: Record<string, { gridIndex: number; kind?: string }>;
  props: Record<string, TilesetProp>;
}

export interface TilesetProp {
  /** Cells covered, [wide, tall]. */
  footprint: [number, number];
  /** Sprite size in px. */
  size: [number, number];
  /** [x, y, w, h] in px from the sprite's top-left. */
  collider: [number, number, number, number];
  destructible: boolean;
  blocksMovement: boolean;
  blocksBullets: boolean;
  /** "object" (y-sorted), "ground_decor" (flat on the ground) or "wall_decor" (hung on a wall face). */
  layer: string;
}
