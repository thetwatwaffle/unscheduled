import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { KITCHEN_KIT, OFFICE_KIT } from "@/games/project-unscheduled/biomeAtlas";
import { generateBossRoom } from "@/games/project-unscheduled/dungeon/bossRoom";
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
      for (const group of [theme.floor, theme.wall, theme.light, theme.gate, theme.cover, theme.shop, theme.fx, theme.water, theme.palette]) {
        for (const color of Object.values(group)) expect(color).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("kitchen combat rooms follow the authored 14x12 door flanks, corner squares and barrel cluster", () => {
    const layout = themeLayout(THEMES.city, tileset("city"));
    expect(layout.kit).toEqual(KITCHEN_KIT);
    const d = generateDungeon(21, [7, 8], layout);
    for (const room of d.rooms.filter((r) => r.type === "combat" && r.w === 14 && r.h === 12)) {
      const props = d.props.filter((p) => p.roomId === room.id);
      const at = (name: string, lx: number, ly: number) => props.some((p) => p.name === name && p.x === room.x + lx && p.y === room.y + ly);
      expect(at("counter_block", 5, 0) && at("counter_block", 8, 1) && at("counter_block", 5, 11) && at("counter_block", 8, 10)).toBe(true);
      expect(at("counter_block", 5, 5) && at("counter_block", 8, 5)).toBe(true);
      expect(at("island_block", 0, 4) && at("island_block", 0, 7) && at("island_block", 12, 4) && at("island_block", 12, 7)).toBe(true);
      expect(props.some((p) => p.name === "stove" || p.name === "espresso")).toBe(false);
      expect(at("crate", 1, 1) && at("crate", 2, 2) && at("cereal_boxes", 11, 1) && at("cereal_boxes", 12, 2)).toBe(true);
      expect(at("cereal_boxes", 1, 9) && at("cereal_boxes", 2, 10) && at("crate", 11, 9) && at("crate", 12, 10)).toBe(true);
      expect(props.filter((p) => p.name === "syrup_barrel_regular" || p.name === "syrup_barrel_explosive").length).toBe(28);
      expect((at("syrup_barrel_regular", 4, 3) || at("syrup_barrel_explosive", 4, 3)) && at("syrup_barrel_regular", 9, 4) && at("syrup_barrel_regular", 6, 5) && at("syrup_barrel_regular", 5, 8) && at("syrup_barrel_regular", 8, 8)).toBe(true);
      expect(props.filter((p) => KITCHEN_KIT.breakable.includes(p.name)).length).toBeGreaterThanOrEqual(42);
      expect(at("pancakes", 5, 0) && at("eggs_bacon", 8, 0) && at("mug_blue", 0, 4) && at("toaster", 5, 11) && at("utensils", 12, 7)).toBe(true);
      const food = props.filter((p) => KITCHEN_KIT.surface.includes(p.name));
      expect(food.length).toBe(18);
      for (const item of food) {
        const host = hostSurfaceFor(props, item);
        expect(host, `${item.name} @ ${item.x},${item.y}`).toBeDefined();
        expect(host?.name === "island_block" || host?.name === "counter_block").toBe(true);
      }
    }
  });

  it("office combat rooms follow D2's saved 14x12 cubicle layout", () => {
    const layout = themeLayout(THEMES.office, tileset("office"));
    expect(layout.kit).toEqual(OFFICE_KIT);
    const d = generateDungeon(11, [7, 8], layout);
    const rooms = d.rooms.filter((r) => r.type === "combat");
    expect(rooms.length).toBeGreaterThan(0);
    for (const room of rooms.filter((r) => r.w === 14 && r.h === 12)) {
      const props = d.props.filter((p) => p.roomId === room.id);
      const at = (name: string, lx: number, ly: number) => props.some((p) => p.name === name && p.x === room.x + lx && p.y === room.y + ly);
      expect(at("printer", 1, 0) && at("water_cooler", 12, 0)).toBe(true);
      expect(at("cubicle_desk", 4, 2) && at("cubicle_desk", 6, 2) && at("cubicle_desk", 8, 2)).toBe(true);
      expect(at("cubicle_desk", 0, 4) && at("cubicle_desk", 12, 4) && at("cubicle_desk", 0, 7) && at("cubicle_desk", 12, 7)).toBe(true);
      expect(at("cubicle_block", 2, 3) && at("cubicle_block", 11, 3) && at("cubicle_block", 2, 8) && at("cubicle_block", 11, 8)).toBe(true);
      expect(at("filing_cabinet", 1, 1) && at("filing_cabinet", 12, 10) && at("banker_boxes", 5, 5) && at("office_chair", 6, 6)).toBe(true);
      expect(at("stapler_2", 4, 2) && at("sticky_notes", 9, 2) && at("laptop_1", 12, 4) && at("mug_white", 1, 4)).toBe(true);
      const tops = props.filter((p) => OFFICE_KIT.surface.includes(p.name));
      expect(tops.length).toBe(12);
      for (const item of tops) {
        const host = hostSurfaceFor(props, item);
        expect(host).toBeDefined();
        expect(host?.name === "cubicle_desk" || host?.name === "cubicle_block").toBe(true);
      }
    }
  });

  it("biome floors mix pocket, hallway and hub rooms, and the boss arena is a 14x16 one-door room", () => {
    const layout = themeLayout(THEMES.city, tileset("city"));
    const sizes = new Set<string>();
    let eastPocket = false;
    let hallway = false;
    for (const seed of [3, 5, 11, 21, 42, 99]) {
      const d = generateDungeon(seed, [7, 8], layout);
      for (const room of d.rooms) {
        sizes.add(`${room.w}x${room.h}`);
        const doors = d.doors.filter((door) => door.roomId === room.id);
        const sides = new Set(doors.map((door) => door.x === room.x + room.w ? "e" : door.x === room.x - 1 ? "w" : door.y === room.y - 1 ? "n" : "s"));
        if ((room.w === 10 && room.h === 10) || (room.w === 10 && room.h === 8)) {
          expect(sides.size).toBe(1);
          if (room.type === "combat" || room.type === "start") {
            expect(d.props.some((p) => p.roomId === room.id && (p.name === "counter_block" || p.name === "island_block" || p.name === "crate" || p.name === "cereal_boxes" || p.name === "syrup_barrel_regular"))).toBe(true);
          }
          if (sides.has("e") && sides.size === 1) eastPocket = true;
        }
        if (room.w === 12 && room.h === 10) {
          expect(sides.has("e") && sides.has("w")).toBe(true);
          hallway = true;
        }
        for (const door of doors) expect(d.cells[door.y]?.[door.x]).toBeDefined();
      }
    }
    expect(sizes.has("14x12")).toBe(true);
    expect(sizes.has("10x10") || sizes.has("10x8")).toBe(true);
    expect(eastPocket || hallway).toBe(true);
    const boss = generateBossRoom(layout);
    expect(boss.exit).toMatchObject({ type: "boss", w: 14, h: 16 });
    expect(new Set(boss.doors.filter((door) => door.roomId === boss.exit.id).map((door) => door.y)).size).toBe(1);
    const arena = boss.exit;
    const props = boss.props.filter((p) => p.roomId === arena.id);
    const at = (name: string, lx: number, ly: number) => props.some((p) => p.name === name && p.x === arena.x + lx && p.y === arena.y + ly);
    expect(at("island_block", 0, 0) && at("stove", 2, 0) && at("counter_block", 4, 0) && at("counter_block", 9, 0) && at("stove", 10, 0) && at("island_block", 12, 0)).toBe(true);
    expect(props.some((p) => p.name === "sconce" && p.x === arena.x + 5 && p.y === arena.y - 1)).toBe(true);
    expect(props.some((p) => p.name === "sconce" && p.x === arena.x + 8 && p.y === arena.y - 1)).toBe(true);
    expect(at("waffle_iron", 0, 0) && at("syrup_jug", 1, 0) && at("milk_carton", 4, 0) && at("butter", 9, 0) && at("mug_blue", 12, 0) && at("toaster", 13, 0)).toBe(true);
    expect(props.filter((p) => p.name === "cereal_boxes").length).toBe(14);
    expect(props.filter((p) => p.name === "crate").length).toBe(14);
    expect(props.filter((p) => p.name === "syrup_barrel_regular").length).toBe(14);
    expect(at("cereal_boxes", 0, 2) && at("cereal_boxes", 3, 5) && at("crate", 4, 7) && at("crate", 9, 7) && at("syrup_barrel_regular", 4, 12) && at("syrup_barrel_regular", 12, 14)).toBe(true);
    const blocked = props.filter((p) => p.layer === "object");
    for (const p of blocked) {
      const lx = p.x - arena.x;
      expect(lx === 5 || lx === 6 || lx === 7 || lx === 8).toBe(false);
    }
    const office = generateBossRoom(themeLayout(THEMES.office, tileset("office")));
    const officeProps = office.props.filter((p) => p.roomId === office.exit.id);
    expect(officeProps.some((p) => p.name === "cubicle_desk" && p.x === office.exit.x && p.y === office.exit.y)).toBe(true);
    expect(officeProps.some((p) => p.name === "printer" && p.x === office.exit.x + 2 && p.y === office.exit.y)).toBe(true);
    expect(officeProps.filter((p) => p.name === "banker_boxes").length).toBe(42);
    expect(officeProps.some((p) => p.name === "laptop_1" && p.x === office.exit.x && p.y === office.exit.y)).toBe(true);
  });
});
