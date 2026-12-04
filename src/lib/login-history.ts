import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const LOGIN_HISTORY_RETENTION_DAYS = 180;
/** Sign-ins from an address first seen within this window are flagged for review. */
export const NEW_ADDRESS_WINDOW_DAYS = 14;

export type LoginRow = { id: string; user_id: string; ip: string; device: string; signed_in_at: string };

/** A rough, privacy-light device label from the browser's user agent. */
export function describeDevice(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Unknown system";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Unknown browser";
  const kind = /Mobi|Android|iPhone/i.test(ua) ? "phone" : "computer";
  return `${os} ${kind} · ${browser}`;
}

/**
 * IDs of sign-ins that came from an address this member had never used before,
 * ignoring each member's very first recorded sign-in (nothing to compare it to).
 */
export function newAddressSignIns(rows: LoginRow[]): Set<string> {
  const sorted = [...rows].sort((a, b) => Date.parse(a.signed_in_at) - Date.parse(b.signed_in_at));
  const seen = new Map<string, Set<string>>();
  const flagged = new Set<string>();
  for (const row of sorted) {
    const known = seen.get(row.user_id);
    if (!known) { seen.set(row.user_id, new Set([row.ip])); continue; }
    if (!known.has(row.ip)) flagged.add(row.id);
    known.add(row.ip);
  }
  return flagged;
}

/** Members with a new-address sign-in inside the review window. */
export function membersToReview(rows: LoginRow[], now: number): Set<string> {
  const flagged = newAddressSignIns(rows);
  const cutoff = now - NEW_ADDRESS_WINDOW_DAYS * 86400000;
  return new Set(rows.filter((r) => flagged.has(r.id) && Date.parse(r.signed_in_at) >= cutoff).map((r) => r.user_id));
}

export function myLoginHistoryOptions(userId: string) {
  return queryOptions({
    queryKey: ["my-login-history", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("account_login_history").select("id,user_id,ip,device,signed_in_at").eq("user_id", userId).order("signed_in_at", { ascending: false }).limit(200);
      if (error) throw new Error("Your sign-in history could not be loaded.");
      return data as LoginRow[];
    },
  });
}

export const securityReviewOptions = queryOptions({
  queryKey: ["login-security-review"], staleTime: 0,
  queryFn: async () => {
    const rows: LoginRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("account_login_history").select("id,user_id,ip,device,signed_in_at").order("signed_in_at", { ascending: false }).range(from, from + 999);
      if (error) throw new Error("Sign-in history could not be loaded.");
      rows.push(...(data as LoginRow[]));
      if (data.length < 1000) break;
    }
    const [profiles, times, settings, admins] = await Promise.all([
      supabase.from("profiles").select("id,display_name,username"),
      supabase.from("member_time_totals").select("user_id,total_ms"),
      supabase.from("login_security_settings").select("officer_user_id").maybeSingle(),
      supabase.from("user_roles").select("user_id").eq("role", "admin"),
    ]);
    if (profiles.error || settings.error) throw new Error("Sign-in history could not be loaded.");
    return { rows, profiles: profiles.data, times: times.data ?? [], officerId: settings.data?.officer_user_id ?? null, adminIds: (admins.data ?? []).map((a) => a.user_id) };
  },
});
