import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isMuted, normalizedVisitorIp } from "./moderation-schema";
import { isLockdownExempt, sessionExpired, type AccessReason } from "./device-safety";
export async function ipIsBanned(request: Request) {
  const ip = normalizedVisitorIp(request.headers);
  if (!ip) return false;
  const { data, error } = await supabaseAdmin.from("account_ip_bans").select("ip").eq("ip", ip).maybeSingle();
  if (error) throw new Error("Site access check unavailable.");
  return Boolean(data);
}
export async function accountRestriction(userId: string) {
  const [{ data, error }, lock] = await Promise.all([
    supabaseAdmin.from("account_restrictions").select("muted_until,banned_at,ip_banned_at,invalid_before").eq("user_id", userId).maybeSingle(),
    supabaseAdmin.from("account_panic_locks").select("id").eq("user_id", userId).is("cleared_at", null).maybeSingle(),
  ]);
  if (error || lock.error) throw new Error("Account access check unavailable.");
  const panicLocked = Boolean(lock.data);
  return data || panicLocked ? { muted_until: data?.muted_until ?? null, banned_at: data?.banned_at ?? null, ip_banned_at: data?.ip_banned_at ?? null, invalid_before: data?.invalid_before ?? null, panicLocked } : null;
}
export async function siteLockdownActive() {
  const { data, error } = await supabaseAdmin.from("site_lockdown").select("locked").eq("singleton", true).maybeSingle();
  if (error) throw new Error("Site access check unavailable.");
  return Boolean(data?.locked);
}
/**
 * touch=true records the session (and may raise alerts); request middleware only reads.
 * Lookups that do not depend on each other run side by side, because this runs before every signed-in
 * request; the decisions made from them are unchanged. knownIpBanned skips a lookup the caller already did.
 */
export async function sessionStatus(request: Request, touch = false, knownIpBanned?: boolean) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  const ipLookup = knownIpBanned === undefined ? ipIsBanned(request) : Promise.resolve(knownIpBanned);
  if (!token) return { ipBanned: await ipLookup, mutedUntil: null as string | null, accountBlocked: false, reason: null as AccessReason, viewAs: false };
  const [ipBanned, { data: claims, error: claimError }] = await Promise.all([ipLookup, supabaseAdmin.auth.getClaims(token)]);
  const none = { ipBanned, mutedUntil: null as string | null, accountBlocked: false, reason: null as AccessReason, viewAs: false };
  const userId = claims?.claims.sub;
  if (claimError || !userId) return { ...none, accountBlocked: true, reason: "revoked" as AccessReason };
  const sessionId = typeof claims?.claims["session_id"] === "string" ? claims.claims["session_id"] as string : null;
  // Every sign-in except the Admin account must have passed the login location check. Assistant
  // (OAuth client) tokens are judged by their own gate and never reach member tables.
  const oauthClient = typeof claims?.claims["client_id"] === "string" && claims.claims["client_id"] !== "";
  const exempt = isLockdownExempt(userId);
  const needsPass = !exempt && !oauthClient;
  const [restriction, profileResult, lockdownActive, passResult, viewResult] = await Promise.all([
    accountRestriction(userId),
    supabaseAdmin.from("profiles").select("id").eq("id", userId).maybeSingle(),
    exempt ? false : siteLockdownActive(),
    needsPass && sessionId ? supabaseAdmin.from("location_check_passes").select("session_id").eq("session_id", sessionId).eq("user_id", userId).maybeSingle() : null,
    sessionId ? supabaseAdmin.from("member_view_as_sessions").select("session_id").eq("session_id", sessionId).maybeSingle() : null,
  ]);
  if (profileResult.error) throw new Error("Account access check unavailable.");
  const profile = profileResult.data;
  const issued = Number(claims?.claims.iat ?? 0) * 1000;
  const stale = Boolean(restriction?.invalid_before && issued <= Date.parse(restriction.invalid_before));
  const mutedUntil = isMuted(restriction?.muted_until, Date.now()) ? restriction?.muted_until ?? null : null;
  const lockdown = !exempt && lockdownActive;
  let noPass = false;
  if (needsPass) {
    if (!passResult) noPass = true;
    else {
      if (passResult.error) throw new Error("Session check unavailable.");
      noPass = !passResult.data;
    }
  }
  // A view-as session (pre-launch Admin tool) is valid only while its record is open and the switch is on.
  let viewAs = false; let viewAsBlocked = false;
  if (viewResult) {
    if (viewResult.error) throw new Error("Session check unavailable.");
    if (viewResult.data && sessionId) {
      viewAs = true;
      const { data: valid, error: validError } = await supabaseAdmin.rpc("view_as_session_valid", { _session_id: sessionId });
      if (validError) throw new Error("Session check unavailable.");
      viewAsBlocked = valid !== true;
    }
  }
  let expired = false;
  if (sessionId && !noPass) {
    if (touch) {
      const ip = viewAs ? null : normalizedVisitorIp(request.headers);
      const { data: fresh, error } = await supabaseAdmin.rpc("touch_member_session", { _session_id: sessionId, _user_id: userId, _ip: ip ? ip : (null as unknown as string) });
      if (error) throw new Error("Session check unavailable.");
      expired = fresh === false;
    } else {
      const { data: row } = await supabaseAdmin.from("member_sessions").select("started_at").eq("session_id", sessionId).maybeSingle();
      expired = Boolean(row && sessionExpired(row.started_at, Date.now()));
    }
  }
  const otherBlock = Boolean(!profile || restriction?.banned_at || restriction?.ip_banned_at || restriction?.panicLocked || stale || viewAsBlocked);
  const blocked = otherBlock || lockdown || expired || noPass;
  const reason: AccessReason = lockdown ? "lockdown" : expired && !restriction?.panicLocked && !stale ? "expired" : noPass && !otherBlock ? "relogin" : blocked ? "revoked" : null;
  return { ipBanned: ipBanned || Boolean(restriction?.ip_banned_at), mutedUntil, accountBlocked: blocked, reason, viewAs };
}
// A member's address is always saved the first time it is seen; repeat sightings are
// rewritten at most once per window so every page request does not cost a database write.
const VISIT_WRITE_GAP_MS = 5 * 60 * 1000;
const recentVisits = new Map<string, number>();
export function visitNeedsSaving(key: string, now: number, seen: Map<string, number> = recentVisits) {
  const last = seen.get(key);
  if (last !== undefined && now - last < VISIT_WRITE_GAP_MS) return false;
  if (seen.size >= 2000) seen.clear();
  seen.set(key, now);
  return true;
}
export async function recordVisitorIp(userId: string, request: Request) {
  const ip = normalizedVisitorIp(request.headers);
  if (!ip) return;
  const key = `${userId}|${ip}`;
  if (!visitNeedsSaving(key, Date.now())) return;
  const { error } = await supabaseAdmin.from("account_observed_ips").upsert({ user_id: userId, ip, last_seen_at: new Date().toISOString() }, { onConflict: "user_id,ip" });
  if (error) { recentVisits.delete(key); throw new Error("Account access tracking unavailable."); }
}
export async function recordLoginHistory(userId: string, request: Request) {
  const ip = normalizedVisitorIp(request.headers);
  if (!ip) return;
  const { describeDevice } = await import("./login-history");
  // Sign-in must still succeed if the history write fails.
  const { error } = await supabaseAdmin.rpc("record_member_login", { _user_id: userId, _ip: ip, _device: describeDevice(request.headers.get("user-agent")) });
  if (error) { console.error("Sign-in history unavailable"); return; }
  await warnOfNewSignIn(userId, describeDevice(request.headers.get("user-agent")));
}
/**
 * Emails the member when a sign-in came from an address the database just flagged as new AND a kind of device they
 * have not signed in with before. Address alone would email phone users every time their network changes.
 * The email names neither the address nor the device, and a failure here never affects the sign-in.
 */
async function warnOfNewSignIn(userId: string, device: string) {
  try {
    const since = new Date(Date.now() - 15000).toISOString();
    const alert = await supabaseAdmin.from("account_security_alerts").select("id").eq("user_id", userId).eq("kind", "new_address").gte("created_at", since).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (alert.error || !alert.data) return;
    // This sign-in's own row is already saved, so a second row with the same device means it was seen before.
    const seen = await supabaseAdmin.from("account_login_history").select("id").eq("user_id", userId).eq("device", device.slice(0, 80) || "Unknown device").limit(2);
    if (seen.error || (seen.data?.length ?? 0) > 1) return;
    const { sendMemberEmail } = await import("./member-email.server");
    await sendMemberEmail("security-alert", userId, `new-sign-in-${alert.data.id}`, { alert: "new_sign_in" });
  } catch { /* the sign-in already succeeded */ }
}
export async function removeAccountImages(userId: string) {
  for (const name of ["market", "member-profiles"]) {
    const bucket = supabaseAdmin.storage.from(name);
    // Each image is uploaded directly beneath the account's UUID folder.
    for (;;) {
      const { data, error } = await bucket.list(userId, { limit: 100 });
      if (error) throw new Error("Account pictures could not be removed.");
      if (!data?.length) break;
      const { error: removeError } = await bucket.remove(data.map((file) => `${userId}/${file.name}`));
      if (removeError) throw new Error("Account pictures could not be removed.");
    }
  }
}
