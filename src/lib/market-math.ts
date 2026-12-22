// Browser-safe marketplace rules: pricing, conversion and per-store cart grouping.
export const currencies = ["USD", "BTC", "LTC", "XMR"] as const;
export type Currency = (typeof currencies)[number];
/** USD price of one coin. */
export type Rates = { BTC: number; LTC: number; XMR: number };

export function formatUsd(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export function formatPrice(cents: number, currency: Currency, rates: Rates | null) {
  if (currency === "USD" || !rates) return formatUsd(cents);
  const rate = rates[currency];
  if (!rate) return formatUsd(cents);
  return `${(cents / 100 / rate).toFixed(currency === "BTC" ? 8 : 6)} ${currency}`;
}

/** Parse "12.50" into 1250 cents; null when not a valid non-negative amount. */
export function parseCents(value: string): number | null {
  const v = value.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

export type CartLine = {
  id: string; quantity: number; optionLabel: string; priceCents: number;
  productId: string; productName: string; /** The vendor's per-order shipping cost. */ shippingCents: number; vendorId: string; vendorName: string;
};
export type StoreCart = { vendorId: string; vendorName: string; lines: CartLine[]; itemsCents: number; shippingCents: number; totalCents: number };

/** Each vendor is a separate order. Shipping is the vendor's flat cost, charged once per order whatever the items. */
export function groupCartByVendor(lines: readonly CartLine[]): StoreCart[] {
  const stores = new Map<string, StoreCart>();
  for (const line of lines) {
    let store = stores.get(line.vendorId);
    if (!store) { store = { vendorId: line.vendorId, vendorName: line.vendorName, lines: [], itemsCents: 0, shippingCents: 0, totalCents: 0 }; stores.set(line.vendorId, store); }
    store.lines.push(line);
  }
  for (const store of stores.values()) {
    store.itemsCents = store.lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
    store.shippingCents = store.lines[0]?.shippingCents ?? 0;
    store.totalCents = store.itemsCents + store.shippingCents;
  }
  return [...stores.values()];
}

export const cryptoPaymentMethods = ["BTC", "LTC", "XMR", "ETH"] as const;

/** What payment proof an order needs. Crypto needs a TXID; Cash App needs its transaction number; others are optional. Mirrors place_market_order. */
export function paymentReferenceRule(method: string): { label: string; required: boolean; minLength: number } {
  // Owner rule (22 Dec 2026): only the payment method and shipping address are required on a manual order.
  if ((cryptoPaymentMethods as readonly string[]).includes(method)) return { label: "Transaction ID (TXID) (optional)", required: false, minLength: 0 };
  if (method === "Cash App") return { label: "Cash App transaction # (optional)", required: false, minLength: 0 };
  return { label: "Payment reference (optional)", required: false, minLength: 0 };
}

export function assertManualPaymentAcknowledged(acknowledged: boolean): void {
  if (!acknowledged) throw new Error("Acknowledge that this manual-payment order has no escrow and that an admin cannot hold, return or refund money.");
}

export const ORDER_PERSONAL_INFO_DAYS = 10;
