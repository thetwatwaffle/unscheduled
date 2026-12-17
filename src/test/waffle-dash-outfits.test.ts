import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHARACTERS } from "@/games/waffle-dash/characters";
import { OUTFIT_PACK_PRICE_CENTS, OUTFIT_PACK_PRICE_LABEL, OUTFIT_PACK_PRICE_USD, OUTFIT_SLOTS, PACK_CHARACTERS, characterIdForOutfitPackPrice, outfitPackPriceId, outfitPackProductId, ownsPack, parseOwnedPacks } from "@/games/waffle-dash/outfits";
import { vaultSectionTools } from "@/lib/vault-tools";

const migration = readFileSync("drizzle/migrations/0094_waffle_dash_outfit_packs.sql", "utf8");
const santaMigration = readFileSync("drizzle/migrations/0096_santa_no_outfit_pack.sql", "utf8");
const crusaderMigration = readFileSync("drizzle/migrations/0100_crusader_outfit_pack.sql", "utf8");
const paymentMigration = readFileSync("drizzle/migrations/0098_waffle_dash_outfit_payments.sql", "utf8");

describe("Waffle Dash outfit packs", () => {
  it("prices every pack at $9.99", () => {
    expect(OUTFIT_PACK_PRICE_USD).toBe(9.99);
    expect(OUTFIT_PACK_PRICE_LABEL).toBe("$9.99");
  });

  it("uses stable $9.99 catalog ids that cannot include Santa", () => {
    expect(OUTFIT_PACK_PRICE_CENTS).toBe(999);
    expect(outfitPackProductId("classic-waffle")).toBe("waffle_dash_classic_waffle_outfits");
    expect(outfitPackPriceId("classic-waffle")).toBe("waffle_dash_classic_waffle_outfits_999_usd");
    expect(characterIdForOutfitPackPrice("waffle_dash_classic_waffle_outfits_999_usd")).toBe("classic-waffle");
    expect(characterIdForOutfitPackPrice("waffle_dash_santa_waffle_outfits_999_usd")).toBeNull();
    expect(new Set(PACK_CHARACTERS.map((c) => outfitPackPriceId(c.id))).size).toBe(15);
  });

  it("lets only the payment server fulfill a validated purchase, with members reading their own", () => {
    expect(paymentMigration).toContain("GRANT SELECT ON public.waffle_dash_outfit_purchases TO authenticated");
    expect(paymentMigration).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*waffle_dash_outfit_purchases TO authenticated/);
    expect(paymentMigration).toContain("REVOKE EXECUTE ON FUNCTION public.fulfill_waffle_dash_outfit_pack(text, uuid, text, text, integer, text) FROM PUBLIC, anon, authenticated");
    expect(paymentMigration).toContain("GRANT EXECUTE ON FUNCTION public.fulfill_waffle_dash_outfit_pack(text, uuid, text, text, integer, text) TO service_role");
    expect(paymentMigration).toContain("ON CONFLICT (checkout_session_id) DO NOTHING");
    expect(paymentMigration).toContain("ON CONFLICT (user_id, character_id) DO NOTHING");
  });

  it("puts Xmas, Halloween, 4th of July and two custom outfits in a pack", () => {
    expect(OUTFIT_SLOTS.map((o) => o.name)).toEqual(["Xmas", "Halloween", "4th of July", "Cyberpunk", "Infernal"]);
  });

  it("gives every dressed character its own pack, Crusader included, but none to Santa", () => {
    const regularIds = CHARACTERS.filter((c) => c.id !== "santa-waffle").map((c) => c.id);
    expect(PACK_CHARACTERS.map((c) => c.id)).toEqual(regularIds);
    expect(PACK_CHARACTERS.some((c) => c.id === "santa-waffle")).toBe(false);
    expect(PACK_CHARACTERS.some((c) => c.id === "crusader")).toBe(true);
    for (const c of PACK_CHARACTERS) expect(c.id === "crusader" ? crusaderMigration : santaMigration).toContain(`'${c.id}'`);
    for (const fn of ["set_waffle_dash_outfit_pack", "fulfill_waffle_dash_outfit_pack", "record_waffle_dash_run"]) expect(crusaderMigration).toContain(fn);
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
