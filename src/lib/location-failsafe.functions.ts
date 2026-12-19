import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { isLockdownExempt } from "./device-safety";

const EVENT_COLUMNS = "id,user_id,username,station_id,station_name,street_address,town_or_city,state,zip,station_latitude,station_longitude,distance_ft,known_false_positive,caused_lockdown,created_at,admin_dismissed_at,marked_false_positive_at";
type Caller = { supabase: SupabaseClient<Database>; userId: string };

async function activeSession(caller: Caller) {
  const { data, error } = await caller.supabase.rpc("member_session_active");
  return !error && Boolean(data);
}
/** Admin role, checked against the protected role table as the caller. */
async function requireAdmin(caller: Caller) {
  const [active, admin] = await Promise.all([activeSession(caller), caller.supabase.rpc("has_role", { _user_id: caller.userId, _role: "admin" })]);
  if (!active || admin.error || !admin.data) throw new Error("Admin access required.");
}
async function noStore() {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
}

/** Pop-up feed: only the Admin account ever receives rows. */
export const getLocationMatchAlerts = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await noStore();
  if (!isLockdownExempt(context.userId)) return [];
  // The account must also still hold the protected admin role: losing it ends the feed.
  try { await requireAdmin(context); } catch { return []; }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("location_match_events").select(EVENT_COLUMNS).is("admin_dismissed_at", null).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error("Location matches could not be loaded.");
  return data;
});

export const dismissLocationMatch = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  // Always the protected admin role: the exempt account gets no shortcut if it ever loses that role.
  await requireAdmin(context);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("location_match_events").update({ admin_dismissed_at: new Date().toISOString() }).eq("id", data.id).is("admin_dismissed_at", null);
  if (error) throw new Error("The match could not be dismissed.");
  return { success: true as const };
});

export const getLocationMatchOverview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await noStore();
  await requireAdmin(context);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [lock, events, cleared] = await Promise.all([
    supabaseAdmin.from("site_lockdown").select("locked,changed_at").eq("singleton", true).maybeSingle(),
    supabaseAdmin.from("location_match_events").select(EVENT_COLUMNS).order("created_at", { ascending: false }).limit(500),
    supabaseAdmin.from("location_false_positives").select("id,user_id,station_id,marked_at,note").order("marked_at", { ascending: false }).limit(1000),
  ]);
  if (lock.error || events.error || cleared.error) throw new Error("Location matches could not be loaded.");
  const stationIds = [...new Set(cleared.data.map((row) => row.station_id))];
  const userIds = [...new Set(cleared.data.map((row) => row.user_id))];
  const [stations, profiles] = await Promise.all([
    stationIds.length ? supabaseAdmin.from("police_stations").select("id,station_name,town_or_city,state").in("id", stationIds) : Promise.resolve({ data: [], error: null }),
    userIds.length ? supabaseAdmin.from("profiles").select("id,username").in("id", userIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (stations.error || profiles.error) throw new Error("Location matches could not be loaded.");
  return {
    locked: Boolean(lock.data?.locked), changedAt: lock.data?.changed_at ?? null, events: events.data,
    falsePositives: cleared.data.map((row) => {
      const station = (stations.data ?? []).find((item) => item.id === row.station_id);
      return { id: row.id, markedAt: row.marked_at, note: row.note, username: (profiles.data ?? []).find((item) => item.id === row.user_id)?.username ?? "Deleted member",
        stationName: station?.station_name ?? "Unknown station", stationPlace: [station?.town_or_city, station?.state].filter(Boolean).join(", ") };
    }),
  };
});

export const setSiteLockdown = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ locked: z.boolean() })).handler(async ({ context, data }) => {
  await requireAdmin(context);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.rpc("set_site_lockdown", { _locked: data.locked });
  if (error) throw new Error("Lockdown could not be changed.");
  return { locked: data.locked };
});

/** After the Admin has spoken to the member: this member + this station no longer locks the site. */
export const markLocationFalsePositive = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ eventId: z.string().uuid(), note: z.string().trim().max(500).optional() })).handler(async ({ context, data }) => {
  await requireAdmin(context);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: event, error } = await supabaseAdmin.from("location_match_events").select("id,user_id,station_id").eq("id", data.eventId).maybeSingle();
  if (error) throw new Error("The match could not be loaded.");
  if (!event?.station_id) return { success: false as const, message: "That station is no longer on the list." };
  const now = new Date().toISOString();
  const { error: saveError } = await supabaseAdmin.from("location_false_positives").upsert({ user_id: event.user_id, station_id: event.station_id, match_event_id: event.id, marked_by: context.userId, marked_at: now, note: data.note ? data.note : null }, { onConflict: "user_id,station_id" });
  if (saveError) return { success: false as const, message: saveError.code === "23503" ? "That station is no longer on the list." : "The false positive could not be saved." };
  const { error: markError } = await supabaseAdmin.from("location_match_events").update({ marked_false_positive_at: now, marked_by: context.userId }).eq("id", event.id);
  if (markError) throw new Error("The match could not be updated.");
  return { success: true as const, message: "Marked as a false positive." };
});

export const removeLocationFalsePositive = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  await requireAdmin(context);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("location_false_positives").delete().eq("id", data.id);
  if (error) throw new Error("The false positive could not be removed.");
  return { success: true as const };
});
