import { describe, expect, it } from "vitest";
import { buildAnimSpecs, CHARACTERS, getCharacter, animKey, readSavedCharacterId, rememberCharacterId, resolveCharacterId, SAVED_CHARACTER_KEY, sideFacingLeft } from "@/games/project-unscheduled/characters";
import { CHARACTER_SCALE, characterWorldScale, CHEESE_WALL, REVIVE_INVULN_MS } from "@/games/project-unscheduled/config";
import { dirFromVector } from "@/games/project-unscheduled/directions";
import { readFileSync } from "node:fs";
import { buildTileLayers } from "@/games/project-unscheduled/dungeon/autotile";
import { colliderRect } from "@/games/project-unscheduled/dungeon/colliders";
import { Cell, generateDungeon, isWalkable, ROOM_H, ROOM_W, type Dungeon } from "@/games/project-unscheduled/dungeon/generator";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import { THEMES, type TilesetData, type TilesetProp } from "@/games/project-unscheduled/themes";
import { RunState } from "@/games/project-unscheduled/run";
import { BEHAVIORS } from "@/games/project-unscheduled/behaviors";
import { buildFlowField, flowStep } from "@/games/project-unscheduled/behaviors/pathing";
import type { Agent, BehaviorCtx } from "@/games/project-unscheduled/behaviors/types";
import { chestLoot, rollDrops, rollWeapon, RARITY_ORDER, vendorRarityBias } from "@/games/project-unscheduled/combat/loot";
import { applyPickup } from "@/games/project-unscheduled/combat/pickups.rules";
import { canFire, distToSegment, energyCost, gripOffset, gripOrigin, hasLineOfSight, inArc, isFlipped, pelletCount, pickTarget, rayDistance, rollDamage, shieldBlocks, shotAngles } from "@/games/project-unscheduled/combat/rules";
import { ENEMIES, getEnemy, resolveEnemyAnim, type EnemyDef } from "@/games/project-unscheduled/enemies";
import { bossMapDef, DEFAULT_BOSS, levelBoss, getLevel, hasNextLevel, nextStage, roomRange, stageLabel, WAVE_RULES } from "@/games/project-unscheduled/levels";
import { applyBuff, BUFFS, rollBuffs } from "@/games/project-unscheduled/buffs";
import { animMs, BossHealth, bossTempo, fanAngles, frameDurations, getBoss, msUntilFrame, resolveBossAnim, ringAngles } from "@/games/project-unscheduled/bosses";
import { generateBossRoom } from "@/games/project-unscheduled/dungeon/bossRoom";
import { newPad, stickVector } from "@/games/project-unscheduled/hud/pad";
import { formatTime, minimapView, type MapRoom, type MapState } from "@/games/project-unscheduled/hud/minimap";
import { buy, rollStock, VendorSchedule, type StockItem } from "@/games/project-unscheduled/vendor/stock";
import { composeWave, RoomTracker, waveBudget, waveOver } from "@/games/project-unscheduled/rooms/waves";
import { getWeapon, WEAPONS } from "@/games/project-unscheduled/weapons";
import { applyUpgrades } from "@/games/project-unscheduled/upgrades";

const tileset = (name: "city" | "swamp" | "office"): TilesetData =>
  (JSON.parse(readFileSync(`public${THEMES[name].json}`, "utf8")) as { tileset: TilesetData }).tileset;
const tileIds = (data: TilesetData) => Object.fromEntries(Object.entries(data.tiles).map(([n, t]) => [n, t.gridIndex]));

const base = { maxHp: 6, maxArmor: 5, maxEnergy: 180, speed: 150, startingWeapon: "pistol" };
const spec = (id: string, key: string) => buildAnimSpecs(getCharacter(id)).find((s) => s.key === `${id}:${key}`);
const pngSize = (file: string) => {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

describe("character sheets", () => {
  it("plays one right-facing range for every direction", () => {
    expect(spec("waffle", "idle_S")).toMatchObject({ start: 0, end: 0, fps: 6, loop: true });
    expect(spec("waffle", "run_SE")).toMatchObject({ start: 1, end: 2, fps: 10, loop: true });
    expect(spec("waffle", "run_W")).toMatchObject({ start: 1, end: 2, fps: 10, loop: true });
    expect(spec("waffle", "run_E")).toMatchObject({ start: 1, end: 2, fps: 10 });
    expect(spec("waffle", "boost_SW")).toMatchObject({ start: 3, end: 4, fps: 12 });
    expect(spec("cheese", "hit_S")).toMatchObject({ start: 6, end: 6, loop: false });
    expect(spec("crusader", "dizzy_W")).toMatchObject({ start: 5, end: 5, fps: 6, loop: true });
    expect(spec("crusader", "dizzy_E")).toMatchObject({ start: 5, end: 5, fps: 6, loop: true });
    expect(spec("crusader", "stuck_N")).toMatchObject({ start: 4, end: 4 });
    for (const c of CHARACTERS) {
      const frames = buildAnimSpecs(c);
      expect(frames, c.id).toHaveLength(36);
      expect(Math.max(...frames.map((s) => s.end)), c.id).toBeLessThan(c.sheet.columns);
      const size = pngSize(`public${c.sheet.url}`);
      expect(size, c.id).toEqual({ w: c.sheet.frameWidth * c.sheet.columns, h: c.sheet.frameHeight });
    }
  });
  it("snaps diagonals to S/E/N/W for hit, dizzy and stuck only, and flips only when facing left", () => {
    expect(animKey("waffle", "run", "NE")).toBe("waffle:run_NE");
    expect(animKey("waffle", "hit", "NE")).toBe("waffle:hit_N");
    expect(animKey("waffle", "dizzy", "SW")).toBe("waffle:dizzy_S");
    expect(sideFacingLeft("W", false)).toBe(true);
    expect(sideFacingLeft("NW", false)).toBe(true);
    expect(sideFacingLeft("E", true)).toBe(false);
    expect(sideFacingLeft("S", true)).toBe(true);
    expect(sideFacingLeft("N", false)).toBe(false);
    expect(characterWorldScale(256)).toBeCloseTo(CHARACTER_SCALE / 2);
  });
  it("uses the three imported characters and falls back to Waffle", () => {
    expect(CHARACTERS.map((c) => [c.id, c.stats.maxHp, c.stats.maxArmor, c.stats.speed])).toEqual([
      ["waffle", 6, 5, 152], ["cheese", 5, 6, 140], ["crusader", 7, 6, 136],
    ]);
    for (const c of CHARACTERS) expect(c.stats.maxEnergy, c.id).toBeGreaterThanOrEqual(250);
    for (const id of ["kryptic", "provolone", "rasta", "twat_waffler", "syrup", "trs_scientist", "ghillie", "tentacle_sorcerer", "rasta_ninja", "labcoat", "funky_skunky", "", "nope"]) {
      expect(getCharacter(id).id, id).toBe("waffle");
      expect(resolveCharacterId(id), id).toBe("waffle");
    }
    localStorage.setItem(SAVED_CHARACTER_KEY, "kryptic");
    expect(readSavedCharacterId()).toBe("waffle");
    rememberCharacterId("cheese");
    expect(localStorage.getItem(SAVED_CHARACTER_KEY)).toBe("cheese");
    rememberCharacterId("rasta");
    expect(localStorage.getItem(SAVED_CHARACTER_KEY)).toBe("waffle");
    localStorage.removeItem(SAVED_CHARACTER_KEY);
  });
});

describe("facing", () => {
  it("picks one of 8 directions from the movement vector with y pointing down", () => {
    expect([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].map(([x, y]) => dirFromVector(x ?? 0, y ?? 0)))
      .toEqual(["E", "SE", "S", "SW", "W", "NW", "N", "NE"]);
    expect(dirFromVector(0, 0)).toBeNull();
  });
});

describe("upgrades", () => {
  it("adds each owned level and never exceeds the upgrade's maximum", () => {
    const run = applyUpgrades(base, { extra_life: 9, armor_plate: 2, energy_cell: 2, starter_shotgun: 5, unknown: 3 });
    expect(run).toMatchObject({ extraLives: 3, maxArmor: 7, maxEnergy: 260, maxHp: 6, startingWeapon: "shotgun" });
  });
  it("leaves base stats alone when nothing is owned", () => {
    expect(applyUpgrades(base, {})).toMatchObject({ ...base, extraLives: 0, skin: null });
  });
});

describe("extra lives", () => {
  it("revives with full health and armor and 2 seconds of invulnerability, then ends the run when none are left", () => {
    const run = new RunState(applyUpgrades(base, { extra_life: 1 }));
    expect(run.damage(4, 0)).toBe("hurt");
    expect([run.hp, run.armor]).toEqual([6, 1]);
    expect(run.damage(50, 1000)).toBe("revived");
    expect([run.hp, run.armor, run.livesRemaining]).toEqual([6, 5, 0]);
    expect(REVIVE_INVULN_MS).toBe(2000);
    expect(run.damage(50, 1000 + 1999)).toBe("ignored");
    expect(run.damage(50, 1000 + 2000)).toBe("dead");
    expect(run.dead).toBe(true);
  });
});

describe("map", () => {
  const layout = (name: "city" | "swamp" | "office") => themeLayout(THEMES[name], tileset(name));

  it.each([1, 2, 3, 42, 999, 123456])("seed %i gives connected rooms: one start, one chest, one exit and 4-6 combat", (seed) => {
    const d = generateDungeon(seed, roomRange({ rooms: [7, 9], combatRooms: [4, 6] }), layout("swamp"));
    expect(d.rooms.length).toBeGreaterThanOrEqual(7);
    expect(d.rooms.length).toBeLessThanOrEqual(9);
    for (const r of d.rooms) {
      expect(r.w).toBeGreaterThanOrEqual(ROOM_W[0]);
      expect(r.w).toBeLessThanOrEqual(ROOM_W[1]);
      expect(r.h).toBeGreaterThanOrEqual(ROOM_H[0]);
      expect(r.h).toBeLessThanOrEqual(ROOM_H[1]);
    }
    const types = d.rooms.map((r) => r.type);
    for (const t of ["start", "exit", "chest"]) expect(types.filter((x) => x === t)).toHaveLength(1);
    const combat = types.filter((x) => x === "combat").length;
    expect(combat).toBeGreaterThanOrEqual(4);
    expect(combat).toBeLessThanOrEqual(6);
    expect(combat).toBe(d.rooms.length - 3);
    expect(d.exit.type).toBe("exit");

    // Props that block movement, water and walls must never cut a room or gate off from the start.
    const defs = tileset("swamp").props;
    const blocked = new Set<string>();
    for (const p of d.props) {
      const def = defs[p.name];
      if (!def || p.layer !== "object" || !def.blocksMovement) continue;
      for (let dx = 0; dx < def.footprint[0]; dx++) blocked.add(`${p.x + dx},${p.y}`);
    }
    const open = (x: number, y: number) => isWalkable(d.cells[y]?.[x]) && !blocked.has(`${x},${y}`);
    const seen = new Set<string>([`${d.start.cx},${d.start.cy}`]);
    const queue: [number, number][] = [[d.start.cx, d.start.cy]];
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i] as [number, number];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy;
        if (open(nx, ny) && !seen.has(`${nx},${ny}`)) { seen.add(`${nx},${ny}`); queue.push([nx, ny]); }
      }
    }
    for (const r of d.rooms) expect(seen.has(`${r.cx},${r.cy}`)).toBe(true);
    for (const door of d.doors) expect(seen.has(`${door.x},${door.y}`)).toBe(true);
    // Every prop stands on open ground inside its room, and every link has a 2-cell gate at both ends.
    for (const p of d.props) if (p.layer === "object") expect(isWalkable(d.cells[p.y]?.[p.x])).toBe(true);
    const links = d.rooms.reduce((n, r) => n + r.links.length, 0) / 2;
    expect(d.doors).toHaveLength(links * 4);
  });

  it("builds the same map from the same seed", () => {
    const a = generateDungeon(7, [5, 8], layout("city")), b = generateDungeon(7, [5, 8], layout("city"));
    expect(a.cells).toEqual(b.cells);
    expect(a.props).toEqual(b.props);
  });

  it("adds ponds only in the swamp", () => {
    const count = (name: "city" | "swamp" | "office", cell: number) =>
      [1, 2, 3, 4, 5, 6].reduce((n, seed) => n + generateDungeon(seed, [8, 8], layout(name)).cells.flat().filter((c) => c === cell).length, 0);
    expect(count("swamp", Cell.Water)).toBeGreaterThan(0);
    for (const t of ["city", "office"] as const) expect(count(t, Cell.Water)).toBe(0);
  });
});

describe("wall autotile", () => {
  // A 7x7 map: a 3x3 room in the middle with a gate cell leading north out of it.
  const cells = Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => (x >= 2 && x <= 4 && y >= 3 && y <= 5 ? Cell.Floor : Cell.Wall)));
  (cells[2] as number[])[3] = Cell.Floor;
  const room = { id: 0, type: "start" as const, gx: 0, gy: 0, x: 2, y: 3, w: 3, h: 3, cx: 3, cy: 4, links: [] };
  const dungeon = { width: 7, height: 7, cells, rooms: [room], doors: [{ roomId: 0, x: 3, y: 2, orient: "h" as const }], props: [], start: room, exit: room } as Dungeon;
  const ids = tileIds(tileset("city"));
  const name = (id: number | undefined) => Object.keys(ids).find((k) => ids[k] === id);
  const layers = buildTileLayers(dungeon, ids, tileset("city").floorVariants, 1);
  const base = (x: number, y: number) => name(layers.base[y]?.[x]);
  const over = (x: number, y: number) => layers.overlays.map((l) => name(l[y]?.[x])).filter(Boolean);

  it("draws a face where the south neighbour is not wall, with edges beside an opening", () => {
    expect(base(2, 2)).toMatch(/^wall_face_\d/);
    expect(over(2, 2)).toEqual(["wall_face_edge_E"]);
    expect(over(4, 2)).toEqual(["wall_face_edge_W"]);
  });
  it("numbers wall tops N*1 + E*2 + S*4 + W*8 and treats outside the map as wall", () => {
    expect(base(0, 0)).toBe("wall_top_15");
    expect(base(1, 4)).toBe("wall_top_13"); // east is floor
    expect(base(5, 4)).toBe("wall_top_07"); // west is floor
    expect(base(3, 6)).toBe("wall_top_14"); // north is floor
    expect(base(3, 1)).toMatch(/^wall_face_\d/); // south is the gate, so it shows its face
  });
  it("adds inner corners where both sides are wall but the diagonal is not", () => {
    expect(over(1, 6)).toEqual(["wall_top_inner_NE"]);
    expect(over(5, 6)).toEqual(["wall_top_inner_NW"]);
  });
  it("shades floor below and beside walls", () => {
    expect(over(2, 3)).toEqual(["floor_shadow_N", "floor_shadow_W"]);
    expect(over(3, 4)).toEqual([]);
  });
  it("puts an open gate in the gap and blocks walls, water and closed gates only", () => {
    expect(base(3, 2)).toBe("door_h_open");
    const solid = layers.solid.map(name);
    expect(solid).toEqual(expect.arrayContaining(["wall_top_00", "wall_face_0", "door_h_closed", "door_v_closed"]));
    for (const n of ["floor_0", "door_h_open", "door_v_open", "wall_face_edge_W", "floor_shadow_N"]) expect(solid).not.toContain(n);
    expect(tileIds(tileset("swamp"))["water_0"]).toBeDefined();
  });
});

describe("props", () => {
  it("uses the atlas collider, or a box around the base when the atlas one falls outside the sprite", () => {
    expect(colliderRect(tileset("office").props["desk"] as TilesetProp)).toEqual({ x: 6, y: 40, w: 116, h: 50 });
    // Walk-through props have no collider at all.
    expect(tileset("swamp").props["cattails"]?.collider).toBeNull();
    expect(colliderRect(tileset("swamp").props["cattails"] as TilesetProp)).toEqual({ x: 8, y: 36, w: 48, h: 48 });
  });
});


describe("combat rules", () => {
  it("a crit doubles damage and guns need their energy, melee never does", () => {
    expect(rollDamage(3, 0.5, () => 0.1)).toEqual({ amount: 6, crit: true });
    expect(rollDamage(3, 0.5, () => 0.9)).toEqual({ amount: 3, crit: false });
    const smg = getWeapon("smg"), bat = getWeapon("baseball_bat");
    expect(smg && canFire(smg, 0)).toBe(false);
    expect(bat && canFire(bat, 0)).toBe(true);
  });

  it("the shotgun fans 6 pellets across 25 degrees", () => {
    const angles = shotAngles(0, 25, 6, () => 0.5);
    expect(angles).toHaveLength(6);
    expect((angles[5] ?? 0) - (angles[0] ?? 0)).toBeCloseTo((25 * Math.PI) / 180, 5);
  });

  it("has the 30 loot weapons (18 original + 12 from pack 2) with prices by rarity; every character starts with its own signature weapon", () => {
    expect(WEAPONS.filter((w) => !w.signature)).toHaveLength(30);
    expect(getWeapon("pistol")?.price).toBe(15);
    expect(getWeapon("disco_blaster")?.price).toBe(120);
    expect(Object.fromEntries(CHARACTERS.map((c) => [c.id, c.signatureWeapon]))).toEqual({
      waffle: "waffle_laser", cheese: "cheese_cannon", crusader: "katana",
    });
    for (const c of CHARACTERS) expect(getWeapon(c.signatureWeapon), c.id).toBeDefined();
  });

  it("armor soaks first, comes back 1 a second after 3 seconds, and a hit gives 0.8s of safety", () => {
    const run = new RunState(applyUpgrades({ maxHp: 5, maxArmor: 2, maxEnergy: 100, speed: 150, startingWeapon: "pistol" }, {}));
    expect(run.damage(1, 1000)).toBe("hurt");
    expect([run.hp, run.armor]).toEqual([5, 1]);
    expect(run.damage(1, 1700)).toBe("ignored");
    expect(run.damage(1, 1800)).toBe("hurt");
    expect(run.tick(4700)).toBe(false);
    expect(run.tick(4800)).toBe(true);
    expect(run.tick(5700)).toBe(false);
    expect(run.tick(5800)).toBe(true);
    expect(run.armor).toBe(2);
    expect(run.hp).toBe(5);
  });

  it("a heart stays on the floor at full health and energy crystals give 10-20", () => {
    const run = new RunState(applyUpgrades({ maxHp: 5, maxArmor: 0, maxEnergy: 100, speed: 150, startingWeapon: "pistol" }, {}));
    expect(applyPickup("heart", run, () => 0)).toBe(false);
    run.spendEnergy(50);
    applyPickup("energy", run, () => 0);
    expect(run.energy).toBe(60);
    applyPickup("energy", run, () => 0.999);
    expect(run.energy).toBe(80);
    applyPickup("coin", run, () => 0);
    expect(run.coins).toBe(1);
  });

  it("a riot shield stops bullets from the front arc only", () => {
    // Shield faces east (toward the player); a bullet flying west hits it head on.
    expect(shieldBlocks(0, 120, -1, 0)).toBe(true);
    // From behind and from the side it gets through.
    expect(shieldBlocks(0, 120, 1, 0)).toBe(false);
    expect(shieldBlocks(0, 120, 0, 1)).toBe(false);
  });
});

describe("enemy registry", () => {
  it("seeds at least 8 Federal Forces types, each with a registered behavior", () => {
    expect(ENEMIES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(ENEMIES.map((e) => e.id)).size).toBe(ENEMIES.length);
    for (const e of ENEMIES) {
      expect(e.faction).toBe("Federal Forces");
      expect(BEHAVIORS[e.behavior], e.id).toBeTypeOf("function");
      if (e.attack) expect(e.attack.projectile.startsWith("proj/")).toBe(true);
    }
    // Every preset is in use, so each one is exercised in play.
    expect(new Set(ENEMIES.map((e) => e.behavior))).toEqual(new Set(Object.keys(BEHAVIORS)));
  });

  it("uses the owner's weights, costs and wave limits", () => {
    const spawn = (id: string) => getEnemy(id)?.spawn;
    expect(spawn("field_agent")).toMatchObject({ weight: 10, cost: 1 });
    expect(spawn("shotgun_agent")).toMatchObject({ weight: 6, cost: 2 });
    expect(spawn("marksman")).toMatchObject({ minWave: 2, weight: 3, cost: 3 });
    expect(spawn("breacher")).toMatchObject({ weight: 4, cost: 2 });
    expect(spawn("riot_agent")).toMatchObject({ weight: 4, cost: 3 });
    expect(spawn("sentry_turret")).toMatchObject({ weight: 3, cost: 2 });
    expect(spawn("field_supervisor")).toMatchObject({ maxPerWave: 1, cost: 4 });
    expect(spawn("drone_k9")).toMatchObject({ weight: 5, cost: 1 });
    expect(getEnemy("sentry_turret")?.attack?.burst).toBe(3);
    expect(getEnemy("field_supervisor")?.behaviorParams.summonId).toBe("field_agent");
  });

  it("maps the Field Agent sheet: attack 3, death 4, idle 4, run 6 frames per direction", () => {
    const def = getEnemy("field_agent") as EnemyDef;
    const a = def.sprite.anims;
    expect(def.sprite).toMatchObject({ url: "/game/project-unscheduled/enemies/field_agent.png", frameWidth: 128, frameHeight: 128, originY: 0.9766, scale: 0.85 });
    expect(a["attack_S"]).toEqual({ start: 0, frames: 3, fps: 12, loop: false });
    expect(a["attack_SW"]).toEqual({ start: 21, frames: 3, fps: 12, loop: false });
    expect(a["death_S"]).toEqual({ start: 24, frames: 4, fps: 9, loop: false });
    expect(a["death_SE"]?.start).toBe(28);
    expect(a["idle_S"]).toEqual({ start: 56, frames: 4, fps: 6, loop: true });
    expect(a["idle_E"]?.start).toBe(64);
    expect(a["run_S"]).toEqual({ start: 88, frames: 6, fps: 12, loop: true });
    expect(a["run_SW"]?.start).toBe(130);
    // The sheet is 16 x 9 frames with 136 used.
    expect(Math.max(...Object.values(a).map((x) => x.start + x.frames))).toBe(136);
    expect(resolveEnemyAnim(def, "run", "NE")).toBe("run_NE");
    expect(resolveEnemyAnim(def, "hit", "S")).toBeNull();
  });
});

describe("waves", () => {
  const seeded = (seed: number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

  it("budget = base + level*2 + map index + wave index", () => {
    expect(waveBudget(2, 1, 0, 0)).toBe(4);
    expect(waveBudget(4, 1, 2, 2)).toBe(10);
    expect(waveBudget(3, 2, 1, 1)).toBe(9);
  });

  it("spends the budget on allowed types and respects minWave and maxPerWave", () => {
    const cost = (ids: string[]) => ids.reduce((n, id) => n + (getEnemy(id)?.spawn.cost ?? 0), 0);
    for (let seed = 1; seed <= 60; seed++) {
      const first = composeWave(ENEMIES, { level: 1, map: 1, wave: 1 }, 6, seeded(seed));
      expect(first.length).toBeGreaterThan(0);
      // Cost-1 enemies exist, so the whole budget is always spent.
      expect(cost(first)).toBe(6);
      expect(first).not.toContain("marksman");
      const later = composeWave(ENEMIES, { level: 1, map: 3, wave: 3 }, 20, seeded(seed));
      expect(later.filter((id) => id === "field_supervisor").length).toBeLessThanOrEqual(1);
      expect(cost(later)).toBeLessThanOrEqual(20);
    }
    const all = Array.from({ length: 60 }, (_, i) => composeWave(ENEMIES, { level: 1, map: 1, wave: 2 }, 12, seeded(i + 1))).flat();
    expect(all).toContain("marksman");
    expect(composeWave(ENEMIES, { level: 1, map: 1, wave: 1 }, 50, seeded(3), WAVE_RULES.maxEnemies)).toHaveLength(WAVE_RULES.maxEnemies);
  });

  it("only uses enemies listed for the level and map", () => {
    const only: EnemyDef = { ...(getEnemy("field_agent") as EnemyDef), id: "late", spawn: { levels: [2], maps: [3], weight: 5, cost: 1 } };
    expect(composeWave([only], { level: 1, map: 3, wave: 1 }, 5, seeded(1))).toEqual([]);
    expect(composeWave([only], { level: 2, map: 1, wave: 1 }, 5, seeded(1))).toEqual([]);
    expect(composeWave([only], { level: 2, map: 3, wave: 1 }, 5, seeded(1))).toHaveLength(5);
  });

  it("the next wave starts when all are dead, or after 12s with 2 or fewer left; the last wave must be finished", () => {
    expect(waveOver(0, 100, false, WAVE_RULES)).toBe(true);
    expect(waveOver(2, 11999, false, WAVE_RULES)).toBe(false);
    expect(waveOver(2, 12000, false, WAVE_RULES)).toBe(true);
    expect(waveOver(3, 60000, false, WAVE_RULES)).toBe(false);
    expect(waveOver(1, 60000, true, WAVE_RULES)).toBe(false);
    expect(waveOver(0, 0, true, WAVE_RULES)).toBe(true);
  });

  it("every map has 4-6 combat rooms and 2-3 waves", () => {
    for (const map of getLevel(1).maps) {
      expect(map.combatRooms[0]).toBeGreaterThanOrEqual(4);
      expect(map.combatRooms[1]).toBeLessThanOrEqual(6);
      expect(map.waves[0]).toBeGreaterThanOrEqual(2);
      expect(map.waves[1]).toBeLessThanOrEqual(3);
    }
  });

  it("rooms go unvisited -> fighting -> cleared, and the portal waits for every combat room", () => {
    const t = new RoomTracker([{ id: 0, type: "start" }, { id: 1, type: "combat" }, { id: 2, type: "combat" }, { id: 3, type: "chest" }, { id: 4, type: "exit" }]);
    expect(t.phase(0)).toBe("cleared");
    expect(t.phase(1)).toBe("unvisited");
    expect(t.enter(3)).toBe("cleared");
    expect(t.enter(1)).toBe("fighting");
    expect(t.enter(1)).toBe("fighting");
    t.clear(1);
    expect(t.phase(1)).toBe("cleared");
    expect(t.allCombatCleared).toBe(false);
    t.clear(2);
    expect(t.phase(2)).toBe("unvisited");
    t.enter(2);
    t.clear(2);
    expect(t.allCombatCleared).toBe(true);
    expect(t.snapshot()).toMatchObject({ 0: "cleared", 4: "unvisited" });
  });
});

describe("drops", () => {
  it("never drops a weapon rarer than allowed, and chests hold only their own tiers", () => {
    for (let i = 0; i < 200; i++) {
      const rng = () => (i * 0.618033 + 0.01) % 1;
      const id = rollWeapon(rng, { level: 1, rarityMax: "uncommon" });
      expect(RARITY_ORDER.indexOf(getWeapon(id ?? "")?.rarity ?? "legendary")).toBeLessThanOrEqual(1);
      const wood = getWeapon(rollWeapon(rng, { level: 1, chest: "wood" }) ?? "");
      expect(wood?.dropSources.chests).toContain("wood");
    }
    expect(rollWeapon(() => 0.5, { level: 0, chest: "boss" })).toBeNull();
  });

  it("rolls coins and energy inside the enemy's ranges", () => {
    const drops = { coins: [1, 3] as [number, number], energy: [0, 1] as [number, number], healthChance: 0, weaponChance: 0, weaponRarityMax: "common" as const };
    expect(rollDrops(drops, 1, () => 0)).toEqual({ coins: 1, energy: 0, heart: false, weaponId: null });
    expect(rollDrops(drops, 1, () => 0.999)).toMatchObject({ coins: 3, energy: 1 });
    expect(rollDrops({ ...drops, healthChance: 1, weaponChance: 1 }, 1, () => 0.2)).toMatchObject({ heart: true, weaponId: expect.any(String) });
  });
});

describe("enemy pathing and behaviors", () => {
  it("walks around a wall instead of into it and never cuts a corner", () => {
    // 5x5 room with a wall across the middle except the last column; the player is at the top left.
    const blocked = (x: number, y: number) => y === 2 && x < 4;
    const f = buildFlowField(5, 5, blocked, 0, 0);
    let x = 0, y = 4, steps = 0;
    while (steps++ < 30) {
      const s = flowStep(f, x, y);
      if (!s) break;
      if (s.dx !== 0 && s.dy !== 0) expect(blocked(x + s.dx, y) || blocked(x, y + s.dy)).toBe(false);
      x += s.dx; y += s.dy;
      expect(blocked(x, y)).toBe(false);
    }
    expect([x, y]).toEqual([0, 0]);
    expect(steps).toBeGreaterThan(8);
    // A sealed-off cell has no path.
    expect(flowStep(buildFlowField(3, 3, (cx) => cx === 1, 0, 0), 2, 2)).toBeNull();
  });

  function setup(id: string, at: { x: number; y: number }) {
    const calls = { fire: 0, telegraph: [] as boolean[], stun: 0, explode: 0, summon: 0 };
    const agent: Agent & { vx: number; vy: number; wall: boolean } = {
      def: getEnemy(id) as EnemyDef, x: at.x, y: at.y, speed: 100, aim: 0, warn: false, mem: {}, vx: 0, vy: 0, wall: false,
      get hitWall() { return this.wall; },
      move(vx, vy) { this.vx = vx; this.vy = vy; },
    };
    const ctx: BehaviorCtx = {
      now: 0, player: { x: 0, y: 0 }, rng: () => 0.5,
      pathDir: (a) => { const l = Math.hypot(a.x, a.y) || 1; return { x: -a.x / l, y: -a.y / l }; },
      canSee: () => true,
      fire: () => { calls.fire++; },
      fireRing: () => undefined,
      telegraph: (_a, _angle, _p, locked) => { calls.telegraph.push(locked); },
      summon: () => { calls.summon++; return true; },
      stun: () => { calls.stun++; },
      explode: () => { calls.explode++; },
      beep: () => undefined,
    };
    const step = (ms: number) => { ctx.now += ms; BEHAVIORS[agent.def.behavior]?.(agent, ctx, ms / 1000); };
    return { agent, ctx, calls, step };
  }

  it("the marksman shows its laser for about 900ms, locks, then fires one shot", () => {
    const { calls, step, agent } = setup("marksman", { x: 500, y: 0 });
    step(16);
    expect(agent.mem.phase).toBe(1);
    for (let t = 0; t < 880; t += 16) step(16);
    expect(calls.fire).toBe(0);
    expect(calls.telegraph.length).toBeGreaterThan(40);
    expect(calls.telegraph[0]).toBe(false);
    expect(calls.telegraph[calls.telegraph.length - 1]).toBe(true);
    for (let t = 0; t < 64; t += 16) step(16);
    expect(calls.fire).toBe(1);
    // It waits out its cooldown before aiming again.
    for (let t = 0; t < 1000; t += 16) step(16);
    expect(calls.fire).toBe(1);
  });

  it("the breacher winds up for 600ms, dashes straight, and is stunned 1s by a wall", () => {
    const { calls, step, agent, ctx } = setup("breacher", { x: 200, y: 0 });
    step(16);
    step(16);
    expect(agent.warn).toBe(true);
    expect([agent.vx, agent.vy]).toEqual([0, 0]);
    for (let t = 0; t < 620; t += 16) step(16);
    step(16);
    expect(agent.warn).toBe(false);
    expect(agent.vx).toBeLessThan(-400);
    // The player moves aside: the dash keeps its line.
    ctx.player = { x: 0, y: 300 };
    step(100);
    expect(agent.vy).toBeCloseTo(0, 5);
    agent.wall = true;
    step(16);
    expect(calls.stun).toBe(1);
    expect(getEnemy("breacher")?.behaviorParams.wallStunMs).toBe(1000);
  });

  it("the K9 drone lights its fuse near the player and explodes when it runs out", () => {
    const { calls, step, agent } = setup("drone_k9", { x: 400, y: 0 });
    step(16);
    expect(agent.mem.fuseAt).toBeUndefined();
    Object.assign(agent, { x: 60 });
    step(16);
    expect(agent.mem.fuseAt).toBeDefined();
    step(16);
    expect(agent.warn).toBe(true);
    for (let t = 0; t < 640; t += 16) step(16);
    expect(calls.explode).toBe(0);
    for (let t = 0; t < 64; t += 16) step(16);
    expect(calls.explode).toBeGreaterThan(0);
  });

  it("the shotgun agent closes in, fires, then pauses; the turret never moves", () => {
    const far = setup("shotgun_agent", { x: 600, y: 0 });
    far.step(16);
    expect(far.agent.vx).toBeLessThan(0);
    const near = setup("shotgun_agent", { x: 100, y: 0 });
    near.step(16);
    expect(near.calls.fire).toBe(1);
    near.step(400);
    expect([near.agent.vx, near.agent.vy, near.calls.fire]).toEqual([0, 0, 1]);
    const turret = setup("sentry_turret", { x: 300, y: 0 });
    for (let t = 0; t < 3000; t += 16) turret.step(16);
    expect([turret.agent.vx, turret.agent.vy]).toEqual([0, 0]);
    expect(turret.calls.fire).toBeGreaterThan(0);
  });

  it("the supervisor keeps away and calls in help", () => {
    const { calls, step } = setup("field_supervisor", { x: 400, y: 0 });
    for (let t = 0; t < 2000; t += 16) step(16);
    expect(calls.summon).toBe(1);
    for (let t = 0; t < 6100; t += 16) step(16);
    expect(calls.summon).toBe(2);
  });
});

describe("step 5: levels, buffs, chests, vendor and minimap", () => {
  const newRun = (stats = { maxHp: 6, maxArmor: 5, maxEnergy: 180, speed: 150, startingWeapon: "pistol" }) => new RunState(applyUpgrades(stats, {}));
  const seq = (...values: number[]) => { let i = 0; return () => values[i++ % values.length] ?? 0; };

  it("labels stages 1-1, 1-2, 1-3 then 1-BOSS, and the last portal leads to the boss", () => {
    const level = getLevel(1);
    expect(level.maps.map((m) => m.theme)).toEqual(["city", "swamp", "office"]);
    expect(level.maps.map((_, i) => stageLabel(1, i))).toEqual(["1-1", "1-2", "1-3"]);
    expect(stageLabel(1, "boss")).toBe("1-BOSS");
    expect([nextStage(level, 0), nextStage(level, 1), nextStage(level, 2)]).toEqual([1, 2, "boss"]);
    expect(levelBoss(level)).toEqual({ id: "health_czar", theme: "office" });
    expect(level.maps[2]?.guaranteedVendor).toBe(true);
  });

  it("makes as many combat rooms as asked for, kept inside the map's room limits", () => {
    for (const m of getLevel(1).maps) expect(roomRange(m)).toEqual([m.combatRooms[0] + 3, m.combatRooms[1] + 3]);
    expect(roomRange({ rooms: [5, 7], combatRooms: [4, 6] })).toEqual([7, 7]);
  });

  it("seeds the twelve buffs and offers three different ones", () => {
    expect(BUFFS.map((b) => b.name)).toEqual(["Bouncing Bullets", "Extra Pellets", "Thick Armor", "Energy Saver", "Quick Hands", "Critical Eye", "Vampire Coins", "Big Magnet", "Sturdy", "Melee Master", "Explosive Ends", "Waffle Power"]);
    for (let i = 0; i < 50; i++) {
      const picks = rollBuffs(Math.random, 3);
      expect(new Set(picks.map((b) => b.id)).size).toBe(3);
    }
  });

  it("applies each buff's numbers to the run", () => {
    const run = newRun();
    for (const b of BUFFS) expect(applyBuff(b.id, run)).toBe(true);
    expect(applyBuff("nope", run)).toBe(false);
    expect(run.buffs).toHaveLength(12);
    expect(run.mods).toMatchObject({ bounce: 1, extraPellets: 2, energyCostMult: 0.75, critBonus: 0.1, coinsPerHeal: 30, magnetMult: 2, meleeMult: 1.5, explodeChance: 0.1 });
    expect(run.mods.fireRateMult).toBeCloseTo(1.15);
    expect([run.stats.maxArmor, run.armor, run.stats.maxHp, run.hp]).toEqual([7, 7, 7, 7]);
    expect(run.stats.speed).toBeCloseTo(165);
  });

  it("Energy Saver cuts cost by a quarter, rounded down and never below 0; Extra Pellets only helps spread weapons", () => {
    expect([1, 2, 3, 5].map((c) => energyCost({ energyCost: c }, 0.75))).toEqual([0, 1, 2, 3]);
    expect(energyCost({ energyCost: 0 }, 0.75)).toBe(0);
    expect(energyCost({ energyCost: 3 })).toBe(3);
    expect(canFire({ energyCost: 2 }, 1, 0.75)).toBe(true);
    expect(canFire({ energyCost: 2 }, 1)).toBe(false);
    expect(pelletCount(6, 2)).toBe(8);
    expect(pelletCount(1, 2)).toBe(1);
  });

  it("Vampire Coins heals 1 HP for every 30 coins collected, and spending never refunds it", () => {
    const run = newRun({ maxHp: 6, maxArmor: 0, maxEnergy: 100, speed: 150, startingWeapon: "pistol" });
    run.damage(3, 0);
    applyBuff("vampire_coins", run);
    run.addCoins(29);
    expect(run.hp).toBe(3);
    run.addCoins(1);
    expect(run.hp).toBe(4);
    expect(run.spendCoins(31)).toBe(false);
    expect(run.spendCoins(30)).toBe(true);
    expect(run.coins).toBe(0);
    run.addCoins(60);
    expect(run.hp).toBe(6);
    expect(run.tally.coinsCollected).toBe(90);
  });

  it("chests hold one weapon their tier allows, and only gold and boss chests hold a heart", () => {
    for (const tier of ["wood", "silver", "gold", "boss"] as const) {
      for (let i = 0; i < 40; i++) {
        const loot = chestLoot(tier, 1, Math.random);
        const weapon = getWeapon(loot.weaponId ?? "");
        expect(weapon?.dropSources.chests).toContain(tier);
        expect(loot.heart).toBe(tier === "gold" || tier === "boss");
        expect(loot.coins).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("the vendor lays out three items: registry weapons he may sell at their price, never two the same", () => {
    for (let i = 0; i < 60; i++) {
      const stock = rollStock(Math.random, 1);
      expect(stock).toHaveLength(3);
      const weapons = stock.flatMap((s) => (s.kind === "weapon" ? [s] : []));
      expect(new Set(weapons.map((w) => w.weaponId)).size).toBe(weapons.length);
      for (const w of weapons) {
        const def = getWeapon(w.weaponId);
        expect(def?.dropSources.vendor).toBe(true);
        expect(w.price).toBe(def?.price);
      }
    }
    // A low first roll makes a refill.
    expect(rollStock(seq(0.01, 0.2), 1, 1)).toEqual([{ kind: "health", price: 25 }]);
    expect(vendorRarityBias("legendary", 1)).toBe(1);
    expect(vendorRarityBias("legendary", 3)).toBeGreaterThan(vendorRarityBias("common", 3));
  });

  it("buying needs enough coins, charges the price once and never sells a refill that would do nothing", () => {
    const run = newRun();
    const pan: StockItem = { kind: "weapon", weaponId: "frying_pan", price: 30 };
    run.addCoins(29);
    expect(buy(pan, run)).toBe("poor");
    expect(run.coins).toBe(29);
    run.addCoins(41);
    expect(buy(pan, run)).toBe("bought");
    expect(run.coins).toBe(40);
    expect(buy({ kind: "health", price: 25 }, run)).toBe("full");
    run.damage(8, 0);
    run.spendEnergy(100);
    expect(buy({ kind: "health", price: 25 }, run)).toBe("bought");
    expect(buy({ kind: "energy", price: 15 }, run)).toBe("bought");
    expect([run.hp, run.energy, run.coins]).toEqual([6, 180, 0]);
  });

  it("the vendor comes on his timer, waits for locked doors, stays away while present and stops at his limit", () => {
    const plan = { intervalMs: [60_000, 120_000] as [number, number], max: 2, chance: 1, guaranteed: false, guaranteedDelayMs: 1500 };
    const s = new VendorSchedule(plan, () => 0);
    expect(s.tick(59_999, false, true)).toBe(false);
    expect(s.tick(1, false, false)).toBe(false);
    expect(s.tick(1, false, true)).toBe(true);
    expect(s.tick(500_000, true, true)).toBe(false);
    expect(s.tick(60_000, false, true)).toBe(true);
    expect(s.tick(500_000, false, true)).toBe(false);
    expect(s.visits).toBe(2);
    // A map with a guaranteed vendor gets him at the start, whatever the chance.
    const sure = new VendorSchedule({ ...plan, chance: 0, guaranteed: true }, () => 0.99);
    expect(sure.tick(1500, false, true)).toBe(true);
    expect(sure.tick(500_000, false, true)).toBe(false);
  });

  it("the minimap shows found rooms, hints at their neighbours and marks chest, vendor and exit", () => {
    const room = (id: number, gx: number, phase: "unvisited" | "cleared", links: number[], extra: Partial<MapRoom> = {}): MapRoom => ({ id, gx, gy: 0, type: "combat", phase, links, chest: false, ...extra });
    const state: MapState = {
      stage: "1-1", current: 1, vendorRoom: 0, portalOpen: false,
      rooms: [room(0, 0, "cleared", [1], { type: "start" }), room(1, 1, "cleared", [0, 2]), room(2, 2, "unvisited", [1, 3], { type: "chest", chest: true }), room(3, 3, "unvisited", [2], { type: "exit" })],
    };
    const view = minimapView(state);
    expect(view.rooms.map((r) => [r.id, r.look, r.icon])).toEqual([[0, "visited", "vendor"], [1, "current", null], [2, "unvisited", "chest"]]);
    expect(view.links).toEqual([{ gx: 0.5, gy: 0, orient: "h" }, { gx: 1.5, gy: 0, orient: "h" }]);
    const open = minimapView({ ...state, current: 3, portalOpen: true, rooms: state.rooms.map((r) => ({ ...r, phase: "cleared" as const })) });
    expect(open.rooms.find((r) => r.id === 3)).toMatchObject({ look: "current", icon: "exit" });
    expect(formatTime(222_900)).toBe("3:42");
  });
});

describe("step 5: vendor shelf", () => {
  it("never offers a weapon the player already holds", () => {
    for (let i = 0; i < 80; i++) {
      const ids = rollStock(Math.random, 1, 3, ["pistol", "smg"]).flatMap((s) => (s.kind === "weapon" ? [s.weaponId] : []));
      expect(ids).not.toContain("pistol");
      expect(ids).not.toContain("smg");
    }
  });
});

describe("step 6: boss, skills and touch", () => {
  const czar = getBoss("health_czar");
  if (!czar) throw new Error("health_czar is missing from the boss registry");

  it("level 1's boss is Dr. Schedule (on the Health Czar sheet), with the owner's sheet layout", () => {
    expect(levelBoss(getLevel(1)).id).toBe("health_czar");
    expect(czar.title).toBe("DR. SCHEDULE");
    expect(czar.name).toBe("Dr. Schedule");
    // The art and its id stay; only the display name changed. No voice lines were supplied.
    expect(czar.sprite.url).toBe("/game/project-unscheduled/boss/health_czar.png");
    expect(Object.values(czar.voices).flat()).toEqual([]);
    expect(czar.sprite).toMatchObject({ frameWidth: 192, frameHeight: 192, originY: 0.9766 });
    const a = czar.sprite.anims;
    expect(a["attack_charge_S"]).toMatchObject({ start: 0, frames: 6, loop: false });
    expect(a["attack_paper_SE"]).toMatchObject({ start: 54, frames: 6, loop: false });
    expect(a["attack_stamp_SW"]).toMatchObject({ start: 138, frames: 6, loop: false });
    expect(a["death_W"]).toMatchObject({ start: 168, frames: 8, loop: false });
    expect(a["hurt_E"]).toMatchObject({ start: 180, frames: 4, loop: false });
    expect(a["idle_N"]).toEqual({ start: 208, frames: 4, fps: 6, loop: true });
    expect(a["walk_SW"]).toEqual({ start: 280, frames: 8, fps: 10, loop: true });
    // The sheet is 16 columns by 18 rows.
    expect(Math.max(...Object.values(a).map((x) => x.start + x.frames))).toBe(288);
    // 4-direction animations snap diagonals to S, E, N or W.
    expect(resolveBossAnim(czar, "hurt", "SE")).toBe("hurt_S");
    expect(resolveBossAnim(czar, "death", "NW")).toBe("death_N");
    expect(resolveBossAnim(czar, "walk", "NW")).toBe("walk_NW");
  });

  it("uses the four patterns in order with the owner's numbers", () => {
    expect(czar.cycle).toEqual(["ring", "charge", "taskForce", "spiral"]);
    expect(czar.patterns.ring).toMatchObject({ rings: 3, projectile: "proj/energy_orb" });
    expect(czar.patterns.charge.bounces).toBe(2);
    expect(czar.patterns.taskForce).toMatchObject({ ids: ["field_agent", "drone_k9"], count: [3, 4] });
    for (const id of czar.patterns.taskForce.ids) expect(getEnemy(id)).toBeDefined();
    expect(czar.patterns.spiral.durationMs).toBe(3000);
    expect(czar.shield).toMatchObject({ at: [0.5, 0.2], hp: 30, damagePerHit: 1 });
    expect(ringAngles(4)).toEqual([0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]);
    // Faster below half health.
    expect(bossTempo(czar, 0.8)).toBe(1);
    expect(bossTempo(czar, 0.49)).toBeLessThan(1);
  });

  it("raises the shield at 50% and 20%: 1 damage per hit until its 30 HP are gone", () => {
    const h = new BossHealth({ hp: 100, shield: czar.shield });
    expect(h.hit(49)).toMatchObject({ dealt: 49, shieldRaised: false });
    expect(h.hit(5)).toMatchObject({ dealt: 5, shieldRaised: true });
    expect([h.hp, h.shield]).toEqual([46, 30]);
    // Shielded: a 12-damage hit costs him 1 and the shield 12.
    expect(h.hit(12)).toMatchObject({ dealt: 1, shieldBroke: false });
    expect(h.hit(12)).toMatchObject({ dealt: 1, shieldBroke: false });
    expect(h.hit(12)).toMatchObject({ dealt: 1, shieldBroke: true });
    expect([h.hp, h.shield]).toEqual([43, 0]);
    // Full damage again, and the second shield at 20%.
    expect(h.hit(23)).toMatchObject({ dealt: 23, shieldRaised: true });
    expect(h.phases).toBe(2);
    h.hit(30);
    // No third shield; the last hit kills.
    expect(h.hit(15)).toMatchObject({ shieldRaised: false, dead: false });
    expect(h.hit(999)).toMatchObject({ dead: true });
    expect(h.hit(5)).toMatchObject({ dealt: 0, dead: false });
  });

  it("builds the boss map: a safe entry room joined by a gated corridor to a 25x21 arena with cover", () => {
    const layout = themeLayout(THEMES.office, tileset("office"));
    const d = generateBossRoom(layout);
    expect(d.rooms.map((r) => r.type)).toEqual(["start", "boss"]);
    expect(d.rooms.map((r) => r.id)).toEqual([0, 1]);
    expect(d.exit).toMatchObject({ type: "boss", w: 25, h: 21 });
    expect(d.doors.filter((x) => x.roomId === d.exit.id)).toHaveLength(2);
    // Every gate cell is floor, and the corridor joins the two rooms.
    for (const door of d.doors) expect(d.cells[door.y]?.[door.x]).toBe(Cell.Floor);
    for (let y = d.exit.cy; y <= d.start.cy; y++) expect(isWalkable(d.cells[y]?.[d.exit.cx])).toBe(true);
    const desks = d.props.filter((p) => p.layer === "object");
    expect(desks).toHaveLength(4);
    for (const p of desks) expect(p.name).toBe("desk");
    const boss = bossMapDef(getLevel(1));
    expect(boss).toMatchObject({ theme: "office", vendorChance: 0, combatRooms: [0, 0] });
    expect(hasNextLevel(1)).toBe(false);
  });

  it("finishes the skills: Cheese Wall 4s on a 10s cooldown, and both fighters can dash", () => {
    expect(getCharacter("cheese").skill).toMatchObject({ id: "cheese_wall", durationMs: 4000, cooldownMs: 10000 });
    expect(getCharacter("waffle").skill).toMatchObject({ id: "shadow_dash", durationMs: 220, cooldownMs: 3000 });
    expect(getCharacter("crusader").skill).toMatchObject({ id: "shadow_dash", durationMs: 240, cooldownMs: 2800 });
    expect(CHEESE_WALL.widthTiles).toBe(3);
    // A bullet is stopped near the wall's line, not past its ends.
    const a = { x: 0, y: 0 }, b = { x: 192, y: 0 };
    expect(distToSegment({ x: 96, y: 10 }, a, b)).toBe(10);
    expect(distToSegment({ x: 222, y: 40 }, a, b)).toBe(50);
    expect(distToSegment({ x: -30, y: 0 }, a, b)).toBe(30);
  });

  it("reads the joystick: nothing in the dead zone, full tilt at the ring, never more", () => {
    expect(stickVector(0, 0, 56)).toEqual({ x: 0, y: 0 });
    expect(stickVector(5, 0, 56)).toEqual({ x: 0, y: 0 });
    expect(stickVector(56, 0, 56)).toEqual({ x: 1, y: 0 });
    expect(stickVector(0, -500, 56)).toEqual({ x: 0, y: -1 });
    const d = stickVector(40, 40, 56);
    expect(d.x).toBeCloseTo(d.y);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
    expect(newPad()).toEqual({ active: false, x: 0, y: 0, fire: false, skill: false, use: false });
  });
});

describe("step 7: the Health Czar's final art", () => {
  const czar = getBoss("health_czar");
  if (!czar) throw new Error("health_czar is missing from the boss registry");
  const a = czar.sprite.anims;

  it("draws him at 1.5x the player's scale on his 192px cells", () => {
    expect(czar.sprite.scale).toBeCloseTo(CHARACTER_SCALE * 1.5 * (128 / 192), 6);
  });

  it("uses the owner's per-frame durations, in every direction", () => {
    for (const dir of ["S", "SE", "E", "NE", "N", "NW", "W", "SW"]) {
      expect(a[`attack_stamp_${dir}`]?.durations).toEqual([180, 260, 200, 90, 110, 160]);
      expect(a[`attack_paper_${dir}`]?.durations).toEqual([180, 260, 200, 90, 110, 160]);
      expect(a[`attack_charge_${dir}`]?.durations).toEqual([160, 300, 120, 100, 100, 160]);
    }
    for (const dir of ["S", "E", "N", "W"]) {
      expect(a[`hurt_${dir}`]?.durations).toEqual([70, 90, 90, 120]);
      expect(a[`death_${dir}`]?.durations).toEqual([120, 120, 140, 120, 160, 140, 200, 400]);
    }
    expect(a["idle_S"]).toEqual({ start: 192, frames: 4, fps: 6, loop: true });
    expect(a["walk_S"]).toEqual({ start: 224, frames: 8, fps: 10, loop: true });
  });

  it("marks the frames gameplay waits for", () => {
    expect(czar.sprite.events).toEqual({
      attack_stamp: { windupEnd: 2, impact: 3, shockwave: 4 },
      attack_paper: { windupEnd: 2, release: 3 },
      attack_charge: { windupEnd: 1, dashStart: 2, dashEnd: 4 },
    });
    expect(czar.patterns.ring.slamRadiusTiles).toBe(2.5);
  });

  it("times an animation from its frame durations, or from its fps without them", () => {
    const stamp = a["attack_stamp_S"];
    const charge = a["attack_charge_S"];
    const idle = a["idle_S"];
    if (!stamp || !charge || !idle) throw new Error("missing animations");
    expect(animMs(stamp)).toBe(1000);
    // The slam lands 640ms in, the ring leaves 730ms in; the dash starts 460ms in.
    expect(msUntilFrame(stamp, 3)).toBe(640);
    expect(msUntilFrame(stamp, 4)).toBe(730);
    expect(msUntilFrame(charge, 2)).toBe(460);
    expect(msUntilFrame(charge, 0)).toBe(0);
    expect(frameDurations(idle)).toHaveLength(4);
    expect(animMs(idle)).toBeCloseTo(4000 / 6, 6);
    // A durations list of the wrong length is ignored.
    expect(frameDurations({ start: 0, frames: 2, fps: 10, loop: false, durations: [50] })).toEqual([100, 100]);
  });

  it("aims a paper fan evenly around the player's direction", () => {
    expect(fanAngles(1, 1, 60)).toEqual([1]);
    const fan = fanAngles(5, 0, 60);
    expect(fan).toHaveLength(5);
    expect(fan[0]).toBeCloseTo(-Math.PI / 6, 6);
    expect(fan[2]).toBeCloseTo(0, 6);
    expect(fan[4]).toBeCloseTo(Math.PI / 6, 6);
  });

  it("he is the boss of every level unless its entry names another", () => {
    expect(DEFAULT_BOSS).toEqual({ id: "health_czar", theme: "office" });
    expect(levelBoss({})).toEqual(DEFAULT_BOSS);
    expect(levelBoss({ boss: { id: "someone_else", theme: "swamp" } })).toEqual({ id: "someone_else", theme: "swamp" });
  });
});

describe("step 3: aiming, held weapons and auto-aim", () => {
  const open = () => false;

  it("auto-aim picks the nearest target in range that can be seen", () => {
    const from = { x: 0, y: 0 };
    const targets = [{ x: 300, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 200 }];
    expect(pickTarget(from, targets, 7 * 64, () => true)).toBe(1);
    // The nearest one is behind a wall: the next nearest is taken instead.
    expect(pickTarget(from, targets, 7 * 64, (t) => t.x !== 100)).toBe(2);
    // Nothing within 7 tiles, or nothing in sight: no lock.
    expect(pickTarget(from, [{ x: 7 * 64 + 1, y: 0 }], 7 * 64, () => true)).toBe(-1);
    expect(pickTarget(from, targets, 7 * 64, () => false)).toBe(-1);
  });

  it("a wall between two points blocks the line of sight and stops a ray", () => {
    const wall = (x: number) => x >= 96 && x < 128;
    expect(hasLineOfSight(open, { x: 0, y: 0 }, { x: 300, y: 0 })).toBe(true);
    expect(hasLineOfSight(wall, { x: 0, y: 0 }, { x: 300, y: 0 })).toBe(false);
    expect(hasLineOfSight(wall, { x: 0, y: 0 }, { x: 60, y: 0 })).toBe(true);
    const d = rayDistance(wall, { x: 0, y: 0 }, 0, 500);
    expect(d).toBeGreaterThanOrEqual(88);
    expect(d).toBeLessThanOrEqual(96);
    expect(rayDistance(open, { x: 0, y: 0 }, 0, 500)).toBe(500);
  });

  it("the held weapon flips when aiming left and turns around its grip", () => {
    expect(isFlipped(0)).toBe(false);
    expect(isFlipped(Math.PI)).toBe(true);
    expect(isFlipped(Math.PI * 0.75)).toBe(true);
    expect(isFlipped(-Math.PI / 4)).toBe(false);
    // The grip becomes the sprite's origin; flipped, it mirrors top to bottom.
    expect(gripOrigin({ x: 16, y: 40 }, 64, 64, false)).toEqual({ x: 0.25, y: 0.625 });
    expect(gripOrigin({ x: 16, y: 40 }, 64, 64, true)).toEqual({ x: 0.25, y: 0.375 });
  });

  it("the muzzle point follows the aim, the same distance from the grip in every direction", () => {
    const grip = { x: 10, y: 30 }, muzzle = { x: 50, y: 30 };
    const right = gripOffset(grip, muzzle, 0, 0.5);
    expect(right.x).toBeCloseTo(20, 5);
    expect(right.y).toBeCloseTo(0, 5);
    const down = gripOffset(grip, muzzle, Math.PI / 2, 0.5);
    expect(down.x).toBeCloseTo(0, 5);
    expect(down.y).toBeCloseTo(20, 5);
    const left = gripOffset(grip, muzzle, Math.PI, 0.5);
    expect(left.x).toBeCloseTo(-20, 5);
    expect(Math.hypot(left.x, left.y)).toBeCloseTo(20, 5);
    // A muzzle above the grip line stays above it when the gun is flipped to aim left.
    const raised = gripOffset(grip, { x: 50, y: 20 }, Math.PI, 0.5);
    expect(raised.y).toBeLessThan(0);
  });

  it("energy cost follows the weapon and the run's cost multiplier; melee is free", () => {
    const smg = getWeapon("smg"), bat = getWeapon("baseball_bat");
    if (!smg || !bat) throw new Error("missing weapons");
    expect(energyCost(bat)).toBe(0);
    expect(energyCost(smg)).toBe(smg.energyCost);
    expect(energyCost(smg, 0.5)).toBeLessThanOrEqual(smg.energyCost);
    expect(canFire(smg, smg.energyCost)).toBe(true);
    expect(canFire(smg, smg.energyCost - 1)).toBe(false);
  });

  it("a melee swing reaches only what is inside its arc and reach", () => {
    const me = { x: 0, y: 0 };
    expect(inArc(me, 0, { x: 50, y: 0 }, 80, 120)).toBe(true);
    expect(inArc(me, 0, { x: 50, y: 40 }, 80, 120)).toBe(true);
    expect(inArc(me, 0, { x: -50, y: 0 }, 80, 120)).toBe(false);
    expect(inArc(me, 0, { x: 120, y: 0 }, 80, 120)).toBe(false);
    // A wide target is reached when its edge is inside the swing.
    expect(inArc(me, 0, { x: 100, y: 0 }, 80, 120, 24)).toBe(true);
  });

  it("extra pellets add to a volley and a spread of one shot stays on the aim line", () => {
    expect(pelletCount(6, 0)).toBe(6);
    expect(pelletCount(6, 2)).toBe(8);
    // A single-shot weapon stays single.
    expect(pelletCount(1, 2)).toBe(1);
    expect(shotAngles(1.2, 0, 1, () => 0.5)).toEqual([1.2]);
  });
});
