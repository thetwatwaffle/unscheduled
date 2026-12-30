import { describe, expect, it } from "vitest";
import { buildLevel, FLOOR, GRID_H, GRID_W, isBlock, MAP_H, MAP_W, tileKey } from "./level";
import type { LevelMap } from "./level";
import { hasCerealBox } from "./toys";
import type { Pair } from "./types";

/** Repeatable "random" numbers, so a failing level can be looked at again. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const LEVELS = Array.from({ length: 300 }, (_, i) => ({ n: (i % 12) + 1, seed: i }));
const each = (check: (map: LevelMap, n: number) => void): void => {
  for (const { n, seed } of LEVELS) {
    try {
      check(buildLevel(n, dice(seed)), n);
    } catch (e) {
      throw new Error(`Level ${n}, seed ${seed}: ${String(e)}`);
    }
  }
};
/** Every tile the hero can walk to without breaking anything. */
function reach(map: LevelMap): Set<string> {
  const blocked = new Set<string>();
  for (const r of map.rooms) {
    for (const [x, y] of r.lamps) blocked.add(tileKey(x, y));
    r.cover.forEach((row, j) =>
      [...row].forEach((c, i) => isBlock(c) && blocked.add(tileKey(r.x + i, r.y + j))),
    );
  }
  if (map.table) for (const i of [0, 1, 2]) blocked.add(tileKey(map.table[0] + i, map.table[1]));
  const seen = new Set<string>();
  const queue: Pair[] = [map.spawn];
  for (const [x, y] of queue) {
    const k = tileKey(x, y);
    if (seen.has(k) || blocked.has(k) || map.cells[y]?.[x] !== FLOOR) continue;
    seen.add(k);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return seen;
}

describe("random levels", () => {
  it("are different every time", () => {
    const looks = LEVELS.map(({ seed }) =>
      JSON.stringify(buildLevel(1, dice(seed)).cells.map((c) => [...c].join(""))),
    );
    expect(new Set(looks).size).toBe(LEVELS.length);
  });
  it("always have a start, a treasure room, an exit and the right number of fights", () => {
    each((map, n) => {
      const count = (type: string): number => map.rooms.filter((r) => r.type === type).length;
      expect([count("start"), count("chest"), count("exit")]).toEqual([1, 1, 1]);
      expect(count("fight")).toBe(Math.min(5, 3 + Math.floor(n / 3)));
      expect(new Set(map.rooms.map((r) => r.cell.join())).size).toBe(map.rooms.length);
    });
  });
  it("let the hero walk through every doorway to every room without breaking cover", () => {
    each((map) => {
      const seen = reach(map);
      const missed: string[] = [];
      for (const r of map.rooms) {
        for (const [x, y] of r.gates) if (!seen.has(tileKey(x, y))) missed.push(`${r.id} door`);
        if (r.type !== "fight") continue;
        // No enemy can appear in a pocket the hero can't get to.
        const lamps = new Set(r.lamps.map(([x, y]) => tileKey(x, y)));
        r.cover.forEach((row, y) =>
          [...row].forEach((c, x) => {
            const k = tileKey(r.x + x, r.y + y);
            if (c === "." && !lamps.has(k) && !seen.has(k)) missed.push(`${r.id} ${k}`);
          }),
        );
      }
      expect(missed).toEqual([]);
    });
  });
  it("lock every way in and out of a fight, and keep enemies' waves filled", () => {
    each((map) => {
      for (const r of map.rooms.filter((q) => q.type === "fight")) {
        expect(r.gates.length).toBeGreaterThanOrEqual(5);
        expect(r.waves.length).toBeGreaterThan(1);
        for (const w of r.waves) expect(w.length).toBeGreaterThan(2);
        // No gap in the wall besides the gates.
        const gates = new Set(r.gates.map(([x, y]) => tileKey(x, y)));
        for (let x = r.x - 1; x <= r.x + r.w; x++)
          for (let y = r.y - 1; y <= r.y + r.h; y++) {
            const edge = x === r.x - 1 || x === r.x + r.w || y === r.y - 1 || y === r.y + r.h;
            if (edge && map.cells[y]?.[x] === FLOOR) expect(gates.has(tileKey(x, y))).toBe(true);
          }
      }
    });
  });
  it("stay inside the map, with rooms and corridors never running into each other", () => {
    each((map) => {
      for (const r of map.rooms) {
        expect(r.x).toBeGreaterThan(1);
        expect(r.y).toBeGreaterThan(1);
        expect(r.x + r.w).toBeLessThan(MAP_W);
        expect(r.y + r.h).toBeLessThan(MAP_H);
        expect(r.cell[0]).toBeLessThan(GRID_W);
        expect(r.cell[1]).toBeLessThan(GRID_H);
        for (const h of map.halls)
          expect(h.x < r.x + r.w && r.x < h.x + h.w && h.y < r.y + r.h && r.y < h.y + h.h).toBe(
            false,
          );
      }
      for (const h of map.halls) expect(Math.min(h.w, h.h)).toBeGreaterThan(1);
    });
  });
  it("put the cereal table within reach on levels 1, 4, 7... and nowhere else", () => {
    expect([1, 2, 3, 4, 5, 6, 7].filter(hasCerealBox)).toEqual([1, 4, 7]);
    each((map, n) => {
      expect(map.table !== null).toBe(hasCerealBox(n));
      if (!map.table) return;
      const [x, y] = map.table;
      expect(reach(map).has(tileKey(x + 1, y + 1))).toBe(true);
    });
  });
});
