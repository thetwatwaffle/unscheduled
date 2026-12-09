import { describe, expect, it } from "vitest";
import { describeDevice, membersToReview, newAddressSignIns, type LoginRow } from "@/lib/login-history";

const row = (id: string, user: string, ip: string, day: number): LoginRow => ({ id, user_id: user, ip, device: "x", signed_in_at: new Date(Date.UTC(2026, 11, day)).toISOString() });

describe("sign-in address review", () => {
  it("does not flag a member's first sign-in or their usual addresses", () => {
    const rows = [row("1", "a", "1.1.1.1", 1), row("2", "a", "2.2.2.2", 2), row("3", "a", "1.1.1.1", 3)];
    expect([...newAddressSignIns(rows)]).toEqual(["2"]);
  });
  it("flags a sign-in from an address never used before", () => {
    const rows = [row("1", "a", "1.1.1.1", 1), row("2", "a", "1.1.1.1", 2), row("3", "a", "9.9.9.9", 3)];
    expect(newAddressSignIns(rows).has("3")).toBe(true);
  });
  it("only asks for review when the new address is recent", () => {
    const rows = [row("1", "a", "1.1.1.1", 1), row("2", "a", "9.9.9.9", 2)];
    expect(membersToReview(rows, Date.UTC(2026, 11, 5)).has("a")).toBe(true);
    expect(membersToReview(rows, Date.UTC(2026, 11, 30)).has("a")).toBe(false);
  });
  it("labels devices roughly", () => {
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/120 Mobile Safari/537")).toBe("Android phone · Chrome");
  });
});

import { isEmergencyPinCandidate } from "@/lib/account-schema";
describe("emergency PIN candidates", () => {
  it("accepts only six to eight numeric digits for server verification", () => {
    for (const p of ["123456", "0123456", "00012345"]) expect(isEmergencyPinCandidate(p)).toBe(true);
  });
  it("retires help and rejects short, long, spaced and nonnumeric emergency inputs", () => {
    for (const p of ["help", "HELP", "HelP", "1234", "12345", "123456789", " 123456", "123456 ", "abc123", "correct horse battery"]) expect(isEmergencyPinCandidate(p)).toBe(false);
  });
});
