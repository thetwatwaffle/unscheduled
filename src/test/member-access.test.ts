import { describe, expect, it } from "vitest";
import { foundingWindowEnd, hasFeatureAccess, memberContentPath, memberFeatureForPath, membershipTierRank } from "@/lib/membership-tiers";

describe("member feature access", () => {
  it("keeps Disciple access when the area minimum is Disciple", () => {
    expect(hasFeatureAccess("member", "disciple", "disciple")).toBe(true);
  });
  it("requires the configured tier", () => {
    expect(hasFeatureAccess("member", "disciple", "privileged")).toBe(false);
    expect(hasFeatureAccess("member", "honored", "privileged")).toBe(true);
  });
  it("lets an individual Allow override a higher minimum", () => {
    expect(hasFeatureAccess("member", "disciple", "exalted", "allow")).toBe(true);
  });
  it("lets an individual Deny override a qualifying tier", () => {
    expect(hasFeatureAccess("member", "exalted", "disciple", "deny")).toBe(false);
  });
  it.each(["staff", "moderator", "admin"] as const)("preserves %s operational access", (level) => {
    expect(hasFeatureAccess(level, "disciple", "exalted", "deny")).toBe(true);
  });
  it("orders the four owner-defined tiers", () => {
    expect([membershipTierRank("disciple"), membershipTierRank("privileged"), membershipTierRank("honored"), membershipTierRank("exalted")]).toEqual([1, 2, 3, 4]);
  });
});

describe("member route access and editable copy", () => {
  it.each([
    ["/market", "market"], ["/cart", "market"], ["/vendor", "market"],
    ["/chat", "chat"], ["/messages", "messages"], ["/pgp-messages", "messages"], ["/members", "members"],
    ["/orders", "orders"], ["/vendor-orders", "orders"], ["/escrow", "escrow"],
  ] as const)("maps %s to %s", (path, feature) => expect(memberFeatureForPath(path)).toBe(feature));
  it("does not restrict account, support, membership or Vault pages", () => {
    for (const path of ["/account", "/support", "/membership", "/vault"]) expect(memberFeatureForPath(path)).toBeNull();
  });
  it("shares copy across dynamic records", () => {
    expect(memberContentPath("/market/123")).toBe("/market/$vendorId");
    expect(memberContentPath("/market/product/123")).toBe("/market/product/$productId");
    expect(memberContentPath("/members/123")).toBe("/members/$userId");
    expect(memberContentPath("/orders/123")).toBe("/orders/$orderId");
  });
});

describe("founding member window", () => {
  it("ends three calendar months after launch in UTC", () => {
    expect(foundingWindowEnd("2027-01-15").toISOString()).toBe("2027-04-15T00:00:00.000Z");
  });
  it("handles year rollover", () => {
    expect(foundingWindowEnd("2026-12-03").toISOString()).toBe("2027-03-03T00:00:00.000Z");
  });
});
