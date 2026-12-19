/**
 * Where the floor should get a hand-inked line: every ground and water edge, and every
 * change onto a wall. Wall tops that only touch other wall tops stay clean.
 */
import { Cell, type Cell as CellKind } from "../dungeon/generator";

export type Surface = "wall" | "ground" | "water";

export function surfaceOf(cell: CellKind): Surface {
  switch (cell) {
    case Cell.Wall:
      return "wall";
    case Cell.Floor:
    case Cell.Crop:
      return "ground";
    case Cell.Water:
      return "water";
    default: {
      const neverCell: never = cell;
      return neverCell;
    }
  }
}

export interface SeamRect { x: number; y: number; w: number; h: number }

const seamBetween = (a: Surface, b: Surface): boolean => !(a === "wall" && b === "wall");

/**
 * Axis-aligned ink rects in world pixels, `thickness` wide and centred on each seam.
 * Runs of the same edge are one rect so a room does not become thousands of boxes.
 */
export function seamRects(cells: readonly (readonly CellKind[])[], tile: number, thickness: number): SeamRect[] {
  const height = cells.length;
  const width = cells[0]?.length ?? 0;
  const half = thickness / 2;
  const at = (x: number, y: number): Surface => surfaceOf(cells[y]?.[x] ?? Cell.Wall);
  const rects: SeamRect[] = [];

  for (let x = 0; x < width - 1; x++) {
    let y = 0;
    while (y < height) {
      if (!seamBetween(at(x, y), at(x + 1, y))) {
        y += 1;
        continue;
      }
      let y2 = y + 1;
      while (y2 < height && seamBetween(at(x, y2), at(x + 1, y2))) y2 += 1;
      rects.push({ x: (x + 1) * tile - half, y: y * tile, w: thickness, h: (y2 - y) * tile });
      y = y2;
    }
  }
  for (let y = 0; y < height - 1; y++) {
    let x = 0;
    while (x < width) {
      if (!seamBetween(at(x, y), at(x, y + 1))) {
        x += 1;
        continue;
      }
      let x2 = x + 1;
      while (x2 < width && seamBetween(at(x2, y), at(x2, y + 1))) x2 += 1;
      rects.push({ x: x * tile, y: (y + 1) * tile - half, w: (x2 - x) * tile, h: thickness });
      x = x2;
    }
  }
  return rects;
}
