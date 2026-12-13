import { z } from "zod";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

export const PASSKEY_ERROR = "Device verification was not completed. Use your unlock code or try again.";
export function passkeyOrigin(origin: string) {
  const allowed = ["https://trshub.info", "https://www.trshub.info", "https://the-reference-standard.lovable.app", "https://id-preview--0eef939c-7e3c-5553-8456-a12174bdef38.lovable.app", "http://localhost:8080"];
  if (!allowed.includes(origin)) throw new Error(PASSKEY_ERROR);
  return { origin, rpID: new URL(origin).hostname };
}
export const passkeyOriginSchema = z.object({ origin: z.string().max(250) });
export const passkeyCodeSchema = passkeyOriginSchema.extend({ code: z.string().regex(/^\d{4,8}$/) });
function validResponse(value: unknown) {
  if (!value || typeof value !== "object" || JSON.stringify(value).length > 32_768) return false;
  const v = value as Record<string, unknown>;
  return typeof v["id"] === "string" && typeof v["rawId"] === "string" && v["type"] === "public-key" && typeof v["response"] === "object" && v["response"] !== null && typeof v["clientExtensionResults"] === "object";
}
export const passkeyRegistrationSchema = passkeyOriginSchema.extend({ id: z.uuid(), response: z.custom<RegistrationResponseJSON>(validResponse) });
export const passkeyAuthenticationSchema = passkeyOriginSchema.extend({ id: z.uuid(), response: z.custom<AuthenticationResponseJSON>(validResponse) });