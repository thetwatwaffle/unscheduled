import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { eventSettingsProblem, raffleCountdown, ticketsForOrder } from "@/lib/store-events";

const now = new Date("2026-12-22T12:00:00Z");
const base = { enabled: true, kind: "raffle", drawAt: "2026-12-30T00:00:00Z", ticketRule: "order", ticketAmountCents: null } as const;

describe("vendor store events", () => {
  it("counts down to the raffle and stops once it is due", () => {
    expect(raffleCountdown("2026-12-24T13:02:03Z", now)).toEqual({ days: 2, hours: 1, minutes: 2, seconds: 3 });
    expect(raffleCountdown("2026-12-22T12:00:00Z", now)).toBeNull();
    expect(raffleCountdown("2026-12-01T00:00:00Z", now)).toBeNull();
  });

  it("requires a future date only for a raffle that is switched on", () => {
    expect(eventSettingsProblem({ ...base, drawAt: null }, now)).not.toBe("");
    expect(eventSettingsProblem({ ...base, drawAt: "2026-12-21T00:00:00Z" }, now)).not.toBe("");
    expect(eventSettingsProblem(base, now)).toBe("");
    expect(eventSettingsProblem({ ...base, kind: "giveaway", drawAt: null }, now)).toBe("");
    expect(eventSettingsProblem({ ...base, enabled: false, drawAt: null }, now)).toBe("");
  });

  it("hides switched-off events and other buyers' tickets in the database", () => {
    const sql = readFileSync("drizzle/migrations/0120_vendor_events_and_raffle_tickets.sql", "utf8");
    expect(sql).toContain("USING (enabled OR public.owns_vendor(vendor_id))");
    expect(sql).toContain("USING (buyer_id = (SELECT auth.uid()))");
    expect(sql).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*vendor_raffle_tickets TO authenticated/);
  });

  it("gives one ticket per order unless the vendor chose a dollar amount", () => {
    expect(ticketsForOrder("order", null, 50)).toBe(1);
    expect(ticketsForOrder("order", 2500, 10000)).toBe(1);
    expect(ticketsForOrder("amount", 2500, 10000)).toBe(4);
    expect(ticketsForOrder("amount", 2500, 7499)).toBe(2);
    expect(ticketsForOrder("amount", 2500, 2499)).toBe(0);
    expect(eventSettingsProblem({ ...base, ticketRule: "amount", ticketAmountCents: null }, now)).not.toBe("");
    expect(eventSettingsProblem({ ...base, ticketRule: "amount", ticketAmountCents: 2500 }, now)).toBe("");
    const sql = readFileSync("drizzle/migrations/0121_raffle_tickets_per_amount.sql", "utf8");
    expect(sql).toContain("LEAST(1000, COALESCE(NEW.items_cents, 0) / _event.ticket_amount_cents)");
  });
});
