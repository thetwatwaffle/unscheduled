import { describe, expect, it } from "vitest";
import { currentMonthKey, featuredSlotsWithEmpty, monthDate, promotionLabel, type FeaturedVendor } from "@/lib/market-featured";

const vendor = (slot: number, promotion_kind = "paid"): FeaturedVendor => ({ slot, vendor_id: `vendor-${slot}`, vendor_name: `Vendor ${slot}`, avatar_url: null, promotion_kind, completed_sales: 0, imageUrl: null });

describe("monthly featured vendors", () => {
  it("keeps all three unassigned positions empty with no sales fallback", () => {
    expect(featuredSlotsWithEmpty([])).toEqual([
      { slot: 1, vendor: null },
      { slot: 2, vendor: null },
      { slot: 3, vendor: null },
    ]);
  });
  it("keeps the third position empty unless an admin selected it", () => {
    expect(featuredSlotsWithEmpty([vendor(1), vendor(2)])[2]).toEqual({ slot: 3, vendor: null });
  });
  it("returns admin selections in their reserved order", () => {
    const slots = featuredSlotsWithEmpty([vendor(3, "trs"), vendor(1), vendor(2)]);
    expect(slots.map((entry) => entry.vendor?.slot ?? null)).toEqual([1, 2, 3]);
  });
  it("uses the required paid and TRS disclosure wording", () => {
    expect(promotionLabel("paid")).toBe("*This is a paid for promotion");
    expect(promotionLabel("trs")).toBe("*This vendor is promoted by TRS");
  });
  it("uses calendar-month assignment dates in UTC", () => {
    expect(currentMonthKey(new Date("2026-12-03T23:00:00-05:00"))).toBe("2026-12");
    expect(monthDate("2027-01")).toBe("2027-01-01");
    expect(() => monthDate("2027-13")).toThrow();
  });
});
