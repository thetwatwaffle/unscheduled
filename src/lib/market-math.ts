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
  productId: string; productName: string; shippingCents: number; vendorId: string; vendorName: string;
};
export type StoreCart = { vendorId: string; vendorName: string; lines: CartLine[]; itemsCents: number; shippingCents: number; totalCents: number };

/** Each vendor is a separate order. Shipping is charged once per listing in that order, whatever the size or quantity. */
export function groupCartByVendor(lines: readonly CartLine[]): StoreCart[] {
  const stores = new Map<string, StoreCart>();
  for (const line of lines) {
    let store = stores.get(line.vendorId);
    if (!store) { store = { vendorId: line.vendorId, vendorName: line.vendorName, lines: [], itemsCents: 0, shippingCents: 0, totalCents: 0 }; stores.set(line.vendorId, store); }
    store.lines.push(line);
  }
  for (const store of stores.values()) {
    store.itemsCents = store.lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
    const shipped = new Map<string, number>();
    for (const l of store.lines) shipped.set(l.productId, l.shippingCents);
    store.shippingCents = [...shipped.values()].reduce((a, b) => a + b, 0);
    store.totalCents = store.itemsCents + store.shippingCents;
  }
  return [...stores.values()];
}
