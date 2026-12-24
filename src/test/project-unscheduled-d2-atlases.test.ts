import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getCharacter } from "@/games/project-unscheduled/characters";
import { HAZARD_FRAMES } from "@/games/project-unscheduled/hazardAtlas";
import { getWeapon } from "@/games/project-unscheduled/weapons";
import { d2WeaponIdFor, WEAPON_ATLAS_ENTRIES, WEAPON_ATLAS_FRAMES } from "@/games/project-unscheduled/weaponsAtlas";

const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

describe("D2 hazard and weapon atlases", () => {
  it("ships the approved atlas bytes", () => {
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.png")).toBe("701c627957a49c3f84c85582d23d97819956a5c2c92c988de34c590466cde595");
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.json")).toBe("7f2ccf6400ba79346d2328cde01efe47a20cea85a84367105fb5f4ce4150d8d3");
    expect(sha("src/games/project-unscheduled/assets/weapons/weapons_atlas.png")).toBe("6098c8484decbd8b9eac9ef4ca6a9a19765007a95c80d16c3a972d71df378a04");
    expect(sha("src/games/project-unscheduled/assets/weapons/weapons_atlas.json")).toBe("cded7dba7bc22561fb28485c48a8d62130ce080470ccd1324d029991f0e40f4f");
  });

  it("lists every breakfast hazard and every signature weapon frame", () => {
    expect(Object.keys(HAZARD_FRAMES).sort()).toEqual([
      "espresso_tank", "grease_fryer", "syrup_barrel_explosive", "toaster_mine", "waffle_griddle_trap", "whipped_cream_canister",
    ]);
    expect(Object.keys(WEAPON_ATLAS_FRAMES)).toHaveLength(24);
    expect(WEAPON_ATLAS_ENTRIES["sunnyside_shinobi"]).toMatchObject({ dualWield: true, offhandFrame: "sunnyside_shinobi_offhand" });
    expect(WEAPON_ATLAS_ENTRIES["labcoat_waffle"]?.frames).toEqual(["labcoat_waffle_0", "labcoat_waffle_1", "labcoat_waffle_2", "labcoat_waffle_3"]);
  });

  it("wires each D2 weapon onto a playable character", () => {
    expect(getCharacter("syrup").signatureWeapon).toBe("syrup");
    expect(getCharacter("twat_waffler").signatureWeapon).toBe("labcoat_waffle");
    expect(d2WeaponIdFor("milk_wizard")).toBe("milk_wizard");
    for (const id of Object.keys(WEAPON_ATLAS_ENTRIES)) expect(getWeapon(id)?.signature, id).toBe(true);
  });
});
