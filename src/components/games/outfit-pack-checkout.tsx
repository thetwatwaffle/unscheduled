import { useCallback, useMemo } from "react";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { useServerFn } from "@tanstack/react-start";
import { getStripe, getStripeEnvironment } from "@/lib/stripe";
import { createOutfitPackCheckout } from "@/lib/waffle-dash-outfit-checkout.functions";

/** The embedded card form for one pack. Mount it only while the member is paying. */
export function OutfitPackCheckout({ characterId, onComplete }: { characterId: string; onComplete?: (() => void) | undefined }) {
  const start = useServerFn(createOutfitPackCheckout);
  const fetchClientSecret = useCallback(async (): Promise<string> => {
    const result = await start({ data: { characterId, origin: window.location.origin, environment: getStripeEnvironment() } });
    if ("error" in result) throw new Error(result.error);
    return result.clientSecret;
  }, [start, characterId]);
  const options = useMemo(() => ({ fetchClientSecret, ...(onComplete ? { onComplete } : {}) }), [fetchClientSecret, onComplete]);
  return <div id="checkout" className="min-h-64 rounded-md bg-white p-2">
    <EmbeddedCheckoutProvider stripe={getStripe()} options={options}>
      <EmbeddedCheckout />
    </EmbeddedCheckoutProvider>
  </div>;
}
