import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { announcementPayload, canManageDiscord, discordAnnouncementSchema, discordMemberCheckSchema } from "./discord-schema";
import { buildUpdateAnnouncement, discordUpdateSchema } from "./update-notes";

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
  const { data: updates, error: updatesError } = await context.supabase.from("discord_update_posts").select("version,notes,message_url,posted_at").order("posted_at", { ascending: false }).limit(12);
  if (updatesError) throw new Error("Posted website updates could not be loaded.");
  return { ...await discordStatus({ gatewayKey, connectionKey }), members, updates };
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
  const posted = await sendDiscordAnnouncement({ gatewayKey, connectionKey }, announcementPayload(data));
  // Best effort: a failed alert must not turn a posted announcement into an error.
  await context.supabase.rpc("enqueue_announcement_push").then(() => undefined, () => undefined);
  return posted;
});

export const postDiscordUpdate = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(discordUpdateSchema).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const [admin, active] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("member_session_active"),
  ]);
  if (admin.error || active.error || !canManageDiscord(Boolean(admin.data), Boolean(active.data))) throw new Error("Active admin access required.");
  const { data: existing, error: existingError } = await context.supabase.from("discord_update_posts").select("version,message_url").eq("request_id", data.requestId).maybeSingle();
  if (existingError) throw new Error("The update history could not be checked.");
  if (existing) return { messageUrl: existing.message_url, version: existing.version };
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["DISCORD_API_KEY"];
  if (!gatewayKey || !connectionKey) throw new Error("Discord connection is not configured.");
  const content = buildUpdateAnnouncement(data.version, data.notes);
  const { sendDiscordAnnouncement } = await import("./discord.server");
  const sent = await sendDiscordAnnouncement({ gatewayKey, connectionKey }, announcementPayload({ kind: "announcement", content, requestId: data.requestId }));
  await context.supabase.rpc("enqueue_announcement_push").then(() => undefined, () => undefined);
  const { data: recorded, error: recordError } = await context.supabase.from("discord_update_posts").insert({
    request_id: data.requestId,
    version: data.version,
    notes: data.notes,
    message_url: sent.messageUrl,
    posted_by: context.userId,
  }).select("version,message_url").single();
  if (!recordError && recorded) return { messageUrl: recorded.message_url, version: recorded.version };
  const { data: retryRecord } = await context.supabase.from("discord_update_posts").select("version,message_url").eq("request_id", data.requestId).maybeSingle();
  if (retryRecord) return { messageUrl: retryRecord.message_url, version: retryRecord.version };
  throw new Error("Discord accepted the update, but its version history could not be saved. Retry this same review to finish recording it.");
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