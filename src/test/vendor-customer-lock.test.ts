import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0117_vendor_customer_locks.sql", "utf8");
const helper = readFileSync("drizzle/migrations/0118_invite_vendor_choice.sql", "utf8");

it("limits a member only while the vendor who invited them has the Admin switch on", () => {
  expect(helper).toContain("COALESCE(i.vendor_id, (SELECT c.id FROM public.vendors c WHERE c.user_id = i.created_by))");
  expect(helper).toContain("JOIN public.vendor_customer_locks l ON l.vendor_id = v.id");
  expect(helper).toContain("i.used_by = auth.uid()");
});

it("never limits staff or members who run a shop themselves", () => {
  expect(helper).toContain("r.role IN ('admin','moderator','staff')");
  expect(helper).toContain("mine.user_id = auth.uid()");
});

it("hides other vendors' shops, listings, prices, reviews, policies and featured cards from a limited member", () => {
  for (const table of ["vendors", "products", "vendor_store_policies", "market_featured_vendors", "product_options", "product_reviews"]) {
    expect(sql).toContain(`"Invited customers see their vendor only" ON public.${table} AS RESTRICTIVE FOR SELECT`);
  }
  expect(sql).toContain("AND (_only IS NULL OR v.id = _only)");
});

it("keeps a limited member out of other vendors' chat rooms", () => {
  expect(sql).toContain("IF _only IS NOT NULL AND _room.vendor_id <> _only THEN RETURN false; END IF;");
});

it("lets only admins turn the switch on or off", () => {
  expect(sql).toMatch(/"Admins turn the lock on"[\s\S]*?has_role\(\(SELECT auth\.uid\(\)\), 'admin'\)/);
  expect(sql).toMatch(/"Admins turn the lock off"[\s\S]*?has_role\(\(SELECT auth\.uid\(\)\), 'admin'\)/);
});
