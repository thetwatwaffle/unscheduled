import { describe, expect, it } from "vitest";
import { heroById, HEROES, weaponById, WEAPONS } from "./roster";
import {
  angDiff,
  bounceTargets,
  canAttack,
  dir8,
  inSwing,
  lootPool,
  scoreRun,
  snapScroll,
  takeHit,
  weaponFrame,
} from "./rules";

describe("getting hit", () => {
  it("uses armor before health", () => {
    expect(takeHit(6, 5, 2)).toEqual({ hp: 6, armor: 3 });
    expect(takeHit(6, 1, 3)).toEqual({ hp: 4, armor: 0 });
  });
  it("never goes below zero health", () => expect(takeHit(1, 0, 9)).toEqual({ hp: 0, armor: 0 }));
});

describe("weapons", () => {
  it("needs enough energy", () => {
    const rail = weaponById("cheese_railgun");
    expect(canAttack(rail.cost, rail)).toBe(true);
    expect(canAttack(rail.cost - 1, rail)).toBe(false);
    expect(canAttack(0, weaponById("egg_katana"))).toBe(true);
  });
  it("bounces the waffle laser to one other enemy for half damage", () => {
    const [bounce] = weaponById("waffle_laser").onHit;
    expect(bounce).toMatchObject({ kind: "chain", targets: 1, damageMult: 0.5 });
  });
  it("bounces to the nearest living enemy, never back to the one just hit", () => {
    const foe = (x: number, dead = false) => ({ x, y: 0, dead });
    const [hit, dead, near, mid, far] = [foe(0), foe(5, true), foe(20), foe(40), foe(500)];
    const all = [far, mid, hit, dead, near];
    expect(bounceTargets(hit, all, 90, 1)).toEqual([near]);
    expect(bounceTargets(hit, all, 90, 9)).toEqual([near, mid]);
    expect(bounceTargets(hit, all, 90, 1, (_, q) => q !== near)).toEqual([mid]);
  });
  it("syrup slows and keeps hurting", () =>
    expect(weaponById("syrup_blaster").onHit[0]).toMatchObject({
      kind: "status",
      status: "syruped",
    }));
  it("swings only at what is in front, or touching", () => {
    const hero = { x: 0, y: 0 };
    expect(inSwing(hero, 0, 34, 130, { x: 30, y: 0 }, 5)).toBe(true);
    expect(inSwing(hero, 0, 34, 130, { x: -30, y: 0 }, 5)).toBe(false);
    expect(inSwing(hero, 0, 34, 130, { x: -5, y: 0 }, 5)).toBe(true);
    expect(inSwing(hero, 0, 34, 130, { x: 60, y: 0 }, 5)).toBe(false);
  });
  it("shows the right picture while charging, firing and resting", () => {
    const bow = weaponById("cinnamon_bow");
    expect(weaponFrame(bow, 1000, 1000, -1e9)).toBe(1);
    expect(weaponFrame(bow, 1299, 1000, -1e9)).toBe(3);
    expect(weaponFrame(bow, 1350, null, 1300)).toBe(4);
    expect(weaponFrame(bow, 5000, null, 1300)).toBe(0);
  });
  it("never drops a weapon you already carry", () => {
    expect(lootPool(["milk_staff", "egg_katana"]).map((w) => w.id)).not.toContain("milk_staff");
    expect(lootPool([])).toHaveLength(WEAPONS.length);
  });
});

describe("heroes", () => {
  it("has thirteen, each with a unique id", () =>
    expect(new Set(HEROES.map((h) => h.id)).size).toBe(13));
  it("gives each confirmed hero their own weapon", () => {
    expect(Object.fromEntries(HEROES.flatMap((h) => (h.weapon ? [[h.id, h.weapon]] : [])))).toEqual(
      {
        waffler: "waffle_laser",
        milk: "milk_staff",
        syrup: "syrup_blaster",
        cinnamon: "cinnamon_bow",
        cheese: "cheese_railgun",
        bambi: "bacon_blaster",
        coffee: "espresso_blaster",
        egg: "egg_katana",
      },
    );
    expect(heroById("orange").weapon).toBeNull();
  });
});

describe("maths", () => {
  it("finds the short way round a circle", () =>
    expect(angDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(-0.2));
  it("maps angles to eight directions", () =>
    expect([Math.PI / 2, 0, -Math.PI / 2, Math.PI].map(dir8)).toEqual([0, 2, 4, 6]));
  it("puts level pixels exactly on screen pixels", () => {
    for (const [centre, size, zoom] of [
      [100.37, 845, 3],
      [51.9, 390, 2],
      [7.77, 1171, 5],
    ] as const) {
      const left = (0 - snapScroll(centre, size, zoom) - size / 2) * zoom + size / 2;
      expect(Math.abs(left - Math.round(left))).toBeLessThan(1e-6);
    }
  });
  it("scores a win above the same run lost", () => {
    const run = { level: 3, coins: 10, defeated: 20 };
    expect(scoreRun({ ...run, won: false })).toBe(1100 + 2 * 500);
    expect(scoreRun({ ...run, won: true })).toBe(1100 + 3 * 500);
  });
});
