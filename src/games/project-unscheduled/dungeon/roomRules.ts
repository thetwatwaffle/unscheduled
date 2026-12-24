/**
 * Semantic placement checks shared by saved layouts and the procedural dresser.
 * Phaser-free.
 */
import { biomePropDef, type BiomeKit } from "../biomeAtlas";
import { isWalkable, roomConnected, type Dungeon, type PropSpawn, type Room } from "./generator";
import { hostSurfaceFor } from "./tabletop";

export const WALL_ONLY = new Set(["stove", "sconce", "printer", "water_cooler", "prep_counter", "espresso"]);
export const FLOOR_TRAP_NAMES = new Set(["waffle_griddle_trap", "toaster_mine", "grease_fryer"]);
export const STANDING_HAZARD_NAMES = new Set(["syrup_barrel_explosive", "espresso_tank", "whipped_cream_canister"]);

export interface RoomInvariantReport {
  tabletopOnFloor: string[];
  wallOnlyOffNorth: string[];
  blockedDoorApron: string[];
  disconnected: boolean;
  breakableCount: number;
}

export function doorSides(dungeon: Dungeon, room: Room): Set<"N" | "S" | "E" | "W"> {
  const sides = new Set<"N" | "S" | "E" | "W">();
  for (const door of dungeon.doors.filter((d) => d.roomId === room.id)) {
    if (door.y === room.y - 1) sides.add("N");
    else if (door.y === room.y + room.h) sides.add("S");
    else if (door.x === room.x - 1) sides.add("W");
    else if (door.x === room.x + room.w) sides.add("E");
  }
  return sides;
}

/** Two tiles straight in from each active door stay walkable. */
export function doorApronTiles(dungeon: Dungeon, room: Room): Set<string> {
  const tiles = new Set<string>();
  const add = (x: number, y: number) => tiles.add(`${x},${y}`);
  for (const side of doorSides(dungeon, room)) {
    switch (side) {
      case "N":
        for (const x of [room.cx - 1, room.cx]) for (let i = 0; i < 2; i++) add(x, room.y + i);
        break;
      case "S":
        for (const x of [room.cx - 1, room.cx]) for (let i = 0; i < 2; i++) add(x, room.y + room.h - 1 - i);
        break;
      case "W":
        for (const y of [room.cy - 1, room.cy]) for (let i = 0; i < 2; i++) add(room.x + i, y);
        break;
      case "E":
        for (const y of [room.cy - 1, room.cy]) for (let i = 0; i < 2; i++) add(room.x + room.w - 1 - i, y);
        break;
      default: {
        const never: never = side;
        void never;
      }
    }
  }
  return tiles;
}

export function solidBlocked(props: readonly PropSpawn[], room: Room): Set<string> {
  const blocked = new Set<string>();
  for (const prop of props) {
    if (prop.roomId !== room.id || prop.layer !== "object") continue;
    const def = biomePropDef(prop.name);
    if (def?.blocksMovement === false) continue;
    if (FLOOR_TRAP_NAMES.has(prop.name)) continue;
    const w = def?.footprint[0] ?? 1;
    for (let i = 0; i < w; i++) blocked.add(`${prop.x + i},${prop.y}`);
  }
  return blocked;
}

export function doorsReachable(dungeon: Dungeon, room: Room): boolean {
  const blocked = solidBlocked(dungeon.props, room);
  const open = (x: number, y: number) =>
    x >= room.x && y >= room.y && x < room.x + room.w && y < room.y + room.h
    && isWalkable(dungeon.cells[y]?.[x]) && !blocked.has(`${x},${y}`);
  const starts: [number, number][] = [];
  for (const side of doorSides(dungeon, room)) {
    switch (side) {
      case "N":
        starts.push([room.cx - 1, room.y], [room.cx, room.y]);
        break;
      case "S":
        starts.push([room.cx - 1, room.y + room.h - 1], [room.cx, room.y + room.h - 1]);
        break;
      case "W":
        starts.push([room.x, room.cy - 1], [room.x, room.cy]);
        break;
      case "E":
        starts.push([room.x + room.w - 1, room.cy - 1], [room.x + room.w - 1, room.cy]);
        break;
      default: {
        const never: never = side;
        void never;
      }
    }
  }
  const start = starts.find(([x, y]) => open(x, y));
  if (!start) return starts.length === 0;
  const seen = new Set<string>([`${start[0]},${start[1]}`]);
  const queue: [number, number][] = [start];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i] as [number, number];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
      if (open(nx, ny) && !seen.has(key)) {
        seen.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return starts.every(([x, y]) => !open(x, y) || seen.has(`${x},${y}`));
}

export function inspectRoom(dungeon: Dungeon, room: Room, kit: BiomeKit): RoomInvariantReport {
  const props = dungeon.props.filter((p) => p.roomId === room.id);
  const tabletopOnFloor = props
    .filter((p) => kit.surface.includes(p.name) && !hostSurfaceFor(dungeon.props, p))
    .map((p) => `${p.name}@${p.x - room.x},${p.y - room.y}`);
  const wallOnlyOffNorth = props
    .filter((p) => WALL_ONLY.has(p.name) && (p.layer === "wall" ? p.y !== room.y - 1 : p.y !== room.y))
    .map((p) => `${p.name}@${p.x - room.x},${p.y - room.y}`);
  const apron = doorApronTiles(dungeon, room);
  const blocked = solidBlocked(props, room);
  const blockedDoorApron = [...apron].filter((key) => blocked.has(key));
  const breakableCount = props.filter((p) => kit.breakable.includes(p.name) || p.name === "syrup_barrel" || p.name === "syrup_barrel_regular").length;
  return {
    tabletopOnFloor,
    wallOnlyOffNorth,
    blockedDoorApron,
    disconnected: !doorsReachable(dungeon, room) || (room.type !== "boss" && !roomConnected(room, dungeon.cells, blocked)),
    breakableCount,
  };
}

export function isBreakableName(kit: BiomeKit, name: string): boolean {
  return kit.breakable.includes(name) || name === "syrup_barrel" || name === "syrup_barrel_regular";
}

