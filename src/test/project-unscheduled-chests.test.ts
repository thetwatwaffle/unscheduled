import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHEST_ATLAS_ENTRIES, CHEST_ATLAS_FRAMES, CHEST_IDS } from "@/games/project-unscheduled/chestsAtlas";
import {
  beginOpen,
  chestFrameName,
  chestIdForBossVictory,
  chestIdForCombatClear,
  chestIdForRoom,
  chestScale,
  chestWalkRadius,
  closedChest,
  rewardPool,
  rollTreasureLoot,
  tickChest,
  CHEST_FRAME_MS,
  CHEST_OPEN_FRAMES,
  CHEST_TIER_SCALE,
  CHEST_WALK_RADIUS,
} from "@/games/project-unscheduled/chests";
import { FLOOR_TRAPS, SOLID_HAZARDS } from "@/games/project-unscheduled/breakfastHazards";
import { HAZARD_FRAMES } from "@/games/project-unscheduled/hazardAtlas";
import { hazardDrawSize } from "@/games/project-unscheduled/dungeon/hazardPaint";
import { TILE } from "@/games/project-unscheduled/config";
import { weaponHoldOffset, weaponKeepsUpright } from "@/games/project-unscheduled/weaponsAtlas";

const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

describe("D2 treasure chests", () => {
  it("ships the approved chest atlas bytes and 15 opening frames", () => {
    expect(sha("src/games/project-unscheduled/assets/chests/chests_atlas.png")).toBe("6eb184cf7de7a9943ec73f62dd023135c9d30ce0427486f1a20532c3371306b8");
    expect(sha("src/games/project-unscheduled/assets/chests/chests_atlas.json")).toBe("5d6fddc5e3f7f5bcde148225b473275faa75786ad66f06355bf001c3ea861550");
    expect(Object.keys(CHEST_ATLAS_FRAMES)).toHaveLength(15);
    for (const id of CHEST_IDS) {
      const entry = CHEST_ATLAS_ENTRIES[id];
      expect(entry?.frames).toHaveLength(5);
      const sizes = new Set(entry?.frames.map((name) => {
        const frame = CHEST_ATLAS_FRAMES[name];
        return `${frame?.w}x${frame?.h}`;
      }));
      expect(sizes.size).toBe(1);
    }
  });

  it("spawns the right chest for treasure, supply, combat clears, and the boss", () => {
    expect(chestIdForRoom("chest")).toBe("breakfast_special_chest");
    expect(chestIdForRoom("shop")).toBe("lunchbox_chest");
    expect(chestIdForRoom("combat")).toBeNull();
    expect(chestIdForCombatClear(false)).toBe("lunchbox_chest");
    expect(chestIdForCombatClear(true)).toBe("breakfast_special_chest");
    expect(chestIdForBossVictory()).toBe("grand_slam_chest");
  });

  it("plays frames 0 through 4 and then stays open", () => {
    let state = closedChest();
    expect(state).toEqual({ phase: "closed", frame: 0, openedAt: 0 });
    state = beginOpen(state, 1000);
    const seen = [state.frame];
    for (let i = 1; i <= CHEST_OPEN_FRAMES; i++) {
      state = tickChest(state, 1000 + i * CHEST_FRAME_MS);
      seen.push(state.frame);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 4]);
    expect(state.phase).toBe("open");
    expect(state.frame).toBe(4);
    const again = beginOpen(state, 5000);
    expect(again.phase).toBe("open");
    expect(tickChest(again, 9000).frame).toBe(4);
    expect(chestFrameName("lunchbox_chest", 4)).toBe("lunchbox_chest_4");
  });

  it("scales the three chests into small, medium, and large tiers", () => {
    expect(CHEST_TIER_SCALE).toEqual({
      lunchbox_chest: 0.80,
      breakfast_special_chest: 1.05,
      grand_slam_chest: 1.35,
    });
    expect(chestScale("lunchbox_chest")).toBeLessThan(chestScale("breakfast_special_chest"));
    expect(chestScale("breakfast_special_chest")).toBeLessThan(chestScale("grand_slam_chest"));
    expect(chestWalkRadius("lunchbox_chest")).toBeCloseTo(CHEST_WALK_RADIUS * 0.80);
    expect(chestWalkRadius("grand_slam_chest")).toBeCloseTo(CHEST_WALK_RADIUS * 1.35);
    expect(TILE * chestScale("lunchbox_chest")).toBeCloseTo(TILE * 0.80);
    expect(TILE * chestScale("grand_slam_chest")).toBeCloseTo(TILE * 1.35);
  });

  it("rolls each chest from its own reward pool", () => {
    expect(rewardPool("lunchbox_chest")).toEqual(["coins", "energy_orbs", "health_pickups", "armor_pickups"]);
    expect(rewardPool("breakfast_special_chest")).toEqual(["special_weapons", "rare_upgrades", "rare_perks"]);
    expect(rewardPool("grand_slam_chest")).toEqual(["boss_rewards", "legendary_loot", "special_weapons", "bonus_coins", "bonus_energy"]);

    const lunch = rollTreasureLoot("lunchbox_chest", () => 0.1);
    expect(lunch.weapon).toBe(false);
    expect(lunch.coins).toBeGreaterThan(0);
    expect(lunch.energy).toBeGreaterThan(0);
    expect(lunch.heart || lunch.armor).toBe(true);

    const special = rollTreasureLoot("breakfast_special_chest", () => 0.2);
    expect(special.weapon).toBe(true);
    expect(special.rareUpgrade).toBe(true);

    const slam = rollTreasureLoot("grand_slam_chest", () => 0.3);
    expect(slam.weapon).toBe(true);
    expect(slam.bonus).toBe(true);
    expect(slam.coins).toBeGreaterThanOrEqual(10);
    expect(slam.energy).toBeGreaterThanOrEqual(3);
  });
});

describe("updated kitchen hazard scale and floor traps", () => {
  it("ships the flush 16-bit floor-trap atlas", () => {
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.png")).toBe("8d1803b23106af38b96087665ebdacff55755acd977bb04c7d8d7bed3ed9aa15");
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.json")).toBe("065aeeee12abfaeaf31191e6cbb75e8ef61ea12d47c1db8712b3e92522fd1005");
    expect(HAZARD_FRAMES["grease_fryer"]).toMatchObject({ w: 96, h: 96, kind: "floor_trap" });
    expect(FLOOR_TRAPS.has("grease_fryer")).toBe(true);
    expect(SOLID_HAZARDS.has("grease_fryer")).toBe(false);
  });

  it("draws floor traps flush in one tile and standing hazards at barrel scale", () => {
    for (const name of ["waffle_griddle_trap", "toaster_mine", "grease_fryer"]) {
      const frame = HAZARD_FRAMES[name]!;
      expect(hazardDrawSize(name, frame)).toEqual({ w: TILE, h: TILE });
    }
    for (const name of ["syrup_barrel_explosive", "espresso_tank", "whipped_cream_canister", "syrup_barrel_regular"]) {
      const size = hazardDrawSize(name, HAZARD_FRAMES[name]!);
      expect(size.w).toBeLessThanOrEqual(TILE);
      expect(size.h).toBeLessThanOrEqual(86);
    }
  });

  it("points the spoon bowl forward and keeps the bow upright", () => {
    expect(weaponHoldOffset("milk_wizard")).toBeCloseTo(-Math.PI / 2);
    expect(weaponHoldOffset("cinnamon_roll_randy")).toBe(0);
    expect(weaponKeepsUpright("milk_wizard")).toBe(true);
    expect(weaponKeepsUpright("cinnamon_roll_randy")).toBe(true);
  });
});
