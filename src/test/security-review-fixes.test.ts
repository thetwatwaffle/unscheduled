import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("drizzle/migrations/0177_security_review_fixes.sql", "utf8");
const between = (from: string, to: string) => sql.slice(sql.indexOf(from), sql.indexOf(to, sql.indexOf(from)));

describe("security review rules", () => {
  it("lets only the site record Discord update history", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Active admins record Discord updates"');
    expect(sql).toContain("REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.discord_update_posts FROM anon, authenticated");
    expect(readFileSync("src/lib/discord.functions.ts", "utf8")).toContain('supabaseAdmin.from("discord_update_posts").insert(');
  });

  it("keeps Discord account numbers out of browser reach", () => {
    expect(sql).toContain("REVOKE ALL ON public.member_discord_links FROM PUBLIC, anon, authenticated");
    expect(readFileSync("src/lib/member-profile-queries.ts", "utf8")).not.toContain("member_discord_links");
  });

  it("gives a host no win from a tournament they ended early", () => {
    expect(between("WHEN 'tournament_wins'", "WHEN 'member_days'")).toContain("t.host_id <> _user OR NOT EXISTS");
  });

  it("re-checks the issuer when a one-time invite is finished", () => {
    const fn = between("FUNCTION public.finish_account_invite", "$function$;");
    expect(fn).toContain("public.account_invite_issuer_allowed(i.created_by)");
    expect(fn).toContain("public.customer_invite_issuer_allowed(i.created_by, i.vendor_id)");
    expect(readFileSync("src/lib/invites.functions.ts", "utf8")).toContain('rpc("finish_account_invite"');
  });

  it("stops an admin reviewing their own store's exemption", () => {
    expect(between("FUNCTION public.review_harm_reduction_exemption", "$function$;")).toContain("public.is_store_owner(_vendor_id, auth.uid())");
  });

  it("never saves a new chat message as edited, and limits the remover's view to one minute", () => {
    expect(between("FUNCTION public.clear_new_chat_message_marks", "$function$;")).toContain("NEW.edited_at := NULL");
    expect(sql).toContain("removed_at > now() - interval '1 minute'");
  });

  it("records the product on every checkout line", () => {
    expect(sql).toContain("jsonb_build_object(''product_id'', p.id, ''product'', p.name,");
    expect(sql).toContain("IF n <> 4 THEN RAISE EXCEPTION");
  });
});
