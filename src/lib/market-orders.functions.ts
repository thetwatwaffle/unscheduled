import { assertEscrowOffered } from "./escrow-availability";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fetchCryptoRates } from "./market.functions";

type PlaceTestXmrInput = {
  requestId: string;
  vendorId: string;
  expectedTotalCents: number;
  recipientName: string;
  shippingAddress: string;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const placeTestXmrOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: PlaceTestXmrInput) => {
    if (!Number.isSafeInteger(input.expectedTotalCents) || input.expectedTotalCents < 0) throw new Error("Invalid cart total.");
    if (!uuid.test(input.requestId) || !uuid.test(input.vendorId)) throw new Error("Invalid order request.");
    if (!input.recipientName.trim() || input.recipientName.trim().length > 120) throw new Error("Enter the name for the shipping label.");
    if (input.shippingAddress.trim().length < 5 || input.shippingAddress.trim().length > 600) throw new Error("Enter the full shipping address.");
    return input;
  })
  .handler(async ({ data, context }) => {
    assertEscrowOffered();
    setResponseHeader("Cache-Control", "no-store");
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("An active member session is required.");
    const accessChecks = await Promise.all((["market", "orders", "escrow"] as const).map((feature) => context.supabase.rpc("member_has_feature_access", { _user_id: context.userId, _feature: feature })));
    if (accessChecks.some((result) => result.error || !result.data)) throw new Error("Your membership does not include website-XMR checkout.");
    const rateData = await fetchCryptoRates();
    const xmrRate = rateData.rates?.XMR;
    if (!xmrRate) throw new Error("The current XMR quote is unavailable. Please try again.");
    const xmrRateUsdCents = Math.round(xmrRate * 100);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: orderId, error } = await supabaseAdmin.rpc("place_test_xmr_order_checked", {
      _request_id: data.requestId,
      _buyer_id: context.userId,
      _vendor_id: data.vendorId,
      _expected_total_cents: data.expectedTotalCents,
      _recipient_name: data.recipientName,
      _shipping_address: data.shippingAddress,
      _xmr_rate_usd_cents: xmrRateUsdCents,
    });
    if (error || !orderId) {
      if (error?.code === "P0001") throw new Error(error.message);
      throw new Error("Your order could not be placed. Your cart and balance were not changed.");
    }
    return { orderId };
  });
