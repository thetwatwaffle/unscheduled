import { describe, expect, it } from "vitest";
import {
  BreakfastHazardSim,
  HAZARD,
  wafflePhaseAt,
} from "@/games/project-unscheduled/breakfastHazards";
import { TILE } from "@/games/project-unscheduled/config";
import { generateDungeon } from "@/games/project-unscheduled/dungeon/generator";
import { themeLayout } from "@/games/project-unscheduled/dungeon/themeLayout";
import { THEMES, type TilesetData } from "@/games/project-unscheduled/themes";
import { readFileSync } from "node:fs";

const tileset = (name: "city" | "office"): TilesetData =>
  (JSON.parse(readFileSync(`src/test/fixtures${THEMES[name].json}`, "utf8")) as { tileset: TilesetData }).tileset;

describe("breakfast kitchen hazards", () => {
  it("explosive maple barrels telegraph, blast, chain nearby hazards, and leave a sticky slow puddle", () => {
    const sim = new BreakfastHazardSim();
    const first = sim.addHazard("syrup_barrel_explosive", 100, 100, "a");
    const second = sim.addHazard("syrup_barrel_explosive", 100 + TILE, 100, "b");
    const foe = sim.addActor({ id: "foe", team: "enemy", x: 118, y: 108 });
    sim.hit(first.id, "bullet");
    expect(first.phase).toBe("telegraph");
    expect(foe.hp).toBe(10);
    sim.tick(HAZARD.syrup.telegraphMs);
    expect(first.phase).toBe("spent");
    expect(second.phase).toBe("spent");
    expect(foe.hp).toBeLessThan(10);
    const maple = sim.patches.find((p) => p.kind === "maple");
    expect(maple).toBeDefined();
    foe.x = maple!.x;
    foe.y = maple!.y;
    sim.tick(16);
    expect(foe.slow).toBe(HAZARD.syrup.slowMult);
  });

  it("espresso tanks hiss, then pop a scalding steam ring with knockback", () => {
    const sim = new BreakfastHazardSim();
    const tank = sim.addHazard("espresso_tank", 80, 80, "tank");
    const foe = sim.addActor({ id: "foe", team: "enemy", x: 96, y: 80 });
    sim.hit(tank.id, "bullet");
    expect(tank.phase).toBe("telegraph");
    sim.tick(HAZARD.espresso.delayMs - 20);
    expect(tank.phase).toBe("telegraph");
    expect(foe.hp).toBe(10);
    sim.tick(40);
    expect(tank.phase).toBe("spent");
    expect(foe.hp).toBe(10 - HAZARD.espresso.burnDamage);
    expect(Math.hypot(foe.vx, foe.vy)).toBeGreaterThan(0);
    expect(sim.patches.some((p) => p.kind === "steam")).toBe(true);
  });

  it("grease fryers spill a slick that ignites into a fire zone when shot", () => {
    const sim = new BreakfastHazardSim();
    const fryer = sim.addHazard("grease_fryer", 120, 120, "fryer");
    sim.hit(fryer.id, "bullet");
    expect(fryer.phase).toBe("spent");
    const slick = sim.patches.find((p) => p.kind === "grease");
    expect(slick).toBeDefined();
    sim.bulletAt(slick!.x, slick!.y, "bullet");
    expect(sim.patches.some((p) => p.kind === "fire")).toBe(true);
    const foe = sim.addActor({ id: "foe", team: "enemy", x: slick!.x, y: slick!.y });
    sim.tick(HAZARD.grease.fireEveryMs);
    expect(foe.hp).toBeLessThan(10);
  });

  it("waffle griddles cycle cool, warn, then sear only while active", () => {
    expect(wafflePhaseAt(0)).toBe("cool");
    expect(wafflePhaseAt(HAZARD.waffle.coolMs + 10)).toBe("warn");
    expect(wafflePhaseAt(HAZARD.waffle.coolMs + HAZARD.waffle.warnMs + 10)).toBe("active");
    const sim = new BreakfastHazardSim();
    const plate = sim.addHazard("waffle_griddle_trap", 64, 64, "waffle");
    const foe = sim.addActor({ id: "foe", team: "enemy", x: 64, y: 64 });
    sim.tick(HAZARD.waffle.coolMs - 20);
    expect(plate.wafflePhase).toBe("cool");
    expect(foe.hp).toBe(10);
    sim.tick(40);
    expect(plate.wafflePhase).toBe("warn");
    expect(foe.hp).toBe(10);
    sim.tick(HAZARD.waffle.warnMs);
    expect(plate.wafflePhase).toBe("active");
    expect(foe.hp).toBeLessThan(10);
  });

  it("toaster mines pop four toast shots when stepped on or shot", () => {
    const sim = new BreakfastHazardSim();
    const mine = sim.addHazard("toaster_mine", 200, 200, "mine");
    const walker = sim.addActor({ id: "walker", team: "player", x: 200, y: 200 });
    sim.stepActor(walker.id, 200, 200);
    expect(mine.phase).toBe("spent");
    expect(sim.shots).toHaveLength(4);
    const dirs = sim.shots.map((s) => `${Math.sign(s.vx)},${Math.sign(s.vy)}`).sort();
    expect(dirs).toEqual(["-1,0", "0,-1", "0,1", "1,0"]);

    const shot = new BreakfastHazardSim();
    const other = shot.addHazard("toaster_mine", 40, 40, "shot");
    shot.hit(other.id, "bullet");
    expect(shot.shots).toHaveLength(4);
  });

  it("whipped cream canisters rocket, bounce off walls, then leave a slowing foam cloud", () => {
    const wallX = 180;
    const sim = new BreakfastHazardSim((x) => x >= wallX);
    const can = sim.addHazard("whipped_cream_canister", 80, 80, "cream");
    sim.hit(can.id, "bullet");
    expect(can.rocketUntil).toBeGreaterThan(0);
    let bounced = false;
    let lastVx = can.rocketVx;
    for (let i = 0; i < 40; i++) {
      sim.tick(40);
      if (can.phase === "spent") break;
      if (Math.sign(can.rocketVx) !== Math.sign(lastVx) && can.rocketVx !== 0) bounced = true;
      lastVx = can.rocketVx;
    }
    expect(bounced || can.x < wallX).toBe(true);
    sim.tick(HAZARD.cream.bounceMs);
    expect(can.phase).toBe("spent");
    const foam = sim.patches.find((p) => p.kind === "foam");
    expect(foam).toBeDefined();
    const foe = sim.addActor({ id: "foe", team: "enemy", x: foam!.x, y: foam!.y });
    sim.tick(16);
    expect(foe.slow).toBe(HAZARD.cream.slowMult);
  });

  it("kitchen combat rooms keep D2 cover and add a playable hazard mix", () => {
    const layout = themeLayout(THEMES.city, tileset("city"));
    const d = generateDungeon(21, [7, 8], layout);
    const room = d.rooms.find((r) => r.type === "combat" && r.w === 14 && r.h === 12);
    expect(room).toBeDefined();
    const props = d.props.filter((p) => p.roomId === room!.id);
    expect(props.filter((p) => p.name === "syrup_barrel_regular" || p.name === "syrup_barrel" || p.name === "syrup_barrel_explosive").length).toBe(28);
    expect(props.some((p) => p.name === "syrup_barrel_explosive")).toBe(true);
    expect(props.some((p) => p.name === "espresso_tank")).toBe(true);
    expect(props.some((p) => p.name === "grease_fryer")).toBe(true);
    expect(props.some((p) => p.name === "waffle_griddle_trap")).toBe(true);
    expect(props.some((p) => p.name === "toaster_mine")).toBe(true);
    expect(props.some((p) => p.name === "whipped_cream_canister")).toBe(true);
    expect(props.some((p) => p.name === "espresso")).toBe(false);
  });
});
