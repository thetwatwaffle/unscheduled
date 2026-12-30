/**
 * Builds a new random level every time: room places and sizes, corridors, cover, look and enemy waves.
 * Plain data and maths, no Phaser. The same `random` numbers always give the same level.
 */
import { hasCerealBox } from "./toys";
import type { FoeKind, Pair } from "./types";

export const TILE = 16;
export const VOID = 0;
export const FLOOR = 1;
export const WALL = 2;
/** The level is a grid of places a room can go. */
export const GRID_W = 4;
export const GRID_H = 3;
const CELL_W = 28;
const CELL_H = 25;
/** Space a room may use inside its place: always leaves room for a corridor between two neighbours. */
const ROOM_MAX_W = 23;
const ROOM_MAX_H = 20;
export const MAP_W = GRID_W * CELL_W + 2;
export const MAP_H = GRID_H * CELL_H + 2;
export const HALL = 5;

export type Theme = "kitchen" | "garden";
export type RoomType = "start" | "fight" | "chest" | "exit";
/** C crate, B syrup barrel, K butter counter (never breaks), P berry bush. */
export type Block = "C" | "B" | "K" | "P";
interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
  theme: Theme;
}
export interface Hall extends Area {
  a: string;
  b: string;
}
export interface Room extends Area {
  id: string;
  type: RoomType;
  /** Place on the small map. */
  cell: Pair;
  /** Cover, one letter per tile; "." is empty floor. */
  cover: string[];
  waves: FoeKind[][];
  state: "idle" | "fight" | "clear";
  wave: number;
  spawning: boolean;
  gates: Pair[];
  lamps: Pair[];
  seen: boolean;
}
export interface LevelMap {
  cells: Uint8Array[];
  theme: Theme[][];
  rooms: Room[];
  halls: Hall[];
  /** Tile the hero starts on. */
  spawn: Pair;
  /** Left tile of the three-tile cereal table, on levels that have one. */
  table: Pair | null;
}
type Random = () => number;

export const tileKey = (x: number, y: number): string => `${x},${y}`;
export const isBlock = (c: string): c is Block => c === "C" || c === "B" || c === "K" || c === "P";

const upTo = (random: Random, n: number): number => Math.floor(random() * n);
const between = (random: Random, low: number, high: number): number =>
  low + upTo(random, high - low + 1);
function pick<A>(random: Random, list: readonly [A, ...A[]]): A {
  return list[upTo(random, list.length)] ?? list[0];
}

/* ---- how hard each level is: starting values, change them freely ---- */
/** 3 fights at first, up to 5 later. */
export const fightCount = (level: number): number => Math.min(5, 3 + Math.floor(level / 3));
/** One more enemy per wave every second level, up to four. */
export const extraFoes = (level: number): number => Math.min(4, Math.floor(level / 2));
/** 15% more health each level, up to three times as much. */
export const foeHealth = (level: number): number => Math.min(3, 1 + (level - 1) * 0.15);

function makeWaves(random: Random, level: number, fight: number): FoeKind[][] {
  const count = fight === 0 ? 2 : between(random, 2, 3);
  return Array.from({ length: count }, (_, wave) => {
    const size = Math.min(9, 3 + Math.min(2, fight) + Math.min(1, wave) + extraFoes(level));
    // The very first wave of a run is always the easy kind.
    if (level === 1 && fight === 0 && wave === 0) return ["grunt", "grunt", "grunt"];
    return Array.from({ length: size }, () =>
      pick(random, ["grunt", "grunt", "grunt", "grunt", "shotgun", "shotgun", "drone", "drone"]),
    );
  });
}

/* ---- the plan: which places have rooms, and what joins them ---- */
interface Plan {
  rooms: { id: string; type: RoomType; cell: Pair }[];
  links: [string, string][];
}
const nextTo = ([x, y]: Pair): Pair[] =>
  (
    [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as Pair[]
  ).filter(([a, b]) => a >= 0 && b >= 0 && a < GRID_W && b < GRID_H);

function tryPlan(random: Random, fights: number): Plan | null {
  const used = new Map<string, string>();
  const rooms: Plan["rooms"] = [];
  const links: Plan["links"] = [];
  const add = (id: string, type: RoomType, cell: Pair, from: string | null): void => {
    used.set(tileKey(...cell), id);
    rooms.push({ id, type, cell });
    if (from) links.push([from, id]);
  };
  const freeBeside = (cell: Pair): Pair | null => {
    const free = nextTo(cell).filter((c) => !used.has(tileKey(...c)));
    return free[upTo(random, free.length)] ?? null;
  };
  const beside = (type: RoomType, id: string): boolean => {
    const hosts = rooms.filter((r) => r.type === "fight" && freeBeside(r.cell));
    const host = hosts[upTo(random, hosts.length)];
    const cell = host && freeBeside(host.cell);
    if (!host || !cell) return false;
    add(id, type, cell, host.id);
    return true;
  };
  // A wandering path from the start, through the fights, to the exit...
  const sideFight = random() < 0.45;
  const onPath = sideFight ? fights - 1 : fights;
  let cell: Pair = [upTo(random, GRID_W), upTo(random, GRID_H)];
  let last = "start";
  add("start", "start", cell, null);
  for (let i = 1; i <= onPath + 1; i++) {
    const next = freeBeside(cell);
    if (!next) return null;
    const id = i > onPath ? "exit" : `fight${i}`;
    add(id, i > onPath ? "exit" : "fight", next, last);
    last = id;
    cell = next;
  }
  // ...then rooms off to the side.
  if (sideFight && !beside("fight", `fight${fights}`)) return null;
  if (!beside("chest", "chest")) return null;
  // Sometimes two neighbouring fights get a second way round.
  for (const r of rooms) {
    if (r.type !== "fight") continue;
    for (const c of nextTo(r.cell)) {
      const id = used.get(tileKey(...c));
      if (!id?.startsWith("fight") || id <= r.id) continue;
      if (links.some(([a, b]) => (a === r.id && b === id) || (a === id && b === r.id))) continue;
      if (random() < 0.4) links.push([r.id, id]);
    }
  }
  return { rooms, links };
}
function makePlan(random: Random, fights: number): Plan {
  // A path can paint itself into a corner; then it simply starts over.
  for (let i = 0; i < 500; i++) {
    const plan = tryPlan(random, fights);
    if (plan) return plan;
  }
  throw new Error("No room for the level");
}

/* ---- cover ---- */
/** Small pieces placed in one quarter of a room and mirrored to the others. */
const PIECES: Readonly<Record<Theme, readonly [string[], ...string[][]]>> = {
  kitchen: [
    ["KK"],
    ["K", "K"],
    ["CCC"],
    ["CCCC", "C..."],
    ["CC", "C."],
    ["C", "C", "C"],
    ["B"],
    ["B"],
    ["CB"],
    ["KKC"],
  ],
  garden: [
    ["PP", "P."],
    ["PPP"],
    ["P"],
    ["P", "P"],
    ["KK"],
    ["K", "K"],
    ["CC", "P."],
    ["PCP"],
    ["B"],
    ["PPPP", "P..."],
  ],
};
const CORNERS: Readonly<Record<Theme, readonly [string[], ...string[][]]>> = {
  kitchen: [["CC", "C."], ["C"], ["CCC", "C..", "C.."], ["."], ["BC", "C."]],
  garden: [["PPP", "PP.", "P.."], ["CCPP", "CP..", "P..."], ["PP", "P."], ["."], ["CP", "P."]],
};
type Grid = string[][];
const emptyGrid = (r: Area): Grid =>
  Array.from({ length: r.h }, () => Array<string>(r.w).fill("."));

/** Floor in front of a doorway (and the doorway itself) always stays free. */
const inLane = (r: Room, x: number, y: number, deep = 3): boolean =>
  r.gates.some(
    ([gx, gy]) =>
      Math.abs(gx - x) <= (gy === y ? deep : 0) && Math.abs(gy - y) <= (gx === x ? deep : 0),
  );

function openFloor(r: Room, grid: Grid): boolean {
  const free = (x: number, y: number): boolean =>
    grid[y]?.[x] === "." && !r.lamps.some(([a, b]) => a === r.x + x && b === r.y + y);
  let total = 0;
  let first: Pair | null = null;
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++)
      if (free(x, y)) {
        total++;
        first ??= [x, y];
      }
  if (!first) return false;
  const seen = new Set([tileKey(...first)]);
  const queue: Pair[] = [first];
  for (const [x, y] of queue)
    for (const [a, b] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as Pair[]) {
      if (!free(a, b) || seen.has(tileKey(a, b))) continue;
      seen.add(tileKey(a, b));
      queue.push([a, b]);
    }
  return seen.size === total;
}

function layCover(random: Random, r: Room): string[] {
  for (let attempt = 0; attempt < 40; attempt++) {
    const grid = emptyGrid(r);
    const stamp = (piece: readonly string[], px: number, py: number): void =>
      piece.forEach((row, j) =>
        [...row].forEach((c, i) => {
          if (!isBlock(c)) return;
          const x = px + i;
          const y = py + j;
          for (const [a, b] of [
            [x, y],
            [r.w - 1 - x, y],
            [x, r.h - 1 - y],
            [r.w - 1 - x, r.h - 1 - y],
          ] as Pair[]) {
            const line = grid[b];
            if (line?.[a] === "." && !inLane(r, r.x + a, r.y + b)) line[a] = c;
          }
        }),
      );
    stamp(pick(random, CORNERS[r.theme]), 0, 0);
    // Each piece gets its own part of the quarter, so they never clump into one wall.
    const halfW = Math.floor(r.w / 2);
    const halfH = Math.floor(r.h / 2);
    const spots: Pair[] = [
      [between(random, 2, 3), between(random, 3, halfH - 1)],
      [between(random, 5, halfW - 1), between(random, 2, 3)],
      [between(random, 5, halfW), between(random, 5, halfH)],
    ];
    for (const [x, y] of spots) if (random() < 0.85) stamp(pick(random, PIECES[r.theme]), x, y);
    if (random() < 0.3) stamp([pick(random, ["K", "B", "C"])], halfW, halfH);
    const used = grid.flat().filter((c) => c !== ".").length;
    if (used >= 8 && used < r.w * r.h * 0.22 && openFloor(r, grid))
      return grid.map((l) => l.join(""));
  }
  return emptyGrid(r).map((l) => l.join(""));
}
/** Fixed decorations for the quiet rooms, left out wherever a doorway needs the space. */
function decorate(r: Room, spots: readonly [string, number, number][]): string[] {
  const grid = emptyGrid(r);
  for (const [c, x, y] of spots) {
    const line = grid[y];
    if (line && x < r.w && !inLane(r, r.x + x, r.y + y)) line[x] = c;
  }
  return grid.map((l) => l.join(""));
}

/* ---- putting it together ---- */
function size(random: Random, type: RoomType): Pair {
  if (type === "fight") return [between(random, 15, 21), between(random, 13, 18)];
  return type === "chest" ? [11, 9] : [between(random, 12, 15), between(random, 12, 14)];
}
/** A start for one side of a room that keeps the middle of its place covered, so neighbours always line up. */
const shift = (random: Random, start: number, space: number, long: number): number => {
  const middle = start + Math.floor(space / 2);
  return between(
    random,
    Math.max(start, middle + 4 - long + 1),
    Math.min(start + space - long, middle - 4),
  );
};

export function buildLevel(level = 1, random: Random = Math.random): LevelMap {
  const plan = makePlan(random, fightCount(level));
  // Kitchen first, garden later; where it changes is different every time.
  const turn = between(random, 2, plan.rooms.length);
  const gardenFirst = random() < 0.3;
  const rooms = plan.rooms.map((p, i): Room => {
    const [w, h] = size(random, p.type);
    return {
      ...p,
      x: shift(random, p.cell[0] * CELL_W + 3, ROOM_MAX_W, w),
      y: shift(random, p.cell[1] * CELL_H + 3, ROOM_MAX_H, h),
      w,
      h,
      theme: i < turn !== gardenFirst ? "kitchen" : "garden",
      cover: [],
      waves: [],
      wave: -1,
      spawning: false,
      state: p.type === "fight" ? "idle" : "clear",
      gates: [],
      lamps: [],
      seen: false,
    };
  });
  const byId = new Map(rooms.map((r) => [r.id, r]));

  // Corridors: straight, 5 wide, somewhere along the stretch both rooms share.
  // A gate row sits in the wall line at each end, with a lamp either side.
  const halls = plan.links.flatMap(([from, to]): Hall[] => {
    const one = byId.get(from);
    const two = byId.get(to);
    if (!one || !two) return [];
    const across = one.cell[1] === two.cell[1];
    const [a, b] = (across ? one.x < two.x : one.y < two.y) ? [one, two] : [two, one];
    if (across) {
      const y = between(random, Math.max(a.y, b.y) + 1, Math.min(a.y + a.h, b.y + b.h) - HALL - 1);
      for (let i = 0; i < HALL; i++) {
        a.gates.push([a.x + a.w, y + i]);
        b.gates.push([b.x - 1, y + i]);
      }
      a.lamps.push([a.x + a.w - 1, y - 1], [a.x + a.w - 1, y + HALL]);
      b.lamps.push([b.x, y - 1], [b.x, y + HALL]);
      return [{ a: from, b: to, x: a.x + a.w, y, w: b.x - a.x - a.w, h: HALL, theme: b.theme }];
    }
    const x = between(random, Math.max(a.x, b.x) + 1, Math.min(a.x + a.w, b.x + b.w) - HALL - 1);
    for (let i = 0; i < HALL; i++) {
      a.gates.push([x + i, a.y + a.h]);
      b.gates.push([x + i, b.y - 1]);
    }
    a.lamps.push([x - 1, a.y + a.h - 1], [x + HALL, a.y + a.h - 1]);
    b.lamps.push([x - 1, b.y], [x + HALL, b.y]);
    return [{ a: from, b: to, x, y: a.y + a.h, w: HALL, h: b.y - a.y - a.h, theme: b.theme }];
  });
  // Two corridors can meet at a corner; a lamp must never stand in the other one's doorway.
  for (const r of rooms) r.lamps = r.lamps.filter(([x, y]) => !inLane(r, x, y, 1));

  const cells = Array.from({ length: MAP_H }, () => new Uint8Array(MAP_W));
  const theme = Array.from({ length: MAP_H }, () => Array<Theme>(MAP_W).fill("kitchen"));
  for (const r of [...halls, ...rooms]) {
    for (let y = r.y; y < r.y + r.h; y++) cells[y]?.fill(FLOOR, r.x, r.x + r.w);
    for (let y = r.y - 1; y <= r.y + r.h; y++) theme[y]?.fill(r.theme, r.x - 1, r.x + r.w + 1);
  }
  // Every empty tile touching floor becomes wall.
  cells.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c !== VOID) return;
      for (let d = 0; d < 9; d++) {
        if (cells[y + Math.floor(d / 3) - 1]?.[x + (d % 3) - 1] === FLOOR) {
          row[x] = WALL;
          return;
        }
      }
    }),
  );

  let fight = 0;
  let spawn: Pair = [0, 0];
  let table: Pair | null = null;
  for (const r of rooms) {
    const right = r.w - 1;
    const low = r.h - 1;
    if (r.type === "fight") {
      r.cover = layCover(random, r);
      r.waves = makeWaves(random, level, fight++);
    } else if (r.type === "chest") {
      r.cover = decorate(r, [
        ["K", 1, 1],
        ["K", right - 1, 1],
        ["K", 1, low - 1],
        ["K", right - 1, low - 1],
      ]);
    } else if (r.type === "exit") {
      r.cover = decorate(r, [
        ["P", 0, 0],
        ["P", 1, 0],
        ["P", 0, 1],
        ["P", 0, low],
        ["P", 1, low],
        ["P", right, 0],
        ["P", right, 1],
      ]);
    } else {
      r.cover = decorate(r, [
        ["C", 0, 0],
        ["C", 1, 0],
        ["C", 0, 1],
        ["B", right, low],
        ["B", right - 1, low],
        ["P", 0, low],
      ]);
      spawn = [r.x + Math.floor(r.w / 2), r.y + low - 3];
      if (hasCerealBox(level)) table = tablePlace(random, r, spawn);
    }
  }
  return { cells, theme, rooms, halls, spawn, table };
}
/** Three free tiles in the upper part of the start room, out of the doorways. */
function tablePlace(random: Random, r: Room, spawn: Pair): Pair {
  const spots: Pair[] = [];
  for (let y = r.y + 3; y <= r.y + 5; y++)
    for (let x = r.x + 2; x <= r.x + r.w - 5; x++)
      if ([0, 1, 2].every((i) => !inLane(r, x + i, y))) spots.push([x, y]);
  return spots[upTo(random, spots.length)] ?? [spawn[0] - 1, r.y + 4];
}
