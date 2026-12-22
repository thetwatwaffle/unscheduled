import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canCancelOrder } from "@/components/cancel-order-control";
import { manualOrderActions, manualOrderSteps } from "@/lib/market-orders";

const who = { isBuyer: false, isVendor: false, isAdmin: false };
const base = { accepted_at: null, shipped_at: null, disputed_at: null, dispute_resolved_by: null };
const lit = (order: Parameters<typeof manualOrderSteps>[0]) => manualOrderSteps(order).filter((step) => step.done).map((step) => step.key);

describe("direct-payment order steps", () => {
  it("lets only the vendor accept or reject a new order, then mark it shipped", () => {
    expect(manualOrderActions({ ...who, isVendor: true, status: "pending" })).toEqual(["accept", "reject"]);
    expect(manualOrderActions({ ...who, isVendor: true, status: "accepted" })).toEqual(["ship"]);
    expect(manualOrderActions({ ...who, isBuyer: true, status: "pending" })).toEqual([]);
    expect(manualOrderActions({ ...who, isBuyer: true, status: "accepted" })).toEqual([]);
  });
  it("lets only the buyer choose delivered or dispute once shipped", () => {
    expect(manualOrderActions({ ...who, isBuyer: true, status: "shipped" })).toEqual(["delivered", "dispute"]);
    expect(manualOrderActions({ ...who, isVendor: true, status: "shipped" })).toEqual([]);
  });
  it("lets only an admin outside the order settle a dispute", () => {
    expect(manualOrderActions({ ...who, isAdmin: true, status: "disputed" })).toEqual(["settle"]);
    expect(manualOrderActions({ ...who, isAdmin: true, isVendor: true, status: "disputed" })).toEqual([]);
    expect(manualOrderActions({ ...who, isAdmin: true, isBuyer: true, status: "disputed" })).toEqual(["delivered"]);
    expect(manualOrderActions({ ...who, isVendor: true, status: "disputed" })).toEqual([]);
  });
  it("lights each step as the order moves along", () => {
    expect(lit({ ...base, status: "pending" })).toEqual(["placed"]);
    expect(lit({ ...base, status: "accepted", accepted_at: "t" })).toEqual(["placed", "accepted"]);
    expect(lit({ ...base, status: "shipped", accepted_at: "t", shipped_at: "t" })).toEqual(["placed", "accepted", "shipped"]);
    expect(lit({ ...base, status: "completed", accepted_at: "t", shipped_at: "t" })).toEqual(["placed", "accepted", "shipped", "delivered"]);
    expect(lit({ ...base, status: "disputed", accepted_at: "t", shipped_at: "t", disputed_at: "t" })).toEqual(["placed", "accepted", "shipped", "dispute"]);
    expect(lit({ ...base, status: "completed", accepted_at: "t", shipped_at: "t", disputed_at: "t", dispute_resolved_by: "admin" })).toEqual(["placed", "accepted", "shipped", "dispute"]);
  });
  it("keeps cancelling to the buyer before shipping and to staff afterwards", () => {
    expect(canCancelOrder({ workflow: "manual", status: "accepted", isBuyer: true, isStaff: false })).toBe(true);
    expect(canCancelOrder({ workflow: "manual", status: "shipped", isBuyer: true, isStaff: false })).toBe(false);
    expect(canCancelOrder({ workflow: "manual", status: "shipped", isBuyer: false, isStaff: true })).toBe(true);
    expect(canCancelOrder({ workflow: "manual", status: "completed", isBuyer: true, isStaff: true })).toBe(false);
  });
  it("enforces the same roles in the database and never moves funds", () => {
    const sql = readFileSync("drizzle/migrations/0123_manual_order_stages.sql", "utf8");
    const fn = sql.slice(sql.indexOf("FUNCTION public.advance_manual_order"), sql.indexOf("FUNCTION public.cancel_market_order"));
    expect(fn).toContain("workflow='manual'");
    expect(fn).toContain("IF NOT _vendor OR _o.status <> 'pending'");
    expect(fn).toContain("IF NOT _buyer OR _o.status <> 'shipped'");
    expect(fn).toContain("IF _buyer OR _vendor THEN RAISE EXCEPTION 'Another admin must settle");
    expect(fn).not.toMatch(/ledger|transfer/);
  });
});
