import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0110_close_self_award_gaps.sql", "utf8");

it("refuses an admin switching a paid outfit pack on for their own account", () => {
  expect(sql).toMatch(/_enabled AND _user_id = auth\.uid\(\) AND NOT public\.is_site_owner\(\)/);
});

it("lets a member settle only overdue orders they are part of", () => {
  expect(sql).toMatch(/_member IS NULL OR o\.buyer_id = _member OR EXISTS \(SELECT 1 FROM public\.vendors v WHERE v\.id = o\.vendor_id AND v\.user_id = _member\)/);
});

it("counts a finished race only against an uncounted start old enough to have been run", () => {
  expect(sql).toMatch(/s\.counted_at IS NULL/);
  expect(sql).toMatch(/waffle_dash_min_time_ms\(s\.track_id\)/);
});

it("retires the untimed way of saving a run for members", () => {
  expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION "public"\."record_waffle_dash_run"\(text, text, integer\) FROM PUBLIC, anon, authenticated/);
});

it("dismisses location alerts only for the protected admin role, with no exempt-account shortcut", () => {
  const src = readFileSync("src/lib/location-failsafe.functions.ts", "utf8");
  const handler = src.slice(src.indexOf("export const dismissLocationMatch"), src.indexOf("export const getLocationMatchOverview"));
  expect(handler).toContain("await requireAdmin(context)");
  expect(handler).not.toContain("isLockdownExempt");
});
