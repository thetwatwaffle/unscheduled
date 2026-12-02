import { describe, expect, it } from "vitest";
import { MEMBERSHIP_BILLING_INTERVAL, membershipTiers } from "@/lib/membership-tiers";

describe("Membership pricing", () => {
  it("keeps The Disciple free", () => {
    const disciple = membershipTiers.find((tier) => tier.id === "disciple");
    expect(disciple?.priceCents).toBe(0);
  });

  it.each([["privileged", 500], ["honored", 1500], ["exalted", 2500]])("prices %s at %i USD cents", (id, cents) => {
    expect(membershipTiers.find((tier) => tier.id === id)?.priceCents).toBe(cents);
  });

  it("bills paid membership monthly", () => {
    expect(MEMBERSHIP_BILLING_INTERVAL).toBe("month");
  });
});