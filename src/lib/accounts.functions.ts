import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adminRenameMemberSchema, canRenameMember, canChangeSecurityLevel, canCreateMember, changeUsernameSchema, createMemberSchema, loginSchema, normalizeUsername, resolveSecurityLevel, setSecurityLevelSchema } from "./account-schema";

// Intentionally public authentication boundary: never return an email lookup.
// A previous session must not prevent a new password/location-checked sign-in.
// This only clears the outgoing bearer; all login and IP checks still run.
const publicLogin = createMiddleware({ type: "function" }).client(({ next }) => next({ headers: { Authorization: "" } }));
// Step 1 of member login: proves the password without handing out a session.
export const verifyMemberCredentials = createServerFn({ method: "POST" }).middleware([publicLogin]).inputValidator(loginSchema).handler(async ({ data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { precheckMemberLogin, signInMember, revokeNewSession } = await import("./member-login.server");
  const pre = await precheckMemberLogin(data);
  if (!pre.ok) return { success: false as const, message: pre.message };
  const signed = await signInMember(pre.identity, data.password);
  if (!signed.ok) return { success: false as const, message: signed.message };
  await revokeNewSession(signed.accessToken);
  const { isLockdownExempt } = await import("./device-safety");
  const { locationCheckPaused } = await import("./location-failsafe");
  return { success: true as const, locationRequired: !locationCheckPaused() && !isLockdownExempt(signed.userId) };
});

// Step 2: every account except the Admin account must send a location reading, which is
// checked once after the password and never stored or logged.
export const loginMember = createServerFn({ method: "POST" }).middleware([publicLogin]).inputValidator(loginSchema).handler(async ({ data }) => {
  const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { precheckMemberLogin, signInMember, revokeNewSession, sessionIdFromAccessToken, grantPasswordLoginUnlock } = await import("./member-login.server");
  const { checkLoginLocation, locationCheckPaused, LOGIN_FAILED_MESSAGE, SIGN_IN_ERROR_MESSAGE } = await import("./location-failsafe");
  const paused = locationCheckPaused();
  const { isLockdownExempt } = await import("./device-safety");
  const pre = await precheckMemberLogin(data);
  if (!pre.ok) return { success: false as const, message: pre.message };
  const located = pre.exempt || paused ? null : checkLoginLocation(data.location);
  if (located && !located.ok) return { success: false as const, message: located.message };
  const signed = await signInMember(pre.identity, data.password);
  if (!signed.ok) return { success: false as const, message: signed.message };
  if (!isLockdownExempt(signed.userId)) {
    // A missing reading or a match reads like a wrong password; only a fault on our side says so.
    const refused = { success: false as const, message: LOGIN_FAILED_MESSAGE };
    const unavailable = { success: false as const, message: SIGN_IN_ERROR_MESSAGE };
    const sessionId = sessionIdFromAccessToken(signed.accessToken);
    if (!paused && (!located || !located.ok)) { await revokeNewSession(signed.accessToken); return refused; }
    if (!sessionId) { await revokeNewSession(signed.accessToken); return unavailable; }
    const { checkLoginLocationMatch, recordLocationPass } = await import("./location-failsafe.server");
    if (located?.ok) {
      const action = await checkLoginLocationMatch(signed.userId, located.location);
      if (action !== "allow") {
        await revokeNewSession(signed.accessToken);
        // A match has already locked the site and alerted the Admin; the member is told nothing different.
        return action === "lockdown" ? refused : unavailable;
      }
    }
    // While the check is paused the sign-in still gets its pass row, so the session counts as active.
    if (!(await recordLocationPass(sessionId, signed.userId))) { await revokeNewSession(signed.accessToken); return unavailable; }
  }
  const { recordVisitorIp, recordLoginHistory } = await import("./moderation.server");
  await recordVisitorIp(signed.userId, getRequest());
  await recordLoginHistory(signed.userId, getRequest());
  // Password authentication is enough to open this newly verified session; later device locks still require the PIN.
  try {
    if (!(await grantPasswordLoginUnlock(signed.userId, signed.accessToken))) {
      await revokeNewSession(signed.accessToken);
      return { success: false as const, message: SIGN_IN_ERROR_MESSAGE };
    }
  } catch {
    await revokeNewSession(signed.accessToken);
    return { success: false as const, message: SIGN_IN_ERROR_MESSAGE };
  }
  return { success: true as const, accessToken: signed.accessToken, refreshToken: signed.refreshToken };
});

export const getMyAccount = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { requireMemberDeviceAccess } = await import("./device-unlock.server");
  await requireMemberDeviceAccess(context.supabase);
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  // These lookups do not depend on each other, so they run together once the session check has passed.
  const [{ data: auth, error: authError }, { data: profile, error }, { data: isAdmin }, { data: canEditContent }, { data: canReviewSecurity }, { data: isOwner }, invitePermission, { data: roles, error: roleError }, inviteGrant] = await Promise.all([
    context.supabase.auth.getUser(),
    context.supabase.from("profiles").select("display_name,username,discord_username,username_change_count").eq("id", context.userId).single(),
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("can_manage_site_content"),
    context.supabase.rpc("can_review_login_security"),
    context.supabase.rpc("is_site_owner"),
    context.supabase.rpc("has_account_invite_permission"),
    context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
    context.supabase.rpc("my_vendor_invite_store"),
  ]);
  if (authError || !auth.user) throw new Error("Please sign in again.");
  if (error || !profile) throw new Error("Your account could not be loaded.");
  if (roleError || invitePermission.error || inviteGrant.error) throw new Error("Account access unavailable.");
  const level = resolveSecurityLevel((roles ?? []).map((r) => r.role));
  let email = auth.user.email ?? "";
  let pendingEmail = auth.user.new_email ?? "";
  // A member who opened the link sent to their own address is confirmed now, not after a second link nobody can receive.
  if (email.toLowerCase().endsWith(".invalid") && pendingEmail && !pendingEmail.toLowerCase().endsWith(".invalid")) {
    const { finishConfirmedEmails } = await import("./email-confirmation.server");
    const done = (await finishConfirmedEmails(context.userId))[0];
    if (done) { email = done.email; pendingEmail = ""; }
  }
  if (pendingEmail.toLowerCase() === email.toLowerCase()) pendingEmail = "";
  return { id: context.userId, profile, email, pendingEmail, isAdmin: Boolean(isAdmin), canEditContent: Boolean(canEditContent), canReviewSecurity: Boolean(canReviewSecurity), isOwner: Boolean(isOwner), canGenerateInvites: Boolean(invitePermission.data), vendorInviteAccess: Boolean(inviteGrant.data), level, canModerate: level !== "member" };
});

export const changeMyUsername = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(changeUsernameSchema).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const active = await context.supabase.rpc("member_session_active");
  if (active.error || !active.data) throw new Error("An active member session is required.");
  // RLS scopes the caller; the database trigger atomically counts successful changes.
  const { data: profile, error } = await context.supabase.from("profiles").update({ username: data.username }).eq("id", context.userId).select("username").single();
  if (error || !profile) return { success: false as const, message: error?.code === "23505" ? "That login username is already in use. Choose another." : error?.code === "P0001" && error.message === "You have used all 3 login username changes." ? error.message : "Your login username could not be changed." };
  return { success: true as const, message: "Login username updated.", username: profile.username };
});

export const getMemberAccounts = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { requireMemberDeviceAccess } = await import("./device-unlock.server");
  await requireMemberDeviceAccess(context.supabase);
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!canCreateMember(Boolean(isAdmin))) throw new Error("Admin access required.");
  const { data, error } = await context.supabase.from("profiles").select("id,display_name,username,discord_username,created_at").order("created_at", { ascending: false });
  if (error) throw new Error("Accounts could not be loaded.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: roles, error: roleError } = await supabaseAdmin.from("user_roles").select("user_id,role");
  if (roleError) throw new Error("Security levels could not be loaded.");
  const { data: timeTotals, error: timeError } = await context.supabase.from("member_time_totals").select("user_id,total_ms,first_tracked_at");
  if (timeError) throw new Error("Member time could not be loaded.");
  return data.map((member) => ({ ...member, isSelf: member.id === context.userId,
    totalTimeMs: timeTotals.find((time) => time.user_id === member.id)?.total_ms ?? 0,
    trackingStartedAt: timeTotals.find((time) => time.user_id === member.id)?.first_tracked_at ?? null,
    level: resolveSecurityLevel((roles ?? []).filter((r) => r.user_id === member.id).map((r) => r.role)) }));
});

export const createMemberAccount = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(createMemberSchema).handler(async ({ context, data }) => {
  const { requireMemberDeviceAccess } = await import("./device-unlock.server");
  await requireMemberDeviceAccess(context.supabase);
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!canCreateMember(Boolean(isAdmin))) throw new Error("Admin access required.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const username = normalizeUsername(data.displayName);
  const { data: existing, error: lookupError } = await context.supabase.from("profiles").select("id").eq("username", username).maybeSingle();
  if (lookupError) return { success: false, message: "Account creation is unavailable. Please try again." };
  if (existing) return { success: false, message: "That display name is already in use. Add a unique suffix to distinguish this member." };
  // A confirmed administrative account, not a public signup or a deliverable email.
  const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
    email: `${crypto.randomUUID()}@members.example.invalid`, password: data.password, email_confirm: true,
    app_metadata: { display_name: data.displayName, username, discord_username: data.discordUsername, created_by: context.userId },
  });
  if (error || !created.user) return { success: false, message: "The account could not be created. Check that the display name is unique and the password is strong." };
  // Managed account creation can populate identity fields after the insert trigger.
  // Finalize the immutable login profile before reporting success.
  const { error: profileError } = await supabaseAdmin.from("profiles").upsert({
    id: created.user.id, display_name: data.displayName, username,
    discord_username: data.discordUsername || null,
  });
  if (profileError) {
    await supabaseAdmin.auth.admin.deleteUser(created.user.id);
    return { success: false, message: "The display name could not be saved. Please check that it is unique and try again." };
  }
  return { success: true, message: `Account created for ${data.displayName}.`, username };
});

export const setSecurityLevel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(setSecurityLevelSchema).handler(async ({ context, data }) => {
  const { requireMemberDeviceAccess } = await import("./device-unlock.server");
  await requireMemberDeviceAccess(context.supabase);
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!canChangeSecurityLevel(Boolean(isAdmin), context.userId, data.userId)) return { success: false, message: "Only admins can change other members' security levels." };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Every account keeps its base member row; at most one elevated level on top.
  const { error: baseError } = await supabaseAdmin.from("user_roles").upsert({ user_id: data.userId, role: "member" }, { onConflict: "user_id,role", ignoreDuplicates: true });
  if (baseError) return { success: false, message: "The security level could not be changed." };
  if (data.level !== "member") {
    const { error } = await supabaseAdmin.from("user_roles").upsert({ user_id: data.userId, role: data.level }, { onConflict: "user_id,role", ignoreDuplicates: true });
    if (error) return { success: false, message: "The security level could not be changed." };
  }
  const { error: clearError } = await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId).not("role", "in", `(member,${data.level})`);
  if (clearError) return { success: false, message: "The security level could not be changed." };
  return { success: true, message: "Security level updated." };
});

export const adminRenameMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(adminRenameMemberSchema).handler(async ({ context, data }) => {
  const [{ data: isAdmin }, active] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("member_session_active"),
  ]);
  if (!canRenameMember(Boolean(isAdmin)) || active.error || !active.data) return { success: false as const, message: "Only admins can change member names." };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Service-role edits are not counted against the member's own 3 username changes.
  const { data: profile, error } = await supabaseAdmin.from("profiles").update({ display_name: data.displayName, username: data.username }).eq("id", data.userId).select("display_name,username").maybeSingle();
  if (error?.code === "23505") return { success: false as const, message: "That login username is already in use. Choose another." };
  if (error || !profile) return { success: false as const, message: "The names could not be changed." };
  return { success: true as const, message: "Names updated.", ...profile };
});
