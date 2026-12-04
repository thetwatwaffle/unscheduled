import { describe, expect, it } from "vitest";
import { feedbackDue, feedbackSchema } from "@/lib/member-feedback";
describe("mandatory weekly feedback", () => {
  it("requires the first response", () => expect(feedbackDue(null, Date.parse("2026-12-04T00:00:00Z"))).toBe(true));
  it("requires another response exactly seven days later, not sooner", () => {
    const last = "2026-12-04T00:00:00Z";
    expect(feedbackDue(last, Date.parse("2026-12-10T23:59:59Z"))).toBe(false);
    expect(feedbackDue(last, Date.parse("2026-12-11T00:00:00Z"))).toBe(true);
  });
  it("rejects blank and whitespace-only feedback", () => {
    expect(feedbackSchema.safeParse("").success).toBe(false);
    expect(feedbackSchema.safeParse("   ").success).toBe(false);
  });
  it.each(["None", "N/A", "No Comment"])("accepts %s", value => expect(feedbackSchema.parse(value)).toBe(value));
});