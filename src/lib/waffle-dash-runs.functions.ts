import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_LOG_CHARS, replayRun } from "@/games/waffle-dash/replay";
import { isTrackId } from "@/games/waffle-dash/tracks";

export type VerifiedRun = { status: "verified"; timeMs: number; racesFinished: number } | { status: "rejected" };

/**
 * Plays the member's recorded race back on the site and, only if it really reaches the finish line,
 * notes the site's own time against that race and counts it once. The browser's claimed time is never used.
 */
export const verifyWaffleDashRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ raceId: z.string().uuid(), trackId: z.string().max(40), log: z.string().min(4).max(MAX_LOG_CHARS) }))
  .handler(async ({ context, data }): Promise<VerifiedRun> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    if (!isTrackId(data.trackId)) return { status: "rejected" };
    const run = replayRun(data.trackId, data.log);
    if (!run) return { status: "rejected" };
    const active = await context.supabase.rpc("member_session_active");
    if (active.error) throw new Error("Account access is unavailable.");
    if (!active.data) return { status: "rejected" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reply, error } = await supabaseAdmin.rpc("attest_waffle_dash_run", {
      _race_id: data.raceId, _user_id: context.userId, _track_id: data.trackId, _time_ms: run.timeMs,
    });
    if (error) throw new Error("The race could not be checked.");
    const answer = reply as { status?: unknown; races_finished?: unknown } | null;
    const count = answer?.races_finished;
    if (answer?.status !== "verified" || typeof count !== "number") return { status: "rejected" };
    return { status: "verified", timeMs: run.timeMs, racesFinished: count };
  });
