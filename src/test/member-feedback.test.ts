import { describe, expect, it } from "vitest";
import { feedbackDue, feedbackSchema } from "@/lib/member-feedback";
describe("mandatory weekly feedback", () => {
  it("gives a new account seven days before its first response", () => {
    const joined = "2026-12-04T00:00:00Z";
    expect(feedbackDue(null, Date.parse(joined), joined)).toBe(false);
    expect(feedbackDue(null, Date.parse("2026-12-10T23:59:59Z"), joined)).toBe(false);
    expect(feedbackDue(null, Date.parse("2026-12-11T00:00:00Z"), joined)).toBe(true);
  });
  it("does not demand a response without a known joining date", () => {
    expect(feedbackDue(null, Date.parse("2026-12-04T00:00:00Z"))).toBe(false);
  });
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