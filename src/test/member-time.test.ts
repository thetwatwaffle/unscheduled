import { describe, expect, it } from "vitest";
import { memberIntervalCredit, memberTimeParts, shouldTrackMemberTime } from "@/lib/member-time";

describe("logged-in member time", () => {
  it("only counts logged-in visits inside member pages", () => {
    expect(shouldTrackMemberTime(true, true, true)).toBe(true);
    expect(shouldTrackMemberTime(false, true, true)).toBe(false);
    expect(shouldTrackMemberTime(true, false, true)).toBe(false);
  });
  it("does not count hidden tabs", () => {
    expect(shouldTrackMemberTime(true, true, false)).toBe(false);
  });
  it("counts a 30-second foreground heartbeat", () => {
    expect(memberIntervalCredit(60_000, 30_000, 30_000, 30_000)).toBe(30_000);
  });
  it("never double counts overlapping tabs or duplicate intervals", () => {
    expect(memberIntervalCredit(60_000, 30_000, 50_000, 30_000)).toBe(10_000);
    expect(memberIntervalCredit(60_000, 30_000, 60_000, 30_000)).toBe(0);
  });
  it("does not backfill time before tracking or across disconnected gaps", () => {
    expect(memberIntervalCredit(60_000, null, null, 30_000)).toBe(0);
    expect(memberIntervalCredit(600_000, 30_000, 30_000, 30_000)).toBe(0);
  });
  it("bounds client claims by the server interval and 45-second maximum", () => {
    expect(memberIntervalCredit(60_000, 50_000, 50_000, 45_000)).toBe(10_000);
    expect(memberIntervalCredit(60_000, 0, 0, 90_000)).toBe(45_000);
  });
  it("converts accumulated time into hours and 24-hour days", () => {
    expect(memberTimeParts(90_000_000)).toEqual({ days: 1, hours: 1, minutes: 0 });
    expect(memberTimeParts(3_660_000)).toEqual({ days: 0, hours: 1, minutes: 1 });
  });
});