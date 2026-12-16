/**
 * Turns map cells into tile numbers using the atlas's autotile rules.
 * No Phaser here: it takes the tile names -> grid index table from the atlas JSON.
 *
 * Rules (the same for every theme):
 *  1. A wall cell whose south neighbour is not wall shows wall_face_* (variant by hash);
 *     if its west/east neighbour is not wall it also gets wall_face_edge_W/E.
 *  2. Every other wall cell shows wall_top_NN, NN = N*1 + E*2 + S*4 + W*8
 *     (bit set when that neighbour is wall; outside the map counts as wall).
 *  3. A wall top gets wall_top_inner_XX where two side neighbours are wall but the diagonal is not.
 *  4. Floor with wall to the north gets floor_shadow_N; wall to the west, floor_shadow_W.
 *  5. Gate cells show door_h_* / door_v_* (the tile includes its floor).
 *  6. Water shows water_0 with water_edge_* on each side that touches land.
 */
import { Cell, isWalkable, type Dungeon } from "./generator";

export type TileIds = Record<string, number>;

export interface TileLayers {
  /** One tile per cell: floor, wall, water or gate. */
  base: number[][];
  /** Extra tiles drawn on top (edges, corners, shadows). -1 = nothing. */
  overlays: number[][][];
  /** Tile numbers that block movement on the base layer. */
  solid: number[];
}

/** Most overlays any single cell can need (four inner corners or four water edges). */
export const OVERLAY_LAYERS = 4;

/** Stable pseudo-random 0..1 for a cell, so a map always looks the same for its seed. */
export function cellHash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const wallTopName = (mask: number): string => `wall_top_${String(mask).padStart(2, "0")}`;

export function buildTileLayers(dungeon: Dungeon, ids: TileIds, floorVariants: string[], seed: number): TileLayers {
  const { cells, width, height } = dungeon;
  const need = (name: string): number => {
    const id = ids[name];
    if (id === undefined) throw new Error(`Tile "${name}" is missing from the atlas`);
    return id;
  };
  const has = (name: string) => ids[name] !== undefined;
  const isWall = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? true : cells[y]?.[x] === Cell.Wall);
  const land = (x: number, y: number) => isWalkable(cells[y]?.[x]);

  // Plain faces (the first two) are common; decorated ones (pipes, posters…) are occasional.
  const faces = Object.keys(ids).filter((n) => n.startsWith("wall_face_") && !n.startsWith("wall_face_edge_")).sort();
  const plainFaces = faces.slice(0, 2);
  const fancyFaces = faces.slice(2);
  // Floors lean heavily toward the first two variants.
  const floors = floorVariants.filter(has);
  const commonFloors = floors.slice(0, 2);
  const rareFloors = floors.slice(2);
  const crops = ["crop_row_0", "crop_row_1"].filter(has);
  const pickFrom = (list: string[], roll: number) => list[Math.floor(roll * list.length)] ?? list[0] ?? "floor_0";

  const base: number[][] = Array.from({ length: height }, () => new Array<number>(width).fill(-1));
  const overlays: number[][][] = Array.from({ length: OVERLAY_LAYERS }, () => Array.from({ length: height }, () => new Array<number>(width).fill(-1)));
  const overlay = (x: number, y: number, name: string) => {
    if (!has(name)) return;
    for (const layer of overlays) {
      const row = layer[y] as number[];
      if (row[x] === -1) { row[x] = need(name); return; }
    }
  };

  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const row = base[y] as number[];
    const cell = cells[y]?.[x];
    const roll = cellHash(x, y, seed);
    const roll2 = cellHash(y, x, seed ^ 0x5bd1e995);

    if (cell === Cell.Wall) {
      if (!isWall(x, y + 1)) {
        row[x] = need(fancyFaces.length > 0 && roll < 0.14 ? pickFrom(fancyFaces, roll2) : pickFrom(plainFaces, roll2));
        if (!isWall(x - 1, y)) overlay(x, y, "wall_face_edge_W");
        if (!isWall(x + 1, y)) overlay(x, y, "wall_face_edge_E");
      } else {
        const n = isWall(x, y - 1), e = isWall(x + 1, y), s = isWall(x, y + 1), w = isWall(x - 1, y);
        row[x] = need(wallTopName((n ? 1 : 0) + (e ? 2 : 0) + (s ? 4 : 0) + (w ? 8 : 0)));
        if (n && e && !isWall(x + 1, y - 1)) overlay(x, y, "wall_top_inner_NE");
        if (n && w && !isWall(x - 1, y - 1)) overlay(x, y, "wall_top_inner_NW");
        if (s && e && !isWall(x + 1, y + 1)) overlay(x, y, "wall_top_inner_SE");
        if (s && w && !isWall(x - 1, y + 1)) overlay(x, y, "wall_top_inner_SW");
      }
    } else if (cell === Cell.Water) {
      row[x] = need("water_0");
      if (land(x, y - 1)) overlay(x, y, "water_edge_N");
      if (land(x + 1, y)) overlay(x, y, "water_edge_E");
      if (land(x, y + 1)) overlay(x, y, "water_edge_S");
      if (land(x - 1, y)) overlay(x, y, "water_edge_W");
    } else {
      const useCrop = cell === Cell.Crop && crops.length > 0;
      row[x] = need(useCrop ? pickFrom(crops, roll2) : rareFloors.length > 0 && roll < 0.14 ? pickFrom(rareFloors, roll2) : pickFrom(commonFloors, roll2));
      if (isWall(x, y - 1)) overlay(x, y, "floor_shadow_N");
      if (isWall(x - 1, y)) overlay(x, y, "floor_shadow_W");
    }
  }

  // Gates start open; the game swaps in the closed tile while a room is locked.
  for (const d of dungeon.doors) (base[d.y] as number[])[d.x] = need(`door_${d.orient}_open`);

  const solid = Object.entries(ids)
    .filter(([name]) => name.startsWith("wall_top_") || (name.startsWith("wall_face_") && !name.startsWith("wall_face_edge_")) || name === "water_0" || name === "water_1" || name.endsWith("_closed"))
    .filter(([name]) => !name.startsWith("wall_top_inner_"))
    .map(([, id]) => id);

  return { base, overlays, solid };
}
