import { beforeEach, describe, expect, it, vi } from "vitest";
import { outfitPackPriceId } from "@/games/waffle-dash/outfits";
import { readFileSync } from "node:fs";
import { fulfillWaffleDashOutfitCheckout, revokeRefundedOutfitCheckout } from "@/lib/waffle-dash-outfit-webhook.server";

const retrieve = vi.fn();
const listSessions = vi.fn();
const rpc = vi.fn();

vi.mock("@/lib/stripe.server", () => ({
  createStripeClient: () => ({ checkout: { sessions: { retrieve, list: listSessions } } }),
  verifyWebhook: vi.fn(),
}));
const adminRole = vi.fn();
const roleQuery = { select: () => roleQuery, eq: () => roleQuery, maybeSingle: adminRole };
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc, from: () => roleQuery } }));

const userId = "6c170d4d-e3c2-401c-9fed-46a78d7c5932";
const session = () => ({
  id: "cs_test_1234567890",
  payment_status: "paid",
  amount_subtotal: 999,
  currency: "usd",
  metadata: { kind: "waffle_dash_outfit_pack", userId, characterId: "classic-waffle" },
  line_items: { data: [{ quantity: 1, price: { lookup_key: outfitPackPriceId("classic-waffle") } }] },
});

describe("Waffle Dash outfit-pack payment fulfillment", () => {
  beforeEach(() => {
    retrieve.mockReset();
    rpc.mockReset();
    retrieve.mockResolvedValue(session());
    rpc.mockResolvedValue({ data: { status: "fulfilled" }, error: null });
    adminRole.mockReset();
    adminRole.mockResolvedValue({ data: { role: "admin" }, error: null });
  });

  it("never unlocks a pack from a test payment for a non-admin, but does from a live one", async () => {
    adminRole.mockResolvedValue({ data: null, error: null });
    await expect(fulfillWaffleDashOutfitCheckout("cs_test_1234567890", "sandbox")).resolves.toEqual({ status: "ignored" });
    expect(rpc).not.toHaveBeenCalled();
    retrieve.mockResolvedValue({ ...session(), id: "cs_live_1234567890" });
    await expect(fulfillWaffleDashOutfitCheckout("cs_live_1234567890", "live")).resolves.toEqual({ status: "fulfilled" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("unlocks one matching $9.99 pack for the paid member", async () => {
    await expect(fulfillWaffleDashOutfitCheckout("cs_test_1234567890", "sandbox")).resolves.toEqual({ status: "fulfilled" });
    expect(retrieve).toHaveBeenCalledWith("cs_test_1234567890", { expand: ["line_items"] });
    expect(rpc).toHaveBeenCalledWith("fulfill_waffle_dash_outfit_pack", {
      _checkout_session_id: "cs_test_1234567890",
      _user_id: userId,
      _character_id: "classic-waffle",
      _environment: "sandbox",
      _amount_subtotal_cents: 999,
      _currency: "usd",
    });
  });

  it("does not fulfill an unpaid checkout", async () => {
    retrieve.mockResolvedValue({ ...session(), payment_status: "unpaid" });
    await expect(fulfillWaffleDashOutfitCheckout("cs_test_1234567890", "sandbox")).resolves.toEqual({ status: "pending" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses another character's price, extra quantities and tax-inflated subtotals", async () => {
    for (const bad of [
      { line_items: { data: [{ quantity: 1, price: { lookup_key: outfitPackPriceId("kryptic") } }] } },
      { line_items: { data: [{ quantity: 2, price: { lookup_key: outfitPackPriceId("classic-waffle") } }] } },
      { amount_subtotal: 1000 },
    ]) {
      retrieve.mockResolvedValue({ ...session(), ...bad });
      await expect(fulfillWaffleDashOutfitCheckout("cs_test_1234567890", "sandbox")).rejects.toThrow();
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it("ignores other products and refuses Santa", async () => {
    retrieve.mockResolvedValue({ ...session(), metadata: { kind: "another_product" } });
    await expect(fulfillWaffleDashOutfitCheckout("cs_test_1234567890", "sandbox")).resolves.toEqual({ status: "ignored" });
    retrieve.mockResolvedValue({ ...session(), metadata: { kind: "waffle_dash_outfit_pack", userId, characterId: "santa-waffle" } });
    await expect(fulfillWaffleDashOutfitCheckout("cs_test_1234567890", "sandbox")).rejects.toThrow("Unknown outfit-pack character");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("removes the paid pack when its payment is refunded, and ignores other payments", async () => {
    listSessions.mockResolvedValue({ data: [{ id: "cs_live_1234567890", metadata: { kind: "waffle_dash_outfit_pack" } }] });
    rpc.mockResolvedValue({ data: { status: "refunded" }, error: null });
    await expect(revokeRefundedOutfitCheckout("pi_123", "live")).resolves.toEqual({ status: "refunded" });
    expect(listSessions).toHaveBeenCalledWith({ payment_intent: "pi_123", limit: 1 });
    expect(rpc).toHaveBeenCalledWith("refund_waffle_dash_outfit_pack", { _checkout_session_id: "cs_live_1234567890", _environment: "live" });
    rpc.mockClear();
    listSessions.mockResolvedValue({ data: [{ id: "cs_live_other", metadata: { kind: "donation" } }] });
    await expect(revokeRefundedOutfitCheckout("pi_456", "live")).resolves.toEqual({ status: "ignored" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refund removal keeps admin gifts and is closed to browsers", () => {
    const sql = readFileSync("drizzle/migrations/0099_waffle_dash_outfit_refunds.sql", "utf8");
    expect(sql).toContain("o.granted_by IS NULL");
    expect(sql).toContain("other.refunded_at IS NULL");
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.refund_waffle_dash_outfit_pack\(text, text\) FROM PUBLIC, anon, authenticated/);
  });
});
