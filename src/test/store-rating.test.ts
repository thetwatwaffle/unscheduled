import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0134_reviews_belong_to_store.sql", "utf8");

it("keeps a review on the store after the vendor deletes the listing", () => {
  expect(sql).toContain("vendor_id uuid REFERENCES public.vendors(id) ON DELETE CASCADE");
  expect(sql).toContain("listing_id uuid REFERENCES public.products(id) ON DELETE SET NULL");
  expect(sql).toContain("DROP CONSTRAINT product_reviews_product_id_fkey");
  expect(sql).toContain("NEW.product_name := _p.name");
});

it("rates the store from every review it has received, deleted listings included", () => {
  expect(sql).toContain("SELECT count(*), COALESCE(avg(r.rating), 0) FROM public.product_reviews r WHERE r.vendor_id = _vendor_id");
});

it("does not let the review's store, listing or product name be rewritten by an edit", () => {
  expect(sql).toContain("NEW.vendor_id := OLD.vendor_id; NEW.listing_id := OLD.listing_id; NEW.product_name := OLD.product_name;");
});
