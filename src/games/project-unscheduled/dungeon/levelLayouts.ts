/**
 * D2's saved Level Rule Maker layouts, mapped onto the live Breakfast Kitchen
 * and Modern Office prop IDs. Phaser-free.
 */
import { BIOME_PROP_DEFS, type BiomeAtlasId } from "../biomeAtlas";
import { HAZARD_FRAMES } from "../hazardAtlas";

export type LayoutRole = "unbreakable" | "breakable" | "tabletop" | "wallOnly";
export type DoorSide = "N" | "S" | "E" | "W";

export interface SavedLayoutItem {
  item: string;
  name: string;
  x: number;
  y: number;
  w: number;
  role: LayoutRole;
}

export interface SavedLayout {
  id: string;
  biome: BiomeAtlasId;
  room: "combat" | "fight" | "boss";
  w: number;
  h: number;
  doors: DoorSide[];
  layout: SavedLayoutItem[];
}

/** Level Rule Maker ids → live atlas / hazard ids. */
export const LAYOUT_ITEM_MAP: Record<string, string> = {
  counter_block: "counter_block",
  pancakes: "pancakes",
  bacon_eggs: "eggs_bacon",
  k_crate: "crate",
  k_mug: "mug_blue",
  syrup_bottle: "syrup_jug",
  cereal: "cereal_boxes",
  k_barrel: "syrup_barrel_regular",
  island: "island_block",
  utensils: "utensils",
  toaster: "toaster",
  waffle_iron: "waffle_iron",
  milk_carton: "milk_carton",
  butter: "butter",
  stove: "stove",
  sconce: "sconce",
  copier: "printer",
  cooler: "water_cooler",
  filing: "filing_cabinet",
  cubicle: "cubicle_desk",
  stapler: "stapler_2",
  sticky: "sticky_notes",
  chair: "office_chair",
  divider: "cubicle_block",
  plant: "potted_plant",
  o_mug: "mug_white",
  laptop: "laptop_1",
  banker: "banker_boxes",
};

export function mapLayoutItem(item: string): string {
  return LAYOUT_ITEM_MAP[item] ?? item;
}

export function layoutSpriteKnown(name: string): boolean {
  return Boolean(BIOME_PROP_DEFS[name] || HAZARD_FRAMES[name] || name === "sconce");
}

const item = (id: string, name: string, x: number, y: number, role: LayoutRole, w = 1): SavedLayoutItem => ({
  item: id, name, x, y, w, role,
});

export const KITCHEN_COMBAT_LAYOUT: SavedLayout = {
  id: "kitchen-combat-14x12",
  biome: "kitchen",
  room: "combat",
  w: 14,
  h: 12,
  doors: ["N", "S", "E", "W"],
  layout: [
    item("counter_block", "Counter Block", 5, 0, "unbreakable"),
    item("pancakes", "Pancakes", 5, 0, "tabletop"),
    item("counter_block", "Counter Block", 8, 0, "unbreakable"),
    item("bacon_eggs", "Bacon & Eggs", 8, 0, "tabletop"),
    item("k_crate", "Wooden Crate", 1, 1, "breakable"),
    item("k_crate", "Wooden Crate", 2, 1, "breakable"),
    item("counter_block", "Counter Block", 5, 1, "unbreakable"),
    item("k_mug", "Coffee Mug", 5, 1, "tabletop"),
    item("counter_block", "Counter Block", 8, 1, "unbreakable"),
    item("syrup_bottle", "Syrup Bottle", 8, 1, "tabletop"),
    item("cereal", "Cereal Box Stack", 11, 1, "breakable"),
    item("cereal", "Cereal Box Stack", 12, 1, "breakable"),
    item("k_crate", "Wooden Crate", 1, 2, "breakable"),
    item("k_crate", "Wooden Crate", 2, 2, "breakable"),
    item("cereal", "Cereal Box Stack", 11, 2, "breakable"),
    item("cereal", "Cereal Box Stack", 12, 2, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 4, 3, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 6, 3, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 7, 3, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 9, 3, "breakable"),
    item("island", "Kitchen Island", 0, 4, "unbreakable", 2),
    item("k_mug", "Coffee Mug", 0, 4, "tabletop"),
    item("syrup_bottle", "Syrup Bottle", 1, 4, "tabletop"),
    item("k_barrel", "Maple Syrup Barrel", 4, 4, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 5, 4, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 6, 4, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 7, 4, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 8, 4, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 9, 4, "breakable"),
    item("island", "Kitchen Island", 12, 4, "unbreakable", 2),
    item("utensils", "Utensils", 12, 4, "tabletop"),
    item("bacon_eggs", "Bacon & Eggs", 13, 4, "tabletop"),
    item("k_barrel", "Maple Syrup Barrel", 4, 5, "breakable"),
    item("counter_block", "Counter Block", 5, 5, "unbreakable"),
    item("k_mug", "Coffee Mug", 5, 5, "tabletop"),
    item("k_barrel", "Maple Syrup Barrel", 6, 5, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 7, 5, "breakable"),
    item("counter_block", "Counter Block", 8, 5, "unbreakable"),
    item("syrup_bottle", "Syrup Bottle", 8, 5, "tabletop"),
    item("k_barrel", "Maple Syrup Barrel", 9, 5, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 4, 6, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 5, 6, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 6, 6, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 7, 6, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 8, 6, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 9, 6, "breakable"),
    item("island", "Kitchen Island", 0, 7, "unbreakable", 2),
    item("toaster", "Toaster", 0, 7, "tabletop"),
    item("bacon_eggs", "Bacon & Eggs", 1, 7, "tabletop"),
    item("k_barrel", "Maple Syrup Barrel", 4, 7, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 5, 7, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 6, 7, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 7, 7, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 8, 7, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 9, 7, "breakable"),
    item("island", "Kitchen Island", 12, 7, "unbreakable", 2),
    item("utensils", "Utensils", 12, 7, "tabletop"),
    item("k_mug", "Coffee Mug", 13, 7, "tabletop"),
    item("k_barrel", "Maple Syrup Barrel", 5, 8, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 8, 8, "breakable"),
    item("cereal", "Cereal Box Stack", 1, 9, "breakable"),
    item("cereal", "Cereal Box Stack", 2, 9, "breakable"),
    item("k_crate", "Wooden Crate", 11, 9, "breakable"),
    item("k_crate", "Wooden Crate", 12, 9, "breakable"),
    item("cereal", "Cereal Box Stack", 1, 10, "breakable"),
    item("cereal", "Cereal Box Stack", 2, 10, "breakable"),
    item("counter_block", "Counter Block", 5, 10, "unbreakable"),
    item("pancakes", "Pancakes", 5, 10, "tabletop"),
    item("counter_block", "Counter Block", 8, 10, "unbreakable"),
    item("syrup_bottle", "Syrup Bottle", 8, 10, "tabletop"),
    item("k_crate", "Wooden Crate", 11, 10, "breakable"),
    item("k_crate", "Wooden Crate", 12, 10, "breakable"),
    item("counter_block", "Counter Block", 5, 11, "unbreakable"),
    item("toaster", "Toaster", 5, 11, "tabletop"),
    item("counter_block", "Counter Block", 8, 11, "unbreakable"),
    item("k_mug", "Coffee Mug", 8, 11, "tabletop"),
  ],
};

export const KITCHEN_FIGHT_LAYOUT: SavedLayout = {
  id: "kitchen-fight-10x8",
  biome: "kitchen",
  room: "fight",
  w: 10,
  h: 8,
  doors: ["S"],
  layout: [
    item("cereal", "Cereal Box Stack", 3, 0, "breakable"),
    item("cereal", "Cereal Box Stack", 6, 0, "breakable"),
    item("k_crate", "Wooden Crate", 1, 1, "breakable"),
    item("cereal", "Cereal Box Stack", 3, 1, "breakable"),
    item("cereal", "Cereal Box Stack", 6, 1, "breakable"),
    item("k_crate", "Wooden Crate", 8, 1, "breakable"),
    item("cereal", "Cereal Box Stack", 3, 2, "breakable"),
    item("cereal", "Cereal Box Stack", 6, 2, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 1, 3, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 8, 3, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 1, 4, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 8, 4, "breakable"),
    item("cereal", "Cereal Box Stack", 3, 5, "breakable"),
    item("cereal", "Cereal Box Stack", 6, 5, "breakable"),
    item("k_crate", "Wooden Crate", 1, 6, "breakable"),
    item("cereal", "Cereal Box Stack", 3, 6, "breakable"),
    item("cereal", "Cereal Box Stack", 6, 6, "breakable"),
    item("k_crate", "Wooden Crate", 8, 6, "breakable"),
    item("cereal", "Cereal Box Stack", 3, 7, "breakable"),
    item("cereal", "Cereal Box Stack", 6, 7, "breakable"),
  ],
};

export const OFFICE_COMBAT_LAYOUT: SavedLayout = {
  id: "office-combat-14x12",
  biome: "office",
  room: "combat",
  w: 14,
  h: 12,
  doors: ["N", "S", "E", "W"],
  layout: [
    item("copier", "Copier", 1, 0, "wallOnly"),
    item("cooler", "Water Cooler", 12, 0, "wallOnly"),
    item("filing", "Filing Cabinet", 1, 1, "breakable"),
    item("filing", "Filing Cabinet", 12, 1, "breakable"),
    item("cubicle", "Cubicle Desk", 4, 2, "unbreakable", 2),
    item("stapler", "Red Stapler", 4, 2, "tabletop"),
    item("cubicle", "Cubicle Desk", 6, 2, "unbreakable", 2),
    item("cubicle", "Cubicle Desk", 8, 2, "unbreakable", 2),
    item("sticky", "Sticky Notes", 9, 2, "tabletop"),
    item("chair", "Office Chair", 0, 3, "breakable"),
    item("divider", "Divider Block", 2, 3, "unbreakable"),
    item("plant", "Potted Plant", 6, 3, "breakable"),
    item("plant", "Potted Plant", 7, 3, "breakable"),
    item("divider", "Divider Block", 11, 3, "unbreakable"),
    item("sticky", "Sticky Notes", 11, 3, "tabletop"),
    item("chair", "Office Chair", 13, 3, "breakable"),
    item("cubicle", "Cubicle Desk", 0, 4, "unbreakable", 2),
    item("o_mug", "Coffee Mug", 1, 4, "tabletop"),
    item("cubicle", "Cubicle Desk", 2, 4, "unbreakable", 2),
    item("plant", "Potted Plant", 6, 4, "breakable"),
    item("plant", "Potted Plant", 7, 4, "breakable"),
    item("cubicle", "Cubicle Desk", 10, 4, "unbreakable", 2),
    item("cubicle", "Cubicle Desk", 12, 4, "unbreakable", 2),
    item("laptop", "Laptop", 12, 4, "tabletop"),
    item("banker", "Banker Box Stack", 5, 5, "breakable"),
    item("chair", "Office Chair", 6, 5, "breakable"),
    item("chair", "Office Chair", 7, 5, "breakable"),
    item("banker", "Banker Box Stack", 8, 5, "breakable"),
    item("banker", "Banker Box Stack", 5, 6, "breakable"),
    item("chair", "Office Chair", 6, 6, "breakable"),
    item("chair", "Office Chair", 7, 6, "breakable"),
    item("banker", "Banker Box Stack", 8, 6, "breakable"),
    item("cubicle", "Cubicle Desk", 0, 7, "unbreakable", 2),
    item("sticky", "Sticky Notes", 0, 7, "tabletop"),
    item("cubicle", "Cubicle Desk", 2, 7, "unbreakable", 2),
    item("laptop", "Laptop", 3, 7, "tabletop"),
    item("plant", "Potted Plant", 6, 7, "breakable"),
    item("plant", "Potted Plant", 7, 7, "breakable"),
    item("cubicle", "Cubicle Desk", 10, 7, "unbreakable", 2),
    item("cubicle", "Cubicle Desk", 12, 7, "unbreakable", 2),
    item("o_mug", "Coffee Mug", 13, 7, "tabletop"),
    item("chair", "Office Chair", 0, 8, "breakable"),
    item("divider", "Divider Block", 2, 8, "unbreakable"),
    item("sticky", "Sticky Notes", 2, 8, "tabletop"),
    item("plant", "Potted Plant", 6, 8, "breakable"),
    item("plant", "Potted Plant", 7, 8, "breakable"),
    item("divider", "Divider Block", 11, 8, "unbreakable"),
    item("sticky", "Sticky Notes", 11, 8, "tabletop"),
    item("chair", "Office Chair", 13, 8, "breakable"),
    item("cubicle", "Cubicle Desk", 4, 9, "unbreakable", 2),
    item("cubicle", "Cubicle Desk", 6, 9, "unbreakable", 2),
    item("stapler", "Red Stapler", 6, 9, "tabletop"),
    item("cubicle", "Cubicle Desk", 8, 9, "unbreakable", 2),
    item("sticky", "Sticky Notes", 9, 9, "tabletop"),
    item("filing", "Filing Cabinet", 1, 10, "breakable"),
    item("filing", "Filing Cabinet", 12, 10, "breakable"),
  ],
};

export const KITCHEN_BOSS_LAYOUT: SavedLayout = {
  id: "kitchen-boss-14x16",
  biome: "kitchen",
  room: "boss",
  w: 14,
  h: 16,
  doors: ["S"],
  layout: [
    item("island", "Kitchen Island", 0, 0, "unbreakable", 2),
    item("waffle_iron", "Waffle Iron", 0, 0, "tabletop"),
    item("syrup_bottle", "Syrup Bottle", 1, 0, "tabletop"),
    item("stove", "Stove", 2, 0, "wallOnly", 2),
    item("counter_block", "Counter Block", 4, 0, "unbreakable"),
    item("milk_carton", "Milk Carton", 4, 0, "tabletop"),
    item("sconce", "Wall Sconce", 5, 0, "wallOnly"),
    item("sconce", "Wall Sconce", 8, 0, "wallOnly"),
    item("counter_block", "Counter Block", 9, 0, "unbreakable"),
    item("butter", "Butter Dish", 9, 0, "tabletop"),
    item("stove", "Stove", 10, 0, "wallOnly", 2),
    item("island", "Kitchen Island", 12, 0, "unbreakable", 2),
    item("k_mug", "Coffee Mug", 12, 0, "tabletop"),
    item("toaster", "Toaster", 13, 0, "tabletop"),
    item("cereal", "Cereal Box Stack", 0, 2, "breakable"),
    item("cereal", "Cereal Box Stack", 2, 2, "breakable"),
    item("cereal", "Cereal Box Stack", 11, 2, "breakable"),
    item("cereal", "Cereal Box Stack", 13, 2, "breakable"),
    item("cereal", "Cereal Box Stack", 1, 3, "breakable"),
    item("cereal", "Cereal Box Stack", 3, 3, "breakable"),
    item("cereal", "Cereal Box Stack", 10, 3, "breakable"),
    item("cereal", "Cereal Box Stack", 12, 3, "breakable"),
    item("cereal", "Cereal Box Stack", 0, 4, "breakable"),
    item("cereal", "Cereal Box Stack", 2, 4, "breakable"),
    item("cereal", "Cereal Box Stack", 11, 4, "breakable"),
    item("cereal", "Cereal Box Stack", 13, 4, "breakable"),
    item("cereal", "Cereal Box Stack", 3, 5, "breakable"),
    item("cereal", "Cereal Box Stack", 10, 5, "breakable"),
    item("k_crate", "Wooden Crate", 4, 7, "breakable"),
    item("k_crate", "Wooden Crate", 9, 7, "breakable"),
    item("k_crate", "Wooden Crate", 1, 8, "breakable"),
    item("k_crate", "Wooden Crate", 3, 8, "breakable"),
    item("k_crate", "Wooden Crate", 10, 8, "breakable"),
    item("k_crate", "Wooden Crate", 12, 8, "breakable"),
    item("k_crate", "Wooden Crate", 0, 9, "breakable"),
    item("k_crate", "Wooden Crate", 2, 9, "breakable"),
    item("k_crate", "Wooden Crate", 11, 9, "breakable"),
    item("k_crate", "Wooden Crate", 13, 9, "breakable"),
    item("k_crate", "Wooden Crate", 1, 10, "breakable"),
    item("k_crate", "Wooden Crate", 3, 10, "breakable"),
    item("k_crate", "Wooden Crate", 10, 10, "breakable"),
    item("k_crate", "Wooden Crate", 12, 10, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 4, 12, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 9, 12, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 1, 13, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 2, 13, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 3, 13, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 10, 13, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 11, 13, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 12, 13, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 1, 14, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 2, 14, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 3, 14, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 10, 14, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 11, 14, "breakable"),
    item("k_barrel", "Maple Syrup Barrel", 12, 14, "breakable"),
  ],
};

export const SAVED_LAYOUTS: SavedLayout[] = [
  KITCHEN_COMBAT_LAYOUT,
  KITCHEN_FIGHT_LAYOUT,
  OFFICE_COMBAT_LAYOUT,
  KITCHEN_BOSS_LAYOUT,
];

export function savedLayoutFor(biome: BiomeAtlasId, w: number, h: number, boss: boolean): SavedLayout | undefined {
  if (boss && biome === "kitchen" && w === 14 && h === 16) return KITCHEN_BOSS_LAYOUT;
  if (boss && biome === "office" && w === 14 && h === 16) return undefined;
  if (biome === "kitchen" && w === 14 && h === 12) return KITCHEN_COMBAT_LAYOUT;
  if (biome === "office" && w === 14 && h === 12) return OFFICE_COMBAT_LAYOUT;
  if (biome === "kitchen" && w === 10 && h === 8) return KITCHEN_FIGHT_LAYOUT;
  return undefined;
}
