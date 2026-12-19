import { describe, expect, it } from "vitest";
import { getBoss } from "@/games/project-unscheduled/bosses";
import { buildAnimSpecs, CHARACTERS, getCharacter, VOICE_EVENTS } from "@/games/project-unscheduled/characters";
import { rollWeapon } from "@/games/project-unscheduled/combat/loot";
import { applyPickup, rollBonus } from "@/games/project-unscheduled/combat/pickups.rules";
import { chargesEnergy, shotMods } from "@/games/project-unscheduled/combat/rules";
import { getStatus, StatusSet, STATUSES } from "@/games/project-unscheduled/combat/status";
import { ENERGY_REGEN } from "@/games/project-unscheduled/config";
import { getHazard, HAZARDS, inPuddle } from "@/games/project-unscheduled/hazards";
import { ENEMIES, getEnemy } from "@/games/project-unscheduled/enemies";
import { PassiveTimer } from "@/games/project-unscheduled/passives";
import { RunState } from "@/games/project-unscheduled/run";
import { selectLayout } from "@/games/project-unscheduled/hud/selectLayout";
import { eventsAt, getSummon, SUMMONS } from "@/games/project-unscheduled/summons";
import { applyUpgrades } from "@/games/project-unscheduled/upgrades";
import { getWeapon, WEAPONS } from "@/games/project-unscheduled/weapons";

const must = <T,>(v: T | undefined): T => {
  if (v === undefined) throw new Error("missing");
  return v;
};

describe("the roster", () => {
  it("has the 11 named characters with the owner's display names, then the ten temporary ones; rasta keeps its id", () => {
    expect(CHARACTERS.slice(0, 11).map((c) => c.name)).toEqual(["Kryptic", "Professor Provolone", "JayDaRasta", "Twat Waffler", "S.Y.R.U.P.", "TRS Mad Scientist", "Ghillie", "Sea Monster", "Rasta Ninja", "Lab Girl", "Funky Skunky"]);
    expect(getCharacter("rasta").name).toBe("JayDaRasta");
    expect(getCharacter("tentacle_sorcerer").name).toBe("Sea Monster");
    expect(getCharacter("labcoat").name).toBe("Lab Girl");
  });

  it("gives everyone a signature weapon that is never dropped or sold, voice slots, portraits and 36 animations", () => {
    for (const c of CHARACTERS) {
      const w = must(getWeapon(c.signatureWeapon));
      // Characters without a weapon of their own start with a machine gun or a shotgun.
      if (!w.signature) expect(["smg", "assault_rifle", "shotgun"], c.id).toContain(w.id);
      expect(w.energyCost, c.id).toBeLessThanOrEqual(1);
      expect(Object.keys(c.voices).sort()).toEqual([...VOICE_EVENTS].sort());
      const temporary = c.id.startsWith("character_");
      expect(c.portrait).toBe(temporary ? null : `hero_${c.id}_portrait`);
      expect(c.hudHead).toBe(temporary ? null : `hero_${c.id}_hud`);
      expect(buildAnimSpecs(c), c.id).toHaveLength(36);
    }
    for (const w of WEAPONS.filter((x) => x.signature)) expect(w.dropSources).toMatchObject({ chests: [], vendor: false, weight: 0 });
  });

  it("reads roster-pack sheets from the manifest's frame blocks", () => {
    const spec = (id: string, key: string) => buildAnimSpecs(getCharacter(id)).find((s) => s.key === `${id}:${key}`);
    expect(spec("labcoat", "idle_S")).toMatchObject({ start: 112, end: 115, fps: 6, loop: true });
    expect(spec("ghillie", "run_E")).toMatchObject({ start: 160, end: 167 });
    expect(spec("syrup", "hit_E")).toMatchObject({ start: 100, end: 103, loop: false });
  });

  it("the passives follow the spec: who has one, how often, how hard", () => {
    const p = (id: string) => getCharacter(id).passive;
    expect(p("kryptic")).toMatchObject({ kind: "summon", summon: "demon", everyMs: 30000, hits: 2, mult: 3 });
    expect(p("tentacle_sorcerer")).toMatchObject({ kind: "summon", summon: "sea_monster", everyMs: 30000, hits: 1, mult: 2 });
    expect(p("labcoat")).toMatchObject({ kind: "summon", summon: "black_cat", everyMs: 6000, hits: 3, mult: 2 });
    expect(p("rasta")).toMatchObject({ kind: "selfBuff", status: "smoked", everyMs: 30000, durationMs: 10000 });
    expect(p("funky_skunky")).toMatchObject({ kind: "aura", status: "poisoned", everyMs: 30000, durationMs: 15000 });
    for (const c of CHARACTERS) if (c.passive?.kind === "summon") expect(getSummon(c.passive.summon), c.id).toBeDefined();
  });
});

describe("signature weapon hooks", () => {
  it("the spec's numbers are in the registry", () => {
    expect(must(getWeapon("waffle_laser")).onHit).toEqual([expect.objectContaining({ kind: "chain", targets: 1, damageMult: 0.5 })]);
    expect(must(getWeapon("waffle_laser"))).toMatchObject({ autoTarget: true, projectile: { beam: true } });
    expect(must(getWeapon("syrup_gun")).onHit).toEqual([expect.objectContaining({ kind: "status", status: "sticky" })]);
    expect(must(getWeapon("plasma_gun"))).toMatchObject({ burst: { count: 3 }, onHit: [expect.objectContaining({ status: "confused", cooldownMs: 30000 })] });
    expect(must(getWeapon("ghillie_sniper_rifle")).onHit).toEqual([expect.objectContaining({ kind: "nthShotCrit", every: 5, mult: 3, label: "HEADSHOT" })]);
    expect(must(getWeapon("ninja_stars")).onHit).toEqual([expect.objectContaining({ kind: "orbitHits", every: 10, hits: 5 })]);
    expect(must(getWeapon("cheese_cannon")).onHit).toEqual([expect.objectContaining({ status: "cheesed" }), expect.objectContaining({ status: "greased", cooldownMs: 30000 })]);
    expect(STATUSES["sticky"]).toMatchObject({ speedMult: 0.3, durationMs: 4000, effects: ["slow", "dot"] });
    expect(STATUSES["confused"]).toMatchObject({ durationMs: 2000 });
    expect(STATUSES["greased"]).toMatchObject({ durationMs: 3000, effects: ["disarmed", "slide"] });
  });

  it("every 5th sniper shot is a 3x headshot; every 10th star orbits", () => {
    const rifle = must(getWeapon("ghillie_sniper_rifle")), stars = must(getWeapon("ninja_stars"));
    expect([1, 2, 3, 4, 5, 6, 10].map((n) => shotMods(rifle, n).mult)).toEqual([1, 1, 1, 1, 3, 1, 3]);
    expect(shotMods(rifle, 5).label).toBe("HEADSHOT");
    expect(shotMods(rifle, 4).label).toBeNull();
    expect([9, 10, 11, 20].map((n) => shotMods(stars, n).orbit?.hits ?? 0)).toEqual([0, 5, 0, 5]);
    expect(shotMods(must(getWeapon("pistol")), 5)).toEqual({ mult: 1, label: null, orbit: null, sound: null });
  });

  it("beams pay their energy only every few ticks", () => {
    const laser = must(getWeapon("waffle_laser"));
    expect(laser.energyEvery).toBe(5);
    expect([1, 2, 3, 4, 5, 6, 10].map((n) => chargesEnergy(laser, n))).toEqual([false, false, false, false, true, false, true]);
    expect(chargesEnergy(must(getWeapon("pistol")), 1)).toBe(true);
  });
});

describe("status effects", () => {
  const sticky = must(getStatus("sticky")), poisoned = must(getStatus("poisoned")), greased = must(getStatus("greased"));

  it("a slow cuts speed for its duration, then ends", () => {
    const s = new StatusSet();
    expect(s.speedMult(0)).toBe(1);
    s.apply(sticky, 1000);
    expect(s.has("slow", 1001)).toBe(true);
    expect(s.speedMult(2000)).toBeCloseTo(0.3);
    expect(s.speedMult(5001)).toBe(1);
    expect(s.has("slow", 5001)).toBe(false);
  });

  it("damage over time ticks on its interval, catches up after a long frame, and stops with the status", () => {
    const s = new StatusSet();
    s.apply(poisoned, 0);
    expect(s.tick(999)).toEqual([]);
    expect(s.tick(1000)).toEqual([{ amount: 1, color: poisoned.color }]);
    expect(s.tick(3500)[0]?.amount).toBe(2);
    // 15 s in total: 15 ticks, the last one on the final second.
    const rest = s.tick(60_000)[0]?.amount ?? 0;
    expect(1 + 2 + rest).toBe(15);
    expect(s.tick(61_000)).toEqual([]);
    expect(s.hasStatus("poisoned", 61_000)).toBe(false);
  });

  it("re-applying refreshes the timer instead of stacking", () => {
    const s = new StatusSet();
    s.apply(sticky, 0);
    s.apply(sticky, 3000);
    expect(s.left("sticky", 3000)).toBe(4000);
    expect(s.tick(3200).reduce((n, t) => n + t.amount, 0)).toBe(4);
  });

  it("greased disarms and slides; invisibility is its own effect; overlays come from the status", () => {
    const s = new StatusSet();
    s.apply(greased, 0);
    expect([s.has("disarmed", 100), s.has("slide", 100), s.has("confused", 100)]).toEqual([true, true, false]);
    expect(s.overlay(100)).toBe("overlay/greased");
    expect(s.overlay(3001)).toBeNull();
    const p = new StatusSet();
    p.apply(must(getStatus("smoked")), 0);
    expect(p.has("invisible", 9999)).toBe(true);
    expect(p.has("invisible", 10_000)).toBe(false);
  });
});

describe("timed passives", () => {
  it("fires on its cooldown, only when there is a target, and can be skipped ahead in dev", () => {
    const t = new PassiveTimer(must(getCharacter("kryptic").passive));
    expect(t.tryTrigger(1000, true)).toBe(false);
    expect(t.cooldownLeft(1000)).toBe(7000);
    // Ready but nobody to hit: it waits.
    expect(t.tryTrigger(9000, false)).toBe(false);
    expect(t.tryTrigger(9000, true)).toBe(true);
    expect(t.cooldownLeft(9000)).toBe(30000);
    expect(t.tryTrigger(20_000, true)).toBe(false);
    t.skip(20_000);
    expect(t.tryTrigger(20_000, true)).toBe(true);
  });

  it("an aura or a self-buff stays active for its duration", () => {
    const t = new PassiveTimer(must(getCharacter("funky_skunky").passive));
    t.skip(0);
    expect(t.tryTrigger(0, true)).toBe(true);
    expect([t.isActive(14_999), t.isActive(15_000)]).toEqual([true, false]);
  });

  it("summon sheets mark the frames their hits land on", () => {
    expect(SUMMONS.map((s) => s.id).sort()).toEqual(["black_cat", "demon", "gas_cloud", "sea_monster", "smoke_cloud"]);
    const demon = must(getSummon("demon"));
    expect(eventsAt(demon.anims["attack_S"], 2)).toContain("impact1");
    expect(eventsAt(demon.anims["attack_S"], 4)).toContain("impact2");
    expect(eventsAt(must(getSummon("sea_monster")).anims["attack_E"], 3)).toEqual(["impact"]);
    expect(eventsAt(must(getSummon("black_cat")).anims["attack_N"], 2)).toEqual(["hit"]);
    for (const s of SUMMONS) for (const e of s.hitEvents) expect(Object.values(s.anims).some((a) => a.events?.[e] !== undefined), `${s.id}:${e}`).toBe(true);
  });
});

describe("generous energy", () => {
  const run = () => new RunState(applyUpgrades({ maxHp: 6, maxArmor: 5, maxEnergy: 250, speed: 150, startingWeapon: "pistol" }, {}));

  it("comes back at about 5 a second once the room is clear", () => {
    const r = run();
    r.energy = 100;
    for (let t = 0; t < 2000; t += 16) r.regenEnergy(t, 16, true);
    expect(r.energy).toBeGreaterThanOrEqual(100 + ENERGY_REGEN.perSec * 2 - 1);
    expect(r.energy).toBeLessThanOrEqual(100 + ENERGY_REGEN.perSec * 2 + 1);
  });

  it("in a fight it waits until nothing has been fired for 3 seconds, and never overfills", () => {
    const r = run();
    r.energy = 100;
    r.noteFired(1000);
    expect(r.regenEnergy(3999, 1000, false)).toBe(false);
    expect(r.energy).toBe(100);
    expect(r.regenEnergy(4000, 1000, false)).toBe(true);
    expect(r.energy).toBe(105);
    r.energy = 249;
    r.regenEnergy(10_000, 5000, true);
    expect(r.energy).toBe(250);
  });

  it("warns at 25%", () => {
    const r = run();
    r.energy = 63;
    expect(r.energyLow).toBe(false);
    r.energy = 62;
    expect(r.energyLow).toBe(true);
  });

  it("every enemy drops energy", () => {
    for (const e of ENEMIES) expect(e.drops.energy[0], e.id).toBeGreaterThanOrEqual(1);
  });
});

describe("enemy sheets", () => {
  it("the Field Agent and the Shotgun Agent fire on attack frame 1; the shotgun is 5-7 pellets in about 30 degrees", () => {
    expect(must(getEnemy("field_agent")).sprite.fireFrame).toBe(1);
    const sg = must(getEnemy("shotgun_agent"));
    expect(sg.sprite).toMatchObject({ fireFrame: 1, url: "/game/project-unscheduled/enemies/shotgun_agent.png" });
    expect(sg.sprite.anims["attack_S"]).toMatchObject({ start: 0, frames: 3 });
    // The death animation ends on its corpse frame, the 4th (index 3).
    expect(sg.sprite.anims["death_S"]).toMatchObject({ start: 24, frames: 4, loop: false });
    expect(sg.attack?.count).toBeGreaterThanOrEqual(5);
    expect(sg.attack?.count).toBeLessThanOrEqual(7);
    expect(sg.attack?.spreadDeg).toBe(30);
  });
});

describe("character select paging", () => {
  it("fits 11 cards on a desktop page and pages them on phones", () => {
    expect(selectLayout(1280, 800, 11)).toMatchObject({ wide: true, pages: 1 });
    const phone = selectLayout(390, 844, 11);
    expect(phone.wide).toBe(false);
    expect(phone.pages).toBeGreaterThan(1);
    expect(phone.perPage * phone.pages).toBeGreaterThanOrEqual(11);
    const landscape = selectLayout(844, 390, 11);
    expect(landscape.perPage * landscape.pages).toBeGreaterThanOrEqual(11);
  });
});

describe("pack 2 weapons", () => {
  it("adds 4 loot-box guns, 3 loot-box melee, 3 boss/rare guns and 2 boss/rare melee with the pack's grip and muzzle points", () => {
    const lootbox = ["nail_gun", "cryo_gun", "flare_gun", "booster_blaster", "spiked_sledge", "neon_kanabo", "bo_staff"];
    const rare = ["golden_waffle_railgun", "riot_grenade_launcher", "redacted_file_shredder_cannon", "neon_katana"];
    for (const id of lootbox) {
      const w = must(getWeapon(id));
      expect(w.dropSources.chests, id).toEqual(["wood", "silver", "gold"]);
      expect(w.dropSources.vendor, id).toBe(true);
    }
    for (const id of rare) {
      const w = must(getWeapon(id));
      expect(w.dropSources.chests, id).toEqual(["gold", "boss"]);
      expect(w.dropSources.vendor, id).toBe(true);
      expect(w.price, id).toBeGreaterThanOrEqual(170);
    }
    expect(must(getWeapon("nail_gun")).sprite).toMatchObject({ grip: { x: 16, y: 42 }, muzzle: { x: 85, y: 19 } });
    expect(must(getWeapon("golden_waffle_railgun")).sprite).toMatchObject({ grip: { x: 22, y: 52 }, muzzle: { x: 126, y: 27 } });
    expect(must(getWeapon("bo_staff")).sprite).toMatchObject({ grip: { x: 40, y: 16 }, tip: { x: 126, y: 14 } });
  });

  it("follows the pack's projectile mapping and puddle procs", () => {
    const proj = (id: string) => must(getWeapon(id)).projectile;
    expect(proj("nail_gun")?.anim).toBe("proj/nail");
    expect(proj("cryo_gun")).toMatchObject({ anim: "proj/cryo_shard", puddle: "ice" });
    expect(proj("flare_gun")).toMatchObject({ anim: "proj/flare", puddle: "fire" });
    expect(proj("booster_blaster")?.anim).toBe("proj/booster_bolt");
    expect(proj("riot_grenade_launcher")).toMatchObject({ anim: "proj/grenade", puddle: "toxic" });
  });

  it("the rubber-stamp hammer only comes out of Dr. Schedule's chest", () => {
    const hammer = must(getWeapon("giant_rubber_stamp_hammer"));
    expect(hammer.dropSources).toMatchObject({ vendor: false, weight: 0 });
    expect(must(getBoss("health_czar")).chestWeapon).toBe("giant_rubber_stamp_hammer");
    expect(must(getBoss("health_czar")).name).toBe("Dr. Schedule");
    const rng = () => 0.5;
    for (let i = 0; i < 50; i++) expect(rollWeapon(rng, { level: 1, chest: "boss" })).not.toBe("giant_rubber_stamp_hammer");
  });
});

describe("floor hazards", () => {
  it("ice slows, fire burns and toxic poisons, each for a set time", () => {
    expect(must(getHazard("ice"))).toMatchObject({ status: "chilled" });
    expect(must(getHazard("fire"))).toMatchObject({ status: "burning" });
    expect(must(getHazard("toxic"))).toMatchObject({ status: "toxic" });
    expect(must(getStatus("chilled")).effects).toEqual(["slow"]);
    expect(must(getStatus("burning")).effects).toEqual(["dot"]);
    expect(must(getStatus("toxic")).effects).toEqual(["dot"]);
    for (const h of Object.values(HAZARDS)) {
      expect(h.durationMs, h.id).toBeGreaterThan(0);
      expect(getStatus(h.status), h.id).toBeDefined();
    }
  });

  it("only whoever stands inside the puddle is caught", () => {
    const ice = must(getHazard("ice"));
    expect(inPuddle(ice, 100, 100, 100, 100)).toBe(true);
    expect(inPuddle(ice, 100, 100, 100 + ice.radiusPx - 1, 100)).toBe(true);
    expect(inPuddle(ice, 100, 100, 100 + ice.radiusPx + 1, 100)).toBe(false);
    // It is shallower than it is wide.
    expect(inPuddle(ice, 100, 100, 100, 100 + ice.radiusPx - 1)).toBe(false);
  });
});

describe("bonus pickups", () => {
  const run = () => new RunState(applyUpgrades({ maxHp: 6, maxArmor: 5, maxEnergy: 250, speed: 150, startingWeapon: "pistol" }, {}));

  it("an ammo crate refills energy, an armor shard gives 2 armor, a keycard is kept", () => {
    const r = run();
    r.energy = 50;
    r.armor = 1;
    expect(applyPickup("ammo_crate", r, () => 0)).toBe(true);
    expect(r.energy).toBe(130);
    expect(applyPickup("armor_shard", r, () => 0)).toBe(true);
    expect(r.armor).toBe(3);
    expect(applyPickup("vendor_keycard", r, () => 0)).toBe(true);
    expect(r.keycards).toBe(1);
    expect(r.snapshot().keycards).toBe(1);
  });

  it("refills stay on the floor when there is nothing to refill", () => {
    const r = run();
    expect(applyPickup("ammo_crate", r, () => 0)).toBe(false);
    expect(applyPickup("armor_shard", r, () => 0)).toBe(false);
  });

  it("a mystery capsule gives one of its prizes", () => {
    const r = run();
    applyPickup("mystery_capsule", r, () => 0);
    expect(r.coins).toBe(6);
    r.energy = 100;
    applyPickup("mystery_capsule", r, () => 0.3);
    expect(r.energy).toBe(140);
  });

  it("drops follow their chances", () => {
    expect(rollBonus("chest", () => 0)).toEqual(["ammo_crate", "armor_shard", "vendor_keycard"]);
    expect(rollBonus("enemy", () => 0.99)).toEqual([]);
    expect(rollBonus("prop", () => 0.07)).toEqual(["mystery_capsule"]);
  });
});
