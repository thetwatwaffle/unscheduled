import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { setViewAsEnabledSchema, startViewAsSchema, VIEW_AS_UNAVAILABLE } from "./view-as";

type Tokens = { success: true; accessToken: string; refreshToken: string };
type Failure = { success: false; message: string };

async function bearer() {
  const { getRequest } = await import("@tanstack/react-start/server");
  return getRequest().headers.get("authorization")?.replace(/^Bearer /, "");
}

// Starts a view-as session: only the allowed Admin account, never another Admin, never a blocked member.
export const startViewAs = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(startViewAsSchema).handler(async ({ context, data }): Promise<(Tokens & { username: string }) | Failure> => {
  const { requireMemberDeviceAccess } = await import("./device-unlock.server");
  await requireMemberDeviceAccess(context.supabase);
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const status = await context.supabase.rpc("prelaunch_view_as_status");
  const allowed = status.data && typeof status.data === "object" && !Array.isArray(status.data) && status.data["canUse"] === true;
  if (status.error || !allowed) return { success: false, message: "View as member is switched off for this account." };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { accountRestriction } = await import("./moderation.server");
  const { isMuted } = await import("./moderation-schema");
  const restriction = await accountRestriction(data.targetUserId);
  if (restriction?.banned_at || restriction?.ip_banned_at || restriction?.panicLocked || isMuted(restriction?.muted_until, Date.now())) return { success: false, message: VIEW_AS_UNAVAILABLE };
  const { data: profile } = await supabaseAdmin.from("profiles").select("username").eq("id", data.targetUserId).maybeSingle();
  if (!profile) return { success: false, message: VIEW_AS_UNAVAILABLE };
  const { mintSessionFor, revokeSession } = await import("./view-as.server");
  const minted = await mintSessionFor(data.targetUserId);
  if (!minted) return { success: false, message: VIEW_AS_UNAVAILABLE };
  const begun = await supabaseAdmin.rpc("begin_view_as_session", { _session_id: minted.sessionId, _admin_id: context.userId, _target_id: data.targetUserId });
  if (begun.error) { await revokeSession(minted.accessToken); return { success: false, message: VIEW_AS_UNAVAILABLE }; }
  // The Admin's own sign-in ends here; leaving the view mints a fresh one.
  await revokeSession(await bearer());
  return { success: true, accessToken: minted.accessToken, refreshToken: minted.refreshToken, username: profile.username };
});

// Leaves a view-as session and returns a fresh sign-in for the Admin who started it. Works even if the switch was turned off meanwhile.
export const endViewAs = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<Tokens | Failure> => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const sessionId = typeof context.claims["session_id"] === "string" ? context.claims["session_id"] : null;
  if (!sessionId) return { success: false, message: "This is not a view-as session." };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row } = await supabaseAdmin.from("member_view_as_sessions").select("admin_id,target_id,ended_reason").eq("session_id", sessionId).maybeSingle();
  if (!row || row.target_id !== context.userId || row.ended_reason === "exited") return { success: false, message: "This is not a view-as session." };
  const { data: role } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", row.admin_id).eq("role", "admin").maybeSingle();
  if (!role) return { success: false, message: "The Admin account could not be restored. Log in again." };
  const { mintSessionFor, revokeSession } = await import("./view-as.server");
  const minted = await mintSessionFor(row.admin_id);
  if (!minted) return { success: false, message: "The Admin account could not be restored. Log in again." };
  await supabaseAdmin.from("member_view_as_sessions").update({ ended_at: new Date().toISOString(), ended_reason: "exited" }).eq("session_id", sessionId);
  await revokeSession(await bearer());
  return { success: true, accessToken: minted.accessToken, refreshToken: minted.refreshToken };
});

// Owners only (checked in the database): switches the whole tool on or off; off ends every session at once.
export const setViewAsEnabled = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(setViewAsEnabledSchema).handler(async ({ context, data }) => {
  const { requireMemberDeviceAccess } = await import("./device-unlock.server");
  await requireMemberDeviceAccess(context.supabase);
  const { error } = await context.supabase.rpc("set_prelaunch_view_as", { _enabled: data.enabled });
  if (error) throw new Error("The switch could not be changed.");
  return { enabled: data.enabled };
});

export const getViewAsAudit = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { requireMemberDeviceAccess } = await import("./device-unlock.server");
  await requireMemberDeviceAccess(context.supabase);
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { data, error } = await context.supabase.rpc("view_as_audit");
  if (error) return [];
  return data.map((row) => ({ sessionId: row.session_id, admin: row.admin_username, target: row.target_username, startedAt: row.started_at, endedAt: row.ended_at, endedReason: row.ended_reason }));
});
