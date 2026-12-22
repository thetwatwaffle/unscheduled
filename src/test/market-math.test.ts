import { describe, expect, it } from "vitest";
import { assertManualPaymentAcknowledged, formatPrice, groupCartByVendor, parseCents, paymentReferenceRule, type CartLine } from "@/lib/market-math";

const line = (o: Partial<CartLine>): CartLine => ({ id: "x", quantity: 1, optionLabel: "1g", priceCents: 1000, productId: "p1", productName: "P", shippingCents: 500, vendorId: "v1", vendorName: "A", ...o });

describe("cart grouping", () => {
  it("keeps each vendor as a separate order", () => {
    const stores = groupCartByVendor([line({ id: "a" }), line({ id: "b", vendorId: "v2", vendorName: "B", productId: "p2" })]);
    expect(stores.map((s) => s.vendorId)).toEqual(["v1", "v2"]);
    expect(stores[0]?.totalCents).toBe(1500);
  });
  it("charges shipping once per listing, not per size or quantity", () => {
    const [store] = groupCartByVendor([line({ id: "a", quantity: 2 }), line({ id: "b", optionLabel: "5g", priceCents: 4000 })]);
    expect(store?.itemsCents).toBe(6000);
    expect(store?.shippingCents).toBe(500);
    expect(store?.totalCents).toBe(6500);
  });
  it("charges the vendor's shipping once per order, not per product", () => {
    const [store] = groupCartByVendor([line({ id: "a", productId: "p1" }), line({ id: "b", productId: "p2" }), line({ id: "c", productId: "p3" })]);
    expect(store?.shippingCents).toBe(500);
    expect(store?.totalCents).toBe(3500);
  });
});

describe("payment proof", () => {
  it("requires a TXID for crypto", () => {
    for (const m of ["BTC", "LTC", "XMR", "ETH"]) expect(paymentReferenceRule(m)).toMatchObject({ required: true, label: "Transaction ID (TXID)" });
  });
  it("requires the Cash App transaction number", () => {
    expect(paymentReferenceRule("Cash App")).toMatchObject({ required: true, label: "Cash App transaction #" });
  });
  it("leaves other methods optional", () => {
    expect(paymentReferenceRule("Zelle").required).toBe(false);
  });
});

describe("manual-payment acknowledgement", () => {
  it("blocks an order until the buyer acknowledges there is no escrow and no admin power over the money", () => {
    expect(() => assertManualPaymentAcknowledged(false)).toThrow();
    expect(() => assertManualPaymentAcknowledged(true)).not.toThrow();
  });
});

describe("prices", () => {
  it("converts USD to coin amounts", () => {
    expect(formatPrice(10000, "BTC", { BTC: 50000, LTC: 100, XMR: 200 })).toBe("0.00200000 BTC");
    expect(formatPrice(10000, "XMR", { BTC: 50000, LTC: 100, XMR: 200 })).toBe("0.500000 XMR");
  });
  it("parses dollar amounts to cents", () => {
    expect(parseCents("12.5")).toBe(1250);
    expect(parseCents("$3")).toBe(300);
    expect(parseCents("-1")).toBeNull();
    expect(parseCents("abc")).toBeNull();
  });
});
