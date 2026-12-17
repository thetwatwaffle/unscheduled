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

/** Share of wall faces that are a decorated variant, and of plain floor that is a cracked, stained or otherwise marked one. */
export const FANCY_FACE_RATE = 0.3;
export const RARE_FLOOR_RATE = 0.2;
/** Floor variants that only look right as a whole patch, and the ones worth laying as a patch (the rest are single marks). */
const PATCH_ONLY = /hazard/;
const PATCH_FLOOR = /hazard|grassy|puddle|worn|tile/;

export interface TileOptions {
  /** Floors that may be mixed at random; any other floor variant is only laid as a patch. Left out = all of them. */
  mixable?: string[];
  /** Share of plain floor that is a marked variant. */
  rareFloorRate?: number;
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

export function buildTileLayers(dungeon: Dungeon, ids: TileIds, floorVariants: string[], seed: number, options: TileOptions = {}): TileLayers {
  const { cells, width, height } = dungeon;
  const need = (name: string): number => {
    const id = ids[name];
    if (id === undefined) throw new Error(`Tile "${name}" is missing from the atlas`);
    return id;
  };
  const has = (name: string) => ids[name] !== undefined;
  const isWall = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? true : cells[y]?.[x] === Cell.Wall);
  const land = (x: number, y: number) => isWalkable(cells[y]?.[x]);

  // Plain faces (wall_face_0, wall_face_1) are the base; named ones (pipes, vents, windows, posters, clocks, lanterns, signs) break them up.
  const faces = Object.keys(ids).filter((n) => n.startsWith("wall_face_") && !n.startsWith("wall_face_edge_")).sort();
  const plainFaces = faces.filter((n) => /^wall_face_\d+$/.test(n));
  const fancyFaces = faces.filter((n) => !/^wall_face_\d+$/.test(n));
  const floors = floorVariants.filter(has);
  const mixable = options.mixable ? floors.filter((n) => options.mixable?.includes(n)) : floors;
  // Plain floors (floor_0, floor_1) cover most of the ground; marked ones (cracks, stains, drains…) are sprinkled about.
  const plain = mixable.filter((n) => /^floor_\d+$/.test(n));
  const commonFloors = plain.length > 0 ? plain : mixable.slice(0, 1);
  const rareFloors = mixable.filter((n) => !commonFloors.includes(n) && !PATCH_ONLY.test(n));
  const rareRate = options.rareFloorRate ?? RARE_FLOOR_RATE;
  // What a floor patch can be laid with: tiles on carpet, hazard stripes, grass, puddles, worn ground.
  const tiles = Object.keys(ids).filter((n) => /^tile_\d/.test(n)).sort();
  const patchSets: string[][] = [...(tiles.length > 0 ? [tiles] : []), ...floors.filter((n) => !commonFloors.includes(n) && PATCH_FLOOR.test(n)).map((n) => [n])];
  const patchAt = new Map<string, string[]>();
  if (patchSets.length > 0) {
    for (const p of dungeon.patches ?? []) {
      const set = patchSets[p.style % patchSets.length] as string[];
      for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) patchAt.set(`${x},${y}`, set);
    }
  }
  const plankAt = new Map<string, "h" | "v">((dungeon.planks ?? []).map((p) => [`${p.x},${p.y}`, p.orient]));
  // A sign hung on a wall wants a plain face behind it.
  const signs = new Set(dungeon.props.filter((p) => p.layer === "wall").map((p) => `${p.x},${p.y}`));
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
        row[x] = need(fancyFaces.length > 0 && roll < FANCY_FACE_RATE && !signs.has(`${x},${y}`) ? pickFrom(fancyFaces, roll2) : pickFrom(plainFaces, roll2));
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
      const orient = cell === Cell.Floor ? plankAt.get(`${x},${y}`) : undefined;
      const patch = cell === Cell.Floor ? patchAt.get(`${x},${y}`) : undefined;
      const plankVariant = orient ? `boardwalk_${orient}_${roll2 < 0.5 ? 0 : 1}` : "";
      const plankName = !orient || has(plankVariant) ? plankVariant : `boardwalk_${orient}`;
      row[x] = need(
        useCrop ? pickFrom(crops, roll2)
          : plankName && has(plankName) ? plankName
            // In a patch the last tile of a set (the cracked one) is the odd one out.
            : patch ? (patch.length > 2 && roll < 0.12 ? (patch[patch.length - 1] as string) : pickFrom(patch.length > 2 ? patch.slice(0, -1) : patch, roll2))
              : rareFloors.length > 0 && roll < rareRate ? pickFrom(rareFloors, roll2) : pickFrom(commonFloors, roll2),
      );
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
