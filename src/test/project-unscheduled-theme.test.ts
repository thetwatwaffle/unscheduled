import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { KITCHEN_KIT, OFFICE_KIT, biomePropDef } from "@/games/project-unscheduled/biomeAtlas";
import { generateDungeon, type PropSpawn, type Room } from "@/games/project-unscheduled/dungeon/generator";
import { hostSurfaceFor } from "@/games/project-unscheduled/dungeon/tabletop";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import { LEVEL_THEME_IDS, LEVEL_THEMES, THEME_BIOME, biomeForTheme } from "@/games/project-unscheduled/levelTheme";
import { THEME_IDS, THEMES, type TilesetData } from "@/games/project-unscheduled/themes";

const tileset = (name: "city" | "swamp" | "office"): TilesetData =>
  (JSON.parse(readFileSync(`src/test/fixtures${THEMES[name].json}`, "utf8")) as { tileset: TilesetData }).tileset;

const footprintCells = (p: PropSpawn): [number, number][] => {
  const def = biomePropDef(p.name);
  const w = def?.footprint[0] ?? 1, h = def?.footprint[1] ?? 1;
  const cells: [number, number][] = [];
  for (let y = p.y - h + 1; y <= p.y; y++) for (let x = p.x; x < p.x + w; x++) cells.push([x, y]);
  return cells;
};

const touches = (a: PropSpawn, b: PropSpawn): boolean => {
  const ac = footprintCells(a), bc = new Set(footprintCells(b).map(([x, y]) => `${x},${y}`));
  return ac.some(([x, y]) => bc.has(`${x + 1},${y}`) || bc.has(`${x - 1},${y}`) || bc.has(`${x},${y + 1}`) || bc.has(`${x},${y - 1}`));
};

const quadrant = (room: Room, x: number, y: number): number => (x < room.cx ? 0 : 1) + (y < room.cy ? 0 : 2);

describe("level themes", () => {
  it("maps city and office onto the pixel-art kitchen and office atlases", () => {
    expect(LEVEL_THEME_IDS).toEqual(expect.arrayContaining(["breakfastKitchen", "modernOffice", "mossLab"]));
    expect(THEME_BIOME.city).toBe("breakfastKitchen");
    expect(THEME_BIOME.office).toBe("modernOffice");
    expect(biomeForTheme("city").atlas).toBe("kitchen");
    expect(biomeForTheme("office").atlas).toBe("office");
    for (const id of THEME_IDS) expect(biomeForTheme(id).fx.core).toBe(0xffffff);
  });

  it("a new custom theme is one LEVEL_THEMES entry with every visual slot filled", () => {
    for (const theme of Object.values(LEVEL_THEMES)) {
      for (const group of [theme.floor, theme.wall, theme.light, theme.gate, theme.cover, theme.shop, theme.fx, theme.water]) {
        for (const color of Object.values(group)) expect(color).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("kitchen combat rooms keep wall appliances on walls, cover in all four quadrants, and food on islands", () => {
    const layout = themeLayout(THEMES.city, tileset("city"));
    expect(layout.kit).toEqual(KITCHEN_KIT);
    const d = generateDungeon(21, [7, 8], layout);
    for (const room of d.rooms.filter((r) => r.type === "combat")) {
      const props = d.props.filter((p) => p.roomId === room.id);
      const breakable = props.filter((p) => KITCHEN_KIT.breakable.includes(p.name));
      const cover = props.filter((p) => p.name === "island_block" || KITCHEN_KIT.breakable.includes(p.name));
      expect(breakable.length).toBeGreaterThanOrEqual(6);
      expect(props.some((p) => p.name === "island_block")).toBe(true);
      expect(new Set(cover.map((p) => quadrant(room, p.x, p.y))).size).toBe(4);
      const touchesNorthOrSouth = cover.some((p) => p.y - (biomePropDef(p.name)?.footprint[1] ?? 1) + 1 <= room.y || p.y >= room.y + room.h - 1);
      const touchesWestOrEast = cover.some((p) => p.x <= room.x || p.x + (biomePropDef(p.name)?.footprint[0] ?? 1) - 1 >= room.x + room.w - 1);
      expect(room.id % 2 === 0 ? touchesWestOrEast : touchesNorthOrSouth).toBe(true);
      for (const piece of breakable) {
        const cornerAccent = piece.x <= room.x + 1 || piece.x >= room.x + room.w - 2 || piece.y >= room.y + room.h - 1;
        if (cornerAccent) continue;
        expect(cover.some((o) => o !== piece && touches(piece, o)), `${piece.name} @ ${piece.x},${piece.y}`).toBe(true);
      }
      for (const p of props.filter((item) => KITCHEN_KIT.wall.includes(item.name))) {
        const onWall = p.x === room.x || p.x + (biomePropDef(p.name)?.footprint[0] ?? 1) >= room.x + room.w || p.y - (biomePropDef(p.name)?.footprint[1] ?? 1) + 1 <= room.y || p.y === room.y + room.h - 1;
        expect(onWall, `${p.name} @ ${p.x},${p.y}`).toBe(true);
      }
      for (const food of props.filter((p) => KITCHEN_KIT.surface.includes(p.name))) {
        const host = hostSurfaceFor(props, food);
        expect(host, `${food.name} @ ${food.x},${food.y}`).toBeDefined();
        expect(KITCHEN_KIT.hostSurface.includes(host?.name ?? "")).toBe(true);
        expect(KITCHEN_KIT.breakable.includes(host?.name ?? "")).toBe(false);
      }
    }
  });

  it("office combat rooms put laptops on desks, fill every quadrant, and keep banker boxes connected", () => {
    const layout = themeLayout(THEMES.office, tileset("office"));
    expect(layout.kit).toEqual(OFFICE_KIT);
    const d = generateDungeon(11, [7, 8], layout);
    const rooms = d.rooms.filter((r) => r.type === "combat");
    expect(rooms.length).toBeGreaterThan(0);
    for (const room of rooms) {
      const props = d.props.filter((p) => p.roomId === room.id);
      const boxes = props.filter((p) => p.name === "banker_boxes");
      const cover = props.filter((p) => p.name === "cubicle_desk" || p.name === "banker_boxes");
      expect(boxes.length).toBeGreaterThanOrEqual(6);
      expect(props.some((p) => p.name === "cubicle_desk")).toBe(true);
      expect(new Set(cover.map((p) => quadrant(room, p.x, p.y))).size).toBe(4);
      const touchesNorthOrSouth = cover.some((p) => p.y - (biomePropDef(p.name)?.footprint[1] ?? 1) + 1 <= room.y || p.y >= room.y + room.h - 1);
      const touchesWestOrEast = cover.some((p) => p.x <= room.x || p.x + (biomePropDef(p.name)?.footprint[0] ?? 1) - 1 >= room.x + room.w - 1);
      expect(room.id % 2 === 0 ? touchesWestOrEast : touchesNorthOrSouth).toBe(true);
      for (const box of boxes) {
        expect(cover.some((o) => o !== box && touches(box, o)), `banker_boxes @ ${box.x},${box.y}`).toBe(true);
      }
      for (const item of props.filter((p) => OFFICE_KIT.surface.includes(p.name))) {
        const host = hostSurfaceFor(props, item);
        expect(host).toBeDefined();
        expect(host?.name === "cubicle_desk" || host?.name === "shop_counter").toBe(true);
      }
    }
  });
});
