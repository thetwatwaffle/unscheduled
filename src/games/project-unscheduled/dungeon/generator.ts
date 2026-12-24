/**
 * Procedural map: up to 9 rectangular rooms on a 3x3 grid of cells, joined by
 * straight 2-tile-wide corridors, then dressed with doors, ponds, farm plots
 * and props. Every cell is wall, floor (plain or crop) or water. No Phaser here.
 */
import { dressBiomeRooms } from "./biomeDress";

/** "shop" and "boss" are reserved for later steps; a map has one start, one chest, one exit and combat rooms. */
export type RoomType = "start" | "combat" | "chest" | "shop" | "exit" | "boss";

export const Cell = { Wall: 0, Floor: 1, Crop: 2, Water: 3 } as const;
export type Cell = (typeof Cell)[keyof typeof Cell];

export const isWalkable = (c: Cell | undefined): boolean => c === Cell.Floor || c === Cell.Crop;

export interface Room {
  id: number;
  type: RoomType;
  /** Grid cell this room sits in. */
  gx: number; gy: number;
  /** Floor rectangle in tiles (walls are outside it). */
  x: number; y: number; w: number; h: number;
  /** Centre tile. */
  cx: number; cy: number;
  /** Ids of rooms joined to this one by a corridor. */
  links: number[];
}

/** One cell of a room gate. "h" sits in a horizontal wall, "v" in a vertical wall. */
export interface DoorCell { roomId: number; x: number; y: number; orient: "h" | "v" }

export type PropLayer = "object" | "ground" | "wall";
/** A prop to draw. (x, y) is the bottom-left cell of its footprint. */
export interface PropSpawn { name: string; x: number; y: number; layer: PropLayer; roomId: number }

/** What the generator needs to know about a theme. Built from the atlas JSON at runtime. */
export interface ScatterProp { name: string; w: number; h: number; weight: number; /** Blocks movement (left out = it does). */ solid?: boolean }

export interface ThemeLayout {
  /** Props scattered around rooms. w/h = footprint in cells. */
  scatter: ScatterProp[];
  /** Hung on north walls. */
  wallDecor: string[];
  water: boolean;
  waterDecor: string[];
  farmPlants: string[];
  /** Props that frame the middle of a chest or exit room, first one the atlas has. Left out = none. */
  pillars?: string[];
  /** Plank walkways run from room centre to room centre (needs boardwalk_* tiles). */
  boardwalk?: boolean;
  /** Flat walk-through decor on the ground (steam vents, bubbling puddles, glowing mushrooms). */
  groundDecor?: string[];
  /** Shadows cast on the floor from above (ceiling fans), with the cells they cover. */
  ceiling?: { name: string; w: number; h: number }[];
  /** Breakable crates/barrels and solid pillars used for tactical cover clusters. */
  cover?: ScatterProp[];
  /** Semantic pixel-art kit. When set, rooms use wall/corner/cover/surface roles instead of random scatter. */
  kit?: import("../biomeAtlas").BiomeKit;
}

export const EMPTY_LAYOUT: ThemeLayout = { scatter: [], wallDecor: [], water: false, waterDecor: [], farmPlants: [] };

/** A rectangle of floor laid with another kind of tile (hazard stripes, tiles on carpet, grass). style picks the kind. */
export interface FloorPatch { x: number; y: number; w: number; h: number; style: number }
/** One cell of a plank walkway. */
export interface Plank { x: number; y: number; orient: "h" | "v" }

export interface Dungeon {
  width: number;
  height: number;
  /** cells[y][x] */
  cells: Cell[][];
  rooms: Room[];
  doors: DoorCell[];
  props: PropSpawn[];
  start: Room;
  /** The room farthest from the start; the portal to the next map appears here. */
  exit: Room;
  /** Looks only: floor patches and plank walkways. */
  patches?: FloorPatch[];
  planks?: Plank[];
}

export const GRID = 3;
/** Each grid cell fits the largest room plus walls thick enough for a top and a face row. */
export const CELL_W = 25;
export const CELL_H = 23;
export const MARGIN = 3;
export const ROOM_W: [number, number] = [15, 21];
export const ROOM_H: [number, number] = [15, 19];
export const CORRIDOR = 2;
/** Half-width of the lanes kept clear through a room's centre, so doors are never blocked. */
const LANE = 2;

/**
 * Biome room size from door count:
 * 1 door → 10×8 fight room or 10×10 pocket, opposite doors → hallway,
 * otherwise the 14×12 hub. The start room stays a hub.
 */
export function kitRoomSize(room: Room, rooms: readonly Room[], rng: () => number = () => 0.5): { w: number; h: number } {
  if (room.type === "start" || room.type === "shop") return { w: 14, h: 12 };
  if (room.links.length === 1) {
    const other = rooms[room.links[0] ?? -1];
    const vertical = Boolean(other && other.gx === room.gx);
    if (vertical && rng() < 0.55) return { w: 10, h: 8 };
    return { w: 10, h: 10 };
  }
  if (room.links.length === 2) {
    const a = rooms[room.links[0] ?? -1];
    const b = rooms[room.links[1] ?? -1];
    if (a && b && a.gy === room.gy && b.gy === room.gy) return { w: 12, h: 10 };
    if (a && b && a.gx === room.gx && b.gx === room.gx) return { w: 10, h: 12 };
  }
  return { w: 14, h: 12 };
}

/** Small seeded generator (mulberry32) so a seed always gives the same map. */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Rect { x0: number; y0: number; x1: number; y1: number }

/** The four corner areas of a room: 1 cell in from the walls and clear of the centre lanes. */
function quadrants(r: Room): Rect[] {
  const xs: [number, number][] = [[r.x + 1, r.cx - LANE - 1], [r.cx + LANE, r.x + r.w - 2]];
  const ys: [number, number][] = [[r.y + 1, r.cy - LANE - 1], [r.cy + LANE, r.y + r.h - 2]];
  const out: Rect[] = [];
  for (const [x0, x1] of xs) for (const [y0, y1] of ys) if (x1 >= x0 && y1 >= y0) out.push({ x0, y0, x1, y1 });
  return out;
}

/** Shapes of a cover cluster, as cell offsets: a pair, a row of three, an L and a 2x2 block. */
const CLUSTERS: readonly (readonly [number, number][])[] = [
  [[0, 0], [1, 0]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
];

/** True on the lanes kept clear through a room's centre (they lead to its gates). */
function inLane(r: Room, x: number, y: number): boolean {
  return (x >= r.cx - LANE && x <= r.cx + LANE - 1) || (y >= r.cy - LANE && y <= r.cy + LANE - 1);
}

/** True when every open cell of the room can be walked to from its centre (4 directions, as enemies path). */
export function roomConnected(room: Room, cells: Cell[][], blocked: ReadonlySet<string>): boolean {
  const open = (x: number, y: number) => x >= room.x && y >= room.y && x < room.x + room.w && y < room.y + room.h && isWalkable(cells[y]?.[x]) && !blocked.has(`${x},${y}`);
  let total = 0;
  for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) if (open(x, y)) total++;
  // Authored layouts may cover the centre cell; flood from the first open tile instead of failing the room.
  let start: [number, number] | undefined = open(room.cx, room.cy) ? [room.cx, room.cy] : undefined;
  if (!start) {
    for (let y = room.y; y < room.y + room.h && !start; y++) for (let x = room.x; x < room.x + room.w && !start; x++) {
      if (open(x, y)) start = [x, y];
    }
  }
  if (!start) return total === 0;
  const seen = new Set<string>([`${start[0]},${start[1]}`]);
  const queue: [number, number][] = [start];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i] as [number, number];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (open(nx, ny) && !seen.has(k)) { seen.add(k); queue.push([nx, ny]); }
    }
  }
  return seen.size === total;
}

export function generateDungeon(seed: number, roomRange: [number, number] = [5, 8], layout: ThemeLayout = EMPTY_LAYOUT): Dungeon {
  const rng = makeRng(seed);
  const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)] as T;
  const count = Math.max(2, Math.min(GRID * GRID, int(roomRange[0], roomRange[1])));

  const width = GRID * CELL_W + MARGIN * 2;
  const height = GRID * CELL_H + MARGIN * 2;
  const cells: Cell[][] = Array.from({ length: height }, () => new Array<Cell>(width).fill(Cell.Wall));
  const set = (x: number, y: number, c: Cell) => { const row = cells[y]; if (row && x >= 0 && x < width) row[x] = c; };
  const carve = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, Cell.Floor);
  };

  // 1) Grow a connected set of grid cells, remembering which neighbour each grew from.
  const rooms: Room[] = [];
  const at = new Map<string, Room>();
  const addRoom = (gx: number, gy: number): Room => {
    // Biome rooms start at the standard hub size and are resized once links and types are known.
    const w = layout.kit ? 14 : int(ROOM_W[0], ROOM_W[1]);
    const h = layout.kit ? 12 : int(ROOM_H[0], ROOM_H[1]);
    const cx = MARGIN + gx * CELL_W + Math.floor(CELL_W / 2);
    const cy = MARGIN + gy * CELL_H + Math.floor(CELL_H / 2);
    const room: Room = { id: rooms.length, type: "combat", gx, gy, x: cx - Math.floor(w / 2), y: cy - Math.floor(h / 2), w, h, cx, cy, links: [] };
    rooms.push(room);
    at.set(`${gx},${gy}`, room);
    return room;
  };
  const link = (a: Room, b: Room) => {
    if (a.links.includes(b.id)) return;
    a.links.push(b.id);
    b.links.push(a.id);
  };
  const neighbours = (r: Room): [number, number][] =>
    ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
      .map(([dx, dy]): [number, number] => [r.gx + dx, r.gy + dy])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < GRID && y < GRID);

  addRoom(int(0, GRID - 1), int(0, GRID - 1));
  while (rooms.length < count) {
    const options: { from: Room; gx: number; gy: number }[] = [];
    for (const r of rooms) for (const [gx, gy] of neighbours(r)) if (!at.has(`${gx},${gy}`)) options.push({ from: r, gx, gy });
    if (options.length === 0) break;
    const o = pick(options);
    link(o.from, addRoom(o.gx, o.gy));
  }
  // A couple of extra links so the map is not always a pure tree.
  for (const r of rooms) for (const [gx, gy] of neighbours(r)) {
    const other = at.get(`${gx},${gy}`);
    if (other && rng() < 0.2) link(r, other);
  }

  // 2) Room types first, so biome rooms can take a size that matches their door count.
  //    First room is the start, the farthest room is the exit (portal), one is the chest room.
  const start = rooms[0] as Room;
  start.type = "start";
  const dist = new Map<number, number>([[start.id, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const r = queue[i] as Room;
    for (const id of r.links) {
      const o = rooms[id];
      if (o && !dist.has(id)) { dist.set(id, (dist.get(r.id) ?? 0) + 1); queue.push(o); }
    }
  }
  const exit = rooms.reduce((best, r) => ((dist.get(r.id) ?? 0) > (dist.get(best.id) ?? 0) ? r : best), start);
  if (exit !== start) exit.type = "exit";
  const spare = rooms.filter((r) => r.type === "combat");
  for (const type of ["chest"] as const) {
    // Always leave at least one combat room.
    if (spare.length <= 1) break;
    const i = Math.floor(rng() * spare.length);
    const [room] = spare.splice(i, 1);
    if (room) room.type = type;
  }

  if (layout.kit) {
    for (const room of rooms) {
      const size = kitRoomSize(room, rooms, rng);
      room.w = size.w;
      room.h = size.h;
      room.x = room.cx - Math.floor(room.w / 2);
      room.y = room.cy - Math.floor(room.h / 2);
    }
  }

  // 3) Carve rooms, then corridors centre to centre (rooms share cell centres, so they are straight).
  //    Each end of a corridor gets a 2-cell gate just outside the room it enters.
  const doors: DoorCell[] = [];
  const planks: Plank[] = [];
  const planked = new Set<string>();
  const plank = (x0: number, y0: number, w: number, h: number, orient: "h" | "v") => {
    if (!layout.boardwalk) return;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      if (planked.has(`${x},${y}`)) continue;
      planked.add(`${x},${y}`);
      planks.push({ x, y, orient });
    }
  };
  for (const r of rooms) carve(r.x, r.y, r.w, r.h);
  for (const r of rooms) for (const id of r.links) {
    const o = rooms[id];
    if (!o || o.id < r.id) continue;
    if (r.gy === o.gy) {
      const [l, rt] = r.cx < o.cx ? [r, o] : [o, r];
      carve(l.cx, l.cy - 1, rt.cx - l.cx + 1, CORRIDOR);
      plank(l.cx, l.cy - 1, rt.cx - l.cx + 1, CORRIDOR, "h");
      for (const y of [l.cy - 1, l.cy]) {
        doors.push({ roomId: l.id, x: l.x + l.w, y, orient: "v" }, { roomId: rt.id, x: rt.x - 1, y, orient: "v" });
      }
    } else {
      const [t, b] = r.cy < o.cy ? [r, o] : [o, r];
      carve(t.cx - 1, t.cy, CORRIDOR, b.cy - t.cy + 1);
      plank(t.cx - 1, t.cy, CORRIDOR, b.cy - t.cy + 1, "v");
      for (const x of [t.cx - 1, t.cx]) {
        doors.push({ roomId: t.id, x, y: t.y + t.h, orient: "h" }, { roomId: b.id, x, y: b.y - 1, orient: "h" });
      }
    }
  }

  // 4) Dress the rooms. Everything stays inside the corner areas, so the ring
  //    along the walls and the lanes through the centre always stay walkable.
  const props: PropSpawn[] = [];
  const taken = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  const scatterTotal = layout.scatter.reduce((sum, s) => sum + s.weight, 0);
  const pickScatter = () => {
    let roll = rng() * scatterTotal;
    for (const s of layout.scatter) { roll -= s.weight; if (roll < 0) return s; }
    return layout.scatter[0];
  };

  const patches: FloorPatch[] = [];
  const blockedCells = new Set<string>();
  const cover = (layout.cover && layout.cover.length > 0 ? layout.cover : layout.scatter).filter((s) => s.solid !== false && s.w === 1 && s.h === 1 && s.weight > 0);
  const single = layout.scatter.filter((s) => s.w === 1 && s.h === 1 && s.weight > 0);
  /**
   * Places a prop if its cells are free floor, and takes it back if it would cut any open cell of the room off
   * from the middle (an enemy could otherwise arrive somewhere nobody can reach).
   */
  const put = (room: Room, s: ScatterProp, x: number, y: number): boolean => {
    const mine: string[] = [];
    for (let yy = y - s.h + 1; yy <= y; yy++) for (let xx = x; xx < x + s.w; xx++) {
      if (cells[yy]?.[xx] !== Cell.Floor || taken.has(key(xx, yy))) return false;
      mine.push(key(xx, yy));
    }
    const solid = s.solid !== false;
    // Only the bottom row of the footprint is solid, as in the game.
    const base = solid ? Array.from({ length: s.w }, (_, i) => key(x + i, y)) : [];
    for (const k of base) blockedCells.add(k);
    if (solid && !roomConnected(room, cells, blockedCells)) {
      for (const k of base) blockedCells.delete(k);
      return false;
    }
    for (const k of mine) taken.add(k);
    props.push({ name: s.name, x, y, layer: "object", roomId: room.id });
    return true;
  };

  for (const room of rooms) {
    const quads = quadrants(room);
    const freeQuads = [...quads];
    const takeQuad = () => freeQuads.splice(Math.floor(rng() * freeQuads.length), 1)[0];

    if (room.type === "combat") {
      // Ponds: one or two corners become water, with a strip of land left around them.
      if (layout.water && rng() < 0.6) {
        for (let n = int(1, 2); n > 0; n--) {
          const q = takeQuad();
          if (!q || q.x1 - q.x0 < 3 || q.y1 - q.y0 < 3) continue;
          for (let y = q.y0 + 1; y <= q.y1 - 1; y++) for (let x = q.x0 + 1; x <= q.x1 - 1; x++) {
            set(x, y, Cell.Water);
            taken.add(key(x, y));
            const decor = layout.waterDecor[0];
            if (decor && rng() < 0.2) props.push({ name: pick(layout.waterDecor), x, y, layer: "ground", roomId: room.id });
          }
        }
      }
      // Farm plot: crop rows, planted on every other row so the rows between stay walkable.
      if (layout.farmPlants.length > 0 && rng() < 0.6) {
        const q = takeQuad();
        if (q) {
          for (let y = q.y0; y <= q.y1; y++) for (let x = q.x0; x <= q.x1; x++) {
            set(x, y, Cell.Crop);
            taken.add(key(x, y));
            if ((y - q.y0) % 2 === 0) {
              props.push({ name: pick(layout.farmPlants), x, y, layer: "object", roomId: room.id });
              blockedCells.add(key(x, y));
            }
          }
        }
      }
    }

    // Cover clusters: combat rooms get two or three tight groups of solid props to fight around.
    if (room.type === "combat" && cover.length > 0) {
      for (let n = Math.min(freeQuads.length, int(3, 4)); n > 0; n--) {
        const q = takeQuad();
        if (!q) break;
        const shape = pick(CLUSTERS);
        const sw = Math.max(...shape.map(([dx]) => dx)) + 1, sh = Math.max(...shape.map(([, dy]) => dy)) + 1;
        if (q.x1 - q.x0 + 1 < sw || q.y1 - q.y0 + 1 < sh) continue;
        const ox = int(q.x0, q.x1 - sw + 1), oy = int(q.y0, q.y1 - sh + 1);
        const spots = shape.map(([dx, dy]) => ({ x: ox + dx, y: oy + dy }));
        // A clear cell all round the group, so it never joins up with a pond, a farm or another group.
        if (spots.some((c) => { for (let yy = c.y - 1; yy <= c.y + 1; yy++) for (let xx = c.x - 1; xx <= c.x + 1; xx++) if (taken.has(key(xx, yy))) return true; return false; })) continue;
        for (const c of spots) put(room, pick(cover), c.x, c.y);
      }
    }

    if (scatterTotal > 0 && quads.length > 0) {
      const want = room.type === "combat" ? int(3, 5) : int(2, 4);
      for (let placed = 0, tries = 0; placed < want && tries < want * 12; tries++) {
        const q = pick(quads);
        const s = pickScatter();
        if (!s) break;
        const x = int(q.x0, q.x1 - (s.w - 1));
        const y = int(q.y0 + (s.h - 1), q.y1);
        if (x < q.x0) continue;
        // Keep one empty cell around every prop so props never wall off part of a room.
        let clear = true;
        for (let yy = y - s.h; yy <= y + 1 && clear; yy++) for (let xx = x - 1; xx <= x + s.w; xx++) {
          if (taken.has(key(xx, yy))) { clear = false; break; }
        }
        if (!clear) continue;
        if (put(room, s, x, y)) placed++;
      }
    }

    // Decor along the walls: single props pushed up against the north and south walls, away from the gates.
    if (single.length > 0) {
      let left = room.type === "combat" ? 4 : 6;
      for (const y of [room.y, room.y + room.h - 1]) for (let x = room.x + 1; x <= room.x + room.w - 2 && left > 0; x++) {
        if (inLane(room, x, y) || rng() >= 0.2) continue;
        if (put(room, pick(single), x, y)) { left--; x++; }
      }
    }

    // Centrepiece: chest and exit rooms get four posts framing the middle and a patch of other floor under it.
    if (room.type === "chest" || room.type === "exit") {
      const post = layout.scatter.find((s) => (layout.pillars ?? []).includes(s.name) && s.w === 1);
      if (post) for (const dx of [-LANE - 1, LANE]) for (const dy of [-LANE - 1, LANE]) put(room, post, room.cx + dx, room.cy + dy);
      patches.push({ x: room.cx - LANE - 1, y: room.cy - LANE - 1, w: LANE * 2 + 2, h: LANE * 2 + 2, style: int(0, 99) });
    } else if (room.type === "start") {
      patches.push({ x: room.cx - 2, y: room.cy - 2, w: 4, h: 4, style: int(0, 99) });
    }
    // Floor variety: a few small patches (2x2 to 4x4) of another floor anywhere in the room.
    for (let n = int(2, 4); n > 0; n--) {
      const w = int(2, 4), h = int(2, 4);
      patches.push({ x: int(room.x, room.x + room.w - w), y: int(room.y, room.y + room.h - h), w, h, style: int(0, 99) });
    }

    // Flat decor on the ground: walk-through, so any free floor cell will do.
    const ground = layout.groundDecor ?? [];
    if (ground.length > 0) {
      for (let n = int(1, 3); n > 0; n--) {
        const x = int(room.x + 1, room.x + room.w - 2), y = int(room.y + 1, room.y + room.h - 2);
        if (cells[y]?.[x] !== Cell.Floor || taken.has(key(x, y))) continue;
        taken.add(key(x, y));
        props.push({ name: pick(ground), x, y, layer: "ground", roomId: room.id });
      }
    }
    // One ceiling fan per room that has the space, its shadow turning on the floor.
    const fan = (layout.ceiling ?? [])[0];
    if (fan && room.w >= fan.w + 2 && room.h >= fan.h + 2) {
      props.push({ name: fan.name, x: int(room.x + 1, room.x + room.w - fan.w - 1), y: int(room.y + fan.h, room.y + room.h - 2), layer: "ground", roomId: room.id });
    }

    // Signs on the north wall, away from any gate.
    if (layout.wallDecor.length > 0) {
      for (let n = int(2, 4); n > 0; n--) {
        const x = int(room.x + 1, room.x + room.w - 2);
        if (Math.abs(x - room.cx) <= LANE || taken.has(key(x, room.y - 1)) || taken.has(key(x - 1, room.y - 1)) || taken.has(key(x + 1, room.y - 1))) continue;
        taken.add(key(x, room.y - 1));
        props.push({ name: pick(layout.wallDecor), x, y: room.y - 1, layer: "wall", roomId: room.id });
      }
    }
  }

  const dungeon: Dungeon = { width, height, cells, rooms, doors, props, start, exit, patches, planks };
  if (layout.kit) {
    // Biome kits replace random scatter with wall, corner, cover and surface roles.
    dungeon.props = props.filter((p) => p.layer === "wall" || p.name === "ceiling_fan_shadow");
    dressBiomeRooms(dungeon, layout.kit, rng);
  }
  return dungeon;
}
