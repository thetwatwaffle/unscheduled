import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type MemberEmailResult = { sent: true } | { sent: false; reason: "no-email" | "unsubscribed" | "failed" };

/** The member's own confirmed address, or null while they only have the placeholder staff-created accounts start with. */
export async function memberRealEmail(userId: string) {
  const account = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = account.data.user?.email ?? "";
  if (account.error || !email || !account.data.user?.email_confirmed_at || email.toLowerCase().endsWith(".invalid")) return null;
  return email;
}

/**
 * Sends one fixed template to one member. The address and name are read here, never taken from the browser.
 * Never throws and never logs the address: the action that triggered the email must not fail because of it.
 */
export async function sendMemberEmail(template: string, userId: string, idempotencyKey: string, extra: Record<string, string> = {}): Promise<MemberEmailResult> {
  try {
    const email = await memberRealEmail(userId);
    if (!email) return { sent: false, reason: "no-email" };
    const profile = await supabaseAdmin.from("profiles").select("username").eq("id", userId).maybeSingle();
    const { sendTemplateEmail } = await import("./email-templates/send-email");
    const result = await sendTemplateEmail(template, email, {
      templateData: { ...extra, ...(profile.data?.username ? { name: profile.data.username } : {}) },
      idempotencyKey,
    });
    return result.sent ? { sent: true } : { sent: false, reason: "unsubscribed" };
  } catch {
    return { sent: false, reason: "failed" };
  }
}
