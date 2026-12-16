import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHARACTERS } from "@/games/waffle-dash/characters";
import { OUTFIT_PACK_PRICE_LABEL, OUTFIT_PACK_PRICE_USD, OUTFIT_SLOTS, PACK_CHARACTERS, ownsPack, parseOwnedPacks } from "@/games/waffle-dash/outfits";
import { vaultSectionTools } from "@/lib/vault-tools";

const migration = readFileSync("drizzle/migrations/0094_waffle_dash_outfit_packs.sql", "utf8");
const santaMigration = readFileSync("drizzle/migrations/0096_santa_no_outfit_pack.sql", "utf8");

describe("Waffle Dash outfit packs", () => {
  it("prices every pack at $9.99", () => {
    expect(OUTFIT_PACK_PRICE_USD).toBe(9.99);
    expect(OUTFIT_PACK_PRICE_LABEL).toBe("$9.99");
  });

  it("puts Xmas, Halloween, 4th of July and two custom outfits in a pack", () => {
    expect(OUTFIT_SLOTS.map((o) => o.name)).toEqual(["Xmas", "Halloween", "4th of July", "Custom 1", "Custom 2"]);
  });

  it("gives every regular character its own pack, but none to Santa", () => {
    const regularIds = CHARACTERS.filter((c) => c.id !== "santa-waffle").map((c) => c.id);
    expect(PACK_CHARACTERS.map((c) => c.id)).toEqual(regularIds);
    expect(PACK_CHARACTERS.some((c) => c.id === "santa-waffle")).toBe(false);
    for (const c of PACK_CHARACTERS) expect(santaMigration).toContain(`'${c.id}'`);
    const allowedIds = santaMigration.match(/_character_id <> ALL \(ARRAY\[([\s\S]*?)\]\)/)?.[1] ?? "";
    expect(allowedIds).not.toContain("'santa-waffle'");
  });

  it("lets only admins switch a pack, never during view-as, and gives browsers no write access", () => {
    expect(migration).toContain("NOT public.has_role(auth.uid(), 'admin')");
    expect(migration).toContain("public.current_session_is_view_as()");
    expect(migration).toContain("GRANT SELECT ON public.waffle_dash_outfit_packs TO authenticated");
    expect(migration).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*waffle_dash_outfit_packs TO authenticated/);
    expect(vaultSectionTools.admin).toContain("outfit-packs");
    expect(vaultSectionTools.mod).not.toContain("outfit-packs");
    expect(vaultSectionTools.staff).not.toContain("outfit-packs");
  });

  it("ignores malformed rows and unknown characters", () => {
    const packs = parseOwnedPacks([
      { user_id: "a", character_id: "kryptic" },
      { user_id: "a", character_id: "not-a-character" },
      { user_id: "a", character_id: "santa-waffle" },
      { user_id: 5, character_id: "syrup" },
      null,
    ]);
    expect(packs).toEqual([{ userId: "a", characterId: "kryptic" }]);
    expect(ownsPack(packs, "a", "kryptic")).toBe(true);
    expect(ownsPack(packs, "b", "kryptic")).toBe(false);
    expect(ownsPack(packs, "a", "syrup")).toBe(false);
    expect(parseOwnedPacks("nope")).toEqual([]);
  });
});
