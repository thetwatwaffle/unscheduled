import type { SupabaseClient } from "@supabase/supabase-js";
import { generateRegistrationOptions, generateAuthenticationOptions, verifyRegistrationResponse, verifyAuthenticationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type { Database, Json } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { passkeyOrigin, PASSKEY_ERROR } from "./unlock-passkeys";

export type PasskeyCaller = { supabase: SupabaseClient<Database>; userId: string; claims: Record<string, unknown> };
function claims(c: PasskeyCaller): Json { return c.claims as Json; }
export async function requirePasskeySession(c: PasskeyCaller) {
  const r = await c.supabase.rpc("privacy_session_eligible");
  if (r.error || r.data !== true || typeof c.claims["session_id"] !== "string") throw new Error(PASSKEY_ERROR);
  // Device verification belongs to the member; a pre-launch view-as session can't set it up or use it.
  const viewing = await c.supabase.rpc("view_as_session_active");
  if (viewing.error || viewing.data !== false) throw new Error(PASSKEY_ERROR);
}
async function verifyCode(c: PasskeyCaller, code: string) {
  const status = await c.supabase.rpc("privacy_pin_status");
  if (status.error || status.data !== true) throw new Error(PASSKEY_ERROR);
  const r = await c.supabase.rpc("verify_privacy_pin", { _pin: code });
  if (r.error || r.data !== "ok") throw new Error(PASSKEY_ERROR);
}
async function credentials(c: PasskeyCaller, rpID: string) {
  const r = await supabaseAdmin.from("member_unlock_passkeys").select("credential_id,public_key,counter,transports").eq("user_id", c.userId).eq("rp_id", rpID).limit(5);
  if (r.error) throw new Error(PASSKEY_ERROR);
  return r.data ?? [];
}
export async function passkeyStatus(c: PasskeyCaller, origin: string) {
  const { rpID } = passkeyOrigin(origin); await requirePasskeySession(c);
  return { enabled: (await credentials(c, rpID)).length > 0 };
}
export async function beginPasskeyRegistration(c: PasskeyCaller, origin: string, code: string) {
  const { rpID } = passkeyOrigin(origin); await requirePasskeySession(c); await verifyCode(c, code);
  const saved = await credentials(c, rpID);
  if (saved.length >= 5) throw new Error(PASSKEY_ERROR);
  const options = await generateRegistrationOptions({ rpName: "The Reference Standard", rpID, userName: "TRS member", userID: new TextEncoder().encode(c.userId), attestationType: "none", timeout: 60_000, supportedAlgorithmIDs: [-7, -257], excludeCredentials: saved.map(r => ({ id: r.credential_id })), authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" } });
  const r = await supabaseAdmin.rpc("begin_passkey_unlock", { _claims: claims(c), _purpose: "register", _challenge: options.challenge, _origin: origin, _rp_id: rpID });
  if (r.error || !r.data) throw new Error(PASSKEY_ERROR);
  return { id: r.data, optionsJSON: JSON.stringify(options) };
}
export async function beginPasskeyAuthentication(c: PasskeyCaller, origin: string) {
  const { rpID } = passkeyOrigin(origin); await requirePasskeySession(c);
  const saved = await credentials(c, rpID); if (!saved.length) throw new Error(PASSKEY_ERROR);
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required", timeout: 60_000, allowCredentials: saved.map(r => ({ id: r.credential_id })) });
  const r = await supabaseAdmin.rpc("begin_passkey_unlock", { _claims: claims(c), _purpose: "authenticate", _challenge: options.challenge, _origin: origin, _rp_id: rpID });
  if (r.error || !r.data) throw new Error(PASSKEY_ERROR);
  return { id: r.data, optionsJSON: JSON.stringify(options) };
}
async function consume(c: PasskeyCaller, id: string, origin: string, purpose: string) {
  passkeyOrigin(origin); await requirePasskeySession(c);
  const r = await supabaseAdmin.rpc("consume_passkey_unlock", { _claims: claims(c), _id: id, _purpose: purpose, _origin: origin });
  if (r.error || !r.data || typeof r.data !== "object" || Array.isArray(r.data)) throw new Error(PASSKEY_ERROR);
  const challenge = r.data["challenge"], rpID = r.data["rp_id"];
  if (typeof challenge !== "string" || typeof rpID !== "string") throw new Error(PASSKEY_ERROR);
  return { challenge, rpID };
}
export async function finishPasskeyRegistration(c: PasskeyCaller, input: { id: string; origin: string; response: RegistrationResponseJSON }) {
  const pending = await consume(c, input.id, input.origin, "register");
  const verified = await verifyRegistrationResponse({ response: input.response, expectedChallenge: pending.challenge, expectedOrigin: input.origin, expectedRPID: pending.rpID, requireUserVerification: true, supportedAlgorithmIDs: [-7, -257] });
  if (!verified.verified || !verified.registrationInfo.userVerified) throw new Error(PASSKEY_ERROR);
  const credential = verified.registrationInfo.credential;
  const r = await supabaseAdmin.rpc("finish_passkey_unlock", { _claims: claims(c), _id: input.id, _credential_id: credential.id, _public_key: isoBase64URL.fromBuffer(credential.publicKey), _counter: credential.counter, _old_counter: 0, _transports: credential.transports ?? [] });
  if (r.error) throw new Error(PASSKEY_ERROR);
  return { success: true };
}
export async function finishPasskeyAuthentication(c: PasskeyCaller, input: { id: string; origin: string; response: AuthenticationResponseJSON }) {
  const pending = await consume(c, input.id, input.origin, "authenticate");
  const saved = (await credentials(c, pending.rpID)).find(r => r.credential_id === input.response.id);
  if (!saved) throw new Error(PASSKEY_ERROR);
  const verified = await verifyAuthenticationResponse({ response: input.response, expectedChallenge: pending.challenge, expectedOrigin: input.origin, expectedRPID: pending.rpID, requireUserVerification: true, credential: { id: saved.credential_id, publicKey: isoBase64URL.toBuffer(saved.public_key), counter: saved.counter } });
  if (!verified.verified || !verified.authenticationInfo.userVerified) throw new Error(PASSKEY_ERROR);
  const r = await supabaseAdmin.rpc("finish_passkey_unlock", { _claims: claims(c), _id: input.id, _credential_id: saved.credential_id, _public_key: "", _counter: verified.authenticationInfo.newCounter, _old_counter: saved.counter, _transports: [] });
  if (r.error) throw new Error(PASSKEY_ERROR);
  return { success: true };
}
export async function removePasskeys(c: PasskeyCaller, origin: string, code: string) {
  const { rpID } = passkeyOrigin(origin); await requirePasskeySession(c); await verifyCode(c, code);
  const r = await supabaseAdmin.rpc("remove_unlock_passkeys", { _claims: claims(c), _rp_id: rpID });
  if (r.error) throw new Error(PASSKEY_ERROR);
  return { success: true };
}