import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { passkeyOriginSchema, passkeyCodeSchema, passkeyRegistrationSchema, passkeyAuthenticationSchema, PASSKEY_ERROR } from "./unlock-passkeys";

async function privateResult<T>(action: () => Promise<T>) {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  try { return await action(); } catch { throw new Error(PASSKEY_ERROR); }
}
export const getUnlockPasskeyStatus = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(passkeyOriginSchema).handler(async ({ context, data }) => {
  const s = await import("./unlock-passkeys.server"); return privateResult(() => s.passkeyStatus(context, data.origin));
});
export const registerUnlockPasskeyOptions = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(passkeyCodeSchema).handler(async ({ context, data }) => {
  const s = await import("./unlock-passkeys.server"); return privateResult(() => s.beginPasskeyRegistration(context, data.origin, data.code));
});
export const verifyUnlockPasskeyRegistration = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(passkeyRegistrationSchema).handler(async ({ context, data }) => {
  const s = await import("./unlock-passkeys.server"); return privateResult(() => s.finishPasskeyRegistration(context, data));
});
export const authenticateUnlockPasskeyOptions = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(passkeyOriginSchema).handler(async ({ context, data }) => {
  const s = await import("./unlock-passkeys.server"); return privateResult(() => s.beginPasskeyAuthentication(context, data.origin));
});
export const verifyUnlockPasskeyAuthentication = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(passkeyAuthenticationSchema).handler(async ({ context, data }) => {
  const s = await import("./unlock-passkeys.server"); return privateResult(() => s.finishPasskeyAuthentication(context, data));
});
export const removeUnlockPasskeys = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(passkeyCodeSchema).handler(async ({ context, data }) => {
  const s = await import("./unlock-passkeys.server"); return privateResult(() => s.removePasskeys(context, data.origin, data.code));
});