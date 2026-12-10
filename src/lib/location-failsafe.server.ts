import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { locationMatchAction, type LoginLocation } from "./location-failsafe";

export type LocationMatchNotice = { eventId: string | null; userId: string; knownFalsePositive: boolean; lockdown: boolean };

/**
 * Emergency-contact hook (intentionally does nothing yet).
 * TODO: emergency contacts are not stored on profiles yet. Once they exist, surface a one-click
 * "contact emergency contact" action for the Admin on the match pop-up and the Location matches
 * page, driven from here. Do not send anything automatically without the owner's approval.
 */
export async function onLocationMatchDetected(_notice: LocationMatchNotice): Promise<void> {
  // No-op by design.
}

/**
 * Checks a just-verified login against the station list. The reading is passed straight to the
 * database routine and is never stored or logged — keep it out of errors and console output.
 */
export async function checkLoginLocationMatch(userId: string, location: LoginLocation): Promise<"allow" | "lockdown" | "error"> {
  const { data, error } = await supabaseAdmin.rpc("process_location_match", { _user_id: userId, _lat: location.lat, _lng: location.lng });
  if (error) { console.error("Location check unavailable"); return "error"; }
  const outcome = locationMatchAction(data);
  if (outcome.matched) {
    const row = data as Record<string, unknown>;
    try { await onLocationMatchDetected({ eventId: typeof row["event_id"] === "string" ? row["event_id"] : null, userId, knownFalsePositive: outcome.action === "allow", lockdown: outcome.action === "lockdown" }); }
    catch { console.error("Location match hook failed"); }
  }
  return outcome.action;
}

/** Marks this sign-in as having passed the check (no position stored). */
export async function recordLocationPass(sessionId: string, userId: string) {
  const { error } = await supabaseAdmin.rpc("record_location_check_pass", { _session_id: sessionId, _user_id: userId });
  return !error;
}
