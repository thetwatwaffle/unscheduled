import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { KITCHEN_KIT, OFFICE_KIT, biomePropDef } from "@/games/project-unscheduled/biomeAtlas";
import { generateBossRoom } from "@/games/project-unscheduled/dungeon/bossRoom";
import { generateDungeon } from "@/games/project-unscheduled/dungeon/generator";
import { LAYOUT_ITEM_MAP, SAVED_LAYOUTS, layoutSpriteKnown, mapLayoutItem } from "@/games/project-unscheduled/dungeon/levelLayouts";
import { inspectRoom } from "@/games/project-unscheduled/dungeon/roomRules";
import { hostSurfaceFor } from "@/games/project-unscheduled/dungeon/tabletop";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import { THEMES, type TilesetData } from "@/games/project-unscheduled/themes";

const tileset = (name: "city" | "office"): TilesetData =>
  (JSON.parse(readFileSync(`src/test/fixtures${THEMES[name].json}`, "utf8")) as { tileset: TilesetData }).tileset;

describe("D2 saved layouts and procedural room rules", () => {
  it("maps every saved layout item onto a live sprite id", () => {
    expect(SAVED_LAYOUTS).toHaveLength(4);
    expect(LAYOUT_ITEM_MAP["k_barrel"]).toBe("syrup_barrel_regular");
    for (const layout of SAVED_LAYOUTS) {
      expect(layout.layout.length).toBeGreaterThan(0);
      for (const piece of layout.layout) {
        const mapped = mapLayoutItem(piece.item);
        expect(layoutSpriteKnown(mapped), `${layout.id} ${piece.item} → ${mapped}`).toBe(true);
        if (piece.role === "tabletop") {
          const host = layout.layout.find((other) => other.role === "unbreakable" && other.y === piece.y && piece.x >= other.x && piece.x < other.x + other.w);
          expect(host, `${layout.id} tabletop ${piece.item} @ ${piece.x},${piece.y}`).toBeDefined();
        }
        if (piece.role === "wallOnly") expect(piece.y).toBe(0);
      }
    }
    expect(biomePropDef("syrup_barrel_regular")?.destructible).toBe(true);
  });

  it("stamps the four saved layouts into playable rooms with hosted tabletop clutter", () => {
    const kitchen = themeLayout(THEMES.city, tileset("city"));
    const office = themeLayout(THEMES.office, tileset("office"));
    const kitchenRun = generateDungeon(21, [7, 8], kitchen);
    const hub = kitchenRun.rooms.find((room) => room.w === 14 && room.h === 12 && (room.type === "combat" || room.type === "start"));
    expect(hub).toBeDefined();
    const hubProps = kitchenRun.props.filter((p) => p.roomId === hub!.id);
    expect(hubProps.some((p) => p.name === "syrup_barrel_regular" || p.name === "syrup_barrel_explosive")).toBe(true);
    expect(hubProps.filter((p) => KITCHEN_KIT.surface.includes(p.name)).every((p) => hostSurfaceFor(kitchenRun.props, p))).toBe(true);

    const fight = generateDungeon(3, [7, 8], kitchen).rooms.find((room) => room.w === 10 && room.h === 8)
      ?? generateDungeon(5, [8, 8], kitchen).rooms.find((room) => room.w === 10 && room.h === 8)
      ?? generateDungeon(11, [8, 8], kitchen).rooms.find((room) => room.w === 10 && room.h === 8)
      ?? generateDungeon(42, [8, 8], kitchen).rooms.find((room) => room.w === 10 && room.h === 8)
      ?? generateDungeon(99, [8, 8], kitchen).rooms.find((room) => room.w === 10 && room.h === 8);
    expect(fight).toBeDefined();

    const officeRun = generateDungeon(11, [7, 8], office);
    const officeHub = officeRun.rooms.find((room) => room.w === 14 && room.h === 12);
    expect(officeHub).toBeDefined();
    expect(officeRun.props.some((p) => p.roomId === officeHub!.id && p.name === "printer")).toBe(true);

    const boss = generateBossRoom(kitchen);
    const arena = boss.props.filter((p) => p.roomId === boss.exit.id);
    expect(arena.some((p) => p.name === "stove" && p.y === boss.exit.y)).toBe(true);
    expect(arena.some((p) => p.name === "sconce" && p.y === boss.exit.y - 1)).toBe(true);
    expect(arena.filter((p) => KITCHEN_KIT.surface.includes(p.name)).every((p) => hostSurfaceFor(boss.props, p))).toBe(true);
  });

  it("keeps procedural and template rooms inside the semantic placement invariants", () => {
    for (const [theme, kit] of [[THEMES.city, KITCHEN_KIT], [THEMES.office, OFFICE_KIT]] as const) {
      const layout = themeLayout(theme, tileset(theme.id === "office" ? "office" : "city"));
      for (const seed of [3, 5, 11, 21, 42, 99]) {
        const dungeon = generateDungeon(seed, [7, 8], layout);
        for (const room of dungeon.rooms.filter((r) => r.type === "combat" || r.type === "start")) {
          const report = inspectRoom(dungeon, room, kit);
          expect(report.tabletopOnFloor, `${theme.id} seed ${seed} room ${room.id}`).toEqual([]);
          expect(report.wallOnlyOffNorth, `${theme.id} seed ${seed} room ${room.id}`).toEqual([]);
          expect(report.blockedDoorApron, `${theme.id} seed ${seed} room ${room.id} ${room.w}x${room.h}`).toEqual([]);
          expect(report.disconnected, `${theme.id} seed ${seed} room ${room.id}`).toBe(false);
          if (room.type === "combat") expect(report.breakableCount).toBeGreaterThanOrEqual(8);
        }
      }
    }
    const boss = generateBossRoom(themeLayout(THEMES.city, tileset("city")));
    const report = inspectRoom(boss, boss.exit, KITCHEN_KIT);
    expect(report.tabletopOnFloor).toEqual([]);
    expect(report.wallOnlyOffNorth).toEqual([]);
    expect(report.disconnected).toBe(false);
    expect(report.breakableCount).toBeGreaterThanOrEqual(8);
  });
});
