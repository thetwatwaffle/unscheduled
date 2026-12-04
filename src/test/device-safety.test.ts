import { describe, expect, it } from "vitest";
import { matchesLockdown, sessionExpired, isLockdownExempt, LOCKDOWN_EXEMPT_USER_ID } from "@/lib/device-safety";

describe("device safety", () => {
  it("sign-ins expire after 6 hours", () => {
    const start = Date.parse("2026-12-04T00:00:00Z");
    expect(sessionExpired(new Date(start).toISOString(), start + 5.9 * 3600000)).toBe(false);
    expect(sessionExpired(new Date(start).toISOString(), start + 6 * 3600000)).toBe(true);
  });
  it("lockdown needs both secret username (any case) and exact password", () => {
    expect(matchesLockdown(" Owner ", "Secret-Pass", "owner", "Secret-Pass")).toBe(true);
    expect(matchesLockdown("owner", "secret-pass", "owner", "Secret-Pass")).toBe(false);
    expect(matchesLockdown("other", "Secret-Pass", "owner", "Secret-Pass")).toBe(false);
    expect(matchesLockdown("owner", "x", undefined, undefined)).toBe(false);
  });
  it("only the Admin account stays in during lockdown", () => {
    expect(isLockdownExempt(LOCKDOWN_EXEMPT_USER_ID)).toBe(true);
    expect(isLockdownExempt("e3461994-93a1-4710-b27c-f24087af74aa")).toBe(false);
  });
});
