import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { eventSettingsProblem, raffleCountdown } from "@/lib/store-events";

const now = new Date("2026-12-22T12:00:00Z");

describe("vendor store events", () => {
  it("counts down to the raffle and stops once it is due", () => {
    expect(raffleCountdown("2026-12-24T13:02:03Z", now)).toEqual({ days: 2, hours: 1, minutes: 2, seconds: 3 });
    expect(raffleCountdown("2026-12-22T12:00:00Z", now)).toBeNull();
    expect(raffleCountdown("2026-12-01T00:00:00Z", now)).toBeNull();
  });

  it("requires a future date only for a raffle that is switched on", () => {
    expect(eventSettingsProblem({ enabled: true, kind: "raffle", drawAt: null }, now)).not.toBe("");
    expect(eventSettingsProblem({ enabled: true, kind: "raffle", drawAt: "2026-12-21T00:00:00Z" }, now)).not.toBe("");
    expect(eventSettingsProblem({ enabled: true, kind: "raffle", drawAt: "2026-12-30T00:00:00Z" }, now)).toBe("");
    expect(eventSettingsProblem({ enabled: true, kind: "giveaway", drawAt: null }, now)).toBe("");
    expect(eventSettingsProblem({ enabled: false, kind: "raffle", drawAt: null }, now)).toBe("");
  });

  it("hides switched-off events and other buyers' tickets in the database", () => {
    const sql = readFileSync("drizzle/migrations/0120_vendor_events_and_raffle_tickets.sql", "utf8");
    expect(sql).toContain("USING (enabled OR public.owns_vendor(vendor_id))");
    expect(sql).toContain("USING (buyer_id = (SELECT auth.uid()))");
    expect(sql).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*vendor_raffle_tickets TO authenticated/);
    expect(sql).toContain("order_id uuid NOT NULL UNIQUE");
  });
});
