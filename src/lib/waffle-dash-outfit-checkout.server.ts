import type Stripe from "stripe";
import { OUTFIT_PACK_PRICE_CENTS, outfitPackPriceId } from "@/games/waffle-dash/outfits";
import { OUTFIT_PACK_CHECKOUT_KIND } from "@/lib/waffle-dash-outfit-webhook.server";

export const OUTFIT_SHOP_PATH = "/games/outfit-shop";

const ALLOWED_HOSTS = new Set(["trshub.info", "www.trshub.info", "the-reference-standard.lovable.app"]);
/** This project's own preview addresses all carry its id; any other Lovable-hosted site is a stranger. */
const PROJECT_ID = "0eef939c-7e3c-5553-8456-a12174bdef38";
const ownPreviewHost = (host: string) => {
  const [label, ...rest] = host.split(".");
  const suffix = rest.join(".");
  // Exactly one name in front of the Lovable address, and it must end with this project's id.
  return (suffix === "lovable.app" || suffix === "lovableproject.com") && (label ?? "").replace(/-dev$/, "").endsWith(PROJECT_ID);
};

/** Checkout may only return to this site's own shop page, never to an address the browser invents. */
export function outfitShopReturnUrl(origin: string): string {
  let url: URL;
  try { url = new URL(origin); } catch { throw new Error("Unknown site address"); }
  const local = url.protocol === "http:" && url.hostname === "localhost";
  const ours = url.protocol === "https:" && (ALLOWED_HOSTS.has(url.hostname) || ownPreviewHost(url.hostname));
  if (!local && !ours) throw new Error("Unknown site address");
  return `${url.origin}${OUTFIT_SHOP_PATH}?session_id={CHECKOUT_SESSION_ID}`;
}

/** Members sign in with private aliases, so the Stripe customer carries the account id only, never an email from TRS. */
async function resolveOrCreateCustomer(stripe: Stripe, userId: string): Promise<string> {
  if (!/^[a-zA-Z0-9_-]+$/.test(userId)) throw new Error("Invalid userId");
  const found = await stripe.customers.search({ query: `metadata['userId']:'${userId}'`, limit: 1 });
  const existing = found.data[0];
  if (existing) return existing.id;
  return (await stripe.customers.create({ metadata: { userId } })).id;
}

/** One $9.99 pack, quantity one, for the signed-in member. The webhook re-checks all of it before unlocking. */
export async function createOutfitPackSession(stripe: Stripe, input: { userId: string; characterId: string; origin: string }): Promise<string> {
  const priceId = outfitPackPriceId(input.characterId);
  const prices = await stripe.prices.list({ lookup_keys: [priceId], active: true, limit: 1 });
  const price = prices.data[0];
  if (!price || price.unit_amount !== OUTFIT_PACK_PRICE_CENTS || price.currency !== "usd" || price.type !== "one_time") {
    throw new Error("This outfit pack is not available yet.");
  }
  const product = await stripe.products.retrieve(typeof price.product === "string" ? price.product : price.product.id);
  const customer = await resolveOrCreateCustomer(stripe, input.userId);
  // Close any earlier unpaid checkout for this pack, so one pack can never be paid for twice at once.
  const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 20 });
  for (const earlier of open.data) {
    if (earlier.metadata?.["kind"] !== OUTFIT_PACK_CHECKOUT_KIND || earlier.metadata?.["characterId"] !== input.characterId) continue;
    try { await stripe.checkout.sessions.expire(earlier.id); } catch { /* already paid or expired */ }
  }
  const session = await stripe.checkout.sessions.create({
    line_items: [{ price: price.id, quantity: 1 }],
    mode: "payment",
    ui_mode: "embedded_page",
    // Card payments finish in place, so a member buying inside the game never leaves it.
    redirect_on_completion: "if_required",
    return_url: outfitShopReturnUrl(input.origin),
    customer,
    payment_intent_data: { description: product.name },
    metadata: { kind: OUTFIT_PACK_CHECKOUT_KIND, userId: input.userId, characterId: input.characterId, managed_payments: "true" },
    // Stripe handles tax, fraud, disputes and receipts for these digital packs; not yet in the SDK's types.
    managed_payments: { enabled: true },
  } as Stripe.Checkout.SessionCreateParams);
  if (!session.client_secret) throw new Error("Stripe did not return a client secret");
  return session.client_secret;
}
