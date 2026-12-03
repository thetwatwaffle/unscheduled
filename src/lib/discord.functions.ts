import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { announcementPayload, canManageDiscord, discordAnnouncementSchema, discordMemberCheckSchema } from "./discord-schema";

// Keep credentials inside handlers, never in browser-reachable module scope.
export const getDiscordAdminStatus = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const [admin, active] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("member_session_active"),
  ]);
  if (admin.error || active.error || !canManageDiscord(Boolean(admin.data), Boolean(active.data))) throw new Error("Active admin access required.");
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["DISCORD_API_KEY"];
  if (!gatewayKey || !connectionKey) throw new Error("Discord connection is not configured.");
  const { discordStatus } = await import("./discord.server");
  const members: { userId: string; name: string; discordName: string | null }[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await context.supabase.from("member_profiles").select("user_id,display_name,discord_name,discord_user_id,discord_verified_at").not("discord_user_id", "is", null).not("discord_verified_at", "is", null).order("user_id").range(offset, offset + 499);
    if (error) throw new Error("Verified Discord links could not be loaded.");
    members.push(...data.map((member) => ({ userId: member.user_id, name: member.display_name, discordName: member.discord_name })));
    if (data.length < 500) break;
  }
  return { ...await discordStatus({ gatewayKey, connectionKey }), members };
});

export const postDiscordAnnouncement = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(discordAnnouncementSchema).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const [admin, active] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("member_session_active"),
  ]);
  if (admin.error || active.error || !canManageDiscord(Boolean(admin.data), Boolean(active.data))) throw new Error("Active admin access required.");
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["DISCORD_API_KEY"];
  if (!gatewayKey || !connectionKey) throw new Error("Discord connection is not configured.");
  const { sendDiscordAnnouncement } = await import("./discord.server");
  return sendDiscordAnnouncement({ gatewayKey, connectionKey }, announcementPayload(data));
});

export const checkLinkedDiscordMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(discordMemberCheckSchema).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const [admin, active] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("member_session_active"),
  ]);
  if (admin.error || active.error || !canManageDiscord(Boolean(admin.data), Boolean(active.data))) throw new Error("Active admin access required.");
  const { data: member, error } = await context.supabase.from("member_profiles").select("discord_user_id,discord_verified_at").eq("user_id", data.userId).single();
  if (error || !member?.discord_user_id || !member.discord_verified_at) throw new Error("This member needs a staff-verified Discord link first.");
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["DISCORD_API_KEY"];
  if (!gatewayKey || !connectionKey) throw new Error("Discord connection is not configured.");
  const { checkDiscordMembership } = await import("./discord.server");
  return checkDiscordMembership({ gatewayKey, connectionKey }, member.discord_user_id);
});