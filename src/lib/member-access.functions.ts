import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

const tiers = z.enum(["disciple", "privileged", "honored", "exalted"]);
const features = z.enum(["market", "chat", "messages", "members", "escrow", "orders"]);
const access = z.enum(["default", "allow", "deny"]);

async function requireAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const [active, admin] = await Promise.all([
    supabase.rpc("member_session_active"),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
  ]);
  if (active.error || !active.data) throw new Error("An active member session is required.");
  if (admin.error || !admin.data) throw new Error("Admin access required.");
}

function message(error: { message?: string } | null, fallback: string) {
  return error?.message === "Admin access required." ? error.message : fallback;
}

export const setMemberTier = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid(), tier: tiers }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("member_tiers").upsert({
      user_id: data.userId, tier: data.tier, grant_kind: "admin", granted_by: context.userId, updated_at: new Date().toISOString(),
    });
    return { success: !error, message: message(error, error ? "Membership tier could not be saved." : "Membership tier saved.") };
  });

export const setFeatureMinimumTier = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ feature: features, tier: tiers }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("member_feature_policies").upsert({
      feature: data.feature, minimum_tier: data.tier, updated_by: context.userId, updated_at: new Date().toISOString(),
    });
    return { success: !error, message: message(error, error ? "Area access could not be saved." : "Area access saved.") };
  });

export const setMemberFeatureOverride = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid(), feature: features, access }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const query = data.access === "default"
      ? context.supabase.from("member_feature_overrides").delete().eq("user_id", data.userId).eq("feature", data.feature)
      : context.supabase.from("member_feature_overrides").upsert({
          user_id: data.userId, feature: data.feature, access: data.access, updated_by: context.userId, updated_at: new Date().toISOString(),
        });
    const { error } = await query;
    return { success: !error, message: message(error, error ? "Member access could not be saved." : "Member access saved.") };
  });

export const setFoundingLaunchDate = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ launchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("founding_settings").update({ launch_date: data.launchDate, updated_by: context.userId, updated_at: new Date().toISOString() }).eq("singleton", true);
    return { success: !error, message: message(error, error ? "The founding window could not be saved." : data.launchDate ? "Founding window activated." : "Founding window deactivated.") };
  });

export const setChatRoomMinimumTier = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ roomId: z.string().uuid(), tier: tiers }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("chat_rooms").update({ minimum_tier: data.tier }).eq("id", data.roomId);
    return { success: !error, message: message(error, error ? "Channel access could not be saved." : "Channel access saved.") };
  });

export const setChatRoomOverride = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ roomId: z.string().uuid(), userId: z.string().uuid(), access }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const query = data.access === "default"
      ? context.supabase.from("chat_room_access").delete().eq("room_id", data.roomId).eq("user_id", data.userId)
      : context.supabase.from("chat_room_access").upsert({
          room_id: data.roomId, user_id: data.userId, access: data.access, updated_by: context.userId, updated_at: new Date().toISOString(),
        });
    const { error } = await query;
    return { success: !error, message: message(error, error ? "Channel exception could not be saved." : "Channel exception saved.") };
  });
