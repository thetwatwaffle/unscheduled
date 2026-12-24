/**
 * Breakfast Kitchen and Modern Office pixel-art atlases. Frame rectangles come
 * from the bundled JSON; prop roles drive semantic room placement. Phaser-free.
 */
import kitchenAtlas from "./assets/biomes/kitchen_atlas.json";
import officeAtlas from "./assets/biomes/office_atlas.json";
import kitchenAtlasUrl from "./assets/biomes/kitchen_atlas.png";
import officeAtlasUrl from "./assets/biomes/office_atlas.png";
import type { TilesetProp } from "./themes";

export type BiomeAtlasId = "kitchen" | "office";

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: string;
}

export interface BiomeAtlasDef {
  id: BiomeAtlasId;
  textureKey: string;
  imageUrl: string;
  frames: Record<string, AtlasFrame>;
}

export type PropRole = "wall" | "corner" | "solidCover" | "breakable" | "surface" | "shop" | "chair";

export interface BiomeKit {
  atlas: BiomeAtlasId;
  wall: string[];
  corner: string[];
  solidCover: string[];
  breakable: string[];
  surface: string[];
  chair?: string;
  hostSurface: string[];
  shopCounter: string;
  pedestals: [string, string, string];
}

const framesOf = (atlas: { frames: Record<string, AtlasFrame> }): Record<string, AtlasFrame> => atlas.frames;

const kitchenFrames = framesOf(kitchenAtlas);
const officeFrames = framesOf(officeAtlas);
const deskFrame = officeFrames["cubicle_desk"];
if (deskFrame) officeFrames["cubicle_block"] = deskFrame;
const shopCounterFrame = kitchenFrames["shop_counter"];
if (shopCounterFrame) kitchenFrames["prep_counter"] = shopCounterFrame;
const islandFrame = kitchenFrames["island_block"];
if (islandFrame) kitchenFrames["counter_block"] = islandFrame;

export const BIOME_ATLASES: Record<BiomeAtlasId, BiomeAtlasDef> = {
  kitchen: { id: "kitchen", textureKey: "biome.kitchen", imageUrl: kitchenAtlasUrl, frames: kitchenFrames },
  office: { id: "office", textureKey: "biome.office", imageUrl: officeAtlasUrl, frames: officeFrames },
};

export const KITCHEN_KIT: BiomeKit = {
  atlas: "kitchen",
  wall: ["prep_counter", "stove", "espresso"],
  corner: ["crate", "syrup_barrel_regular"],
  solidCover: ["island_block", "counter_block"],
  breakable: ["crate", "cereal_boxes", "syrup_barrel_regular", "syrup_barrel"],
  surface: ["pancakes", "eggs_bacon", "toaster", "waffle_iron", "mug_blue", "mug_checkered", "milk_carton", "butter", "utensils", "syrup_jug"],
  hostSurface: ["island_block", "counter_block", "shop_counter"],
  shopCounter: "shop_counter",
  pedestals: ["pedestal_cyan", "pedestal_gold", "pedestal_magenta"],
};

export const OFFICE_KIT: BiomeKit = {
  atlas: "office",
  wall: ["filing_cabinet", "printer", "water_cooler"],
  corner: ["potted_plant", "banker_boxes"],
  solidCover: ["cubicle_desk", "cubicle_block"],
  breakable: ["banker_boxes", "filing_cabinet", "office_chair", "potted_plant"],
  surface: ["laptop_1", "laptop_2", "mug_dark", "mug_white", "stapler_1", "stapler_2", "papers", "sticky_notes"],
  chair: "office_chair",
  hostSurface: ["cubicle_desk", "cubicle_block", "shop_counter"],
  shopCounter: "shop_counter",
  pedestals: ["pedestal_cyan", "pedestal_gold", "pedestal_magenta"],
};

const solid = (w: number, h: number, size: [number, number], destructible = false): TilesetProp => ({
  footprint: [w, h],
  size,
  collider: [6, Math.max(8, size[1] - 28), Math.max(16, size[0] - 12), 24],
  destructible,
  blocksMovement: true,
  blocksBullets: true,
  layer: "object",
});

const flat = (size: [number, number]): TilesetProp => ({
  footprint: [1, 1],
  size,
  collider: null,
  destructible: false,
  blocksMovement: false,
  blocksBullets: false,
  layer: "ground_decor",
});

/** Collision and draw sizes for every atlas prop the generator can place. */
export const BIOME_PROP_DEFS: Record<string, TilesetProp> = {
  island_block: solid(2, 1, [128, 92]),
  counter_block: solid(1, 1, [64, 80]),
  prep_counter: solid(2, 1, [128, 80]),
  stove: solid(2, 1, [128, 84]),
  espresso: solid(1, 1, [64, 80]),
  crate: solid(1, 1, [64, 72], true),
  cereal_boxes: solid(1, 1, [64, 80], true),
  syrup_barrel: solid(1, 1, [64, 76], true),
  syrup_barrel_regular: solid(1, 1, [64, 76], true),
  syrup_barrel_explosive: solid(1, 1, [64, 86], true),
  espresso_tank: solid(1, 1, [64, 86], true),
  grease_fryer: { ...flat([64, 64]), destructible: true, blocksBullets: true },
  whipped_cream_canister: solid(1, 1, [48, 84], true),
  waffle_griddle_trap: { ...flat([64, 64]), layer: "ground_decor" },
  toaster_mine: { ...flat([64, 64]), destructible: true, blocksBullets: true },
  cubicle_desk: solid(2, 1, [128, 92]),
  cubicle_block: solid(1, 1, [64, 80]),
  filing_cabinet: solid(1, 1, [60, 80], true),
  printer: solid(2, 1, [112, 80]),
  water_cooler: solid(1, 1, [52, 84]),
  banker_boxes: solid(1, 1, [64, 84], true),
  potted_plant: solid(1, 1, [60, 84], true),
  office_chair: { ...solid(1, 1, [52, 72], true), blocksBullets: false },
  shop_counter: solid(3, 2, [220, 124]),
  pedestal_cyan: flat([56, 88]),
  pedestal_gold: flat([56, 88]),
  pedestal_magenta: flat([56, 88]),
  pancakes: flat([56, 48]),
  eggs_bacon: flat([60, 44]),
  toaster: flat([56, 56]),
  waffle_iron: flat([52, 56]),
  mug_blue: flat([32, 36]),
  mug_checkered: flat([32, 36]),
  milk_carton: flat([28, 48]),
  butter: flat([40, 32]),
  utensils: flat([36, 48]),
  syrup_jug: flat([32, 48]),
  laptop_1: flat([40, 36]),
  laptop_2: flat([40, 36]),
  mug_dark: flat([28, 30]),
  mug_white: flat([28, 30]),
  stapler_1: flat([24, 28]),
  stapler_2: flat([24, 28]),
  papers: flat([56, 36]),
  sticky_notes: flat([40, 28]),
};

export function biomePropDef(name: string): TilesetProp | undefined {
  return BIOME_PROP_DEFS[name];
}

export function kitForAtlas(id: BiomeAtlasId): BiomeKit {
  return id === "kitchen" ? KITCHEN_KIT : OFFICE_KIT;
}
