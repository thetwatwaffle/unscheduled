/** Versioned, local-only room authoring data; no Phaser or browser dependencies. */
import { TILE } from "../config";
import { Cell, roomConnected, type Dungeon, type Room } from "../dungeon/generator";
import { type ThemeId } from "../themes";

export const MIN_SIZE = 7;
export const MAX_SIZE = 31;
export const BORDER = 2;
export const HISTORY_LIMIT = 50;
export type PaintCell = typeof Cell.Wall | typeof Cell.Floor;
export type Point = { x: number; y: number };
export type EditorThemeId = ThemeId | "industrial";
const isEditorTheme = (value: unknown): value is EditorThemeId => typeof value === "string" && ["city", "swamp", "office", "industrial"].includes(value);
export interface RoomDraft {
  version: 1;
  tileSize: typeof TILE;
  name: string;
  theme: EditorThemeId;
  seed: number;
  width: number;
  height: number;
  cells: PaintCell[][];
}

const dimension = (n: unknown): n is number => typeof n === "number" &&
  Number.isInteger(n) && n >= MIN_SIZE && n <= MAX_SIZE;
export const editable = (r: Pick<RoomDraft, "width" | "height">, x: number, y: number): boolean =>
  Number.isInteger(x) && Number.isInteger(y) && x >= BORDER && y >= BORDER &&
  x < r.width - BORDER && y < r.height - BORDER;

export function newDraft(width = 19, height = 19, theme: EditorThemeId = "city"): RoomDraft {
  if (!dimension(width) || !dimension(height)) throw new Error("Room dimensions must be 7–31 tiles.");
  return { version: 1, tileSize: TILE, name: "Untitled room", theme, seed: 42, width, height,
    cells: Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => editable({ width, height }, x, y) ? Cell.Floor : Cell.Wall)),
  };
}

/** Strictly validate imported / saved JSON without accepting extra fields or unbounded arrays. */
export function parseDraft(value: unknown): RoomDraft {
  if (!value || typeof value !== "object") throw new Error("Not a room file.");
  const r = value as { [K in keyof RoomDraft]?: unknown };
  if (r.version !== 1 || r.tileSize !== TILE || !dimension(r.width) || !dimension(r.height) ||
      typeof r.name !== "string" || !r.name.trim() || r.name.length > 80 ||
      !isEditorTheme(r.theme) || typeof r.seed !== "number" || !Number.isInteger(r.seed) || r.seed < 0 || r.seed > 0xffffffff ||
      !Array.isArray(r.cells) || r.cells.length !== r.height) throw new Error("Invalid or incompatible room file.");
  const width = r.width, height = r.height;
  const cells = r.cells.map((row: unknown, y: number): PaintCell[] => {
    if (!Array.isArray(row) || row.length !== width) throw new Error("Invalid room grid.");
    return row.map((c: unknown, x: number) => {
      if (c !== Cell.Wall && c !== Cell.Floor) throw new Error("Invalid tile.");
      if (!editable({ width, height }, x, y) && c !== Cell.Wall) throw new Error("Room border must be solid.");
      return c;
    });
  });
  return { version: 1, tileSize: TILE, name: r.name.trim(), theme: r.theme, seed: r.seed, width, height, cells };
}

export function resizeDraft(r: RoomDraft, width: number, height: number): RoomDraft {
  if (width === r.width && height === r.height) return r;
  const next = newDraft(width, height, r.theme);
  return { ...r, width, height, cells: next.cells.map((row, y) => row.map((c, x) =>
    editable(next, x, y) && editable(r, x, y) ? (r.cells[y]?.[x] ?? c) : c)) };
}

/** Bresenham fills gaps between pointer events; immutable rows support stroke-sized undo. */
export function paintLine(r: RoomDraft, from: Point, to: Point, value: PaintCell): RoomDraft {
  let x = from.x, y = from.y;
  if (![x, y, to.x, to.y].every(Number.isSafeInteger) ||
      [x, y, to.x, to.y].some((n) => Math.abs(n) > MAX_SIZE * 2)) return r;
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  const cells = r.cells.map(row => row.slice());
  let changed = false;
  while (true) {
    if (editable(r, x, y) && cells[y]![x] !== value) { cells[y]![x] = value; changed = true; }
    if (x === to.x && y === to.y) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
  return changed ? { ...r, cells } : r;
}

/** Flood only the contiguous region under the finger, never the immutable exterior. */
export function fillRegion(r: RoomDraft, p: Point, value: PaintCell): RoomDraft {
  if (!editable(r, p.x, p.y)) return r;
  const old = r.cells[p.y]![p.x];
  if (old === value) return r;
  const cells = r.cells.map(row => row.slice());
  const queue = [p];
  cells[p.y]![p.x] = value;
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i]!;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
      if (editable(r, nx, ny) && cells[ny]![nx] === old) {
        cells[ny]![nx] = value; queue.push({ x: nx, y: ny });
      }
    }
  }
  return { ...r, cells };
}

/** A preview adapter only; a future playtest compiler will add gates/spawns/encounters. */
export function previewDungeon(r: RoomDraft): Dungeon {
  const room: Room = { id: 0, type: "start", gx: 0, gy: 0, x: BORDER, y: BORDER,
    w: r.width - 2 * BORDER, h: r.height - 2 * BORDER, cx: Math.floor(r.width / 2),
    cy: Math.floor(r.height / 2), links: [] };
  return { width: r.width, height: r.height, cells: r.cells, rooms: [room],
    doors: [], props: [], start: room, exit: room };
}

export function draftWarning(r: RoomDraft): string | null {
  const dungeon = previewDungeon(r);
  if (r.cells[dungeon.start.cy]?.[dungeon.start.cx] !== Cell.Floor) return "Keep the room centre walkable.";
  return roomConnected(dungeon.start, dungeon.cells, new Set()) ? null : "Some floor areas are disconnected.";
}

export interface History { past: RoomDraft[]; current: RoomDraft; future: RoomDraft[] }
export const startHistory = (current: RoomDraft): History => ({ past: [], current, future: [] });
export function commit(h: History, current: RoomDraft): History {
  return current === h.current ? h : { past: [...h.past, h.current].slice(-HISTORY_LIMIT), current, future: [] };
}
export function undo(h: History): History {
  const previous = h.past.at(-1);
  return previous ? { past: h.past.slice(0, -1), current: previous, future: [h.current, ...h.future] } : h;
}
export function redo(h: History): History {
  const next = h.future[0];
  return next ? { past: [...h.past, h.current], current: next, future: h.future.slice(1) } : h;
}
