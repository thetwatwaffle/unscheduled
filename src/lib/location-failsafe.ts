import { z } from "zod";

/** Location-match login failsafe: pure rules shared by the server, the login page and tests. */
export const LOCATION_MATCH_RADIUS_FT = 500;
/** 500 ft in metres; must match process_location_match in the database. */
export const LOCATION_MATCH_RADIUS_M = 152.4;
/** A reading less precise than this cannot be trusted for a 500 ft check. */
export const MAX_LOCATION_ACCURACY_M = 500;

/** Shown for a wrong password, any location-check failure, a real match and a site lockdown; it must never hint at which. */
export const LOGIN_FAILED_MESSAGE = "Username or password is incorrect.";
/** These refusals keep their own wording (owner's choice): they have nothing to do with the location check. */
export const TOO_MANY_ATTEMPTS_MESSAGE = "Too many login attempts. Please try again in 10 minutes.";
export const ACCESS_RESTRICTED_MESSAGE = "Account access restricted.";
export const ACCESS_REVOKED_MESSAGE = "Your account access has been revoked.";
export const SIGN_IN_ERROR_MESSAGE = "Could not sign in. Please try again.";

/**
 * Owner paused the login location check on 15 Dec 2026: members were refused with a correct password.
 * While true, login needs only username and password, no browser location is requested, and each
 * sign-in still gets its pass row so sessions stay valid. Set to false to switch the check back on.
 */
const LOCATION_CHECK_PAUSED: boolean = true;
export function locationCheckPaused() { return LOCATION_CHECK_PAUSED; }

export const loginLocationSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().positive(),
});
export type LoginLocation = z.infer<typeof loginLocationSchema>;

/** Never include the reading itself, or the reason it was refused, in the result message. */
export function checkLoginLocation(input: unknown): { ok: true; location: LoginLocation } | { ok: false; message: string } {
  const parsed = loginLocationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: LOGIN_FAILED_MESSAGE };
  if (parsed.data.accuracy > MAX_LOCATION_ACCURACY_M) return { ok: false, message: LOGIN_FAILED_MESSAGE };
  return { ok: true, location: parsed.data };
}

export type LocationMatchAction = "allow" | "lockdown" | "error";

/**
 * Decide what a database match result means for the login.
 * No match, or a match the Admin already cleared for this member, lets the login through;
 * any other match locks the site. Anything unreadable fails closed without locking the site.
 */
export function locationMatchAction(result: unknown): { matched: boolean; action: LocationMatchAction } {
  if (!result || typeof result !== "object") return { matched: false, action: "error" };
  const row = result as Record<string, unknown>;
  if (row["matched"] === false) return { matched: false, action: "allow" };
  if (row["matched"] !== true) return { matched: false, action: "error" };
  const cleared = row["known_false_positive"] === true && row["lockdown"] !== true;
  return { matched: true, action: cleared ? "allow" : "lockdown" };
}

export function matchBadge(event: { known_false_positive: boolean; caused_lockdown: boolean }) {
  if (event.known_false_positive) return "Known false positive – site NOT locked";
  if (event.caused_lockdown) return "Site is locked down";
  return null;
}

export function stationAddress(event: { street_address: string | null; town_or_city: string | null; state: string | null; zip: string | null }) {
  const cityLine = [event.town_or_city, [event.state, event.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [event.street_address, cityLine].filter(Boolean).join(", ") || "No address on file";
}
