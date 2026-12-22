import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0135_review_keeps_product_picture.sql", "utf8");

it("hands a deleted listing's picture to its reviews", () => {
  expect(sql).toContain("UPDATE public.product_reviews SET product_image = OLD.image_url WHERE listing_id = OLD.id;");
  expect(sql).toContain("CREATE TRIGGER keep_review_picture BEFORE DELETE ON public.products");
});

it("does not clean up a picture a review is keeping", () => {
  expect(sql).toContain("AND NOT EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=m.path)");
  expect(sql).toContain("CREATE TRIGGER track_review_image AFTER DELETE OR UPDATE OF product_image ON public.product_reviews");
});

it("gives neither the customer nor the vendor control over the kept picture", () => {
  expect(sql).toContain("NEW.product_image := OLD.product_image;");
  expect(sql).toContain("NEW.product_image := NULL;");
  expect(sql.match(/AND NOT EXISTS \(SELECT 1 FROM public\.product_reviews r WHERE r\.product_image = objects\.name\)/g)).toHaveLength(2);
});
