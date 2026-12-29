// Landing-page visitor records: what the browser sends, how a record reads, and the reviewers' list.
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

/** Mirrors the cut-off inside record_landing_visit; change both together. */
export const LANDING_VISIT_RETENTION_DAYS = 30;
export const LANDING_VISITS_SHOWN = 500;

/** Everything is optional and bounded: browsers differ in what they report, and this arrives from strangers. */
export const landingVisitSchema = z.object({
  screen: z.string().max(20),
  window: z.string().max(20),
  pixelRatio: z.number().min(0).max(20),
  colorDepth: z.number().int().min(0).max(128),
  language: z.string().max(35),
  languages: z.string().max(120),
  timeZone: z.string().max(60),
  platform: z.string().max(40),
  touchPoints: z.number().int().min(0).max(100),
  cores: z.number().int().min(0).max(1024),
  memoryGb: z.number().min(0).max(4096),
  referrer: z.string().max(200),
}).partial().strict();
export type LandingVisitDetails = z.infer<typeof landingVisitSchema>;

/** The extra device details as one readable line; unknown or broken saved values are left out. */
export function landingDetailsLine(raw: unknown): string {
  const parsed = landingVisitSchema.safeParse(raw);
  if (!parsed.success) return "";
  const d = parsed.data;
  return [
    d.screen ? `Screen ${d.screen}${d.pixelRatio ? ` @${d.pixelRatio}x` : ""}` : "",
    d.window ? `Window ${d.window}` : "",
    d.platform ?? "",
    d.touchPoints !== undefined ? (d.touchPoints > 0 ? "Touch screen" : "No touch") : "",
    d.cores ? `${d.cores} cores` : "",
    d.memoryGb ? `${d.memoryGb} GB memory` : "",
    d.language ? `Language ${d.language}` : "",
    d.timeZone ? `Time zone ${d.timeZone}` : "",
    d.referrer ? `Came from ${d.referrer}` : "",
  ].filter(Boolean).join(" · ");
}

export type LandingVisitRow = { id: string; ip: string; device: string; user_agent: string; details: unknown; seen_at: string };

export const landingVisitsOptions = queryOptions({
  queryKey: ["landing-visits"], staleTime: 0,
  queryFn: async () => {
    const [rows, total] = await Promise.all([
      supabase.from("landing_visits").select("id,ip,device,user_agent,details,seen_at").order("seen_at", { ascending: false }).order("id").limit(LANDING_VISITS_SHOWN),
      supabase.from("landing_visits").select("id", { count: "exact", head: true }),
    ]);
    if (rows.error || total.error) throw new Error("Landing page visits could not be loaded.");
    return { rows: rows.data.map((r) => ({ ...r, ip: String(r.ip) })) as LandingVisitRow[], total: total.count ?? rows.data.length };
  },
});
