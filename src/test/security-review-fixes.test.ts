import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0142_security_review_fixes.sql", "utf8");

it("stamps chat, private message and listing times from the database clock and keeps them fixed", () => {
  expect(sql).toMatch(/IF TG_OP = 'INSERT' THEN NEW\.created_at := now\(\); ELSE NEW\.created_at := OLD\.created_at; END IF;/);
  for (const table of ["chat_messages", "pgp_messages", "products"]) {
    expect(sql).toContain(`BEFORE INSERT OR UPDATE ON public.${table} FOR EACH ROW EXECUTE FUNCTION public.stamp_created_at()`);
  }
});

it("takes a review's name from the reviewer's own account", () => {
  expect(sql).toMatch(/SELECT pr\.display_name INTO _name FROM public\.profiles pr WHERE pr\.id = NEW\.user_id;/);
  expect(sql).toMatch(/NEW\.author_name := _name;/);
});

it("shows a removed chat message only to its author and whoever removed it", () => {
  expect(sql).toMatch(/USING \(removed_at IS NULL OR author_id = \(SELECT auth\.uid\(\)\) OR removed_by = \(SELECT auth\.uid\(\)\)\)/);
});

it("hides cleared account locks and who changed the founding settings", () => {
  expect(sql).toMatch(/USING \(cleared_at IS NULL AND public\.can_review_panic_lock\(target_is_admin\)\)/);
  expect(sql).toMatch(/GRANT SELECT \(singleton, launch_date, required_ms, updated_at\) ON public\.founding_settings TO authenticated/);
});

it("keeps a store's private notes to its vendor and admins", () => {
  const notes = readFileSync("drizzle/migrations/0143_store_policy_notes_private_table.sql", "utf8");
  // The notes table gives the browser nothing; only the checked function hands notes out.
  expect(notes).toMatch(/REVOKE ALL ON public\.vendor_store_policy_notes FROM public, anon, authenticated/);
  expect(notes).toMatch(/public\.has_role\(auth\.uid\(\), 'admin'\) OR public\.owns_vendor\(n\.vendor_id\)/);
  // Who reviewed a request is not among the readable columns.
  expect(sql + notes).not.toMatch(/GRANT SELECT \([^)]*reviewed_by/);
});

it("opens an invite link only while its creator may still invite", () => {
  const uses = sql.match(/AND public\.account_invite_issuer_allowed\(i\.created_by\)/g) ?? [];
  expect(uses).toHaveLength(4);
});

it("never creates a real-XMR wallet for the vendor when a buyer checks out", () => {
  const src = readFileSync("src/lib/market-mainnet-orders.functions.ts", "utf8");
  expect(src).not.toContain("ensureMainnetAccount(supabaseAdmin, vendor.data.user_id)");
  expect(src).toContain("hasMainnetAccount(supabaseAdmin, vendor.data.user_id)");
});
