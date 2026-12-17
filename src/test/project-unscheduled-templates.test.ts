import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  Cell,
  entryLaneCells,
  generateDungeon,
  makeRng,
  ROOM_H,
  ROOM_W,
  roomConnected,
  type DoorCell,
  type Dungeon,
  type Room,
  type ThemeLayout,
} from "@/games/project-unscheduled/dungeon/generator";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import {
  fitTemplate,
  planCombatTemplates,
  ROOM_TEMPLATES,
  TEMPLATE_IDS,
  templateById,
  type RoomTemplateId,
  type TileMark,
} from "@/games/project-unscheduled/dungeon/templates";
import { THEMES, type TilesetData } from "@/games/project-unscheduled/themes";

const tileset = (name: "city" | "swamp" | "office"): TilesetData =>
  (JSON.parse(readFileSync(`public${THEMES[name].json}`, "utf8")) as { tileset: TilesetData })
    .tileset;
const layout = (name: "city" | "swamp" | "office") => themeLayout(THEMES[name], tileset(name));

const countMark = (grid: readonly (readonly TileMark[])[], mark: TileMark): number =>
  grid.reduce((n, row) => n + row.filter((cell) => cell === mark).length, 0);

const centerMark = (grid: readonly (readonly TileMark[])[]): TileMark =>
  grid[Math.floor(grid.length / 2)]?.[Math.floor((grid[0]?.length ?? 0) / 2)] ?? ".";

const centerRowCover = (grid: readonly (readonly TileMark[])[]): number =>
  grid[Math.floor(grid.length / 2)]?.filter((mark) => mark === "#").length ?? 0;

/** True when each quadrant of the room holds at least one cover cell. */
const allQuadrants = (grid: readonly (readonly TileMark[])[]): boolean => {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const mx = Math.floor(width / 2);
  const my = Math.floor(height / 2);
  const hit = [false, false, false, false];
  grid.forEach((row, y) =>
    row.forEach((mark, x) => {
      if (mark !== "#") return;
      const index = (y < my ? 0 : 2) + (x < mx ? 0 : 1);
      const flag = hit[index];
      if (flag !== undefined) hit[index] = true;
    }),
  );
  return hit.every(Boolean);
};

/** Upper cover sits to the left of lower cover, as the staggered ribs do. */
const staggeredRibs = (grid: readonly (readonly TileMark[])[]): boolean => {
  const my = Math.floor(grid.length / 2);
  const mean = (y0: number, y1: number): number | null => {
    let n = 0;
    let sum = 0;
    for (let y = y0; y < y1; y++) {
      const row = grid[y];
      if (!row) continue;
      row.forEach((mark, x) => {
        if (mark === "#") {
          n += 1;
          sum += x;
        }
      });
    }
    return n === 0 ? null : sum / n;
  };
  const upper = mean(0, my);
  const lower = mean(my, grid.length);
  return upper !== null && lower !== null && upper + 1 < lower;
};

const blockedProps = (d: Dungeon, defs: TilesetData["props"]): Set<string> => {
  const blocked = new Set<string>();
  for (const prop of d.props) {
    const def = defs[prop.name];
    if (!def || prop.layer !== "object" || !def.blocksMovement) continue;
    for (let dx = 0; dx < def.footprint[0]; dx++) blocked.add(`${prop.x + dx},${prop.y}`);
  }
  return blocked;
};

describe("combat room templates", () => {
  it("lists five distinct readable layouts", () => {
    expect(ROOM_TEMPLATES.map((template) => template.id)).toEqual([...TEMPLATE_IDS]);
    expect(ROOM_TEMPLATES.map((template) => template.name)).toEqual([
      "Center Island",
      "Split Cover Lines",
      "Open Kiting Arena",
      "Chokepoint Room",
      "Four-Pillar Courtyard",
    ]);
    for (const template of ROOM_TEMPLATES) {
      expect(template.rows.length).toBeGreaterThanOrEqual(ROOM_H[0]);
      const width = template.rows[0]?.length ?? 0;
      expect(width).toBeGreaterThanOrEqual(ROOM_W[0]);
      for (const row of template.rows) {
        expect(row.length).toBe(width);
        expect(row).toMatch(/^[.#~=]+$/);
      }
    }
  });

  it("keeps each archetype's shape from 15×15 through 21×19", () => {
    for (let w = ROOM_W[0]; w <= ROOM_W[1]; w++) {
      for (let h = ROOM_H[0]; h <= ROOM_H[1]; h++) {
        const grids = Object.fromEntries(
          ROOM_TEMPLATES.map((template) => [template.id, fitTemplate(template, w, h)]),
        ) as Record<RoomTemplateId, TileMark[][]>;
        expect(
          new Set(TEMPLATE_IDS.map((id) => grids[id].map((row) => row.join("")).join("\n"))).size,
        ).toBe(5);
        for (const id of TEMPLATE_IDS) {
          expect(grids[id]).toHaveLength(h);
          expect(grids[id][0]).toHaveLength(w);
          expect(countMark(grids[id], "~")).toBeGreaterThan(0);
          expect(countMark(grids[id], "=")).toBeGreaterThan(0);
        }

        const island = grids["center-island"];
        const split = grids["split-cover"];
        const arena = grids["kiting-arena"];
        const choke = grids["chokepoint"];
        const court = grids["four-pillar"];

        expect(centerMark(island), `${w}x${h} island`).toBe("#");
        expect(countMark(island, "#")).toBeGreaterThan(countMark(arena, "#"));

        expect(centerMark(split)).toBe(".");
        expect(centerRowCover(split)).toBe(0);
        expect(staggeredRibs(split), `${w}x${h} split`).toBe(true);

        expect(centerMark(arena)).toBe(".");
        expect(centerRowCover(arena)).toBe(0);
        expect(allQuadrants(arena), `${w}x${h} arena`).toBe(true);

        expect(centerMark(choke)).toBe(".");
        expect(centerRowCover(choke), `${w}x${h} choke`).toBeGreaterThan(0);
        expect(allQuadrants(choke)).toBe(true);
        expect(countMark(choke, "#")).toBeGreaterThan(countMark(court, "#"));

        expect(centerMark(court)).toBe(".");
        expect(centerRowCover(court)).toBe(0);
        expect(allQuadrants(court), `${w}x${h} courtyard`).toBe(true);
        expect(countMark(court, "#")).toBeGreaterThan(countMark(arena, "#") * 3);
      }
    }
  });

  it("shuffles the five templates without repeating one next to itself", () => {
    for (const seed of [1, 2, 7, 99]) {
      const plan = planCombatTemplates(makeRng(seed), 8);
      expect(plan).toHaveLength(8);
      expect(new Set(plan.slice(0, 5)).size).toBe(5);
      for (let i = 1; i < plan.length; i++) expect(plan[i]).not.toBe(plan[i - 1]);
      expect(planCombatTemplates(makeRng(seed), 8)).toEqual(plan);
    }
    const orders = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => planCombatTemplates(makeRng(seed), 5).join(",")),
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it("clears three tiles inside each gate, with a tile of side padding", () => {
    const room: Room = {
      id: 0,
      type: "combat",
      gx: 0,
      gy: 0,
      x: 10,
      y: 20,
      w: 15,
      h: 15,
      cx: 17,
      cy: 27,
      links: [],
    };
    const doors: DoorCell[] = [
      { roomId: 0, x: 9, y: 26, orient: "v" },
      { roomId: 0, x: 9, y: 27, orient: "v" },
      { roomId: 0, x: 25, y: 27, orient: "v" },
      { roomId: 0, x: 16, y: 19, orient: "h" },
      { roomId: 0, x: 17, y: 35, orient: "h" },
      { roomId: 1, x: 9, y: 27, orient: "v" },
    ];
    const lane = entryLaneCells(room, doors);
    expect(lane.has("10,27")).toBe(true);
    expect(lane.has("10,25")).toBe(true);
    expect(lane.has("12,28")).toBe(true);
    expect(lane.has("13,27")).toBe(false);
    expect(lane.has("10,29")).toBe(false);
    expect(lane.has("24,27")).toBe(true);
    expect(lane.has("22,27")).toBe(true);
    expect(lane.has("21,27")).toBe(false);
    expect(lane.has("17,20")).toBe(true);
    expect(lane.has("17,22")).toBe(true);
    expect(lane.has("17,23")).toBe(false);
    expect(lane.has("17,34")).toBe(true);
    expect(lane.has("16,32")).toBe(true);
    expect(lane.has("16,31")).toBe(false);
  });
});

describe("templated maps", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 11, 42, 99, 123456];
  const biomes = ["city", "swamp", "office"] as const;

  it("builds the same map from the same seed", () => {
    for (const name of biomes) {
      const a = generateDungeon(7, [8, 8], layout(name));
      const b = generateDungeon(7, [8, 8], layout(name));
      expect(a.cells).toEqual(b.cells);
      expect(a.props).toEqual(b.props);
      expect(a.doors).toEqual(b.doors);
      expect(a.patches).toEqual(b.patches);
      expect(a.planks).toEqual(b.planks);
      expect(a.rooms.map((r) => [r.id, r.type, r.templateId, r.x, r.y, r.w, r.h])).toEqual(
        b.rooms.map((r) => [r.id, r.type, r.templateId, r.x, r.y, r.w, r.h]),
      );
    }
  });

  it.each(biomes)("%s keeps lanes open, rooms connected and templates rotating", (name) => {
    const defs = tileset(name).props;
    const theme = layout(name);
    const solidNames = new Set(
      theme.scatter
        .filter((s) => s.solid !== false && s.w === 1 && s.h === 1 && s.weight > 0)
        .map((s) => s.name),
    );
    const orders = new Set<string>();
    let water = 0;
    let crops = 0;

    for (const seed of seeds) {
      const d = generateDungeon(seed, [8, 8], theme);
      water += d.cells.flat().filter((cell) => cell === Cell.Water).length;
      crops += d.cells.flat().filter((cell) => cell === Cell.Crop).length;
      expect(d.rooms.filter((r) => r.type === "start")).toHaveLength(1);
      expect(d.rooms.filter((r) => r.type === "chest")).toHaveLength(1);
      expect(d.rooms.filter((r) => r.type === "exit")).toHaveLength(1);

      const combat = d.rooms.filter((r) => r.type === "combat");
      const ids = combat.map((r) => r.templateId);
      expect(ids.every((id) => id !== undefined && TEMPLATE_IDS.includes(id))).toBe(true);
      expect(new Set(ids).size).toBe(Math.min(TEMPLATE_IDS.length, combat.length));
      for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
      orders.add(ids.join(","));

      const blocked = blockedProps(d, defs);
      for (const room of d.rooms) {
        expect(room.w).toBeGreaterThanOrEqual(ROOM_W[0]);
        expect(room.w).toBeLessThanOrEqual(ROOM_W[1]);
        expect(room.h).toBeGreaterThanOrEqual(ROOM_H[0]);
        expect(room.h).toBeLessThanOrEqual(ROOM_H[1]);
        expect(roomConnected(room, d.cells, blocked), `${name} seed ${seed} room ${room.id}`).toBe(
          true,
        );
        if (room.type !== "combat") {
          expect(room.templateId).toBeUndefined();
          for (let y = room.y; y < room.y + room.h; y++) {
            for (let x = room.x; x < room.x + room.w; x++)
              expect(d.cells[y]?.[x]).not.toBe(Cell.Water);
          }
        }
        for (const key of entryLaneCells(room, d.doors)) {
          const [xs, ys] = key.split(",");
          const x = Number(xs);
          const y = Number(ys);
          expect(d.cells[y]?.[x], `${name} lane ${key}`).toBe(Cell.Floor);
          expect(blocked.has(key), `${name} lane blocked ${key}`).toBe(false);
        }
      }
      for (const door of d.doors) {
        expect(d.cells[door.y]?.[door.x]).toBe(Cell.Floor);
        expect(blocked.has(`${door.x},${door.y}`)).toBe(false);
      }
      for (const room of combat) {
        if (!room.templateId) continue;
        const grid = fitTemplate(templateById(room.templateId), room.w, room.h);
        const onPattern = d.props.filter((prop) => {
          if (prop.roomId !== room.id || !solidNames.has(prop.name)) return false;
          return grid[prop.y - room.y]?.[prop.x - room.x] === "#";
        }).length;
        expect(onPattern, `${name} seed ${seed} ${room.templateId}`).toBeGreaterThan(0);
      }
    }

    expect(orders.size).toBeGreaterThan(1);
    if (theme.water) expect(water).toBeGreaterThan(0);
    else expect(water).toBe(0);
    // Crop floor is only laid when the atlas actually has crop tiles, so the accent stays renderable.
    if (theme.farmPlants.length > 0) expect(crops).toBeGreaterThan(0);
    else expect(crops).toBe(0);
  });

  it("lays pond and crop accents from the template when the theme has them", () => {
    const theme: ThemeLayout = {
      scatter: [{ name: "crate", w: 1, h: 1, weight: 1, solid: true }],
      wallDecor: ["sign"],
      water: true,
      waterDecor: ["lily"],
      farmPlants: ["plant"],
      groundDecor: ["puddle"],
      ceiling: [{ name: "fan", w: 3, h: 3 }],
    };
    const d = generateDungeon(4, [8, 8], theme);
    expect(d.cells.flat().filter((cell) => cell === Cell.Water).length).toBeGreaterThan(0);
    expect(d.cells.flat().filter((cell) => cell === Cell.Crop).length).toBeGreaterThan(0);
    const blocked = new Set(
      d.props
        .filter((prop) => prop.name === "crate" || prop.name === "plant")
        .map((prop) => `${prop.x},${prop.y}`),
    );
    for (const room of d.rooms) {
      expect(roomConnected(room, d.cells, blocked)).toBe(true);
      for (const key of entryLaneCells(room, d.doors)) {
        const [xs, ys] = key.split(",");
        expect(d.cells[Number(ys)]?.[Number(xs)]).toBe(Cell.Floor);
        expect(blocked.has(key)).toBe(false);
      }
    }
  });
});
