import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GameClock, MAX_STEP_MS } from "@/games/project-unscheduled/clock";
import { SWEEP_STEP, sweepSteps } from "@/games/project-unscheduled/combat/sweep";
import { ARMOR_REGEN_DELAY_MS } from "@/games/project-unscheduled/config";
import { stageCard } from "@/games/project-unscheduled/levels";
import { RunState } from "@/games/project-unscheduled/run";
import { applyUpgrades } from "@/games/project-unscheduled/upgrades";

const ROOT = "src/games/project-unscheduled";
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : path.endsWith(".ts") ? [path] : [];
  });

describe("the game clock", () => {
  it("starts at 0, moves only when advanced, and never jumps more than one capped step", () => {
    const clock = new GameClock();
    expect(clock.now).toBe(0);
    clock.advance(16);
    clock.advance(0);
    clock.advance(-5);
    expect(clock.now).toBe(16);
    clock.advance(60_000);
    expect(clock.now).toBe(16 + MAX_STEP_MS);
  });

  it("runs a timer once, on played time, earliest first", () => {
    const clock = new GameClock();
    const ran: string[] = [];
    clock.after(50, () => ran.push("late"));
    clock.after(20, () => ran.push("early"));
    clock.advance(16);
    expect(ran).toEqual([]);
    clock.advance(40);
    expect(ran).toEqual(["early", "late"]);
    clock.advance(100);
    expect(ran).toEqual(["early", "late"]);
  });

  it("lets a timer start another, and forgets every timer when the map is torn down", () => {
    const clock = new GameClock();
    let shots = 0;
    clock.after(10, () => { shots++; clock.after(10, () => { shots++; }); });
    clock.advance(10);
    expect(shots).toBe(1);
    clock.advance(10);
    expect(shots).toBe(2);
    clock.after(10, () => { shots++; });
    clock.clear();
    clock.advance(50);
    expect(shots).toBe(2);
    expect(clock.pending).toBe(0);
  });

  it("is the only time gameplay code reads: nothing looks at Phaser's scene or loop time", () => {
    const offenders = sources(ROOT).filter((path) => /\btime\.now\b|\bloop\.time\b|\bgame\.getTime\(/.test(readFileSync(path, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("is not patched into Phaser's own clock any more", () => {
    expect(readFileSync(`${ROOT}/scenes/GameScene.ts`, "utf8")).not.toMatch(/clock\.update\s*=|useSceneClock/);
  });
});

describe("carrying a run to the next map", () => {
  const stats = applyUpgrades({ maxHp: 6, maxArmor: 5, maxEnergy: 180, speed: 150, startingWeapon: "pistol" }, {});

  it("drops leftover invulnerability, because the next map's clock starts again at 0", () => {
    const run = new RunState(stats);
    run.setInvulnerable(95_000, 60_000);
    run.startMap();
    expect(run.isInvulnerable(0)).toBe(false);
    expect(run.damage(1, 10)).toBe("hurt");
  });

  it("lets missing armor come back after the usual delay on the new map", () => {
    const run = new RunState(stats);
    run.damage(2, 80_000);
    run.startMap();
    expect(run.tick(ARMOR_REGEN_DELAY_MS - 1)).toBe(false);
    expect(run.tick(ARMOR_REGEN_DELAY_MS)).toBe(true);
    expect(run.armor).toBe(4);
  });
});

describe("stage cards", () => {
  it("names the stage and where it is", () => {
    expect(stageCard(1, 1, "Swamp")).toBe("1-2 · SWAMP");
    expect(stageCard(1, "boss", "The Health Czar")).toBe("1-BOSS · THE HEALTH CZAR");
  });
});

describe("fast bullets", () => {
  it("are checked at least every 12px of travel, so none can jump a 16px-radius target", () => {
    expect(SWEEP_STEP).toBeLessThanOrEqual(16);
    expect(sweepSteps(0)).toBe(1);
    expect(sweepSteps(12)).toBe(1);
    expect(sweepSteps(13)).toBe(2);
    // The fastest shot at a slow 20 frames a second.
    expect(sweepSteps(1100 / 20)).toBe(5);
  });
});
