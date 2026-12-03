import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const textSchema = z.object({
  routePath: z.string().trim().startsWith("/").max(200),
  sourceText: z.string().trim().min(1).max(10_000),
  replacementText: z.string().trim().min(1).max(10_000),
});

async function sourceHash(sourceText: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourceText));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function requireAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const [active, admin] = await Promise.all([
    supabase.rpc("member_session_active"),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
  ]);
  if (active.error || !active.data || admin.error || !admin.data) throw new Error("Active admin access required.");
}

export const saveMemberTextOverride = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(textSchema)
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("member_text_overrides").upsert({
      route_path: data.routePath,
      source_hash: await sourceHash(data.sourceText),
      source_text: data.sourceText,
      replacement_text: data.replacementText,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "route_path,source_hash" });
    return { success: !error, message: error ? "Page text could not be saved." : "Page text saved." };
  });

export const deleteMemberTextOverride = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("member_text_overrides").delete().eq("id", data.id);
    return { success: !error, message: error ? "Original text could not be restored." : "Original text restored." };
  });
