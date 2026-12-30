import { describe, expect, it } from "vitest";
import { buildLevel, FLOOR, isBlock, LAYOUTS, MAP_H, MAP_W, tileKey } from "./level";

const level = buildLevel();

describe("the level", () => {
  it("has every cover layout the same size as its room", () => {
    for (const r of level.rooms) {
      if (!r.layout) continue;
      expect(LAYOUTS[r.layout]).toHaveLength(r.h);
      for (const row of LAYOUTS[r.layout]) expect(row).toHaveLength(r.w);
    }
  });
  it("lets the player reach every room, even without breaking any cover", () => {
    const blocked = new Set<string>();
    for (const r of level.rooms) {
      for (const [x, y] of r.lamps) blocked.add(tileKey(x, y));
      if (r.layout)
        LAYOUTS[r.layout].forEach((row, j) =>
          [...row].forEach((c, i) => isBlock(c) && blocked.add(tileKey(r.x + i, r.y + j))),
        );
    }
    const start = level.rooms[0];
    if (!start) throw new Error("no rooms");
    const queue: [number, number][] = [[start.x + 4, start.y + 6]];
    const seen = new Set(queue.map(([x, y]) => tileKey(x, y)));
    for (const [x, y] of queue)
      for (const [X, Y] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as [number, number][]) {
        const k = tileKey(X, Y);
        if (seen.has(k) || blocked.has(k) || level.cells[Y]?.[X] !== FLOOR) continue;
        seen.add(k);
        queue.push([X, Y]);
      }
    for (const r of level.rooms)
      expect(
        [...Array(r.w).keys()].some((i) =>
          [...Array(r.h).keys()].some((j) => seen.has(tileKey(r.x + i, r.y + j))),
        ),
      ).toBe(true);
  });
  it("puts gates at every way in and out of a fight", () => {
    for (const r of level.rooms.filter((q) => q.type === "fight")) {
      expect(r.gates.length).toBeGreaterThanOrEqual(5);
      expect(r.waves.length).toBeGreaterThan(0);
      for (const [x, y] of r.gates) expect(level.cells[y]?.[x]).toBe(FLOOR);
    }
  });
  it("stays inside the map", () => {
    for (const r of level.rooms) {
      expect(r.x).toBeGreaterThan(0);
      expect(r.x + r.w).toBeLessThan(MAP_W);
      expect(r.y + r.h).toBeLessThan(MAP_H);
    }
  });
});
