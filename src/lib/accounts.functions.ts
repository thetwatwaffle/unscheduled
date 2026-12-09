import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { muteMessage, isMuted, normalizedVisitorIp } from "./moderation-schema";
import { adminRenameMemberSchema, canRenameMember, canChangeSecurityLevel, isEmergencyPinCandidate, canCreateMember, changeUsernameSchema, createMemberSchema, loginSchema, normalizeUsername, resolveSecurityLevel, setSecurityLevelSchema } from "./account-schema";

// Intentionally public authentication boundary: never return an email lookup.
export const loginMember = createServerFn({ method: "POST" }).inputValidator(loginSchema).handler(async ({ data }) => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { getRequestIP, getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const ip = normalizedVisitorIp(getRequest().headers) || getRequestIP({ xForwardedFor: false }) || "unknown";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const bucket = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  const { data: allowed, error: rateError } = await supabaseAdmin.rpc("allow_account_login", { _bucket_key: bucket });
  if (rateError || !allowed) return { success: false as const, message: "Too many login attempts. Please try again in 10 minutes." };
  const { data: identities, error: identityError } = await supabaseAdmin.rpc("resolve_member_login", { login_name: data.username });
  if (identityError) throw new Error("Account service unavailable.");
  const identity = identities?.[0];
  const { matchesLockdown, isLockdownExempt } = await import("./device-safety");
  if (matchesLockdown(data.username, data.password, process.env["SITE_LOCKDOWN_USERNAME"], process.env["SITE_LOCKDOWN_PASSWORD"])) {
    const { data: locked, error: toggleError } = await supabaseAdmin.rpc("toggle_site_lockdown");
    if (toggleError) throw new Error("Account service unavailable.");
    return { success: false as const, message: locked ? "Member portal locked. Everyone except the Admin account is signed out." : "Member portal unlocked." };
  }
  if (isEmergencyPinCandidate(data.password)) {
    // The service-only function atomically verifies the saved PIN before locking.
    // Wrong guesses never affect device-unlock failures or reveal whether a PIN matched.
    if (identity) {
      const visitorIp = normalizedVisitorIp(getRequest().headers);
      const { error: lockError } = await supabaseAdmin.rpc("try_emergency_pin_lock", { _user_id: identity.user_id, _pin: data.password, _ip: visitorIp ? visitorIp : (null as unknown as string) });
      if (lockError) console.error("Panic lock failed");
    }
    return { success: false as const, message: "Username or password is incorrect." };
  }
  if (!(identity && isLockdownExempt(identity.user_id))) {
    const { siteLockdownActive } = await import("./moderation.server");
    if (await siteLockdownActive()) return { success: false as const, message: "The member portal is temporarily closed." };
  }
  const email = identity?.email ?? "unknown-member@example.invalid";
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Account service unavailable.");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
  const { data: result, error } = await client.auth.signInWithPassword({ email, password: data.password });
  const { accountRestriction, recordVisitorIp, recordLoginHistory } = await import("./moderation.server");
  const restriction = identity ? await accountRestriction(identity.user_id) : null;
  if (isMuted(restriction?.muted_until, Date.now()) && error?.code === "user_banned") return { success: false as const, message: muteMessage };
  if (error || !result.session) return { success: false as const, message: "Username or password is incorrect." };
  if (restriction?.panicLocked) {
    await supabaseAdmin.auth.admin.signOut(result.session.access_token, "global");
    return { success: false as const, message: "Username or password is incorrect." };
  }
  if (restriction?.banned_at || restriction?.ip_banned_at || isMuted(restriction?.muted_until, Date.now())) {
    await supabaseAdmin.auth.admin.signOut(result.session.access_token, "global");
    return { success: false as const, message: isMuted(restriction?.muted_until, Date.now()) ? muteMessage : "Account access restricted." };
  }
  await recordVisitorIp(result.user.id, getRequest());
  await recordLoginHistory(result.user.id, getRequest());
  return { success: true as const, accessToken: result.session.access_token, refreshToken: result.session.refresh_token };
});

export const getMyAccount = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { data: auth, error: authError } = await context.supabase.auth.getUser();
  if (authError || !auth.user) throw new Error("Please sign in again.");
  const { data: profile, error } = await context.supabase.from("profiles").select("display_name,username,discord_username,username_change_count").eq("id", context.userId).single();
  if (error || !profile) throw new Error("Your account could not be loaded.");
  const [{ data: isAdmin }, { data: canEditContent }, { data: canReviewSecurity }, { data: isOwner }] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("can_manage_site_content"),
    context.supabase.rpc("can_review_login_security"),
    context.supabase.rpc("is_site_owner"),
  ]);
  const { data: roles, error: roleError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  if (roleError) throw new Error("Account access unavailable.");
  const level = resolveSecurityLevel((roles ?? []).map((r) => r.role));
  return { id: context.userId, profile, email: auth.user.email ?? "", pendingEmail: auth.user.new_email ?? "", isAdmin: Boolean(isAdmin), canEditContent: Boolean(canEditContent), canReviewSecurity: Boolean(canReviewSecurity), isOwner: Boolean(isOwner), level, canModerate: level !== "member" };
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
