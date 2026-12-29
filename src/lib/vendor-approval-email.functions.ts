import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import type { MemberEmailResult } from "./member-email.server";

export type VendorApprovalEmailResult = MemberEmailResult;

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

    const { sendMemberEmail } = await import("./member-email.server");
    // One email per store: pressing the switch twice for the same store never sends a second copy.
    return sendMemberEmail("vendor-approved", data.userId, `vendor-approved-${vendor.data.id}`);
  });

/** Tells a member their vendor store was removed. The caller only names the member. */
export const sendVendorRemovedEmail = createServerFn({ method: "POST" })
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
    if (vendor.error || vendor.data) throw new Error("This member is still a vendor.");
    const { sendMemberEmail } = await import("./member-email.server");
    // At most one per member per hour, however often the switch is pressed.
    return sendMemberEmail("vendor-removed", data.userId, `vendor-removed-${data.userId}-${Math.floor(Date.now() / 3600000)}`);
  });
