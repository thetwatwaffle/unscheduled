import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isPackCharacterId, packOnSale } from "@/games/waffle-dash/outfits";
import { createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";
import { createOutfitPackSession } from "@/lib/waffle-dash-outfit-checkout.server";
import { outfitSalesAllowed } from "@/lib/waffle-dash-outfit-sales";

/** view_as_current answers { active: boolean }; anything else is treated as "viewing as" so a purchase is never made for the wrong account. */
export function viewAsActive(value: unknown): boolean {
  if (value && typeof value === "object" && "active" in value) return value.active !== false;
  return true;
}

type CheckoutResult = { clientSecret: string } | { error: string };

/** Starts checkout for one outfit pack. The buyer is always the signed-in member, never a value from the browser. */
export const createOutfitPackCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ characterId: z.string().max(64), origin: z.string().max(200), environment: z.enum(["sandbox", "live"]) }))
  .handler(async ({ context, data }): Promise<CheckoutResult> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    if (!isPackCharacterId(data.characterId)) return { error: "That outfit pack does not exist." };
    if (!packOnSale(data.characterId)) return { error: "This outfit pack is not on sale yet." };
    const { supabase, userId } = context;
    const [active, viewAs, admin, owned] = await Promise.all([
      supabase.rpc("member_session_active"),
      supabase.rpc("view_as_current"),
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.from("waffle_dash_outfit_packs").select("character_id").eq("user_id", userId).eq("character_id", data.characterId).maybeSingle(),
    ]);
    if (active.error || viewAs.error || admin.error || owned.error) return { error: "Account access is unavailable. Please try again." };
    if (!active.data) return { error: "An active member session is required." };
    if (viewAsActive(viewAs.data)) return { error: "Purchases are switched off while viewing as a member." };
    if (owned.data) return { error: "You already own this outfit pack." };
    if (!outfitSalesAllowed(data.environment, Boolean(admin.data))) return { error: "Outfit packs are not on sale yet." };
    try {
      const clientSecret = await createOutfitPackSession(createStripeClient(data.environment), { userId, characterId: data.characterId, origin: data.origin });
      return { clientSecret };
    } catch (error) {
      return { error: getStripeErrorMessage(error) };
    }
  });
