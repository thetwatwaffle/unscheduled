import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getCharacter } from "@/games/project-unscheduled/characters";
import { HAZARD_FRAMES } from "@/games/project-unscheduled/hazardAtlas";
import { getWeapon } from "@/games/project-unscheduled/weapons";
import {
  cinnamonArrowFrames,
  cinnamonFlightFrame,
  cinnamonImpactFrame,
  d2WeaponIdFor,
  weaponAttackStrip,
  WEAPON_ATLAS_ENTRIES,
  WEAPON_ATLAS_FRAMES,
} from "@/games/project-unscheduled/weaponsAtlas";

const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

describe("D2 hazard and weapon atlases", () => {
  it("ships the approved atlas bytes", () => {
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.png")).toBe("701c627957a49c3f84c85582d23d97819956a5c2c92c988de34c590466cde595");
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.json")).toBe("7f2ccf6400ba79346d2328cde01efe47a20cea85a84367105fb5f4ce4150d8d3");
    expect(sha("src/games/project-unscheduled/assets/weapons/weapons_atlas.png")).toBe("1ce461699fc526c498d286af71df1b76e04b47bb1afc770eeb85860e2290abc0");
    expect(sha("src/games/project-unscheduled/assets/weapons/weapons_atlas.json")).toBe("e36c54e7326b6563d6c4b311c3c4010ddeaa96e4b3dffc3754821736121f16f6");
  });

  it("lists every breakfast hazard and every signature weapon frame", () => {
    expect(Object.keys(HAZARD_FRAMES).sort()).toEqual([
      "espresso_tank", "grease_fryer", "syrup_barrel_explosive", "toaster_mine", "waffle_griddle_trap", "whipped_cream_canister",
    ]);
    expect(Object.keys(WEAPON_ATLAS_FRAMES)).toHaveLength(75);
    expect(WEAPON_ATLAS_ENTRIES["sunnyside_shinobi"]).toMatchObject({ dualWield: true, offhandFrame: "sunnyside_shinobi_offhand" });
    expect(WEAPON_ATLAS_ENTRIES["labcoat_waffle"]?.frames).toEqual(["labcoat_waffle_0", "labcoat_waffle_1", "labcoat_waffle_2", "labcoat_waffle_3"]);
    expect(WEAPON_ATLAS_ENTRIES["margaret_mozzarella"]?.frames).toHaveLength(5);
  });

  it("lists the upgraded attack strips and cinnamon arrow frames", () => {
    expect(weaponAttackStrip("milk_wizard")).toHaveLength(10);
    expect(weaponAttackStrip("bambi_bacon")).toHaveLength(5);
    expect(weaponAttackStrip("cinnamon_roll_randy")).toHaveLength(12);
    expect(weaponAttackStrip("sunnyside_shinobi", 1, "main")).toHaveLength(5);
    expect(weaponAttackStrip("sunnyside_shinobi", 2, "off")).toHaveLength(5);
    expect(weaponAttackStrip("sunnyside_shinobi", 1, "off")).toBeUndefined();
    const arrows = cinnamonArrowFrames();
    expect(arrows?.flight).toHaveLength(5);
    expect(arrows?.impact).toHaveLength(4);
    expect(cinnamonFlightFrame(0)).toBe("cinnamon_arrow_flight_0");
    expect(cinnamonImpactFrame(0)).toBe("cinnamon_arrow_impact_0");
    expect(cinnamonImpactFrame(1000)).toBe("cinnamon_arrow_impact_3");
    expect(getWeapon("cinnamon_roll_randy")?.projectile?.type).toBe("cinnamon_arrow");
  });

  it("wires each D2 weapon onto a playable character", () => {
    expect(getCharacter("syrup").signatureWeapon).toBe("syrup");
    expect(getCharacter("twat_waffler").signatureWeapon).toBe("labcoat_waffle");
    expect(d2WeaponIdFor("milk_wizard")).toBe("milk_wizard");
    for (const id of Object.keys(WEAPON_ATLAS_ENTRIES)) expect(getWeapon(id)?.signature, id).toBe(true);
  });
});
