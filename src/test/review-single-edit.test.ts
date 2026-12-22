import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const removal = readFileSync("drizzle/migrations/0133_review_delete_staff_only.sql", "utf8");
const sql = readFileSync("drizzle/migrations/0132_review_single_edit.sql", "utf8");

it("allows one edit per review and refuses a second", () => {
  expect(sql).toContain("IF OLD.edit_count >= 1 THEN");
  expect(sql).toContain("NEW.edit_count := OLD.edit_count + 1");
  expect(sql).toContain("BEFORE UPDATE ON public.product_reviews");
});

it("lets only the author edit, and only the rating and comment", () => {
  expect(sql).toContain('"Authors edit their review" ON public.product_reviews FOR UPDATE');
  expect(sql).toContain("NEW.product_id := OLD.product_id; NEW.user_id := OLD.user_id;");
  expect(sql).toContain("NEW.author_name := OLD.author_name; NEW.created_at := OLD.created_at;");
});

it("lets only admins and moderators remove a review, never its author or the vendor", () => {
  expect(removal).toContain("has_role((SELECT auth.uid()), 'admin'");
  expect(removal).toContain("has_role((SELECT auth.uid()), 'moderator'");
  expect(removal).not.toContain("user_id");
  expect(removal).not.toContain("owns_");
});
