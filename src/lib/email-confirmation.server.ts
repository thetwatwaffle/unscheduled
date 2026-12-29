import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Finishes email confirmations that the sign-in service leaves half done.
 *
 * Staff-created accounts start on a placeholder address nobody can open, and the sign-in service wants a
 * second confirmation from that address before it switches to the member's own one. The database lookup
 * returns only accounts still on the placeholder whose NEW address has already opened its link, so opening
 * that one link is what confirms it. Accounts with a real current address are never touched: they keep the
 * two-address check. Never throws and returns no address to callers that did not ask about their own account.
 */
export async function finishConfirmedEmails(userId?: string): Promise<{ userId: string; email: string }[]> {
  const finished: { userId: string; email: string }[] = [];
  try {
    const ready = await supabaseAdmin.rpc("confirmed_placeholder_email_changes", userId ? { _user: userId } : {});
    if (ready.error) return finished;
    for (const row of ready.data ?? []) {
      const result = await supabaseAdmin.auth.admin.updateUserById(row.user_id, { email: row.new_email, email_confirm: true });
      if (!result.error) finished.push({ userId: row.user_id, email: row.new_email });
    }
  } catch { /* the member simply stays on "awaiting confirmation" and the next visit tries again */ }
  return finished;
}
