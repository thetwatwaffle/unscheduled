import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const policy = readFileSync("drizzle/migrations/0130_reviews_buyers_only.sql", "utf8");
const rule = readFileSync("drizzle/migrations/0131_reviews_after_delivery.sql", "utf8");

it("only lets a member post a review on a product they have bought", () => {
  expect(policy).toContain('ALTER POLICY "Members post reviews" ON public.product_reviews');
  expect(policy).toContain("user_id = (SELECT auth.uid()) AND (SELECT public.can_review_product(product_id))");
  expect(rule).toContain("o.buyer_id = auth.uid()");
});

it("counts an order only after delivery or once a dispute is opened", () => {
  expect(rule).toContain("(o.status IN ('finalizing', 'completed') OR o.disputed_at IS NOT NULL)");
  for (const status of ["pending", "manual", "funding", "accepted", "shipped", "escrow", "cancelled", "rejected", "refunding"]) expect(rule).not.toContain(`'${status}'`);
});
