import { describe, expect, it } from "vitest";
import { verifiedByStore, countedByReferrer, referableStores, referralProblem, showReferralButton, type Referral } from "@/lib/referrals";

const store = (vendorId: string) => ({ vendorId, name: vendorId, rewards: "" });
const referral = (referrerName: string, status: Referral["status"]): Referral => ({ id: referrerName + status + Math.random(), vendorId: "v", platform: "signal", handle: "@x", status, createdAt: "2026-12-22T00:00:00Z", referrerName });

describe("store referrals", () => {
  it("hides the Vault button when no store accepts referrals", () => {
    expect(showReferralButton([], null)).toBe(false);
    expect(showReferralButton([store("a")], null)).toBe(true);
  });
  it("never offers a vendor their own store", () => {
    expect(showReferralButton([store("mine")], "mine")).toBe(false);
    expect(referableStores([store("mine"), store("other")], "mine").map((s) => s.vendorId)).toEqual(["other"]);
  });
  it("needs a store, an app and a username", () => {
    expect(referralProblem("", "signal", "@sam")).toMatch(/store/);
    expect(referralProblem("v", "", "@sam")).toMatch(/app/);
    expect(referralProblem("v", "carrier-pigeon", "@sam")).toMatch(/app/);
    expect(referralProblem("v", "signal", " ")).toMatch(/username/);
    expect(referralProblem("v", "signal", "x".repeat(101))).toMatch(/100/);
    expect(referralProblem("v", "telegram", "@sam")).toBe("");
  });
  it("needs a full address for email referrals", () => {
    expect(referralProblem("v", "email", "sam")).toMatch(/email/);
    expect(referralProblem("v", "email", "sam@example.com")).toBe("");
  });
  it("adds only verified referrals to the member's account", () => {
    expect(verifiedByStore([referral("Ann", "counted"), referral("Ann", "pending"), referral("Ann", "declined")])).toEqual([{ vendorId: "v", verified: 1 }]);
  });
  it("totals only counted referrals per member", () => {
    expect(countedByReferrer([referral("Ann", "counted"), referral("Ann", "counted"), referral("Ann", "pending"), referral("Bo", "declined"), referral("Cy", "counted")]))
      .toEqual([{ name: "Ann", counted: 2 }, { name: "Cy", counted: 1 }]);
  });
});
