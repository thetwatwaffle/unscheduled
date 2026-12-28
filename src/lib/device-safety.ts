import { ACCESS_REVOKED_MESSAGE, LOGIN_FAILED_MESSAGE } from "./location-failsafe";

/** Owner-requested device safety rules (see project memory: device safety net). */
export const SESSION_MAX_HOURS = 6;
/** The only account that stays signed in during a site lockdown (the Admin account). */
export const LOCKDOWN_EXEMPT_USER_ID = "0a1b5453-9ad7-4d9c-8785-905a71ca118f";
/** Owner (17 Dec 2026): the unlock code is asked again only after this long away from TRS or idle; switching apps for less keeps the page as it was. */
export const PRIVACY_LOCK_AFTER_MS = 20 * 60_000;
/** While a member is using TRS, the server's unlock is extended at most this often. */
export const PRIVACY_RENEW_EVERY_MS = 60_000;
/** Owner (28 Dec 2026): being in a voice chat counts as using TRS, so the unlock is kept alive this often for as long as the call lasts. */
export const PRIVACY_VOICE_RENEW_EVERY_MS = 5 * 60_000;
export const PIN_PATTERN = /^[0-9]{4,8}$/;
export const EMERGENCY_PIN_PATTERN = /^[0-9]{6,8}$/;

export type AccessReason = "lockdown" | "expired" | "relogin" | "revoked" | null;

export function isLockdownExempt(userId: string) {
  return userId === LOCKDOWN_EXEMPT_USER_ID;
}

export function sessionExpired(startedAt: string, now: number) {
  return now - Date.parse(startedAt) >= SESSION_MAX_HOURS * 3_600_000;
}

/** Lockdown username ignores case and surrounding spaces; the password must match exactly. */
export function matchesLockdown(username: string, password: string, secretUser: string | undefined, secretPassword: string | undefined) {
  if (!secretUser || !secretPassword) return false;
  return safeEqual(username.trim().toLowerCase(), secretUser.trim().toLowerCase()) && safeEqual(password, secretPassword);
}

function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** The line carried to the login page after a forced sign-out. */
export function accessMessage(reason: AccessReason) {
  if (reason === "expired") return "Your sign-in expired. Please log in again.";
  if (reason === "relogin") return "Please log in again.";
  // A lockdown (including one caused by a location match) reads like an ordinary failed login on the login page.
  if (reason === "lockdown") return LOGIN_FAILED_MESSAGE;
  return ACCESS_REVOKED_MESSAGE;
}
