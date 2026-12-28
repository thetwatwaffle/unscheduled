import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { captionSampleRate, readCaptionState } from "./voice-captions";

/**
 * Starts a captioning session for the signed-in member's own voice. The database decides whether they may:
 * they must be allowed in that voice room and a site owner must have switched captions on there.
 */
export const startVoiceCaptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ room: z.string().regex(/^(wd|chat)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/), sampleRate: z.number().int() }))
  .handler(async ({ context, data }): Promise<{ url: string | null }> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const rate = captionSampleRate(data.sampleRate);
    if (rate === null) return { url: null };
    const state = await context.supabase.rpc("voice_captions_state", { _room: data.room });
    if (state.error || !readCaptionState(state.data).on) return { url: null };
    const { openCaptionSession } = await import("./gladia.server");
    try {
      return { url: await openCaptionSession(rate, data.room) };
    } catch (error) {
      console.error("Captions could not be started:", error instanceof Error ? error.message : "unknown error");
      return { url: null };
    }
  });
