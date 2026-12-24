import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { fetchCryptoRates } from "./market.functions";
import { mainnetBridgeConfigured, callMainnetBridge } from "./monero-mainnet.server";
import { validateMainnetFeeQuote } from "./monero-mainnet";
import { ensureMainnetAccount, hasMainnetAccount, mainnetServiceAddress } from "./monero-mainnet-account.server";
import { settleMainnetOrder } from "./mainnet-order-settlement.server";
import { DISPUTE_LOSS_BAN_THRESHOLD } from "./market-orders";
import { canSyncMainnetOrder } from "./view-as-guard";

type Context = { userId: string; supabase: SupabaseClient<Database> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const orderId = (value: string) => { if (!uuid.test(value)) throw new Error("Invalid order request."); return value; };

async function requireRealXmrAccess(context: Context) {
  const [active, access] = await Promise.all([
    context.supabase.rpc("member_session_active"),
    Promise.all((["market", "orders", "escrow"] as const).map(feature => context.supabase.rpc("member_has_feature_access", { _user_id: context.userId, _feature: feature }))),
  ]);
  if (active.error || !active.data || access.some(result => result.error || !result.data)) throw new Error("Your membership does not include real-XMR checkout.");
  if (!mainnetBridgeConfigured()) throw new Error("The secure real-XMR wallet is not connected yet.");
}

async function currentQuote(context: Context, vendorId: string) {
  const [rateData, rawFee] = await Promise.all([fetchCryptoRates(), callMainnetBridge("quote_network_fee")]);
  const xmrRate = rateData.rates?.XMR;
  if (!xmrRate) throw new Error("The current real-XMR quote is unavailable. Please try again.");
  const fee = validateMainnetFeeQuote(rawFee);
  const { data, error } = await context.supabase.rpc("quote_mainnet_xmr_order", {
    _vendor_id: vendorId, _xmr_rate_usd_cents: Math.round(xmrRate * 100), _fee_cap_atomic: fee.per_transfer_atomic,
  }).single();
  if (error || !data) throw new Error(error?.code === "P0001" ? error.message : "Your real-XMR checkout quote could not be created.");
  return data;
}

export const quoteMainnetXmrOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { vendorId: string }) => ({ vendorId: orderId(input.vendorId) }))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    await requireRealXmrAccess(context);
    return currentQuote(context, data.vendorId);
  });

export const placeMainnetXmrOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { requestId: string; vendorId: string; recipientName: string; shippingAddress: string; expectedTotalCents: number }) => {
    orderId(input.requestId); orderId(input.vendorId);
    if (!Number.isSafeInteger(input.expectedTotalCents) || input.expectedTotalCents < 0) throw new Error("Invalid cart total.");
    if (!input.recipientName.trim() || input.recipientName.trim().length > 120) throw new Error("Enter the name for the shipping label.");
    if (input.shippingAddress.trim().length < 5 || input.shippingAddress.trim().length > 600) throw new Error("Enter the full shipping address.");
    return input;
  })
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    await requireRealXmrAccess(context);
    const [rateData, rawFee, vendor] = await Promise.all([
      fetchCryptoRates(), callMainnetBridge("quote_network_fee"), context.supabase.from("vendors").select("id,user_id").eq("id", data.vendorId).single(),
    ]);
    const xmrRate = rateData.rates?.XMR;
    if (!xmrRate) throw new Error("The current real-XMR quote is unavailable. Please try again.");
    if (vendor.error || !vendor.data) throw new Error("This store is no longer available.");
    const fee = validateMainnetFeeQuote(rawFee);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // A buyer never creates a wallet for someone else: the vendor opens their own real-XMR wallet first.
    if (!(await hasMainnetAccount(supabaseAdmin, vendor.data.user_id))) throw new Error("This store has not set up real-XMR payments yet. Please choose another payment method.");
    const [, market] = await Promise.all([ensureMainnetAccount(supabaseAdmin, context.userId), mainnetServiceAddress("market")]);
    const { data: created, error } = await supabaseAdmin.rpc("place_mainnet_xmr_order_checked", {
      _request_id: data.requestId, _buyer_id: context.userId, _vendor_id: data.vendorId,
      _expected_total_cents: data.expectedTotalCents,
      _recipient_name: data.recipientName, _shipping_address: data.shippingAddress,
      _xmr_rate_usd_cents: Math.round(xmrRate * 100), _fee_cap_atomic: fee.per_transfer_atomic, _market_address: market.address,
    });
    if (error || !created) throw new Error(error?.code === "P0001" ? error.message : "Your order could not be placed. Your cart and balance were not changed.");
    let fundingStarted = true;
    try { await settleMainnetOrder(supabaseAdmin, created); } catch { fundingStarted = false; }
    return { orderId: created, fundingStarted };
  });

export const syncMainnetXmrOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string }) => ({ orderId: orderId(input.orderId) }))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("Please sign in again.");
    const visible = await context.supabase.from("market_orders").select("id,buyer_id,vendors(user_id)").eq("id", data.orderId).maybeSingle();
    if (visible.error || !visible.data) throw new Error("This order is unavailable to your account.");
    // Shipping reviewers can read the order, but only its two parties or an admin may push its transfers along.
    const admin = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (admin.error || !canSyncMainnetOrder(visible.data.buyer_id === context.userId, visible.data.vendors?.user_id === context.userId, admin.data === true)) throw new Error("Only the buyer, the vendor or an admin can check this order's transfers.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return settleMainnetOrder(supabaseAdmin, data.orderId);
  });

export const respondMainnetXmrOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string; accept: boolean }) => ({ orderId: orderId(input.orderId), accept: input.accept === true }))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: operationId, error } = await context.supabase.rpc("respond_mainnet_xmr_order", { _order_id: data.orderId, _accept: data.accept });
    if (error) throw new Error(error.code === "P0001" ? error.message : "The order response could not be saved.");
    if (operationId) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await settleMainnetOrder(supabaseAdmin, data.orderId);
    }
    return { operationId };
  });

export const submitMainnetXmrShipment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string; evidenceText: string; evidencePath: string }) => {
    orderId(input.orderId);
    if (input.evidenceText.trim().length < 3 || input.evidenceText.trim().length > 2000 || input.evidencePath.length > 1000) throw new Error("Add valid shipment details.");
    return input;
  })
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { error } = await context.supabase.rpc("submit_mainnet_xmr_shipment", { _order_id: data.orderId, _evidence_text: data.evidenceText, _evidence_path: data.evidencePath });
    if (error) throw new Error(error.code === "P0001" ? error.message : "Shipping evidence could not be submitted.");
    return { ok: true };
  });

export const reviewMainnetXmrShipment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string; approve: boolean; reviewNote: string }) => {
    orderId(input.orderId); if (input.reviewNote.length > 1000) throw new Error("Review note is too long."); return input;
  })
  .handler(async ({ data, context }) => {
    const { requireMemberDeviceAccess } = await import("./device-unlock.server");
    await requireMemberDeviceAccess(context.supabase);
    setResponseHeader("Cache-Control", "no-store");
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const { data: moderator, error: modError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "moderator" });
    if (roleError || modError || (!allowed && !moderator)) throw new Error("Admin or moderator access required.");
    const escrow = data.approve ? await mainnetServiceAddress("escrow") : null;
    const { data: operationId, error } = await context.supabase.rpc("review_mainnet_xmr_shipment", { _order_id: data.orderId, _approve: data.approve, _review_note: data.reviewNote, _escrow_address: escrow?.address ?? "" });
    if (error) throw new Error(error.code === "P0001" ? error.message : "Shipping review could not be saved.");
    if (operationId) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await settleMainnetOrder(supabaseAdmin, data.orderId);
    }
    return { operationId };
  });

export const extendMainnetXmrOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string }) => ({ orderId: orderId(input.orderId) }))
  .handler(async ({ data, context }) => {
    const { data: finalizeAt, error } = await context.supabase.rpc("extend_mainnet_xmr_order", { _order_id: data.orderId });
    if (error || !finalizeAt) throw new Error(error?.code === "P0001" ? error.message : "The extension could not be saved.");
    return { finalizeAt };
  });

export const finalizeMainnetXmrOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string }) => ({ orderId: orderId(input.orderId) }))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("Please sign in again.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("finalize_mainnet_xmr_order", { _order_id: data.orderId, _actor_id: context.userId, _automatic: false });
    if (error) throw new Error(error.code === "P0001" ? error.message : "The order payout could not be started.");
    await settleMainnetOrder(supabaseAdmin, data.orderId);
    return { ok: true };
  });

export const openMainnetXmrDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string; reason: string }) => {
    orderId(input.orderId); if (input.reason.trim().length < 10 || input.reason.trim().length > 2000) throw new Error("Explain the delivery or item problem in 10 to 2000 characters."); return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("open_mainnet_xmr_dispute", { _order_id: data.orderId, _reason: data.reason });
    if (error) throw new Error(error.code === "P0001" ? error.message : "The dispute could not be opened.");
    return { ok: true };
  });

export const resolveMainnetXmrDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string; winner: "buyer" | "vendor"; resolution: string }) => {
    orderId(input.orderId); if (!["buyer", "vendor"].includes(input.winner) || input.resolution.trim().length < 10 || input.resolution.trim().length > 2000) throw new Error("Choose a winner and explain the decision in 10 to 2000 characters."); return input;
  })
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [{ data: active, error: activeError }, { data: admin, error: adminError }] = await Promise.all([
      context.supabase.rpc("member_session_active"), context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    ]);
    if (activeError || adminError || !active || !admin) throw new Error("Active admin access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("resolve_mainnet_xmr_dispute", { _order_id: data.orderId, _winner: data.winner, _resolution: data.resolution, _admin_id: context.userId }).single();
    if (error || !result) throw new Error(error?.code === "P0001" ? error.message : "The dispute decision could not be saved.");
    await settleMainnetOrder(supabaseAdmin, data.orderId);
    let message = `Dispute awarded to the ${data.winner}. The real-XMR settlement is processing; the loser now has ${result.loss_count} dispute ${result.loss_count === 1 ? "loss" : "losses"}.`;
    if (result.loss_count >= DISPUTE_LOSS_BAN_THRESHOLD) {
      const { permanentlyBanMember } = await import("./account-ban.server");
      const ban = await permanentlyBanMember(result.loser_id, context.userId);
      message = ban.success ? `Dispute awarded to the ${data.winner}. Settlement is processing, and the third-loss account was permanently banned.` : `Dispute awarded to the ${data.winner}. Settlement is processing; website access is blocked, but permanent deletion needs retrying from Moderation.`;
    }
    return { success: true, message };
  });
