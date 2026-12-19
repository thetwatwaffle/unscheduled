import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PARALLAX_THEMES } from "@/games/project-unscheduled/cartoon/parallax";
import { seamRects, surfaceOf } from "@/games/project-unscheduled/cartoon/seams";
import { celBand, INK_DELTA, outlineOffsets, shadeFrames, styleTileGrid } from "@/games/project-unscheduled/cartoon/shade";
import { LOOK } from "@/games/project-unscheduled/config";
import { Cell } from "@/games/project-unscheduled/dungeon/generator";
import { THEME_IDS } from "@/games/project-unscheduled/themes";

const pixel = (data: Uint8ClampedArray, width: number, x: number, y: number) => {
  const i = (y * width + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
};

describe("cartoon cel light", () => {
  it("puts the highlight at the upper left and the shadow at the lower right", () => {
    expect(celBand(0, 0)).toBe(2);
    expect(celBand(1, 1)).toBe(0);
    expect(celBand(0.5, 0.5)).toBe(1);
    expect(LOOK.cel.gains).toHaveLength(3);
  });

  it("darkens the shadow band, leaves clear pixels alone, and keeps ink black", () => {
    const width = 4;
    const data = new Uint8ClampedArray(width * width * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 200;
      data[i + 1] = 200;
      data[i + 2] = 200;
      data[i + 3] = 255;
    }
    data[(2) * 4 + 3] = 0;
    const ink = 1 * width + 1;
    data[ink * 4] = 10;
    data[ink * 4 + 1] = 10;
    data[ink * 4 + 2] = 10;
    shadeFrames(data, width, [{ x: 0, y: 0, w: width, h: width }], false);
    expect(pixel(data, width, 0, 0)[0]).toBe(Math.round(200 * (LOOK.cel.gains[2] ?? 1)));
    expect(pixel(data, width, 3, 3)[0]).toBe(Math.round(200 * (LOOK.cel.gains[0] ?? 1)));
    expect(pixel(data, width, 2, 0)).toEqual([200, 200, 200, 0]);
    expect(pixel(data, width, 1, 1).slice(0, 3)).toEqual([10, 10, 10]);
  });
});

describe("cartoon ink", () => {
  it("grows a hard edge into a black contour and leaves a flat fill banded, not outlined", () => {
    const tile = 8;
    const pad = 2;
    const step = tile + pad * 2;
    const data = new Uint8ClampedArray(step * step * 4);
    for (let y = 0; y < tile; y++) {
      for (let x = 0; x < tile; x++) {
        const i = ((pad + y) * step + (pad + x)) * 4;
        const dark = x === 3;
        data[i] = dark ? 0 : 220;
        data[i + 1] = dark ? 0 : 220;
        data[i + 2] = dark ? 0 : 220;
        data[i + 3] = 255;
      }
    }
    styleTileGrid(data, step, tile, pad, 1, 1);
    expect(pixel(data, step, pad + 3, pad + 2).slice(0, 3)).toEqual([0, 0, 0]);
    expect(pixel(data, step, pad + 2, pad + 2).slice(0, 3)).toEqual([0, 0, 0]);
    expect(pixel(data, step, pad + 4, pad + 2).slice(0, 3)).toEqual([0, 0, 0]);
    const flat = pixel(data, step, pad + 7, pad + 1);
    expect(flat[0]).toBeGreaterThan(INK_DELTA);
    expect(flat[3]).toBe(255);
    expect(pixel(data, step, 0, pad + 1)).toEqual(pixel(data, step, pad, pad + 1));
  });

  it("offsets a closed 2px ring and no other distances", () => {
    const offsets = outlineOffsets(LOOK.outline.px);
    expect(offsets).toHaveLength(8);
    for (const [x, y] of offsets) expect(Math.max(Math.abs(x), Math.abs(y))).toBe(LOOK.outline.px);
    expect(offsets.some(([x, y]) => x === 0 && y === 0)).toBe(false);
  });
});

describe("floor seams", () => {
  const cells = [
    [Cell.Wall, Cell.Wall, Cell.Wall],
    [Cell.Wall, Cell.Floor, Cell.Floor],
    [Cell.Wall, Cell.Water, Cell.Crop],
  ];

  it("names floor and crops as ground, and water on its own", () => {
    expect(surfaceOf(Cell.Floor)).toBe("ground");
    expect(surfaceOf(Cell.Crop)).toBe("ground");
    expect(surfaceOf(Cell.Water)).toBe("water");
    expect(surfaceOf(Cell.Wall)).toBe("wall");
  });

  it("inks ground, water and wall edges, and leaves a wall roof alone", () => {
    const rects = seamRects(cells, 64, 2);
    const vertical = rects.filter((r) => r.w === 2);
    const roofs = vertical.filter((r) => r.x === 63 && r.y === 0);
    expect(roofs).toEqual([]);
    expect(vertical.some((r) => r.x === 127 && r.y === 64)).toBe(true);
    expect(rects.some((r) => r.h === 2 && r.y === 63)).toBe(true);
    expect(rects.some((r) => r.h === 2 && r.y === 127)).toBe(true);
  });
});

describe("biome parallax", () => {
  it("lags two themed layers at 0.15 and 0.35", () => {
    expect(LOOK.parallax).toEqual({ far: 0.15, near: 0.35 });
    const skies = new Set<string>();
    for (const id of THEME_IDS) {
      const theme = PARALLAX_THEMES[id];
      expect(theme.far.sky).not.toBe(theme.near.sky);
      skies.add(theme.far.sky);
    }
    expect(skies.size).toBe(THEME_IDS.length);
  });

  it("does not bring the soft per-sprite glow back", () => {
    const look = readFileSync("src/games/project-unscheduled/scenes/look.ts", "utf8");
    expect(look).not.toMatch(/addGlow|preFX/);
  });
});
