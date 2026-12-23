import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cleanEventDetails, emptyEventDetails, eventPhase, eventSettingsProblem, raffleCountdown, ticketsForOrder } from "@/lib/store-events";

const now = new Date("2026-12-22T12:00:00Z");
const base = { enabled: true, kind: "raffle", drawAt: "2026-12-30T00:00:00Z", ticketRule: "order", ticketAmountCents: null, ...emptyEventDetails } as const;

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

  it("keeps the event details a vendor writes within the limits customers see", () => {
    expect(eventSettingsProblem({ ...base, name: "Winter raffle", howToEnter: "Place an order.", prizes: ["Prize 1", "Prize 2", "Prize 3"], otherDetails: "Good luck." }, now)).toBe("");
    expect(eventSettingsProblem({ ...base, name: "x".repeat(81) }, now)).not.toBe("");
    expect(eventSettingsProblem({ ...base, prizes: Array.from({ length: 11 }, (_, i) => `Prize ${i + 1}`) }, now)).not.toBe("");
    expect(eventSettingsProblem({ ...base, prizes: ["x".repeat(201)] }, now)).not.toBe("");
    expect(cleanEventDetails({ ...emptyEventDetails, name: "  Winter raffle ", prizes: [" Gift card ", "", "  "] })).toMatchObject({ name: "Winter raffle", prizes: ["Gift card"] });
  });

  it("requires the start date to come before the end date and gives tickets only between them", () => {
    expect(eventSettingsProblem({ ...base, startsAt: "2026-12-30T00:00:00Z" }, now)).not.toBe("");
    expect(eventSettingsProblem({ ...base, startsAt: "2026-12-31T00:00:00Z" }, now)).not.toBe("");
    expect(eventSettingsProblem({ ...base, startsAt: "2026-12-25T00:00:00Z" }, now)).toBe("");
    expect(eventPhase({ startsAt: "2026-12-25T00:00:00Z", drawAt: "2026-12-30T00:00:00Z" }, now)).toBe("upcoming");
    expect(eventPhase({ startsAt: "2026-12-20T00:00:00Z", drawAt: "2026-12-30T00:00:00Z" }, now)).toBe("running");
    expect(eventPhase({ startsAt: null, drawAt: "2026-12-30T00:00:00Z" }, now)).toBe("running");
    expect(eventPhase({ startsAt: "2026-12-01T00:00:00Z", drawAt: "2026-12-21T00:00:00Z" }, now)).toBe("ended");
    const sql = readFileSync("drizzle/migrations/0126_vendor_event_details.sql", "utf8");
    expect(sql).toContain("AND (e.starts_at IS NULL OR e.starts_at <= now())");
    expect(sql).toContain("NEW.starts_at >= NEW.draw_at");
  });
  it("lets only the vendor cancel a running event, removes its tickets and hides it from customers at once", () => {
    const sql = readFileSync("drizzle/migrations/0137_cancel_vendor_event.sql", "utf8");
    expect(sql).toContain("OR NOT public.owns_vendor(_vendor_id)");
    expect(sql).toContain("public.current_session_is_view_as()");
    expect(sql).toContain("SET enabled = false, cancelled_at = now(), round = round + 1");
    expect(sql).toContain("DELETE FROM public.vendor_raffle_tickets WHERE vendor_id = _vendor_id");
    expect(sql).toContain("IF NEW.enabled THEN NEW.cancelled_at := NULL; END IF;");
    const later = readFileSync("drizzle/migrations/0138_cancelled_events_hidden_at_once.sql", "utf8");
    expect(later).toContain("USING (enabled OR public.owns_vendor(vendor_id))");
    expect(later).not.toContain("cancelled_at");
  });
});
