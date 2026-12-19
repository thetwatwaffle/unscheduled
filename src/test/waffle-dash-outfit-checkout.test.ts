import { describe, expect, it, vi } from "vitest";
import { outfitPackPriceId } from "@/games/waffle-dash/outfits";
import { createOutfitPackSession, outfitShopReturnUrl } from "@/lib/waffle-dash-outfit-checkout.server";
import { OUTFIT_PACK_SALES_OPEN, outfitSalesAllowed } from "@/lib/waffle-dash-outfit-sales";

const userId = "6c170d4d-e3c2-401c-9fed-46a78d7c5932";

function fakeStripe(price: Record<string, unknown> | undefined, open: unknown[] = []) {
  const create = vi.fn().mockResolvedValue({ client_secret: "cs_test_secret" });
  const expire = vi.fn().mockResolvedValue({});
  const stripe = {
    prices: { list: vi.fn().mockResolvedValue({ data: price ? [price] : [] }) },
    products: { retrieve: vi.fn().mockResolvedValue({ name: "Kryptic Outfit Pack" }) },
    customers: { search: vi.fn().mockResolvedValue({ data: [] }), create: vi.fn().mockResolvedValue({ id: "cus_1" }) },
    checkout: { sessions: { create, expire, list: vi.fn().mockResolvedValue({ data: open }) } },
  };
  return { stripe: stripe as never, create, expire, customers: stripe.customers, list: stripe.prices.list };
}
const goodPrice = { id: "price_1", unit_amount: 999, currency: "usd", type: "one_time", product: "prod_1" };

describe("Waffle Dash outfit-pack checkout", () => {
  it("charges one $9.99 pack to the signed-in member and returns to the shop", async () => {
    const { stripe, create, customers, list } = fakeStripe(goodPrice);
    await expect(createOutfitPackSession(stripe, { userId, characterId: "kryptic", origin: "https://trshub.info" })).resolves.toBe("cs_test_secret");
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ lookup_keys: [outfitPackPriceId("kryptic")] }));
    expect(customers.create).toHaveBeenCalledWith({ metadata: { userId } });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      line_items: [{ price: "price_1", quantity: 1 }],
      mode: "payment",
      ui_mode: "embedded_page",
      redirect_on_completion: "if_required",
      customer: "cus_1",
      return_url: "https://trshub.info/games/outfit-shop?session_id={CHECKOUT_SESSION_ID}",
      managed_payments: { enabled: true },
      metadata: expect.objectContaining({ kind: "waffle_dash_outfit_pack", userId, characterId: "kryptic" }),
    }));
  });

  it("refuses a missing price or one that is not $9.99", async () => {
    for (const price of [undefined, { ...goodPrice, unit_amount: 499 }, { ...goodPrice, type: "recurring" }]) {
      const { stripe, create } = fakeStripe(price);
      await expect(createOutfitPackSession(stripe, { userId, characterId: "kryptic", origin: "https://trshub.info" })).rejects.toThrow();
      expect(create).not.toHaveBeenCalled();
    }
  });

  it("only returns to this site", () => {
    expect(outfitShopReturnUrl("https://www.trshub.info")).toContain("https://www.trshub.info/games/outfit-shop");
    expect(outfitShopReturnUrl("https://0eef939c-7e3c-5553-8456-a12174bdef38.lovableproject.com")).toContain(".lovableproject.com/games/outfit-shop");
    expect(outfitShopReturnUrl("https://id-preview--0eef939c-7e3c-5553-8456-a12174bdef38.lovable.app")).toContain("/games/outfit-shop");
    expect(outfitShopReturnUrl("https://the-reference-standard.lovable.app")).toContain("/games/outfit-shop");
    // Someone else's Lovable-hosted site is not ours.
    expect(() => outfitShopReturnUrl("https://evil.lovable.app")).toThrow();
    expect(() => outfitShopReturnUrl("https://0eef939c-7e3c-5553-8456-a12174bdef38.evil.lovable.app")).toThrow();
    expect(() => outfitShopReturnUrl("https://11111111-2222-3333-4444-555555555555.lovableproject.com")).toThrow();
    expect(() => outfitShopReturnUrl("https://lovableproject.com.evil.example")).toThrow();
    expect(() => outfitShopReturnUrl("https://evil.example")).toThrow();
    expect(() => outfitShopReturnUrl("http://trshub.info")).toThrow();
    expect(() => outfitShopReturnUrl("https://trshub.info.evil.example")).toThrow();
  });

  it("closes an earlier unpaid checkout for the same pack, and leaves other packs alone", async () => {
    const kind = "waffle_dash_outfit_pack";
    const { stripe, expire } = fakeStripe(goodPrice, [
      { id: "cs_test_old", metadata: { kind, characterId: "kryptic" } },
      { id: "cs_test_other", metadata: { kind, characterId: "syrup" } },
    ]);
    await createOutfitPackSession(stripe, { userId, characterId: "kryptic", origin: "https://trshub.info" });
    expect(expire.mock.calls).toEqual([["cs_test_old"]]);
  });

  it("lets test payments through for admins only, and real payments only once sales are open", () => {
    expect(outfitSalesAllowed("sandbox", false, true)).toBe(false);
    expect(outfitSalesAllowed("sandbox", true, false)).toBe(true);
    expect(outfitSalesAllowed("live", true, false)).toBe(false);
    expect(outfitSalesAllowed("live", false, true)).toBe(true);
  });

  it("has real-money sales open, as the owner asked once every pack was wearable", () => {
    expect(OUTFIT_PACK_SALES_OPEN).toBe(true);
    expect(outfitSalesAllowed("live", false)).toBe(true);
    expect(outfitSalesAllowed("sandbox", false)).toBe(false);
  });
});

describe("view-as check at checkout", () => {
  it("lets an ordinary session pay and blocks view-as or unreadable answers", async () => {
    const { viewAsActive } = await import("@/lib/waffle-dash-outfit-checkout.functions");
    expect(viewAsActive({ active: false })).toBe(false);
    expect(viewAsActive({ active: true })).toBe(true);
    expect(viewAsActive(null)).toBe(true);
    expect(viewAsActive({})).toBe(true);
  });
});
