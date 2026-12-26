import { describe, expect, it } from "vitest";
import { STOCK_MAX, isSoldOut, readStock, stockLabel } from "@/lib/product-stock";

describe("quantity in stock", () => {
  it("is optional: an empty box clears the quantity", () => {
    expect(readStock("")).toEqual({ ok: true, value: null });
    expect(readStock("   ")).toEqual({ ok: true, value: null });
  });
  it("accepts whole numbers from 0 up to the limit", () => {
    expect(readStock("0")).toEqual({ ok: true, value: 0 });
    expect(readStock(" 25 ")).toEqual({ ok: true, value: 25 });
    expect(readStock("1,200")).toEqual({ ok: true, value: 1200 });
    expect(readStock(String(STOCK_MAX))).toEqual({ ok: true, value: STOCK_MAX });
  });
  it("refuses negatives, fractions, words and numbers over the limit", () => {
    for (const typed of ["-1", "2.5", "lots", String(STOCK_MAX + 1)]) expect(readStock(typed).ok).toBe(false);
  });
  it("shows nothing when unstated, the count when set and Out of stock at 0", () => {
    expect(stockLabel(null)).toBeNull();
    expect(stockLabel(12)).toBe("12 in stock");
    expect(stockLabel(1500)).toBe("1,500 in stock");
    expect(stockLabel(0)).toBe("Out of stock");
  });
  it("blocks buying only at 0, never for an item without a quantity", () => {
    expect(isSoldOut(0)).toBe(true);
    expect(isSoldOut(1)).toBe(false);
    expect(isSoldOut(null)).toBe(false);
  });
});
