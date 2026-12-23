/**
 * Map themes. Each theme is one tile atlas (PNG + JSON) under
 * the private game-assets storage area, project-unscheduled/tiles_v2/<theme>/ (the smooth cartoon set). The JSON's "tileset" block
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
  /** Share of plain floor that is a marked variant (cracks, stains, grass, puddles). The art repeats if this is high. */
  rareFloorRate: number;
  /** Colour grade over the whole map: saturation and contrast are -1..1 (0 = untouched); tint is a pale colour multiplied over the picture, tintAlpha how strongly. */
  grade: { saturate: number; contrast: number; tint: number; tintAlpha: number };
  /** Ambient particles: animation name in the particles atlas, how many on screen, drift speed in px/s, additive glow or not. */
  ambient: { anim: string; count: number; speed: [number, number]; fall: boolean; glow: boolean }[];
  /** Soft additive light pools in rooms (ceiling lights, neon spill): colour and strength. null = none. */
  lightPool: { color: number; alpha: number; flicker: boolean } | null;
  /** Drifting mist patches on screen (0 = none). */
  mist: number;
}

const theme = (id: ThemeId, name: string, rest: Omit<ThemeDef, "id" | "name" | "atlasKey" | "image" | "json">): ThemeDef => ({
  id, name, atlasKey: `tiles.${id}`,
  image: `${ASSET_ROOT}/tiles_v2/${id}/tiles_v2_${id}_atlas.png`,
  json: `${ASSET_ROOT}/tiles_v2/${id}/tiles_v2_${id}_atlas.json`,
  ...rest,
});

export const THEMES: Record<ThemeId, ThemeDef> = {
  city: theme("city", "Breakfast Kitchen", {
    scatterWeights: { crate: 4, barrel: 3, pallet_stack: 3, trash_bags: 3, traffic_cone: 2, fire_hydrant: 2, plant: 2, desk: 1, dumpster: 2 },
    water: false, waterDecor: [], farmPlants: [], pillars: ["traffic_cone"],
    rareFloorRate: 0.07,
    // Warm sunset with neon.
    grade: { saturate: 0.25, contrast: 0.08, tint: 0xffc9a0, tintAlpha: 0.38 },
    ambient: [
      { anim: "leaf_autumn", count: 6, speed: [20, 40], fall: true, glow: false },
      { anim: "dust_mote", count: 10, speed: [5, 10], fall: false, glow: true },
      { anim: "firefly_purple", count: 3, speed: [6, 12], fall: false, glow: true },
    ],
    lightPool: { color: 0xb04dff, alpha: 0.07, flicker: true }, mist: 0,
  }),
  swamp: theme("swamp", "Moss Lab", {
    // "plant" and the kratom_* props are farm crops here, so they are not scattered.
    scatterWeights: { crate: 3, barrel: 3, stump: 3, cattails: 4, powder_sacks: 3, lantern_post: 2, desk: 1, plant: 0, kratom_plant_red: 3, kratom_plant_young: 3 },
    water: true, waterDecor: ["lily_pads"], farmPlants: ["plant", "kratom_plant_red", "kratom_plant_young"], pillars: ["lantern_post"],
    rareFloorRate: 0.3,
    // Lush greens, teal water.
    grade: { saturate: 0.3, contrast: 0.06, tint: 0xc4f5e2, tintAlpha: 0.3 },
    ambient: [
      { anim: "firefly_yellow", count: 12, speed: [6, 14], fall: false, glow: true },
      { anim: "firefly_purple", count: 4, speed: [6, 12], fall: false, glow: true },
      { anim: "leaf_green", count: 6, speed: [15, 30], fall: true, glow: false },
    ],
    lightPool: null, mist: 4,
  }),
  office: theme("office", "Modern Office", {
    scatterWeights: { desk: 3, crate: 2, barrel: 2, office_chair: 3, plant: 3, filing_cabinet: 3, water_cooler: 2, copier: 2, evidence_boxes: 3, bookshelf: 2, server_rack_blink: 2 },
    water: false, waterDecor: [], farmPlants: [], pillars: ["plant"],
    rareFloorRate: 0.08,
    // Bright, with blue and purple accents.
    grade: { saturate: 0.22, contrast: 0.1, tint: 0xe4dcff, tintAlpha: 0.25 },
    ambient: [{ anim: "dust_mote", count: 18, speed: [4, 8], fall: false, glow: true }],
    lightPool: { color: 0xfff3c4, alpha: 0.12, flicker: false }, mist: 0,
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
  /** Floors that can be mixed at random. The rest (when this is given) only look right laid as a whole area. */
  mixableFloors?: string[];
  tiles: Record<string, { gridIndex: number; kind?: string }>;
  props: Record<string, TilesetProp>;
}

export interface TilesetProp {
  /** Cells covered, [wide, tall]. */
  footprint: [number, number];
  /** Sprite size in px. */
  size: [number, number];
  /** [x, y, w, h] in px from the sprite's top-left. null = nothing to bump into. */
  collider: [number, number, number, number] | null;
  destructible: boolean;
  blocksMovement: boolean;
  blocksBullets: boolean;
  /** "object" (y-sorted), "ground_decor*" (flat on the ground), "floor_overlay" (a shadow on the floor) or "wall_decor" (hung on a wall face). */
  layer: string;
  /** Looping animation in the animated atlas that draws this prop (dungeon/animatedProps.ts). */
  anim?: string;
  /** Break frames in the animated atlas: _00 intact, _01 damaged, _02 broken (the debris stays). */
  breakAnim?: string;
  /** What the broken prop still blocks (a collapsed desk is still in the way). Left out = nothing. */
  destroyed?: { blocksMovement: boolean; blocksBullets: boolean; collider: [number, number, number, number] | null };
}
