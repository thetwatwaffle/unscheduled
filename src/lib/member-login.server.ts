import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isEmergencyPinCandidate } from "./account-schema";
import { isLockdownExempt, matchesLockdown } from "./device-safety";
import { ACCESS_RESTRICTED_MESSAGE, LOGIN_FAILED_MESSAGE, TOO_MANY_ATTEMPTS_MESSAGE } from "./location-failsafe";
import { isMuted, muteMessage, normalizedVisitorIp } from "./moderation-schema";

/** Shared by verifyMemberCredentials and loginMember so both apply identical gates. */
export type LoginFailure = { ok: false; message: string };
type Identity = { user_id: string; email: string };
// Wrong password, emergency lock and site lockdown read the same; the attempt limit, mutes and restrictions keep their own wording (owner's choice).
const incorrect: LoginFailure = { ok: false, message: LOGIN_FAILED_MESSAGE };

/** Everything that happens before the password is checked: attempt limit, lockdown secret, emergency PIN, site lockdown. */
export async function precheckMemberLogin(data: { username: string; password: string }): Promise<LoginFailure | { ok: true; identity: Identity | undefined; exempt: boolean }> {
  const { getRequestIP, getRequest } = await import("@tanstack/react-start/server");
  const ip = normalizedVisitorIp(getRequest().headers) || getRequestIP({ xForwardedFor: false }) || "unknown";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const bucket = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  const { data: allowed, error: rateError } = await supabaseAdmin.rpc("allow_account_login", { _bucket_key: bucket });
  if (rateError || !allowed) return { ok: false, message: TOO_MANY_ATTEMPTS_MESSAGE };
  const { data: identities, error: identityError } = await supabaseAdmin.rpc("resolve_member_login", { login_name: data.username });
  if (identityError) throw new Error("Account service unavailable.");
  const identity = identities?.[0];
  if (matchesLockdown(data.username, data.password, process.env["SITE_LOCKDOWN_USERNAME"], process.env["SITE_LOCKDOWN_PASSWORD"])) {
    const { data: locked, error: toggleError } = await supabaseAdmin.rpc("toggle_site_lockdown");
    if (toggleError) throw new Error("Account service unavailable.");
    return { ok: false, message: locked ? "Member portal locked. Everyone except the Admin account is signed out." : "Member portal unlocked." };
  }
  if (isEmergencyPinCandidate(data.password)) {
    // The service-only function atomically verifies the saved PIN before locking.
    // Wrong guesses never affect device-unlock failures or reveal whether a PIN matched.
    if (identity) {
      const visitorIp = normalizedVisitorIp(getRequest().headers);
      const { error: lockError } = await supabaseAdmin.rpc("try_emergency_pin_lock", { _user_id: identity.user_id, _pin: data.password, _ip: visitorIp ? visitorIp : (null as unknown as string) });
      if (lockError) console.error("Panic lock failed");
    }
    return incorrect;
  }
  const exempt = Boolean(identity && isLockdownExempt(identity.user_id));
  if (!exempt) {
    const { siteLockdownActive } = await import("./moderation.server");
    if (await siteLockdownActive()) return incorrect;
  }
  return { ok: true, identity, exempt };
}

/** Checks the password with managed auth and applies mute, ban and emergency-lock rules. */
export async function signInMember(identity: Identity | undefined, password: string): Promise<LoginFailure | { ok: true; userId: string; accessToken: string; refreshToken: string }> {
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
  const { data: result, error } = await client.auth.signInWithPassword({ email, password });
  const { accountRestriction } = await import("./moderation.server");
  const restriction = identity ? await accountRestriction(identity.user_id) : null;
  if (identity && isMuted(restriction?.muted_until, Date.now()) && error?.code === "user_banned") {
    // Managed auth refuses a muted account before it checks the password, so the mute is confirmed
    // only to someone who proved the password; everyone else gets the ordinary wrong-password line.
    const { data: matches, error: matchError } = await supabaseAdmin.rpc("member_password_matches", { _user_id: identity.user_id, _password: password });
    return !matchError && matches === true ? { ok: false, message: muteMessage } : incorrect;
  }
  if (error || !result.session) return incorrect;
  if (restriction?.panicLocked) {
    await supabaseAdmin.auth.admin.signOut(result.session.access_token, "global");
    return incorrect;
  }
  if (restriction?.banned_at || restriction?.ip_banned_at || isMuted(restriction?.muted_until, Date.now())) {
    await supabaseAdmin.auth.admin.signOut(result.session.access_token, "global");
    return { ok: false, message: isMuted(restriction?.muted_until, Date.now()) ? muteMessage : ACCESS_RESTRICTED_MESSAGE };
  }
  return { ok: true, userId: result.user.id, accessToken: result.session.access_token, refreshToken: result.session.refresh_token };
}

/** Ends only the sign-in that was just created. */
export async function revokeNewSession(accessToken: string) {
  try { await supabaseAdmin.auth.admin.signOut(accessToken, "local"); } catch { console.error("Session revoke failed"); }
}

/** Only call after the password and every login gate have passed; never from credential preverification. */
export async function grantPasswordLoginUnlock(userId: string, accessToken: string): Promise<boolean> {
  const sessionId = sessionIdFromAccessToken(accessToken);
  if (!sessionId) return false;
  const { error } = await supabaseAdmin.rpc("grant_password_login_unlock", { _user_id: userId, _session_id: sessionId });
  return !error;
}

/** The token came straight from managed auth in this request, so its payload can be read directly. */
export function sessionIdFromAccessToken(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "="))) as Record<string, unknown>;
    return typeof json["session_id"] === "string" && json["session_id"] ? json["session_id"] : null;
  } catch { return null; }
}
