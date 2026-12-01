import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_MEMBER_INTERVAL_MS } from "./member-time";

export const recordMemberTime = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ sessionId: z.uuid(), elapsedMs: z.number().int().min(0).max(MAX_MEMBER_INTERVAL_MS) }))
  .handler(async ({ context, data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const { error } = await context.supabase.rpc("record_member_time", { _session_id: data.sessionId, _elapsed_ms: data.elapsedMs });
    if (error) throw new Error("Member time could not be recorded.");
    return { success: true };
  });