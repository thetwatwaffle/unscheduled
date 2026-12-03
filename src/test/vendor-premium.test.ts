import { expect, it } from "vitest";
import { PRIORITY_SUPPORT_MONTHLY_CENTS } from "../lib/vendor-premium";

it("prices vendor Priority Support at $50 per month", () => {
  expect(PRIORITY_SUPPORT_MONTHLY_CENTS).toBe(5_000);
});