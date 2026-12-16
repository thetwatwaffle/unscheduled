import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { type StripeEnv, verifyWebhook } from "@/lib/stripe.server";
import { OUTFIT_PACK_CHECKOUT_KIND, fulfillWaffleDashOutfitCheckout, revokeRefundedOutfitCheckout } from "@/lib/waffle-dash-outfit-webhook.server";

const eventSchema = z.object({
  type: z.string(),
  data: z.object({ object: z.unknown() }),
});
/** A fully refunded charge, or a closed dispute; both name the payment they belong to. */
const reversalSchema = z.object({
  payment_intent: z.string().max(255).nullish(),
  refunded: z.boolean().optional(),
  status: z.string().optional(),
});
const eventSessionSchema = z.object({
  id: z.string().max(255),
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
  metadata: z.record(z.string(), z.string()).nullish(),
});

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawEnvironment = new URL(request.url).searchParams.get("env");
        if (rawEnvironment !== "sandbox" && rawEnvironment !== "live") {
          return Response.json({ received: true, ignored: "invalid environment" });
        }
        const environment: StripeEnv = rawEnvironment;
        try {
          // This public route performs no privileged work until the provider signature is verified.
          const event = eventSchema.parse(await verifyWebhook(request, environment));
          if (event.type === "charge.refunded" || event.type === "charge.dispute.closed") {
            const reversal = reversalSchema.parse(event.data.object);
            // Partial refunds and disputes the seller won leave the pack in place.
            const reversed = event.type === "charge.refunded" ? reversal.refunded === true : reversal.status === "lost";
            if (!reversed || !reversal.payment_intent) return Response.json({ received: true, status: "ignored" });
            const result = await revokeRefundedOutfitCheckout(reversal.payment_intent, environment);
            return Response.json({ received: true, result });
          }
          if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
            return Response.json({ received: true });
          }
          const eventSession = eventSessionSchema.parse(event.data.object);
          if (eventSession.metadata?.["kind"] !== OUTFIT_PACK_CHECKOUT_KIND || eventSession.payment_status === "unpaid") {
            return Response.json({ received: true, status: eventSession.payment_status === "unpaid" ? "pending" : "ignored" });
          }
          const result = await fulfillWaffleDashOutfitCheckout(eventSession.id, environment);
          return Response.json({ received: true, result });
        } catch (error) {
          console.error("Payments webhook error:", error);
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
