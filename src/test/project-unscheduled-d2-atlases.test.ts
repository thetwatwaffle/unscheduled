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
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.png")).toBe("661c1e21b75d2b55b324b9dc0407f0d3bf9225f2c6b0f77b3f663dcaa0b586bc");
    expect(sha("src/games/project-unscheduled/assets/hazards/hazards_atlas.json")).toBe("8ab744a247ec2527ea48e5f7d6ed78c8c176d0e01dfb907e869fe118863a50c4");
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
