import { describe, expect, it } from "vitest";
import { canCancelOrder } from "@/components/cancel-order-control";

describe("order cancellation", () => {
  it("lets buyers cancel manual orders", () => expect(canCancelOrder({ workflow: "manual", status: "manual", isBuyer: true, isStaff: false })).toBe(true));
  it("lets buyers cancel XMR orders before shipping approval only", () => {
    expect(canCancelOrder({ workflow: "test_xmr", status: "accepted", isBuyer: true, isStaff: false })).toBe(true);
    expect(canCancelOrder({ workflow: "test_xmr", status: "escrow", isBuyer: true, isStaff: false })).toBe(false);
  });
  it("lets staff cancel any open test order", () => expect(canCancelOrder({ workflow: "test_xmr", status: "disputed", isBuyer: false, isStaff: true })).toBe(true));
  it("blocks vendors and closed orders", () => {
    expect(canCancelOrder({ workflow: "manual", status: "manual", isBuyer: false, isStaff: false })).toBe(false);
    expect(canCancelOrder({ workflow: "manual", status: "cancelled", isBuyer: true, isStaff: true })).toBe(false);
  });
});
