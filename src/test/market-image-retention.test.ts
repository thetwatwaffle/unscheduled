import { describe, expect, it } from "vitest";
import { imageEligibleForRemoval } from "@/lib/market-image-retention";

describe("market photo retention", () => {
  const start = "2026-12-01T12:00:00Z";
  it("retains unused photos until seven complete days have passed", () => {
    expect(imageEligibleForRemoval(start, false, Date.parse("2026-12-08T11:59:59Z"))).toBe(false);
    expect(imageEligibleForRemoval(start, false, Date.parse("2026-12-08T12:00:00Z"))).toBe(true);
  });
  it("never removes a photo still used by a store or listing", () => {
    expect(imageEligibleForRemoval(start, true, Date.parse("2027-12-01T12:00:00Z"))).toBe(false);
    expect(imageEligibleForRemoval(null, false, Date.parse("2027-12-01T12:00:00Z"))).toBe(false);
  });
  it("restarts seven days when a reused photo becomes unused again", () => {
    expect(imageEligibleForRemoval("2026-12-07T12:00:00Z", false, Date.parse("2026-12-08T12:00:00Z"))).toBe(false);
  });
});