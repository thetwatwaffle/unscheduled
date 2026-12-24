import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { vendorApplicationSchema } from "./vendor-application-schema";
import { stripPngMetadata } from "./vendor-evidence";
import { viewAsActive } from "./view-as-guard";

export const submitVendorApplication = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(vendorApplicationSchema).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const active = await context.supabase.rpc("member_session_active");
  if (active.error || !active.data) throw new Error("An active member session is required.");
  // An application speaks for the member, so it is never filed in their name from a view-as session.
  const viewAs = await context.supabase.rpc("view_as_current");
  if (viewAs.error || viewAsActive(viewAs.data)) throw new Error("A vendor application cannot be sent while viewing as a member.");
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