import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { vendorApplicationSchema } from "./vendor-application-schema";
import { stripPngMetadata } from "./vendor-evidence";
import { z } from "zod";

export const submitVendorApplication = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(vendorApplicationSchema).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const active = await context.supabase.rpc("member_session_active");
  if (active.error || !active.data) throw new Error("An active member session is required.");
  const profile = await context.supabase.from("profiles").select("username").eq("id", context.userId).single();
  if (profile.error || !profile.data) throw new Error("Your account could not be verified.");
  const images = data.evidence.map((encoded) => stripPngMetadata(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))));
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const existing = await supabaseAdmin.from("vendor_applications").select("id,user_id").eq("id", data.requestId).maybeSingle();
  if (existing.error) throw new Error("Applications are unavailable. Try again later.");
  if (existing.data) {
    if (existing.data.user_id !== context.userId) throw new Error("Please reload the form.");
    return { success: true as const };
  }
  const attempt = crypto.randomUUID(); const paths: string[] = [];
  try {
    for (const [index, image] of images.entries()) {
      const path = `${context.userId}/${data.requestId}/${attempt}-${index}.png`;
      const uploaded = await supabaseAdmin.storage.from("vendor-applications").upload(path, image, { contentType: "image/png", upsert: false });
      if (uploaded.error) throw new Error("Evidence could not be saved. Please try again.");
      paths.push(path);
    }
    const saved = await supabaseAdmin.from("vendor_applications").insert({ id: data.requestId, user_id: context.userId, applicant_username: profile.data.username, answers: data.answers, evidence_paths: paths });
    if (saved.error) {
      if (saved.error.code === "23505") {
        const retry = await supabaseAdmin.from("vendor_applications").select("user_id").eq("id", data.requestId).single();
        if (retry.data?.user_id === context.userId) { await supabaseAdmin.storage.from("vendor-applications").remove(paths); return { success: true as const }; }
      }
      throw new Error("Your application could not be saved. Please try again.");
    }
    // A courtesy receipt: it never fails the application, and a repeat of the same request sends no second copy.
    const { sendMemberEmail } = await import("./member-email.server");
    await sendMemberEmail("vendor-application-received", context.userId, `vendor-application-received-${data.requestId}`);
    return { success: true as const };
  } catch (error) {
    if (paths.length) await supabaseAdmin.storage.from("vendor-applications").remove(paths);
    throw error;
  }
});

export const getVendorApplications = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const active = await context.supabase.rpc("member_session_active");
  const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (active.error || !active.data || role.error || !role.data) throw new Error("Admin access required.");
  const result = await context.supabase.from("vendor_applications").select("*").order("created_at", { ascending: false });
  if (result.error) throw new Error("Applications could not be loaded.");
  // Screenshots are fetched by the reviewer's own session when opened; no shareable links are issued here.
  return result.data;
});

/** An admin marks an application as not approved; the applicant is emailed fixed wording, once. */
export const declineVendorApplication = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ applicationId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const active = await context.supabase.rpc("member_session_active");
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (active.error || !active.data || role.error || !role.data) throw new Error("Admin access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Only the first press marks it, so two admins pressing at once still send one email.
    const marked = await supabaseAdmin.from("vendor_applications").update({ declined_at: new Date().toISOString(), declined_by: context.userId })
      .eq("id", data.applicationId).is("declined_at", null).select("user_id").maybeSingle();
    if (marked.error) throw new Error("The application could not be updated.");
    if (!marked.data) return { emailed: false as const, reason: "already" as const };
    if (marked.data.user_id === context.userId) return { emailed: false as const, reason: "own" as const };
    const { sendMemberEmail } = await import("./member-email.server");
    const result = await sendMemberEmail("vendor-application-declined", marked.data.user_id, `vendor-application-declined-${data.applicationId}`);
    return result.sent ? { emailed: true as const } : { emailed: false as const, reason: result.reason };
  });
