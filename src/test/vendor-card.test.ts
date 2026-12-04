import { describe, expect, it } from "vitest";
import { validateVendorSlogan, vendorStartingPrice } from "@/lib/vendor-card";

describe("vendor slogans", () => {
  it("accepts 128 characters and rejects 129", () => {
    expect(validateVendorSlogan("a".repeat(128))).toHaveLength(128);
    expect(() => validateVendorSlogan("a".repeat(129))).toThrow();
  });
  it("allows vendors to remove their slogan", () => {
    expect(validateVendorSlogan("  ")).toBe("");
  });
});
describe("store starting price", () => {
  it("uses the lowest listed option across the store", () => {
    expect(vendorStartingPrice([{ product_options: [{ price_cents: 800 }, { price_cents: 300 }] }, { product_options: [{ price_cents: 500 }] }])).toBe(300);
  });
  it("does not invent a price for an empty store", () => {
    expect(vendorStartingPrice([])).toBeNull();
  });
});