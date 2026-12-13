/** Run with a disposable Auth account's session file; never use a real member. */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server";
import type { Database } from "../../src/integrations/supabase/types";

const path = process.env["DEVICE_UNLOCK_TEST_SESSION_FILE"];
const userId = process.env["DEVICE_UNLOCK_TEST_USER_ID"];
if (!path || !userId) throw new Error("A disposable account and session file are required.");
const saved = JSON.parse(readFileSync(path, "utf8"));
assert.equal(saved.user_id, userId, "Unexpected test account");
const token = saved.session?.access_token ?? saved.access_token;
const sessionId: string | undefined = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).session_id;
assert.ok(sessionId, "Real Auth session required");
const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
function memberClient(token?: string) { return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
  global: { headers: token ? { Authorization: `Bearer ${token}` } : {}, fetch: (input, init) => {
    const headers = new Headers(init?.headers); headers.set("apikey", key);
    if (headers.get("Authorization") === `Bearer ${key}` && key.startsWith("sb_publishable_")) headers.delete("Authorization");
    return fetch(input, { ...init, headers });
  } }, auth: { persistSession: false, autoRefreshToken: false },
}); }
const client = memberClient(token);
const settings = await supabaseAdmin.from("device_unlock_settings").select("enforcement_enabled,pilot_user_id").single();
assert.equal(settings.error, null);
assert.equal(settings.data?.pilot_user_id, userId, "Test must be isolated to its pilot account");
assert.equal(settings.data?.enforcement_enabled, false, "Do not change the live rollout in this test");
const pin = "483726", panic = "918254";
const orderId = "d580ce5c-2ffc-4052-a15e-66287b95d124";
const check = (result: { error: unknown }) => assert.equal(result.error, null);
async function visibleOrder() { const r = await client.from("market_orders").select("id,recipient_name").eq("id", orderId); check(r); return r.data ?? []; }
async function active() { const r = await client.rpc("member_session_active"); check(r); return r.data; }
async function verify(code: string) { const r = await client.rpc("verify_privacy_pin", { _pin: code }); check(r); return r.data; }
async function unlockStatus() { const r = await client.rpc("privacy_unlock_status"); check(r); return r.data as { hasPin: boolean; unlocked: boolean; remainingMs: number }; }

if ((await unlockStatus()).hasPin) check(await client.rpc("set_privacy_pin",{_current:pin,_pin:null as unknown as string,_panic:null as unknown as string}));
assert.equal(await active(), true); assert.equal((await visibleOrder()).length, 1);
const keyPair = await (await import("openpgp")).generateKey({ type:"ecc",curve:"curve25519",userIDs:[{name:"Disposable device test"}],passphrase:crypto.randomUUID(),format:"armored" });
const fingerprint = (await (await import("openpgp")).readKey({armoredKey:keyPair.publicKey})).getFingerprint();
check(await supabaseAdmin.from("pgp_public_keys").insert({user_id:userId,public_key:keyPair.publicKey,fingerprint}));
check(await supabaseAdmin.from("pgp_key_backups").insert({user_id:userId,encrypted_private_key:keyPair.privateKey}));
const backup = await client.from("pgp_key_backups").select("user_id").eq("user_id",userId);check(backup);assert.equal(backup.data?.length,1);
const evidencePath = `${userId}/${orderId}/device-unlock-test.png`;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8WQAAAAASUVORK5CYII=","base64");
check(await supabaseAdmin.storage.from("order-shipping").upload(evidencePath,png,{contentType:"image/png",upsert:true}));
check(await client.storage.from("order-shipping").createSignedUrl(evidencePath,300));
console.log("No-code member keeps existing authorized order access.");
check(await client.rpc("set_privacy_pin", { _current: "", _pin: pin, _panic: panic }));
assert.equal((await unlockStatus()).unlocked, true);
assert.equal((await visibleOrder()).length, 1);
const grant = await supabaseAdmin.from("member_device_unlocks").select("expires_at").eq("user_id", userId).eq("session_id", sessionId).single(); check(grant);
assert.ok(Date.parse(grant.data!.expires_at) <= Date.now()+30*60_000);
assert.ok(Date.parse(grant.data!.expires_at) > Date.now()+29*60_000);
console.log("Saving codes establishes a bounded 30-minute current-session grant.");
check(await client.rpc("lock_privacy_session"));
assert.equal(await active(), false); assert.deepEqual(await visibleOrder(), []);
const privateProfile = await client.from("profiles").select("id,username").eq("id", userId); check(privateProfile); assert.deepEqual(privateProfile.data, []);
const privateBackup = await client.from("pgp_key_backups").select("user_id").eq("user_id",userId); check(privateBackup); assert.deepEqual(privateBackup.data, []);
const fakeGrant = await client.from("member_device_unlocks").insert({ user_id: userId, session_id: sessionId, expires_at: new Date(Date.now()+3600000).toISOString() });
assert.ok(fakeGrant.error, "Browser must not mint its own unlock grant");
const fakeSettings = await client.from("device_unlock_settings").update({ enforcement_enabled: false }).eq("singleton", true);
assert.ok(fakeSettings.error, "Browser must not disable enforcement");
const privateAction = await client.rpc("cancel_market_order", { _order_id: orderId, _reason: "Test refusal only" }); assert.ok(privateAction.error);
const mintLink = await client.storage.from("order-shipping").createSignedUrl(evidencePath,300); assert.ok(mintLink.error);
console.log("Locked sessions cannot read orders/profiles/PGP backups or mint private-file links, mutate orders, forge grants or disable enforcement.");
assert.equal(await verify("111111"), "wrong"); assert.equal(await active(), false);
assert.equal(await verify(pin), "ok"); assert.equal(await active(), true); assert.equal((await visibleOrder()).length, 1);
console.log("Wrong code refuses access; correct code restores only existing permissions.");
const duplicate = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email: saved.email });
check(duplicate);
assert.ok(duplicate.data.properties.hashed_token);
const second = memberClient();
const secondSession = await second.auth.verifyOtp({ token_hash: duplicate.data.properties.hashed_token, type: "magiclink" });
check(secondSession); assert.ok(secondSession.data.session);
const secondId: string = JSON.parse(Buffer.from(secondSession.data.session.access_token.split(".")[1]!, "base64url").toString()).session_id;
assert.ok(secondId); assert.notEqual(secondId,sessionId);
check(await supabaseAdmin.from("location_check_passes").insert({ user_id:userId,session_id:secondId }));
const eligible = await second.rpc("privacy_session_eligible"); check(eligible); assert.equal(eligible.data,true);
const lockedSecond = await second.rpc("member_session_active"); check(lockedSecond); assert.equal(lockedSecond.data,false);
check(await second.rpc("verify_privacy_pin",{_pin:pin}));
check(await client.rpc("lock_privacy_session"));
const other = await second.rpc("member_session_active");check(other);assert.equal(other.data,true);
assert.equal(await active(),false);
check(await second.rpc("lock_privacy_session"));
check(await supabaseAdmin.from("location_check_passes").delete().eq("user_id",userId).eq("session_id",secondId));
await second.auth.signOut({scope:"local"});
assert.equal(await verify(pin),"ok");
check(await supabaseAdmin.from("member_device_unlocks").update({ expires_at: new Date(Date.now()-1000).toISOString() }).eq("user_id",userId).eq("session_id",sessionId));
assert.equal(await active(), false); assert.equal((await unlockStatus()).unlocked,false); assert.deepEqual(await visibleOrder(),[]);
console.log("Revocation affects only this session; server-clock expiry blocks direct access.");
assert.equal(await verify(pin),"ok");
check(await client.rpc("set_privacy_pin", { _current: pin, _pin: "657483", _panic: panic }));
assert.equal(await verify(pin),"wrong"); assert.equal(await verify("657483"),"ok");
check(await client.rpc("set_privacy_pin", { _current: "657483", _pin: null as unknown as string, _panic: null as unknown as string }));
assert.equal((await unlockStatus()).hasPin,false);assert.equal(await active(),true);
check(await client.rpc("set_privacy_pin", { _current: "", _pin: pin, _panic: panic }));
check(await client.rpc("lock_privacy_session"));
console.log("Code changes and removal invalidate old authority without trapping the member.");
check(await supabaseAdmin.storage.from("order-shipping").remove([evidencePath]));
check(await supabaseAdmin.from("pgp_public_keys").delete().eq("user_id",userId));
// All restriction rows below belong to this disposable fixture and are removed immediately.
const existingRestriction = await supabaseAdmin.from("account_restrictions").select("user_id").eq("user_id",userId);check(existingRestriction);assert.deepEqual(existingRestriction.data,[]);
const existingLocks = await supabaseAdmin.from("account_panic_locks").select("id").eq("user_id",userId);check(existingLocks);assert.deepEqual(existingLocks.data,[]);
async function clearFixtureLock() {
 check(await supabaseAdmin.from("account_panic_locks").delete().eq("user_id",userId));
 check(await supabaseAdmin.from("account_restrictions").delete().eq("user_id",userId));
}
try {
 for (let i=0;i<4;i++) assert.equal(await verify("111111"),"wrong");
 assert.equal(await verify("111111"),"locked"); assert.equal(await active(),false);
 const lock = await supabaseAdmin.from("account_panic_locks").select("id").eq("user_id",userId).is("cleared_at",null);check(lock);assert.equal(lock.data?.length,1);
} finally { await clearFixtureLock(); }
assert.equal(await verify(pin),"ok");
try {
 assert.equal(await verify(panic),"wrong"); assert.equal(await active(),false);
 const lock = await supabaseAdmin.from("account_panic_locks").select("id").eq("user_id",userId).is("cleared_at",null);check(lock);assert.equal(lock.data?.length,1);
} finally { await clearFixtureLock(); }
assert.equal(await verify(pin),"ok");
try {
 check(await supabaseAdmin.from("account_restrictions").insert({user_id:userId,muted_until:new Date(Date.now()+86400000).toISOString()}));
 assert.equal(await active(),false); assert.equal(await verify(pin),"signed_out"); assert.deepEqual(await visibleOrder(),[]);
} finally { await clearFixtureLock(); }
check(await client.rpc("lock_privacy_session"));
console.log("Five wrong codes and emergency PIN still lock the account; a muted session cannot unlock.");
// Leave the disposable member with a configured code and locked for the browser check.
console.log("Integration checks passed; disposable member is locked for the browser check.");
