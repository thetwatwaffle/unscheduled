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

const markSchema = z.object({
  id: z.string().uuid().optional(),
  routePath: z.string().trim().startsWith("/").max(200),
  selector: z.string().trim().min(1).max(4_000),
  anchorText: z.string().trim().max(500),
  note: z.string().trim().max(1_000),
  offsetX: z.number().min(0).max(1),
  offsetY: z.number().min(0).max(1),
  pageX: z.number().int().min(0).max(100_000_000),
  pageY: z.number().int().min(0).max(100_000_000),
});

async function sourceHash(sourceText: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourceText));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function requireContentEditor(supabase: SupabaseClient<Database>) {
  const { data, error } = await supabase.rpc("can_manage_site_content");
  if (error || !data) throw new Error("This account is not approved to edit website content.");
}

export const saveMemberTextOverride = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(textSchema)
  .handler(async ({ context, data }) => {
    await requireContentEditor(context.supabase);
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
    await requireContentEditor(context.supabase);
    const { error } = await context.supabase.from("member_text_overrides").delete().eq("id", data.id);
    return { success: !error, message: error ? "Original text could not be restored." : "Original text restored." };
  });

export const saveSitePageMark = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(markSchema)
  .handler(async ({ context, data }) => {
    await requireContentEditor(context.supabase);
    const values = {
      route_path: data.routePath,
      selector: data.selector,
      anchor_text: data.anchorText,
      note: data.note,
      offset_x: data.offsetX,
      offset_y: data.offsetY,
      page_x: data.pageX,
      page_y: data.pageY,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    };
    const result = data.id
      ? await context.supabase.from("site_page_marks").update(values).eq("id", data.id)
      : await context.supabase.from("site_page_marks").insert({ ...values, created_by: context.userId });
    return { success: !result.error, message: result.error ? "Page mark could not be saved." : "Page mark saved." };
  });

export const deleteSitePageMark = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    await requireContentEditor(context.supabase);
    const { error } = await context.supabase.from("site_page_marks").delete().eq("id", data.id);
    return { success: !error, message: error ? "Page mark could not be removed." : "Page mark removed." };
  });
