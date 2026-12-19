import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PRIORITY_SUPPORT_MONTHLY_CENTS, VENDOR_PREMIUM_OFFERS } from "../lib/vendor-premium.server";

it("prices vendor Priority Support at $50 per month", () => {
  expect(PRIORITY_SUPPORT_MONTHLY_CENTS).toBe(5_000);
  expect(VENDOR_PREMIUM_OFFERS.supportPrice).toBe("$50");
});

it("keeps vendor-only prices out of the page code that every visitor can download", () => {
  const page = readFileSync("src/routes/_authenticated/vendor-premium.tsx", "utf8");
  for (const secret of ["$100", "$85", "$50", ...VENDOR_PREMIUM_OFFERS.spots.map((s) => s.text), VENDOR_PREMIUM_OFFERS.supportText]) expect(page).not.toContain(secret);
  expect(page).not.toContain("vendor-premium.server");
});
