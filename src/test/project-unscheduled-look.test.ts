import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { breakFrame, DEBRIS_BITS, withAnimatedProps, type AnimatedInfo } from "@/games/project-unscheduled/dungeon/animatedProps";
import { buildTileLayers } from "@/games/project-unscheduled/dungeon/autotile";
import { Cell, generateDungeon, type Dungeon } from "@/games/project-unscheduled/dungeon/generator";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import { tileIds } from "@/games/project-unscheduled/dungeon/tilemap";
import { ASSET_MANIFEST } from "@/games/project-unscheduled/assetManifest";
import { THEME_IDS, THEMES, type ThemeId, type TilesetData } from "@/games/project-unscheduled/themes";

const read = <T,>(path: string): T => JSON.parse(readFileSync(`src/test/fixtures${path}`, "utf8")) as T;
const raw = (id: ThemeId) => read<{ tileset: TilesetData }>(THEMES[id].json).tileset;
const animated = read<{ animationInfo: Record<string, AnimatedInfo>; frames: Record<string, unknown> }>("/game/project-unscheduled/tiles_v2_animated/tiles_v2_animated_atlas.json");
const tileset = (id: ThemeId) => withAnimatedProps(id, raw(id), animated.animationInfo);

describe("cartoon tiles (tiles_v2)", () => {
  it("every theme loads the smooth v2 atlas, and no map art asks for pixel filtering", () => {
    for (const id of THEME_IDS) expect(THEMES[id].image).toBe(`/game/project-unscheduled/tiles_v2/${id}/tiles_v2_${id}_atlas.png`);
    for (const entry of Object.values(ASSET_MANIFEST.tiles)) expect(entry.filter).toBe("linear");
    for (const entry of Object.values(ASSET_MANIFEST.tilesExtra)) expect(entry.filter).toBe("linear");
  });

  it("every atlas has the tiles the map builder needs", () => {
    for (const id of THEME_IDS) {
      const ids = tileIds(raw(id));
      for (let m = 0; m < 16; m++) expect(ids[`wall_top_${String(m).padStart(2, "0")}`], `${id} wall_top_${m}`).toBeDefined();
      for (const n of ["floor_0", "wall_face_0", "wall_face_edge_W", "wall_face_edge_E", "floor_shadow_N", "floor_shadow_W", "door_h_open", "door_h_closed", "door_v_open", "door_v_closed"]) {
        expect(ids[n], `${id} ${n}`).toBeDefined();
      }
    }
  });

  it("lays region floors only as patches and keeps marked floors rare", () => {
    const data = raw("office");
    const ids = tileIds(data);
    const name = (id: number | undefined) => Object.keys(ids).find((k) => ids[k] === id);
    const size = 24;
    const cells = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => (x > 0 && y > 1 && x < size - 1 && y < size - 1 ? Cell.Floor : Cell.Wall)));
    const room = { id: 0, type: "start" as const, gx: 0, gy: 0, x: 1, y: 2, w: size - 2, h: size - 3, cx: 12, cy: 12, links: [] };
    const base = { width: size, height: size, cells, rooms: [room], doors: [], props: [], start: room, exit: room } as Dungeon;
    const options = { mixable: data.mixableFloors ?? [], rareFloorRate: THEMES.office.rareFloorRate };

    const plain = buildTileLayers(base, ids, data.floorVariants, 3, options).base.flat().map(name).filter((n) => n?.startsWith("floor_"));
    expect(plain).not.toContain("floor_3_tile");
    const marked = plain.filter((n) => n !== "floor_0").length / plain.length;
    expect(marked).toBeGreaterThan(0);
    expect(marked).toBeLessThan(0.16);

    const patched = buildTileLayers({ ...base, patches: [{ x: 5, y: 5, w: 3, h: 3, style: 0 }] }, ids, data.floorVariants, 3, options);
    for (let y = 5; y < 8; y++) for (let x = 5; x < 8; x++) expect(name(patched.base[y]?.[x])).toBe("floor_3_tile");
    expect(name(patched.base[10]?.[10])).not.toBe("floor_3_tile");
  });

  it("uses plain wall faces as the base and named ones as decoration", () => {
    const data = raw("swamp");
    const ids = tileIds(data);
    const name = (id: number | undefined) => Object.keys(ids).find((k) => ids[k] === id);
    const cells = Array.from({ length: 4 }, (_, y) => Array.from({ length: 60 }, () => (y >= 2 ? Cell.Floor : Cell.Wall)));
    const room = { id: 0, type: "start" as const, gx: 0, gy: 0, x: 0, y: 2, w: 60, h: 2, cx: 30, cy: 2, links: [] };
    const d = { width: 60, height: 4, cells, rooms: [room], doors: [], props: [], start: room, exit: room } as Dungeon;
    const faces = (buildTileLayers(d, ids, data.floorVariants, 9).base[1] ?? []).map(name);
    expect(faces.filter((n) => n === "wall_face_0").length).toBeGreaterThan(30);
    expect(new Set(faces).size).toBeGreaterThan(2);
  });

  it("lays plank walkways with the v2 boardwalk tiles", () => {
    expect(themeLayout(THEMES.swamp, tileset("swamp")).boardwalk).toBe(true);
    expect(themeLayout(THEMES.city, tileset("city")).boardwalk).toBe(false);
  });
});

describe("animated and breakable props", () => {
  it("swaps in the blinking versions and adds the props only the animated atlas has", () => {
    expect(tileset("city").props["neon_sign"]?.anim).toBe("neon_sign_flicker");
    expect(tileset("swamp").props["glow_mushrooms"]?.anim).toBe("glow_mushrooms_pulse");
    expect(tileset("office").props["copier"]?.anim).toBe("copier_blink");
    expect(tileset("city").props["manhole_steam"]).toMatchObject({ layer: "ground_decor", size: [64, 112], blocksMovement: false });
    expect(tileset("swamp").props["swamp_puddle_bubble"]?.anim).toBe("swamp_puddle_bubble");
    expect(tileset("office").props["server_rack_blink"]).toMatchObject({ layer: "object", blocksMovement: true });
    expect(tileset("office").props["ceiling_fan_shadow"]).toMatchObject({ layer: "floor_overlay", footprint: [3, 3] });
    // Nothing leaks into another theme.
    expect(tileset("city").props["ceiling_fan_shadow"]).toBeUndefined();
    expect(tileset("office").props["manhole_steam"]).toBeUndefined();
  });

  it("gives breakables their break frames; a broken desk still blocks the way but not bullets", () => {
    expect(tileset("city").props["crate"]?.breakAnim).toBe("crate_break");
    expect(tileset("city").props["barrel"]?.breakAnim).toBe("barrel_break");
    // The swamp's wooden barrel is not the city's blue drum.
    expect(tileset("swamp").props["barrel"]?.breakAnim).toBeUndefined();
    expect(tileset("swamp").props["powder_sacks"]?.breakAnim).toBe("powder_sacks_break");
    expect(tileset("office").props["evidence_boxes"]?.breakAnim).toBe("evidence_boxes_break");
    const desk = tileset("office").props["desk"];
    expect(desk).toMatchObject({ destructible: true, breakAnim: "desk_break", destroyed: { blocksMovement: true, blocksBullets: false, collider: [6, 58, 116, 30] } });
    expect(tileset("city").props["crate"]?.destroyed).toMatchObject({ blocksMovement: false, blocksBullets: false });
  });

  it("shows _00 above half health, _01 at half or less, _02 once broken", () => {
    expect(breakFrame("crate_break", 3, 3)).toBe("crate_break_00");
    expect(breakFrame("crate_break", 2, 3)).toBe("crate_break_00");
    expect(breakFrame("crate_break", 1.5, 3)).toBe("crate_break_01");
    expect(breakFrame("crate_break", 1, 3)).toBe("crate_break_01");
    expect(breakFrame("crate_break", 0, 3)).toBe("crate_break_02");
    for (const [anim, bits] of Object.entries(DEBRIS_BITS)) {
      for (const f of ["00", "01", "02"]) expect(animated.frames[`${anim}_${f}`], `${anim}_${f}`).toBeDefined();
      for (const b of bits) expect(animated.frames[`debris_${String(b).padStart(2, "0")}`]).toBeDefined();
    }
  });

  it("puts ground decor on free floor and a fan shadow inside office rooms", () => {
    for (const id of THEME_IDS) {
      const layout = themeLayout(THEMES[id], tileset(id));
      expect(layout.groundDecor?.length ?? 0, id).toBeGreaterThan(id === "office" ? -1 : 0);
      const d = generateDungeon(11, [6, 8], layout);
      const flat = d.props.filter((p) => p.layer === "ground");
      for (const p of flat) expect(d.cells[p.y]?.[p.x], `${id} ${p.name}`).not.toBe(Cell.Wall);
      if (id === "office") {
        const fans = flat.filter((p) => p.name === "ceiling_fan_shadow");
        expect(fans.length).toBeGreaterThan(0);
        for (const f of fans) {
          const room = d.rooms.find((r) => r.id === f.roomId);
          expect(room && f.x >= room.x && f.x + 3 <= room.x + room.w && f.y - 2 >= room.y && f.y < room.y + room.h).toBe(true);
        }
      }
    }
  });

  it("uses every prop the theme's atlas has", () => {
    for (const id of THEME_IDS) {
      const data = tileset(id);
      const layout = themeLayout(THEMES[id], data);
      const used = new Set([...layout.scatter.map((s) => s.name), ...layout.wallDecor, ...(layout.groundDecor ?? []), ...(layout.ceiling ?? []).map((c) => c.name)]);
      for (const name of Object.keys(data.props)) expect(used.has(name), `${id} ${name}`).toBe(true);
    }
  });
});

describe("theme look", () => {
  it("every theme has a colour grade and ambient particles that exist in the particles atlas", () => {
    const particles = read<{ animations: Record<string, string[]> }>("/game/project-unscheduled/tiles_v2/particles/particles_atlas.json");
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      expect(t.grade.saturate, id).toBeGreaterThan(0);
      expect(t.grade.contrast, id).toBeGreaterThan(0);
      expect(t.ambient.length, id).toBeGreaterThan(0);
      for (const a of t.ambient) expect(particles.animations[a.anim], `${id} ${a.anim}`).toBeDefined();
      // Capped so phones keep their frame rate.
      expect(t.ambient.reduce((n, a) => n + a.count, 0) + t.mist, id).toBeLessThanOrEqual(30);
    }
  });
});
