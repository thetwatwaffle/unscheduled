/**
 * Stamps a saved Level Rule Maker layout onto a room.
 * Phaser-free.
 */
import { biomePropDef, type BiomeAtlasId, type BiomeKit } from "../biomeAtlas";
import type { Dungeon, PropSpawn, Room } from "./generator";
import { mapLayoutItem, type DoorSide, type SavedLayout, type SavedLayoutItem } from "./levelLayouts";
import { doorSides } from "./roomRules";

export type Put = (room: Room, name: string, x: number, y: number, layer?: PropSpawn["layer"], enforceConnect?: boolean) => boolean;

const OFFICE_FROM_KITCHEN: Record<string, string> = {
  island_block: "cubicle_desk",
  counter_block: "cubicle_block",
  stove: "printer",
  crate: "banker_boxes",
  cereal_boxes: "banker_boxes",
  syrup_barrel_regular: "banker_boxes",
  waffle_iron: "laptop_1",
  syrup_jug: "mug_white",
  milk_carton: "sticky_notes",
  butter: "papers",
  mug_blue: "mug_dark",
  toaster: "laptop_2",
};

function officeName(name: string): string {
  return OFFICE_FROM_KITCHEN[name] ?? name;
}

function footprint(name: string, listed: number): number {
  return biomePropDef(name)?.footprint[0] ?? listed;
}

function mirrorItem(item: SavedLayoutItem, layout: SavedLayout, flipX: boolean, flipY: boolean, name: string): SavedLayoutItem {
  const w = footprint(name, item.w);
  return {
    ...item,
    x: flipX ? layout.w - item.x - w : item.x,
    y: flipY ? layout.h - 1 - item.y : item.y,
  };
}

function primaryDoor(sides: Set<DoorSide>): DoorSide | undefined {
  if (sides.size !== 1) return undefined;
  return [...sides][0];
}

/** Place every mapped piece. Tabletop items sit on the host tile as ground clutter. */
export function applySavedLayout(
  dungeon: Dungeon,
  room: Room,
  layout: SavedLayout,
  kit: BiomeKit,
  put: Put,
  props: PropSpawn[],
): void {
  const sides = doorSides(dungeon, room);
  const only = primaryDoor(sides);
  const flipX = only === "W";
  const flipY = only === "N";
  const biome: BiomeAtlasId = kit.atlas;

  const solids = layout.layout.filter((piece) => piece.role !== "tabletop");
  const tops = layout.layout.filter((piece) => piece.role === "tabletop");

  for (const raw of solids) {
    let name = mapLayoutItem(raw.item);
    if (biome === "office") name = officeName(name);
    const piece = mirrorItem(raw, layout, flipX, flipY, name);
    if (name === "sconce") {
      props.push({ name, x: room.x + piece.x, y: room.y - 1, layer: "wall", roomId: room.id });
      continue;
    }
    put(room, name, room.x + piece.x, room.y + piece.y, "object", false);
  }

  for (const raw of tops) {
    let name = mapLayoutItem(raw.item);
    if (biome === "office") name = officeName(name);
    const piece = mirrorItem(raw, layout, flipX, flipY, name);
    props.push({ name, x: room.x + piece.x, y: room.y + piece.y, layer: "ground", roomId: room.id });
  }
}
