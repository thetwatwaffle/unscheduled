import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { generateDungeon } from "@/games/project-unscheduled/dungeon/generator";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import { COVER_PILLAR, LEVEL_THEME_IDS, LEVEL_THEMES, THEME_BIOME, biomeForTheme, getLevelTheme } from "@/games/project-unscheduled/levelTheme";
import { THEME_IDS, THEMES, type TilesetData } from "@/games/project-unscheduled/themes";

const tileset = (name: "city" | "swamp" | "office"): TilesetData =>
  (JSON.parse(readFileSync(`src/test/fixtures${THEMES[name].json}`, "utf8")) as { tileset: TilesetData }).tileset;

describe("level themes", () => {
  it("ships three original biomes and maps every map theme onto one of them", () => {
    expect(LEVEL_THEME_IDS).toEqual(["slateVault", "mossLab", "steelCorridor"]);
    for (const id of THEME_IDS) {
      const biome = biomeForTheme(id);
      expect(biome.id).toBe(THEME_BIOME[id]);
      expect(biome.floor.base).not.toBe(biome.wall.top);
      expect(biome.fx.core).toBe(0xffffff);
      expect(getLevelTheme(biome.id as keyof typeof LEVEL_THEMES).name.length).toBeGreaterThan(0);
    }
    expect(new Set(THEME_IDS.map((id) => THEME_BIOME[id])).size).toBe(3);
  });

  it("a new custom theme is one LEVEL_THEMES entry with every visual slot filled", () => {
    for (const theme of Object.values(LEVEL_THEMES)) {
      for (const group of [theme.floor, theme.wall, theme.light, theme.gate, theme.cover, theme.shop, theme.fx, theme.water]) {
        for (const color of Object.values(group)) expect(color).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("combat rooms get crate, barrel and pillar cover without cutting the centre lanes", () => {
    const layout = themeLayout(THEMES.city, tileset("city"));
    expect(layout.cover?.some((c) => c.name === COVER_PILLAR)).toBe(true);
    const d = generateDungeon(21, [7, 8], layout);
    for (const room of d.rooms.filter((r) => r.type === "combat")) {
      const cover = d.props.filter((p) => p.roomId === room.id && (p.name === "crate" || p.name === "barrel" || p.name === COVER_PILLAR));
      expect(cover.length).toBeGreaterThanOrEqual(3);
      expect(d.props.some((p) => p.roomId === room.id && p.x === room.cx && p.y === room.cy)).toBe(false);
    }
  });
});
