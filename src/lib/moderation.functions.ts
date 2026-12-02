import { createServerFn, createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveSecurityLevel } from "./account-schema";
import { canModerate, moderationSchema, muteExpiry } from "./moderation-schema";

// Public, contains no account data: also used before client-side navigation.
const publicAccessCheck = createMiddleware({ type: "function" }).client(({ next }) => next({ headers: { Authorization: "" } }));
export const checkSiteAccess = createServerFn({ method: "POST" }).middleware([publicAccessCheck]).handler(() => ({ allowed: true }));
export const moderationMembers = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: ownRoles, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  if (error) throw new Error("Moderation access unavailable.");
  const actorLevel = resolveSecurityLevel((ownRoles ?? []).map((r) => r.role));
  if (actorLevel === "member") throw new Error("Staff access required.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [members, roles, restrictions, ips] = await Promise.all([
    supabaseAdmin.from("profiles").select("id,display_name,username").order("display_name"),
    supabaseAdmin.from("user_roles").select("user_id,role"),
    supabaseAdmin.from("account_restrictions").select("user_id,muted_until,banned_at,ip_banned_at"),
    actorLevel === "admin" ? supabaseAdmin.from("account_observed_ips").select("user_id") : Promise.resolve({ data: [], error: null }),
  ]);
  if (members.error || roles.error || restrictions.error || ips.error) throw new Error("Members could not be loaded.");
  return { actorLevel, members: (members.data ?? []).map((member) => ({ ...member,
    level: resolveSecurityLevel((roles.data ?? []).filter((r) => r.user_id === member.id).map((r) => r.role)),
    isSelf: member.id === context.userId,
    mutedUntil: restrictions.data?.find((r) => r.user_id === member.id)?.muted_until ?? null,
    banPending: Boolean(restrictions.data?.find((r) => r.user_id === member.id)?.banned_at),
    hasIp: Boolean(ips.data?.some((ip) => ip.user_id === member.id)),
  })) };
});
export const moderateMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(moderationSchema).handler(async ({ context, data }) => {
  const { data: actorRoles, error: actorError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  const actor = resolveSecurityLevel((actorRoles ?? []).map((r) => r.role));
  if (actorError || actor === "member" || context.userId === data.userId) throw new Error("This moderation action is not permitted.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [targetRoles, targetProfile] = await Promise.all([
    supabaseAdmin.from("user_roles").select("role").eq("user_id", data.userId),
    supabaseAdmin.from("profiles").select("id").eq("id", data.userId).maybeSingle(),
  ]);
  if (targetRoles.error || targetProfile.error || !targetProfile.data) return { success: false, message: "The account no longer exists." };
  const target = resolveSecurityLevel((targetRoles.data ?? []).map((r) => r.role));
  if (!canModerate(actor, target, data.action)) throw new Error("You can only moderate accounts below your security level.");
  const now = Date.now();
  const { removeAccountImages } = await import("./moderation.server");
  async function revokePrivateChat() {
    const { revokeMemberPrivateChat } = await import("./chat-ban.server");
    await revokeMemberPrivateChat(data.userId);
  }
  if (data.action === "ip-ban") {
    const { data: ips, error } = await supabaseAdmin.from("account_observed_ips").select("ip").eq("user_id", data.userId);
    if (error || !ips?.length) return { success: false, message: "No verified IP has been observed yet. The member must visit the site first." };
    const { error: banError } = await supabaseAdmin.from("account_ip_bans").upsert(ips.map((row) => ({ ip: row.ip, target_user_id: data.userId, acted_by: context.userId })));
    if (banError) return { success: false, message: "IP ban could not be saved." };
    const { error: restrictionError } = await supabaseAdmin.from("account_restrictions").upsert({ user_id: data.userId, ip_banned_at: new Date(now).toISOString(), invalid_before: new Date(now).toISOString(), acted_by: context.userId });
    if (restrictionError) return { success: false, message: "IP blocked, but account restriction needs retrying." };
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: "876000h" });
    try { await revokePrivateChat(); }
    catch { return { success: false, message: "Website access is blocked, but private chat restriction is incomplete. Retry IP ban." }; }
    return { success: !authError, message: authError ? "IP blocked; retry to complete the sign-in restriction." : "IP ban applied and private chat access revoked. This account and its observed IPs can only access the landing page." };
  }
  if (data.action === "mute") {
    const mutedUntil = muteExpiry(now);
    const { error } = await supabaseAdmin.from("account_restrictions").upsert({ user_id: data.userId, muted_until: mutedUntil, invalid_before: new Date(now).toISOString(), acted_by: context.userId });
    if (error) return { success: false, message: "Mute could not be saved." };
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: "24h" });
    return { success: !authError, message: authError ? "Access is muted, but sign-in restriction needs retrying." : "Member muted for 24 hours." };
  }
  // A tombstone denies already issued JWTs even if cleanup fails and must be retried.
  const { error } = await supabaseAdmin.from("account_restrictions").upsert({ user_id: data.userId, banned_at: new Date(now).toISOString(), invalid_before: new Date(now).toISOString(), acted_by: context.userId });
  if (error) return { success: false, message: "Ban could not be saved." };
  const { error: authBanError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: "876000h" });
  if (authBanError) return { success: false, message: "Member access is blocked. Retry to finish deleting the account." };
  try {
    // Keep the stored chat identity and website account available for retry until revocation is verified.
    await revokePrivateChat();
    await removeAccountImages(data.userId);
    for (const table of ["cart_items", "product_reviews", "vendors"] as const) {
      const { error: cleanupError } = await supabaseAdmin.from(table).delete().eq("user_id", data.userId);
      if (cleanupError) throw cleanupError;
    }
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(data.userId, false);
    if (deleteError) throw deleteError;
    await supabaseAdmin.from("account_observed_ips").delete().eq("user_id", data.userId);
    return { success: true, message: "Account permanently deleted and private chat access revoked. The old username and password no longer work." };
  } catch { return { success: false, message: "Website access is blocked. Retry Ban to complete private chat restriction and account deletion." }; }
});
