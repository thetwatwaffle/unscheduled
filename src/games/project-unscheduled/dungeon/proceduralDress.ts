/**
 * Rule-based combat dressing for rooms that are not a saved D2 template.
 * Phaser-free.
 */
import type { BiomeKit } from "../biomeAtlas";
import type { Dungeon, PropSpawn, Room } from "./generator";
import type { Put } from "./applyLayout";
import { doorApronTiles, doorSides, solidBlocked } from "./roomRules";
import { isSurfaceHost } from "./tabletop";

function names(kit: BiomeKit) {
  const kitchen = kit.atlas === "kitchen";
  return {
    kitchen,
    pillar: kitchen ? "counter_block" : "cubicle_block",
    island: kitchen ? "island_block" : "cubicle_desk",
    crate: kitchen ? "crate" : "banker_boxes",
    cereal: kitchen ? "cereal_boxes" : "filing_cabinet",
    barrel: kitchen ? "syrup_barrel_regular" : "office_chair",
    plant: kitchen ? "cereal_boxes" : "potted_plant",
    wall: kitchen ? "stove" : "printer",
    wallB: kitchen ? "stove" : "water_cooler",
  };
}

function takenKeys(props: readonly PropSpawn[], room: Room): Set<string> {
  const taken = new Set<string>();
  for (const prop of props) {
    if (prop.roomId !== room.id) continue;
    taken.add(`${prop.x},${prop.y}`);
    if (isSurfaceHost(prop.name)) {
      const w = prop.name === "island_block" || prop.name === "cubicle_desk" || prop.name === "stove" || prop.name === "printer" ? 2 : 1;
      for (let i = 0; i < w; i++) taken.add(`${prop.x + i},${prop.y}`);
    }
  }
  return taken;
}

function free(room: Room, taken: Set<string>, apron: Set<string>, x: number, y: number, w = 1): boolean {
  if (y < room.y || y >= room.y + room.h) return false;
  for (let i = 0; i < w; i++) {
    const xx = x + i;
    if (xx < room.x || xx >= room.x + room.w) return false;
    const key = `${xx},${y}`;
    if (taken.has(key) || apron.has(key)) return false;
  }
  return true;
}

function mark(taken: Set<string>, x: number, y: number, w = 1): void {
  for (let i = 0; i < w; i++) taken.add(`${x + i},${y}`);
}

/** Strategic cover, tabletop-only clutter, breakable clusters, and kitchen hazards. */
export function dressProceduralRoom(
  dungeon: Dungeon,
  room: Room,
  kit: BiomeKit,
  put: Put,
  props: PropSpawn[],
  rng: () => number,
): void {
  const kitNames = names(kit);
  const apron = doorApronTiles(dungeon, room);
  const sides = doorSides(dungeon, room);
  const taken = takenKeys(props, room);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)] as T;

  const placeSolid = (name: string, x: number, y: number, w = 1): boolean => {
    if (!free(room, taken, apron, x, y, w)) return false;
    if (!put(room, name, x, y, "object", true)) return false;
    mark(taken, x, y, w);
    return true;
  };

  // Wall-only fixtures stay on the north wall and never cover a north door.
  if (room.h >= 8) {
    const northDoor = sides.has("N");
    const left = room.x + 1;
    const right = room.x + room.w - (kitNames.wall === "stove" || kitNames.wall === "printer" ? 3 : 2);
    if (!northDoor || Math.abs(left + 1 - room.cx) > 2) placeSolid(kitNames.wall, left, room.y, kitNames.wall === "stove" || kitNames.wall === "printer" ? 2 : 1);
    if (!northDoor || Math.abs(right - room.cx) > 2) placeSolid(kitNames.wallB, right, room.y, kitNames.wallB === "stove" ? 2 : 1);
    if (kitNames.kitchen) {
      props.push({ name: "sconce", x: room.cx - 2, y: room.y - 1, layer: "wall", roomId: room.id });
      props.push({ name: "sconce", x: room.cx + 1, y: room.y - 1, layer: "wall", roomId: room.id });
    }
  }

  // Unbreakable cover: side islands and a pair of mid-room partitions, never a fake perimeter.
  const islandY = [room.y + 2, room.y + room.h - 3].filter((y) => y > room.y && y < room.y + room.h - 1);
  for (const y of islandY) {
    placeSolid(kitNames.island, room.x, y, 2);
    placeSolid(kitNames.island, room.x + room.w - 2, y, 2);
  }
  const midY = room.cy;
  placeSolid(kitNames.pillar, room.cx - 2, midY);
  placeSolid(kitNames.pillar, room.cx + 1, midY);
  if (room.w >= 12) {
    placeSolid(kitNames.pillar, room.cx - 2, room.y + 1);
    placeSolid(kitNames.pillar, room.cx + 1, room.y + 1);
    placeSolid(kitNames.pillar, room.cx - 2, room.y + room.h - 2);
    placeSolid(kitNames.pillar, room.cx + 1, room.y + room.h - 2);
  }

  // Tabletop clutter only on unbreakable hosts.
  const hosts = props.filter((p) => p.roomId === room.id && isSurfaceHost(p.name));
  const food = kit.surface;
  let n = 0;
  for (const host of hosts) {
    const w = host.name === "island_block" || host.name === "cubicle_desk" ? 2 : 1;
    for (let i = 0; i < w; i++) {
      const item = food[n % food.length] as string;
      n++;
      props.push({ name: item, x: host.x + i, y: host.y, layer: "ground", roomId: room.id });
    }
  }

  // Breakable clusters in the four corners and flanking lanes.
  const clusters: [number, number][] = [
    [room.x + 1, room.y + 1], [room.x + 2, room.y + 1], [room.x + 1, room.y + 2],
    [room.x + room.w - 3, room.y + 1], [room.x + room.w - 2, room.y + 1], [room.x + room.w - 2, room.y + 2],
    [room.x + 1, room.y + room.h - 2], [room.x + 2, room.y + room.h - 2], [room.x + 1, room.y + room.h - 3],
    [room.x + room.w - 3, room.y + room.h - 2], [room.x + room.w - 2, room.y + room.h - 2], [room.x + room.w - 2, room.y + room.h - 3],
    [room.cx - 3, room.cy - 2], [room.cx + 2, room.cy - 2], [room.cx - 3, room.cy + 2], [room.cx + 2, room.cy + 2],
  ];
  const breakables = [kitNames.crate, kitNames.cereal, kitNames.barrel, kitNames.plant];
  let placed = 0;
  for (const [x, y] of clusters) {
    if (placeSolid(pick(breakables), x, y)) placed++;
  }
  const quota = room.w * room.h >= 120 ? 16 : 8;
  for (let y = room.y + 1; y < room.y + room.h - 1 && placed < quota; y++) {
    for (let x = room.x + 1; x < room.x + room.w - 1 && placed < quota; x++) {
      if (Math.abs(x - room.cx) <= 1 && Math.abs(y - room.cy) <= 1) continue;
      if (placeSolid(pick(breakables), x, y)) placed++;
    }
  }

  if (!kitNames.kitchen) return;

  const blocked = solidBlocked(props, room);
  const openSpots: [number, number][] = [];
  for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
    for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
      const key = `${x},${y}`;
      if (taken.has(key) || apron.has(key) || blocked.has(key)) continue;
      openSpots.push([x, y]);
    }
  }
  const takeSpot = (): [number, number] | undefined => {
    if (openSpots.length === 0) return undefined;
    const i = Math.floor(rng() * openSpots.length);
    return openSpots.splice(i, 1)[0];
  };
  for (const trap of ["waffle_griddle_trap", "toaster_mine", "grease_fryer"] as const) {
    const spot = takeSpot();
    if (!spot) break;
    props.push({ name: trap, x: spot[0], y: spot[1], layer: "ground", roomId: room.id });
    taken.add(`${spot[0]},${spot[1]}`);
  }
  for (const hazard of ["syrup_barrel_explosive", "espresso_tank", "whipped_cream_canister"] as const) {
    const spot = takeSpot();
    if (!spot) break;
    if (placeSolid(hazard, spot[0], spot[1])) taken.add(`${spot[0]},${spot[1]}`);
  }
}
