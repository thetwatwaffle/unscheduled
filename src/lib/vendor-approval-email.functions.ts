import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type VendorApprovalEmailResult = { sent: true } | { sent: false; reason: "no-email" | "unsubscribed" | "failed" };

/**
 * Sends the one-off congratulations email after an admin makes a member a vendor.
 * The caller only names the member: the address, the name and the proof of vendor status are read on the server.
 */
export const sendVendorApprovedEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }): Promise<VendorApprovalEmailResult> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const active = await context.supabase.rpc("member_session_active");
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (active.error || !active.data || role.error || !role.data) throw new Error("Admin access required.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const vendor = await supabaseAdmin.from("vendors").select("id").eq("user_id", data.userId).maybeSingle();
    if (vendor.error || !vendor.data) throw new Error("This member is not a vendor.");

    const account = await supabaseAdmin.auth.admin.getUserById(data.userId);
    const email = account.data.user?.email ?? "";
    // Staff-created accounts start with a placeholder address that cannot receive mail.
    if (account.error || !email || !account.data.user?.email_confirmed_at || email.toLowerCase().endsWith(".invalid")) {
      return { sent: false, reason: "no-email" };
    }
    const profile = await supabaseAdmin.from("profiles").select("username").eq("id", data.userId).maybeSingle();

    try {
      const { sendTemplateEmail } = await import("./email-templates/send-email");
      const result = await sendTemplateEmail("vendor-approved", email, {
        templateData: profile.data?.username ? { name: profile.data.username } : {},
        // One email per store: pressing the switch twice for the same store never sends a second copy.
        idempotencyKey: `vendor-approved-${vendor.data.id}`,
      });
      return result.sent ? { sent: true } : { sent: false, reason: "unsubscribed" };
    } catch {
      // Never log the address; the store itself is already created.
      return { sent: false, reason: "failed" };
    }
  });
