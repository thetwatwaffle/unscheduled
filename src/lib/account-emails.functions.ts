import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Emails about the caller's own account. Each one goes only to the caller's own confirmed address with fixed wording,
 * so the browser chooses neither the recipient nor the text.
 */
async function noStore() {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
}

/** After a password change. Works with a recovery session too, so it only needs a signed-in caller. */
export const notifyPasswordChanged = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await noStore();
  const { sendMemberEmail } = await import("./member-email.server");
  // At most one per ten minutes, however often it is called.
  await sendMemberEmail("security-alert", context.userId, `password-changed-${context.userId}-${Math.floor(Date.now() / 600000)}`, { alert: "password_changed" });
  return { ok: true as const };
});

/** After asking for a new address: warns the address currently on the account, which is still the confirmed one. */
export const notifyEmailChangeRequested = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await noStore();
  const { sendMemberEmail } = await import("./member-email.server");
  await sendMemberEmail("security-alert", context.userId, `email-change-${context.userId}-${Math.floor(Date.now() / 3600000)}`, { alert: "email_change_requested" });
  return { ok: true as const };
});

/** Sends the welcome email the first time a member has a confirmed address of their own, and never again. */
export const sendWelcomeEmailIfDue = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await noStore();
  const active = await context.supabase.rpc("member_session_active");
  const viewing = await context.supabase.rpc("current_session_is_view_as");
  if (active.error || !active.data || viewing.error || viewing.data) return { sent: false };
  const { memberRealEmail, sendMemberEmail } = await import("./member-email.server");
  if (!(await memberRealEmail(context.userId))) return { sent: false };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // The row is the claim: a second tab or a later login finds it and sends nothing.
  const claimed = await supabaseAdmin.from("member_welcome_emails").insert({ user_id: context.userId });
  if (claimed.error) return { sent: false };
  const result = await sendMemberEmail("welcome", context.userId, `welcome-${context.userId}`);
  if (!result.sent && result.reason === "failed") await supabaseAdmin.from("member_welcome_emails").delete().eq("user_id", context.userId);
  return { sent: result.sent };
});

/**
 * Called by the login page when a confirmation link lands there, and before a password reset is requested:
 * the person may not be signed in on that device, so it takes no input and finishes every confirmation that is ready.
 * It tells the caller only whether one was finished just now, never whose.
 */
export const finishEmailConfirmations = createServerFn({ method: "POST" }).handler(async () => {
  await noStore();
  const { finishConfirmedEmails } = await import("./email-confirmation.server");
  return { confirmed: (await finishConfirmedEmails()).length > 0 };
});
