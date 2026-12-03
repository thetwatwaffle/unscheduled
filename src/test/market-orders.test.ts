import { describe, expect, it } from "vitest";
import {
  canExtendTestXmrOrder,
  canOpenTestXmrDispute,
  nextExtensionAvailableAt,
  DISPUTE_LOSS_BAN_THRESHOLD,
  DISPUTE_AFTER_EXTENSION_HOURS,
  disputeAvailableAt,
  orderDeadline,
  quoteTestXmrAtomic,
  ORDER_ACCEPT_HOURS,
  ORDER_EXTENSION_DAYS,
  ORDER_EXTENSION_LIMIT,
  ORDER_EXTENSION_WAIT_HOURS,
  ORDER_FINALIZE_DAYS,
  ORDER_SHIPPING_HOURS,
} from "@/lib/market-orders";

describe("test-XMR order quote", () => {
  it("converts the exact USD total to atomic XMR", () => {
    expect(quoteTestXmrAtomic(10000, 20000)).toBe("500000000000");
  });
  it("rounds up so the quoted amount never underpays the USD total", () => {
    expect(quoteTestXmrAtomic(1, 30000)).toBe("33333334");
  });
  it("rejects invalid or negative totals and rates", () => {
    expect(() => quoteTestXmrAtomic(0, 20000)).toThrow();
    expect(() => quoteTestXmrAtomic(100, 0)).toThrow();
    expect(() => quoteTestXmrAtomic(1.5, 20000)).toThrow();
  });
});

describe("order deadlines", () => {
  it("uses the owner's 48-hour, 72-hour, five-day and two-extension rules", () => {
    expect(ORDER_ACCEPT_HOURS).toBe(48);
    expect(ORDER_SHIPPING_HOURS).toBe(72);
    expect(ORDER_FINALIZE_DAYS).toBe(5);
    expect(ORDER_EXTENSION_DAYS).toBe(10);
    expect(ORDER_EXTENSION_LIMIT).toBe(2);
    expect(ORDER_EXTENSION_WAIT_HOURS).toBe(72);
  });
  it("shows the deadline belonging to the current state", () => {
    expect(orderDeadline({ status: "pending", accept_deadline: "2026-12-05T00:00:00Z", shipping_deadline: null, finalize_at: null })?.label).toBe("Vendor response due");
    expect(orderDeadline({ status: "accepted", accept_deadline: null, shipping_deadline: "2026-12-06T00:00:00Z", finalize_at: null })?.label).toBe("Shipping evidence due");
    expect(orderDeadline({ status: "escrow", accept_deadline: null, shipping_deadline: null, finalize_at: "2026-12-10T00:00:00Z" })?.label).toBe("Auto-finalizes");
  });
});

describe("finalization extensions", () => {
  const order = {
    status: "escrow",
    extension_count: 0,
    escrow_at: "2026-12-01T00:00:00.000Z",
    last_extended_at: null,
    finalize_at: "2026-12-06T00:00:00.000Z",
  };
  it("unlocks the first extension only after 72 hours in escrow", () => {
    expect(canExtendTestXmrOrder(order, Date.parse("2026-12-03T23:59:59.000Z"))).toBe(false);
    expect(canExtendTestXmrOrder(order, Date.parse("2026-12-04T00:00:00.000Z"))).toBe(true);
  });
  it("makes the second extension wait 72 hours after the first", () => {
    const extended = { ...order, extension_count: 1, last_extended_at: "2026-12-04T00:00:00.000Z", finalize_at: "2026-12-16T00:00:00.000Z" };
    expect(nextExtensionAvailableAt(extended.escrow_at, extended.last_extended_at)).toBe(Date.parse("2026-12-07T00:00:00.000Z"));
    expect(canExtendTestXmrOrder(extended, Date.parse("2026-12-06T23:59:59.000Z"))).toBe(false);
    expect(canExtendTestXmrOrder(extended, Date.parse("2026-12-07T00:00:00.000Z"))).toBe(true);
  });
  it("allows no more than two extensions", () => {
    expect(canExtendTestXmrOrder({ ...order, extension_count: 2 }, Date.parse("2026-12-05T00:00:00.000Z"))).toBe(false);
  });
  it("does not extend at or after the automatic finalization deadline", () => {
    expect(canExtendTestXmrOrder(order, Date.parse("2026-12-06T00:00:00.000Z"))).toBe(false);
  });
});

describe("order disputes", () => {
  const order = {
    status: "escrow",
    extension_count: 1,
    last_extended_at: "2026-12-04T00:00:00.000Z",
    finalize_at: "2026-12-16T00:00:00.000Z",
  };
  it("opens 48 hours after the first extension", () => {
    expect(DISPUTE_AFTER_EXTENSION_HOURS).toBe(48);
    expect(disputeAvailableAt(order.last_extended_at)).toBe(Date.parse("2026-12-06T00:00:00.000Z"));
    expect(canOpenTestXmrDispute(order, Date.parse("2026-12-05T23:59:59.000Z"))).toBe(false);
    expect(canOpenTestXmrDispute(order, Date.parse("2026-12-06T00:00:00.000Z"))).toBe(true);
  });
  it("starts a fresh 48-hour dispute wait after the second extension", () => {
    const extended = { ...order, extension_count: 2, last_extended_at: "2026-12-07T00:00:00.000Z", finalize_at: "2026-12-26T00:00:00.000Z" };
    expect(canOpenTestXmrDispute(extended, Date.parse("2026-12-08T23:59:59.000Z"))).toBe(false);
    expect(canOpenTestXmrDispute(extended, Date.parse("2026-12-09T00:00:00.000Z"))).toBe(true);
  });
  it("requires an extension, an escrow status, and time before finalization", () => {
    expect(canOpenTestXmrDispute({ ...order, extension_count: 0, last_extended_at: null }, Date.parse("2026-12-06T00:00:00.000Z"))).toBe(false);
    expect(canOpenTestXmrDispute({ ...order, status: "completed" }, Date.parse("2026-12-06T00:00:00.000Z"))).toBe(false);
    expect(canOpenTestXmrDispute(order, Date.parse("2026-12-16T00:00:00.000Z"))).toBe(false);
  });
  it("permanently bans on the third lost dispute", () => {
    expect(DISPUTE_LOSS_BAN_THRESHOLD).toBe(3);
  });
});
