/**
 * Combat-room layouts for the dungeon generator. Each template is a 15×15
 * tile grid (the smallest room). Larger rooms scale it up cell by cell.
 * The generator then clears the tiles just inside every door.
 *
 * Marks: `.` floor, `#` solid cover, `~` water, `=` crops.
 * Water and crops are accents: a theme without ponds or plots leaves them as floor.
 * No Phaser here.
 */

export const TEMPLATE_IDS = [
  "center-island",
  "split-cover",
  "kiting-arena",
  "chokepoint",
  "four-pillar",
] as const;
export type RoomTemplateId = (typeof TEMPLATE_IDS)[number];

export type TileMark = "." | "#" | "~" | "=";

export interface RoomTemplate {
  id: RoomTemplateId;
  name: string;
  rows: readonly string[];
}

export interface TemplateStamp {
  cover: readonly [number, number][];
  water: readonly [number, number][];
  crop: readonly [number, number][];
}

/** Solid island in the middle, with a wide open ring to kite around. */
const CENTER_ISLAND = [
  "...............",
  "...............",
  "...............",
  "...............",
  "......#####....",
  "......#####....",
  "......#####....",
  "......#####....",
  "......#####....",
  "...............",
  "...............",
  ".......===.....",
  "..~~...........",
  "..~~...........",
  "...............",
] as const;

/** Two staggered ribs that cut sightlines and leave a lane between them. */
const SPLIT_COVER = [
  "...............",
  "...............",
  "...............",
  "..######.......",
  "..######.......",
  "...............",
  "...............",
  "...............",
  ".......######..",
  ".......######..",
  "...............",
  "..~~......===..",
  "...............",
  "...............",
  "...............",
] as const;

/** Almost empty: a few pillars near the edges to circle around. */
const KITING_ARENA = [
  "...............",
  "...............",
  "...............",
  "...#.......#...",
  "...............",
  "...............",
  "...............",
  "...............",
  "...............",
  "...............",
  "...#.......#...",
  "..~~...........",
  "..........===..",
  "...............",
  "...............",
] as const;

/** Side masses leave a narrow mid lane so fights funnel through one gap. */
const CHOKEPOINT = [
  "...............",
  "...............",
  "######...######",
  "######...######",
  "######...######",
  "######...######",
  "######...######",
  "######...######",
  "######...######",
  "######...######",
  "######...######",
  "..~~...........",
  "..........===..",
  "...............",
  "...............",
] as const;

/** Four cover blocks around an open cross, one in each corner of the fight. */
const FOUR_PILLAR = [
  "...............",
  "...............",
  "...............",
  "...###...###...",
  "...###...###...",
  "...###...###...",
  "...............",
  "...............",
  "...............",
  "...###...###...",
  "...###...###...",
  "...###...###...",
  "..~~...........",
  "..........===..",
  "...............",
] as const;

export const ROOM_TEMPLATES: readonly RoomTemplate[] = [
  { id: "center-island", name: "Center Island", rows: CENTER_ISLAND },
  { id: "split-cover", name: "Split Cover Lines", rows: SPLIT_COVER },
  { id: "kiting-arena", name: "Open Kiting Arena", rows: KITING_ARENA },
  { id: "chokepoint", name: "Chokepoint Room", rows: CHOKEPOINT },
  { id: "four-pillar", name: "Four-Pillar Courtyard", rows: FOUR_PILLAR },
];

const parsedGrids = new Map<RoomTemplateId, TileMark[][]>();

function isTileMark(ch: string): ch is TileMark {
  return ch === "." || ch === "#" || ch === "~" || ch === "=";
}

function parsed(template: RoomTemplate): TileMark[][] {
  const cached = parsedGrids.get(template.id);
  if (cached) return cached;
  const width = template.rows[0]?.length ?? 0;
  if (width < 2 || template.rows.length < 2) throw new Error(`${template.id} grid is empty`);
  const grid = template.rows.map((row) => {
    if (row.length !== width) throw new Error(`${template.id} rows must share one width`);
    return [...row].map((ch) => {
      if (!isTileMark(ch)) throw new Error(`${template.id} has unknown mark '${ch}'`);
      return ch;
    });
  });
  parsedGrids.set(template.id, grid);
  return grid;
}

for (const template of ROOM_TEMPLATES) parsed(template);

export function templateById(id: RoomTemplateId): RoomTemplate {
  const found = ROOM_TEMPLATES.find((template) => template.id === id);
  if (!found) throw new Error(`unknown room template ${id}`);
  return found;
}

/** Nearest-neighbour scale of a template onto a room of w × h tiles. */
export function fitTemplate(template: RoomTemplate, w: number, h: number): TileMark[][] {
  const src = parsed(template);
  const srcH = src.length;
  const srcW = src[0]?.length ?? 0;
  const grid: TileMark[][] = [];
  if (srcH === 0 || srcW === 0 || w <= 0 || h <= 0) return grid;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / h));
    const srcRow = src[sy] ?? [];
    const row: TileMark[] = [];
    for (let x = 0; x < w; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / w));
      row.push(srcRow[sx] ?? ".");
    }
    grid.push(row);
  }
  return grid;
}

/** Cover, water and crop cells in room-local coordinates. */
export function stampTemplate(template: RoomTemplate, w: number, h: number): TemplateStamp {
  const grid = fitTemplate(template, w, h);
  const cover: [number, number][] = [];
  const water: [number, number][] = [];
  const crop: [number, number][] = [];
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const mark = row[x];
      if (!mark || mark === ".") continue;
      const spot: [number, number] = [x, y];
      switch (mark) {
        case "#":
          cover.push(spot);
          break;
        case "~":
          water.push(spot);
          break;
        case "=":
          crop.push(spot);
          break;
        default: {
          const unexpected: never = mark;
          throw new Error(`unexpected template mark ${unexpected}`);
        }
      }
    }
  }
  return { cover, water, crop };
}

/**
 * Order of combat rooms for one map: a seeded shuffle of the five templates,
 * then that order again if there are more rooms. Neighbours always differ.
 */
export function planCombatTemplates(rng: () => number, count: number): RoomTemplateId[] {
  const ids: RoomTemplateId[] = ROOM_TEMPLATES.map((template) => template.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const current = ids[i];
    const swap = ids[j];
    if (current === undefined || swap === undefined) continue;
    ids[i] = swap;
    ids[j] = current;
  }
  const planned: RoomTemplateId[] = [];
  if (ids.length === 0 || count <= 0) return planned;
  for (let i = 0; i < count; i++) {
    const id = ids[i % ids.length];
    if (id) planned.push(id);
  }
  return planned;
}
