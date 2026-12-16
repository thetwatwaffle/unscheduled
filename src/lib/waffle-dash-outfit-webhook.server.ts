import { z } from "zod";
import { OUTFIT_PACK_PRICE_CENTS, characterIdForOutfitPackPrice, isPackCharacterId, outfitPackPriceId } from "@/games/waffle-dash/outfits";
import { createStripeClient, type StripeEnv } from "@/lib/stripe.server";

export const OUTFIT_PACK_CHECKOUT_KIND = "waffle_dash_outfit_pack";

const sessionSchema = z.object({
  id: z.string().max(255),
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
  amount_subtotal: z.number().int(),
  currency: z.string().length(3),
  metadata: z.object({
    kind: z.literal(OUTFIT_PACK_CHECKOUT_KIND),
    userId: z.string().uuid(),
    characterId: z.string(),
  }),
  line_items: z.object({
    data: z.array(z.object({
      quantity: z.number().int(),
      price: z.object({ lookup_key: z.string().nullable() }).nullable(),
    })).max(1),
  }),
});

/** Verifies the paid Stripe session again, then transactionally grants its pack once. */
export async function fulfillWaffleDashOutfitCheckout(sessionId: string, environment: StripeEnv) {
  const stripe = createStripeClient(environment);
  const retrieved = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
  if (retrieved.metadata?.["kind"] !== OUTFIT_PACK_CHECKOUT_KIND) return { status: "ignored" as const };
  if (retrieved.payment_status === "unpaid") return { status: "pending" as const };

  const session = sessionSchema.parse(retrieved);
  const { userId, characterId } = session.metadata;
  if (!isPackCharacterId(characterId)) throw new Error("Unknown outfit-pack character");
  if (session.amount_subtotal !== OUTFIT_PACK_PRICE_CENTS || session.currency.toLowerCase() !== "usd") {
    throw new Error("Outfit-pack checkout has the wrong price or currency");
  }
  const item = session.line_items.data[0];
  if (session.line_items.data.length !== 1 || item?.quantity !== 1
      || characterIdForOutfitPackPrice(item.price?.lookup_key) !== characterId
      || item.price?.lookup_key !== outfitPackPriceId(characterId)) {
    throw new Error("Checkout does not contain exactly one matching outfit pack");
  }

  // Verified provider signature above the route, then privileged access only inside this handler.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (environment === "sandbox") {
    // Test cards cost nothing, and preview and the live site share one database: only admins may test-unlock.
    const role = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
    if (role.error) throw role.error;
    if (!role.data) return { status: "ignored" as const };
  }
  const { data, error } = await supabaseAdmin.rpc("fulfill_waffle_dash_outfit_pack", {
    _checkout_session_id: session.id,
    _user_id: userId,
    _character_id: characterId,
    _environment: environment,
    _amount_subtotal_cents: session.amount_subtotal,
    _currency: session.currency.toLowerCase(),
  });
  if (error) throw error;
  return data;
}

/** After a full refund or a lost dispute: finds the pack checkout behind the payment and removes that paid pack. */
export async function revokeRefundedOutfitCheckout(paymentIntentId: string, environment: StripeEnv) {
  const stripe = createStripeClient(environment);
  const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 });
  const session = sessions.data[0];
  if (!session || session.metadata?.["kind"] !== OUTFIT_PACK_CHECKOUT_KIND) return { status: "ignored" as const };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("refund_waffle_dash_outfit_pack", { _checkout_session_id: session.id, _environment: environment });
  if (error) throw error;
  return data;
}
