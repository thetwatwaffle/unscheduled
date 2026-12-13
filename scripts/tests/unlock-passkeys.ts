/** Disposable-account integration checks; never run with a real member's session. */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server";
import type { Database, Json } from "../../src/integrations/supabase/types";
const path = process.env["PASSKEY_TEST_SESSION_FILE"], userId = process.env["PASSKEY_TEST_USER_ID"];
if (!path || !userId) throw Error("A disposable member session is required.");
const saved = JSON.parse(readFileSync(path, "utf8"));
const token = saved.access_token;
const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
assert.equal(claims.sub, userId); assert.ok(claims.session_id);
const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
const client = createClient<Database>(process.env["SUPABASE_URL"]!, key, { global: { headers: { Authorization: `Bearer ${token}` }, fetch: (input, init) => { const h = new Headers(init?.headers); h.set("apikey", key); return fetch(input, { ...init, headers: h }); } }, auth: { persistSession: false, autoRefreshToken: false } });
const checked = <T>(r: { data: T; error: unknown }) => { assert.equal(r.error, null); return r.data; };
const origin = "http://localhost:8080", rpID = "localhost";
const id = crypto.randomUUID();
async function begin(purpose = "authenticate") { return checked(await supabaseAdmin.rpc("begin_passkey_unlock", { _claims: claims, _purpose: purpose, _challenge: crypto.randomUUID(), _origin: origin, _rp_id: rpID })); }
async function consume(challenge: string, caller = claims) { return supabaseAdmin.rpc("consume_passkey_unlock", { _claims: caller, _id: challenge, _purpose: "authenticate", _origin: origin }); }
const settings = checked(await supabaseAdmin.from("device_unlock_settings").select("enforcement_enabled,pilot_user_id").single());
assert.equal(settings?.enforcement_enabled, false); assert.equal(settings?.pilot_user_id, null);
const status = checked(await client.rpc("privacy_unlock_status")) as { hasPin: boolean };
assert.equal(status.hasPin, true);
try {
  const credential = { credential_id: id, user_id: userId, rp_id: rpID, public_key: "AQID", counter: 0 };
  const forge = await client.from("member_unlock_passkeys").insert(credential); assert.ok(forge.error);
  const browserGrant = await client.rpc("finish_passkey_unlock", { _claims: claims, _id: id, _credential_id: id, _public_key: "AQID", _counter: 0, _old_counter: 0, _transports: [] }); assert.ok(browserGrant.error);
  checked(await supabaseAdmin.from("member_unlock_passkeys").insert(credential));
  const replay = await begin(); checked(await consume(replay)); assert.ok((await consume(replay)).error);
  const expired = await begin(); checked(await supabaseAdmin.from("member_unlock_challenges").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", expired)); assert.ok((await consume(expired)).error);
  const isolated = await begin(); assert.ok((await consume(isolated, { ...claims, session_id: crypto.randomUUID() })).error);
  checked(await client.rpc("lock_privacy_session")); assert.ok((await consume(isolated)).error);
  const inFlight = await begin(); checked(await consume(inFlight)); checked(await client.rpc("lock_privacy_session"));
  const noLateGrant = await supabaseAdmin.rpc("finish_passkey_unlock", { _claims: claims, _id: inFlight, _credential_id: id, _public_key: "", _counter: 1, _old_counter: 0, _transports: [] }); assert.ok(noLateGrant.error);
  console.log("Browser forgery, replay, expiry, cross-session challenge and late completion after lock refused.");
  const pending = await begin(); checked(await consume(pending));
  checked(await supabaseAdmin.rpc("finish_passkey_unlock", { _claims: claims, _id: pending, _credential_id: id, _public_key: "", _counter: 1, _old_counter: 0, _transports: [] }));
  const grant = checked(await supabaseAdmin.from("member_device_unlocks").select("expires_at").eq("user_id", userId).eq("session_id", claims.session_id).single());
  assert.ok(Date.parse(grant!.expires_at) <= Date.now() + 30 * 60_000); assert.ok(Date.parse(grant!.expires_at) > Date.now() + 29 * 60_000);
  const oldCounter = await begin(); checked(await consume(oldCounter));
  assert.ok((await supabaseAdmin.rpc("finish_passkey_unlock", { _claims: claims, _id: oldCounter, _credential_id: id, _public_key: "", _counter: 2, _old_counter: 0, _transports: [] })).error);
  const changed = await begin(); checked(await client.rpc("set_privacy_pin", { _current: "483726", _pin: "483726", _panic: "918254" }));
  assert.ok((await consume(changed)).error);
  assert.deepEqual(checked(await supabaseAdmin.from("member_unlock_passkeys").select("credential_id").eq("user_id", userId)), []);
  console.log("Grant bounded to 30 minutes, counter races refused, code replacement removes old passkeys and challenges.");
  const anon = createClient<Database>(process.env["SUPABASE_URL"]!, key, { auth: { persistSession: false } });
  assert.ok((await anon.from("member_unlock_passkeys").select("credential_id")).error);
  assert.ok((await client.from("member_unlock_challenges").select("id")).error);
  console.log("Passkey records and challenge data remain private; live rollout unchanged.");
} finally {
  checked(await supabaseAdmin.from("member_unlock_passkeys").delete().eq("user_id", userId));
  checked(await supabaseAdmin.from("member_unlock_challenges").delete().eq("user_id", userId));
  checked(await client.rpc("lock_privacy_session"));
}