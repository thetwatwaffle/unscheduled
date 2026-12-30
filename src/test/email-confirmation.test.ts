import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emailLinkOutcome } from "@/lib/email-link-outcome";

describe("email confirmation link", () => {
  it("recognises an accepted link, an expired one and an ordinary visit", () => {
    expect(emailLinkOutcome("#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email")).toBe("accepted");
    expect(emailLinkOutcome("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired")).toBe("expired");
    expect(emailLinkOutcome("")).toBeNull();
    expect(emailLinkOutcome("#access_token=abc&type=email_change")).toBeNull();
  });

  it("finishes a confirmation only for a placeholder account whose own address opened its link", () => {
    const sql = readFileSync("drizzle/migrations/0165_confirmed_placeholder_email_changes.sql", "utf8");
    expect(sql).toContain("lower(u.email) LIKE '%.invalid'");
    expect(sql).toContain("u.email_change_confirm_status = 1");
    expect(sql).toContain("coalesce(u.email_change_token_new, '') = ''");
    expect(sql).toContain("coalesce(u.email_change_token_current, '') <> ''");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.confirmed_placeholder_email_changes\(uuid\) FROM PUBLIC, anon, authenticated/);
  });
});
