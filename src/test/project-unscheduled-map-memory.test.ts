import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BAKE_TILE, bakeBytes, bakeScale, bakeTiles, doorPatches, overlaps, worldRect } from "@/games/project-unscheduled/dungeon/bakePlan";
import { CELL_H, CELL_W, GRID, MARGIN } from "@/games/project-unscheduled/dungeon/generator";
import { TILE } from "@/games/project-unscheduled/config";

const worldW = (GRID * CELL_W + MARGIN * 2) * TILE;
const worldH = (GRID * CELL_H + MARGIN * 2) * TILE;
const MB = 1024 * 1024;

describe("PROJECT: UNSCHEDULED map memory", () => {
  it("keeps a phone's map picture under 32 MB", () => {
    const tiles = bakeTiles(worldW, worldH, bakeScale(true));
    expect(bakeBytes(tiles)).toBeLessThan(32 * MB);
    expect(bakeBytes(bakeTiles(worldW, worldH, bakeScale(false)))).toBeGreaterThan(90 * MB);
  });

  it("covers the whole map with pieces no larger than the texture limit", () => {
    for (const scale of [0.5, 1]) {
      const tiles = bakeTiles(worldW, worldH, scale);
      expect(tiles.every((t) => t.w <= BAKE_TILE && t.h <= BAKE_TILE)).toBe(true);
      expect(tiles.reduce((sum, t) => sum + t.w * t.h, 0)).toBe(Math.ceil(worldW * scale) * Math.ceil(worldH * scale));
    }
  });

  it("repaints only a small patch around a door, in the piece that holds it", () => {
    const [patch] = doorPatches([{ x: 10, y: 10 }], TILE);
    expect(patch).toBeDefined();
    if (!patch) return;
    expect(patch.w * patch.h).toBeLessThan(TILE * TILE * 16);
    // The two-tile gate picture (drawn from one tile before the door) sits inside the patch.
    expect(patch.x).toBeLessThanOrEqual(9 * TILE - 6);
    expect(patch.x + patch.w).toBeGreaterThanOrEqual(11 * TILE + 6);
    const touched = bakeTiles(worldW, worldH, 1).filter((t) => overlaps(patch, worldRect(t, 1)));
    expect(touched).toHaveLength(1);
  });

  it("never paints the map onto one map-sized canvas or redoes it when a door moves", () => {
    const src = readFileSync("src/games/project-unscheduled/dungeon/roomDressing.ts", "utf8");
    expect(src).not.toContain('document.createElement("canvas")');
    const locked = src.slice(src.indexOf("setRoomLocked("), src.indexOf("stampAftermath("));
    expect(locked).not.toContain("bakeAtlas");
  });
});
