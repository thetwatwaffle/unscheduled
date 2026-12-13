/** Disposable-account integration check for the pre-launch view-as tool; never touches a real member. Needs the dev server on :8080. */
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server";
import { mintSessionFor, revokeSession } from "../../src/lib/view-as.server";
import type { Database } from "../../src/integrations/supabase/types";

const ADMIN = "0a1b5453-9ad7-4d9c-8785-905a71ca118f", OTHER_ADMIN = "41e5eb2f-ec6c-4379-bc35-e86b80845dec", TRS = "e3461994-93a1-4710-b27c-f24087af74aa";
const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
const as = (token: string) => createClient<Database>(process.env["SUPABASE_URL"]!, key, { global: { headers: { Authorization: `Bearer ${token}` }, fetch: (i, init) => { const h = new Headers(init?.headers); h.set("apikey", key); return fetch(i, { ...init, headers: h }); } }, auth: { persistSession: false, autoRefreshToken: false } });
const ok = <T>(r: { data: T; error: unknown }) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const status = async (token: string) => (await fetch("http://localhost:8080/api/public/site-access", { headers: { Authorization: `Bearer ${token}` } })).json() as Promise<{ accountBlocked: boolean }>;

const tag = crypto.randomUUID().slice(0, 8);
const created = await supabaseAdmin.auth.admin.createUser({ email: `${crypto.randomUUID()}@members.example.invalid`, password: crypto.randomUUID(), email_confirm: true });
const target = ok(created).user!.id;
const settingsBefore = ok(await supabaseAdmin.from("prelaunch_access_settings").select("enabled,account_user_id").single());
let viewerToken: string | undefined;
try {
  ok(await supabaseAdmin.from("profiles").upsert({ id: target, display_name: `vatest${tag}`, username: `vatest${tag}` }));
  ok(await supabaseAdmin.from("member_profiles").upsert({ user_id: target, display_name: `vatest${tag}`, bio: "before" }));
  ok(await supabaseAdmin.from("member_privacy_pins").insert({ user_id: target, pin_hash: "x", panic_hash: "y" }));
  assert.equal(settingsBefore.account_user_id, ADMIN);
  const minted = await mintSessionFor(target); assert.ok(minted, "session minted"); viewerToken = minted.accessToken;

  // Only the assigned Admin may start; admins and self are refused.
  assert.ok((await supabaseAdmin.rpc("begin_view_as_session", { _session_id: crypto.randomUUID(), _admin_id: OTHER_ADMIN, _target_id: target })).error, "other admin refused");
  assert.ok((await supabaseAdmin.rpc("begin_view_as_session", { _session_id: crypto.randomUUID(), _admin_id: ADMIN, _target_id: TRS })).error, "admin target refused");
  assert.ok((await supabaseAdmin.rpc("begin_view_as_session", { _session_id: crypto.randomUUID(), _admin_id: ADMIN, _target_id: ADMIN })).error, "self refused");
  const member = as(minted.accessToken);
  assert.ok((await member.rpc("begin_view_as_session", { _session_id: minted.sessionId, _admin_id: ADMIN, _target_id: target })).error, "browser cannot start a session");
  assert.equal(ok(await member.rpc("member_session_active")), false, "no location pass yet");
  ok(await supabaseAdmin.rpc("begin_view_as_session", { _session_id: minted.sessionId, _admin_id: ADMIN, _target_id: target }));

  assert.equal(ok(await member.rpc("member_session_active")), true);
  assert.equal((ok(await member.rpc("view_as_current")) as { active: boolean }).active, true);
  assert.equal((ok(await member.rpc("privacy_unlock_status")) as { hasPin: boolean }).hasPin, false, "target's unlock code is not asked");
  assert.equal((await status(minted.accessToken)).accountBlocked, false);
  const sess = ok(await supabaseAdmin.from("member_sessions").select("ip").eq("session_id", minted.sessionId).single()); assert.equal(sess.ip, null);
  assert.equal(ok(await supabaseAdmin.from("account_observed_ips").select("ip").eq("user_id", target)).length, 0, "viewer address never stored on the member");

  // Acting as the member works; credential-class changes and records made in their name do not.
  ok(await member.from("member_profiles").update({ bio: "edited while viewing" }).eq("user_id", target));
  assert.equal(ok(await supabaseAdmin.from("member_profiles").select("bio").eq("user_id", target).single()).bio, "edited while viewing");
  assert.ok((await member.rpc("set_privacy_pin", { _pin: "123456", _panic: "654321", _current: "x" } as never)).error, "unlock code cannot be changed");
  assert.ok((await member.rpc("accept_member_agreement", { _version: "2026-12-03", _acks: {} })).error);
  assert.ok((await member.from("pgp_public_keys").insert({ user_id: target, public_key: "x", fingerprint: "y" })).error, "PGP key cannot be created");
  ok(await member.rpc("record_member_time", { _session_id: crypto.randomUUID(), _elapsed_ms: 1000 }));
  ok(await member.rpc("record_member_presence", { _session_id: crypto.randomUUID(), _active: true }));
  assert.equal(ok(await supabaseAdmin.from("member_time_totals").select("user_id").eq("user_id", target)).length, 0, "no time counted for the member");
  assert.equal(ok(await supabaseAdmin.from("member_presence").select("user_id").eq("user_id", target)).length, 0, "member not shown online");
  assert.equal((ok(await member.rpc("member_feedback_status")) as { due: boolean }[])[0]?.due, false);
  assert.ok((await member.rpc("set_prelaunch_view_as", { _enabled: false })).error, "non-owner cannot flip the switch");
  assert.equal((ok(await member.rpc("prelaunch_view_as_status")) as { canUse: boolean }).canUse, false);
  assert.ok((await member.rpc("view_as_audit")).error, "audit is owner-only");
  console.log("Start rules, acting as the member, blocked credential changes, no time/presence/address traces verified.");

  // The switch ends everything at once.
  ok(await supabaseAdmin.from("prelaunch_access_settings").update({ enabled: false }).eq("singleton", true));
  assert.equal(ok(await member.rpc("member_session_active")), false);
  assert.equal((await status(minted.accessToken)).accountBlocked, true);
  assert.ok((await supabaseAdmin.rpc("begin_view_as_session", { _session_id: crypto.randomUUID(), _admin_id: ADMIN, _target_id: target })).error, "cannot start while off");
  ok(await supabaseAdmin.from("prelaunch_access_settings").update({ enabled: true }).eq("singleton", true));
  assert.equal(ok(await member.rpc("member_session_active")), true);
  ok(await supabaseAdmin.from("member_view_as_sessions").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("session_id", minted.sessionId));
  assert.equal(ok(await member.rpc("member_session_active")), false, "expired session is refused");
  console.log("Switch-off and expiry end the session.");

  // Returning to the Admin account needs a fresh admin sign-in.
  const back = await mintSessionFor(ADMIN); assert.ok(back); await revokeSession(back.accessToken);
  console.log("Admin sign-in can be minted for the return trip.");
} finally {
  if (viewerToken) await revokeSession(viewerToken);
  await supabaseAdmin.from("prelaunch_access_settings").update({ enabled: settingsBefore.enabled }).eq("singleton", true);
  await supabaseAdmin.from("member_view_as_sessions").delete().eq("target_id", target);
  await supabaseAdmin.from("location_check_passes").delete().eq("user_id", target);
  await supabaseAdmin.from("member_sessions").delete().eq("user_id", target);
  await supabaseAdmin.from("member_privacy_pins").delete().eq("user_id", target);
  await supabaseAdmin.auth.admin.deleteUser(target);
}
