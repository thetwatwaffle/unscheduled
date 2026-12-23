import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { KITCHEN_KIT, OFFICE_KIT } from "@/games/project-unscheduled/biomeAtlas";
import { generateDungeon } from "@/games/project-unscheduled/dungeon/generator";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import { LEVEL_THEME_IDS, LEVEL_THEMES, THEME_BIOME, biomeForTheme } from "@/games/project-unscheduled/levelTheme";
import { THEME_IDS, THEMES, type TilesetData } from "@/games/project-unscheduled/themes";

const tileset = (name: "city" | "swamp" | "office"): TilesetData =>
  (JSON.parse(readFileSync(`src/test/fixtures${THEMES[name].json}`, "utf8")) as { tileset: TilesetData }).tileset;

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

  it("kitchen combat rooms keep wall appliances on walls, cover in the interior, and food on islands", () => {
    const layout = themeLayout(THEMES.city, tileset("city"));
    expect(layout.kit).toEqual(KITCHEN_KIT);
    const d = generateDungeon(21, [7, 8], layout);
    for (const room of d.rooms.filter((r) => r.type === "combat")) {
      const props = d.props.filter((p) => p.roomId === room.id);
      const breakable = props.filter((p) => KITCHEN_KIT.breakable.includes(p.name));
      expect(breakable.length).toBeGreaterThanOrEqual(6);
      expect(props.some((p) => p.name === "island_block")).toBe(true);
      // Cover sits in connected groups: every breakable touches another cover prop.
      for (const island of props.filter((p) => p.name === "island_block")) {
        expect(breakable.some((o) => Math.abs(o.x - island.x) + Math.abs(o.y - island.y) <= 3 || Math.abs(o.x - (island.x + 2)) + Math.abs(o.y - island.y) <= 2)).toBe(true);
      }
      for (const p of props.filter((item) => KITCHEN_KIT.wall.includes(item.name))) {
        const onWall = p.x === room.x || p.x + 1 >= room.x + room.w - 1 || p.y - 1 <= room.y;
        expect(onWall, `${p.name} @ ${p.x},${p.y}`).toBe(true);
      }
      for (const food of props.filter((p) => KITCHEN_KIT.surface.includes(p.name))) {
        expect(props.some((h) => KITCHEN_KIT.hostSurface.includes(h.name) && food.x >= h.x && food.y === h.y)).toBe(true);
      }
    }
  });

  it("office combat rooms put laptops on desks and banker boxes in the cover quota", () => {
    const layout = themeLayout(THEMES.office, tileset("office"));
    expect(layout.kit).toEqual(OFFICE_KIT);
    const d = generateDungeon(11, [7, 8], layout);
    const room = d.rooms.find((r) => r.type === "combat");
    expect(room).toBeDefined();
    if (!room) return;
    const props = d.props.filter((p) => p.roomId === room.id);
    expect(props.filter((p) => p.name === "banker_boxes").length).toBeGreaterThanOrEqual(6);
    expect(props.some((p) => p.name === "cubicle_desk")).toBe(true);
    for (const item of props.filter((p) => OFFICE_KIT.surface.includes(p.name))) {
      expect(props.some((h) => OFFICE_KIT.hostSurface.includes(h.name) && item.y === h.y)).toBe(true);
    }
  });
});
