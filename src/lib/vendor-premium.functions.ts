import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { VENDOR_PREMIUM_OFFERS, type VendorPremiumOffers } from "./vendor-premium.server";

/** The premium offers, only for a signed-in member with an active session who runs a store; null for everyone else. */
export const getVendorPremiumOffers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VendorPremiumOffers | null> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const { supabase, userId } = context;
    const [active, store] = await Promise.all([
      supabase.rpc("member_session_active"),
      supabase.from("vendors").select("id").eq("user_id", userId).maybeSingle(),
    ]);
    if (active.error || store.error) throw new Error("Premium features could not be loaded.");
    if (!active.data || !store.data) return null;
    return VENDOR_PREMIUM_OFFERS;
  });
