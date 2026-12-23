import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0110_close_self_award_gaps.sql", "utf8");

it("refuses an admin switching a paid outfit pack on for their own account", () => {
  expect(sql).toMatch(/_enabled AND _user_id = auth\.uid\(\) AND NOT public\.is_site_owner\(\)/);
});

it("lets a member settle only overdue orders they are part of", () => {
  expect(sql).toMatch(/_member IS NULL OR o\.buyer_id = _member OR EXISTS \(SELECT 1 FROM public\.vendors v WHERE v\.id = o\.vendor_id AND v\.user_id = _member\)/);
});

it("counts a race and accepts a time only after the site replayed that race", () => {
  const verified = readFileSync("drizzle/migrations/0124_waffle_dash_verified_runs.sql", "utf8");
  // Only the site's server may confirm a race.
  expect(verified).toMatch(/REVOKE ALL ON FUNCTION public\.attest_waffle_dash_run\(uuid, uuid, text, integer\) FROM PUBLIC, anon, authenticated/);
  // A time is saved only when it equals the confirmed one.
  expect(verified).toMatch(/_start\.verified_time_ms IS NULL OR _start\.verified_time_ms <> _time_ms/);
  // The old member-callable race counter adds nothing any more.
  const counter = verified.slice(verified.indexOf("FUNCTION public.record_waffle_dash_race()"), verified.indexOf("FUNCTION public.record_waffle_dash_run("));
  expect(counter).not.toMatch(/INSERT|UPDATE/);
  // A confirmed race still cannot be handed in sooner than it takes to run, and counts once.
  expect(verified).toMatch(/clock_timestamp\(\) - _start\.started_at\) \* 1000 < _time_ms/);
  expect(verified).toMatch(/IF _start\.counted_at IS NULL THEN/);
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

it("shows the location alert feed only while the account still holds the protected admin role", () => {
  const src = readFileSync("src/lib/location-failsafe.functions.ts", "utf8");
  const handler = src.slice(src.indexOf("export const getLocationMatchAlerts"), src.indexOf("export const dismissLocationMatch"));
  expect(handler).toContain("await requireAdmin(context)");
  expect(handler.indexOf("await requireAdmin(context)")).toBeLessThan(handler.indexOf("supabaseAdmin"));
});

it("never issues a shareable link for private game files", () => {
  // Every file is fetched with the member's own session, so a suspension applies to the very next file.
  for (const file of ["src/components/games/private-game-files.ts", "src/components/games/use-private-game-files.ts", "src/components/games/project-unscheduled/game-assets.ts"]) {
    expect(readFileSync(file, "utf8")).not.toMatch(/createSignedUrl/);
  }
  expect(readFileSync("src/components/games/private-game-files.ts", "utf8")).toContain(".download(path)");
});

it("draws no outfit until the member's packs are known", () => {
  const src = readFileSync("src/components/games/waffle-dash/WaffleDashApp.tsx", "utf8");
  expect(src).toContain("ownedPacks ? storedParty : enforceOutfits(storedParty, memberId, NO_PACKS)");
});
