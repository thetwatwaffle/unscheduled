/** The level: rooms, corridors, cover layouts and enemy waves. Plain data and maths, no Phaser. */
import type { FoeKind, Pair } from "./types";

export const TILE = 16;
export const MAP_W = 82;
export const MAP_H = 68;
export const VOID = 0;
export const FLOOR = 1;
export const WALL = 2;

export type Theme = "kitchen" | "garden";
export type RoomType = "start" | "fight" | "chest" | "exit";
export type RoomId = "start" | "prep" | "chest" | "pantry" | "garden" | "exit";
type LayoutId = "prep" | "pantry" | "garden";
/** C crate, B syrup barrel, K butter counter (never breaks), P berry bush. */
export type Block = "C" | "B" | "K" | "P";
interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
  theme: Theme;
}
export interface RoomPlan extends Area {
  id: RoomId;
  type: RoomType;
  /** Place on the small map. */
  cell: Pair;
  layout?: LayoutId;
  waves?: readonly (readonly FoeKind[])[];
}
export interface HallPlan extends Area {
  a: RoomId;
  b: RoomId;
}
export interface Room extends RoomPlan {
  state: "idle" | "fight" | "clear";
  waves: readonly (readonly FoeKind[])[];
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
}

// prettier-ignore
export const LAYOUTS: Readonly<Record<LayoutId, readonly string[]>> = {prep: [ // 19 x 15, doors on all sides, lanes kept clear
    'CC...............CC','C.................C','...................','....KK.......KK....','.....B.......B.....','...................','...................','...................','...................','...................','.....B.......B.....','....KK.......KK....','...................','C.................C','CC...............CC'],
  pantry: [ // 21 x 19
    '.....................','.CCC.............CCC.','.C.................C.','.....................','......B.......B......','.....CCCC...CCCC.....','.....C.........C.....','.....................','.....................','..........K..........','.....................','.....................','.....C.........C.....','.....CCCC...CCCC.....','......B.......B......','.....................','.C.................C.','.CCC.............CCC.','.....................'],
  garden: [ // 19 x 15
    'CCPPP.........PPPCC','CP...............PC','P.................P','......KK...KK......','...................','....P.........P....','...................','...................','...................','....P.........P....','...................','......KK...KK......','P.................P','CP...............PC','CCPPP.........PPPCC']
};

// prettier-ignore
export const ROOMS: readonly RoomPlan[] = [{ id: 'start',  type: 'start',  x: 4,  y: 21, w: 13, h: 13, theme: 'kitchen', cell: [0, 1] },
  { id: 'prep',   type: 'fight',  x: 26, y: 20, w: 19, h: 15, theme: 'kitchen', cell: [1, 1], layout: 'prep',   waves: [['grunt','grunt','grunt'], ['grunt','grunt','shotgun','drone']] },
  { id: 'chest',  type: 'chest',  x: 30, y: 3,  w: 11, h: 9,  theme: 'kitchen', cell: [1, 0] },
  { id: 'pantry', type: 'fight',  x: 54, y: 18, w: 21, h: 19, theme: 'kitchen', cell: [2, 1], layout: 'pantry', waves: [['grunt','grunt','shotgun','shotgun'], ['drone','drone','grunt','grunt'], ['shotgun','shotgun','grunt','grunt','drone']] },
  { id: 'garden', type: 'fight',  x: 55, y: 46, w: 19, h: 15, theme: 'garden',  cell: [2, 2], layout: 'garden', waves: [['drone','drone','grunt','grunt'], ['shotgun','shotgun','grunt','grunt','grunt'], ['drone','drone','shotgun','shotgun','grunt','grunt']] },
  { id: 'exit',   type: 'exit',   x: 33, y: 47, w: 13, h: 13, theme: 'garden',  cell: [1, 2] }
];

/** Corridors are 5 tiles wide and join two rooms. */
// prettier-ignore
export const HALLS: readonly HallPlan[] = [{ a: 'start', b: 'prep',    x: 17, y: 25, w: 9, h: 5, theme: 'kitchen' },
  { a: 'chest', b: 'prep',    x: 33, y: 12, w: 5, h: 8, theme: 'kitchen' },
  { a: 'prep',  b: 'pantry',  x: 45, y: 25, w: 9, h: 5, theme: 'kitchen' },
  { a: 'pantry', b: 'garden', x: 62, y: 37, w: 5, h: 9, theme: 'garden' },
  { a: 'exit',  b: 'garden',  x: 46, y: 51, w: 9, h: 5, theme: 'garden' }
];

export const tileKey = (x: number, y: number): string => `${x},${y}`;
export const isBlock = (c: string): c is Block => c === "C" || c === "B" || c === "K" || c === "P";

export function buildLevel(): LevelMap {
  const cells = Array.from({ length: MAP_H }, () => new Uint8Array(MAP_W));
  const theme = Array.from({ length: MAP_H }, () => Array<Theme>(MAP_W).fill("kitchen"));
  const carve = (r: Area): void => {
    for (let y = r.y; y < r.y + r.h; y++) cells[y]?.fill(FLOOR, r.x, r.x + r.w);
    for (let y = r.y - 1; y <= r.y + r.h; y++) theme[y]?.fill(r.theme, r.x - 1, r.x + r.w + 1);
  };
  HALLS.forEach(carve);
  ROOMS.forEach(carve);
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
  const rooms = ROOMS.map((r): Room => ({
    ...r,
    waves: r.waves ?? [],
    wave: -1,
    spawning: false,
    state: r.type === "fight" ? "idle" : "clear",
    gates: [],
    lamps: [],
    seen: false,
  }));
  // A gate row sits in the wall line at each end of every corridor, with a lamp either side.
  for (const h of HALLS) {
    for (const r of rooms.filter((q) => q.id === h.a || q.id === h.b)) {
      if (h.w > h.h) {
        const left = h.x < r.x;
        const x = left ? r.x - 1 : r.x + r.w;
        const lx = left ? r.x : r.x + r.w - 1;
        for (let i = 0; i < 5; i++) r.gates.push([x, h.y + i]);
        r.lamps.push([lx, h.y - 1], [lx, h.y + 5]);
      } else {
        const up = h.y < r.y;
        const y = up ? r.y - 1 : r.y + r.h;
        const ly = up ? r.y : r.y + r.h - 1;
        for (let i = 0; i < 5; i++) r.gates.push([h.x + i, y]);
        r.lamps.push([h.x - 1, ly], [h.x + 5, ly]);
      }
    }
  }
  return { cells, theme, rooms };
}
