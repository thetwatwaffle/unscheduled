import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { KITCHEN_KIT, OFFICE_KIT } from "@/games/project-unscheduled/biomeAtlas";
import { generateDungeon } from "@/games/project-unscheduled/dungeon/generator";
import { hostSurfaceFor } from "@/games/project-unscheduled/dungeon/tabletop";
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

  it("kitchen combat rooms follow the authored 14x12 cook-line, wing walls and crate pillars", () => {
    const layout = themeLayout(THEMES.city, tileset("city"));
    expect(layout.kit).toEqual(KITCHEN_KIT);
    const d = generateDungeon(21, [7, 8], layout);
    for (const room of d.rooms.filter((r) => r.type === "combat")) {
      expect(room.w).toBe(14);
      expect(room.h).toBe(12);
      const props = d.props.filter((p) => p.roomId === room.id);
      const at = (name: string, lx: number, ly: number) => props.some((p) => p.name === name && p.x === room.x + lx && p.y === room.y + ly);
      expect(at("island_block", 0, 0) && at("stove", 2, 0) && at("island_block", 4, 0)).toBe(true);
      expect(at("island_block", 8, 0) && at("stove", 10, 0) && at("island_block", 12, 0)).toBe(true);
      expect(props.some((p) => p.y === room.y && p.x >= room.x + 6 && p.x <= room.x + 7)).toBe(false);
      expect(at("cereal_boxes", 1, 1) && at("cereal_boxes", 12, 1) && at("cereal_boxes", 1, 10) && at("cereal_boxes", 12, 10)).toBe(true);
      expect(at("crate", 0, 3) && at("crate", 2, 3) && at("counter_block", 4, 2) && at("counter_block", 3, 3) && at("counter_block", 4, 3)).toBe(true);
      expect(at("counter_block", 9, 2) && at("counter_block", 9, 3) && at("counter_block", 10, 3) && at("crate", 13, 3)).toBe(true);
      expect(at("crate", 0, 8) && at("counter_block", 3, 8) && at("counter_block", 4, 8) && at("counter_block", 4, 9)).toBe(true);
      expect(at("counter_block", 10, 8) && at("counter_block", 9, 9) && at("counter_block", 10, 9) && at("crate", 13, 8)).toBe(true);
      expect(props.some((p) => p.name === "counter_block" && p.x === room.x + 9 && p.y === room.y + 8)).toBe(false);
      expect(at("syrup_barrel", 6, 5) && at("syrup_barrel", 7, 6) && at("syrup_barrel", 5, 4) && at("syrup_barrel", 8, 7)).toBe(true);
      expect(at("cereal_boxes", 3, 5) && at("cereal_boxes", 3, 6) && at("cereal_boxes", 10, 5) && at("cereal_boxes", 10, 6)).toBe(true);
      expect(at("espresso", 5, 11) && at("espresso", 8, 11)).toBe(true);
      expect(at("utensils", 1, 0) && at("eggs_bacon", 4, 0) && at("mug_blue", 5, 0) && at("syrup_jug", 9, 3) && at("pancakes", 10, 3)).toBe(true);
      for (const food of props.filter((p) => KITCHEN_KIT.surface.includes(p.name))) {
        const host = hostSurfaceFor(props, food);
        expect(host, `${food.name} @ ${food.x},${food.y}`).toBeDefined();
        expect(host?.name === "island_block" || host?.name === "counter_block").toBe(true);
      }
    }
  });

  it("office combat rooms mirror the authored wing walls, centre pillars and desk tops", () => {
    const layout = themeLayout(THEMES.office, tileset("office"));
    expect(layout.kit).toEqual(OFFICE_KIT);
    const d = generateDungeon(11, [7, 8], layout);
    const rooms = d.rooms.filter((r) => r.type === "combat");
    expect(rooms.length).toBeGreaterThan(0);
    for (const room of rooms) {
      expect(room.w).toBe(14);
      expect(room.h).toBe(12);
      const props = d.props.filter((p) => p.roomId === room.id);
      const at = (name: string, lx: number, ly: number) => props.some((p) => p.name === name && p.x === room.x + lx && p.y === room.y + ly);
      expect(at("filing_cabinet", 0, 0) && at("printer", 1, 0) && at("water_cooler", 5, 0)).toBe(true);
      expect(at("filing_cabinet", 8, 0) && at("printer", 9, 0) && at("water_cooler", 13, 0)).toBe(true);
      expect(at("potted_plant", 1, 1) && at("potted_plant", 12, 1) && at("potted_plant", 1, 10) && at("potted_plant", 12, 10)).toBe(true);
      expect(at("banker_boxes", 0, 3) && at("cubicle_block", 4, 2) && at("cubicle_block", 3, 3) && at("cubicle_block", 10, 3) && at("banker_boxes", 13, 3)).toBe(true);
      expect(at("banker_boxes", 0, 8) && at("cubicle_block", 3, 8) && at("cubicle_block", 4, 9) && at("cubicle_block", 10, 8) && at("banker_boxes", 13, 8)).toBe(true);
      expect(at("banker_boxes", 6, 5) && at("banker_boxes", 7, 6) && at("banker_boxes", 5, 4) && at("banker_boxes", 8, 7)).toBe(true);
      expect(at("banker_boxes", 3, 5) && at("banker_boxes", 10, 6)).toBe(true);
      expect(at("water_cooler", 5, 11) && at("filing_cabinet", 8, 11)).toBe(true);
      expect(at("laptop_1", 9, 3) && at("stapler_2", 10, 3) && at("mug_white", 3, 8) && at("sticky_notes", 4, 8)).toBe(true);
      for (const item of props.filter((p) => OFFICE_KIT.surface.includes(p.name))) {
        const host = hostSurfaceFor(props, item);
        expect(host).toBeDefined();
        expect(host?.name === "cubicle_desk" || host?.name === "cubicle_block").toBe(true);
      }
    }
  });
});
