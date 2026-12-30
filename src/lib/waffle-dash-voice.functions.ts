import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { voiceRoomName, type VoicePass } from "./waffle-dash-voice";

/**
 * Lets the signed-in member into a tournament's voice chat. The database decides whether they may (active
 * session, not viewing as a member, tournament open or running) and supplies their username; the pass is
 * for that one voice-only room and never comes from anything the browser sent besides the tournament id.
 */
export const joinTournamentVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ context, data }): Promise<VoicePass> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const access = await context.supabase.rpc("waffle_dash_tournament_voice_access", { _id: data.id });
    if (access.error) return { status: "closed" };
    const answer = access.data as { status?: unknown; name?: unknown } | null;
    if (answer?.status !== "open" || typeof answer.name !== "string" || !answer.name) return { status: "closed" };
    const { openVoiceRoom } = await import("./daily.server");
    try {
      const room = await openVoiceRoom(voiceRoomName(data.id), answer.name, context.userId);
      return room ? { status: "ready", ...room } : { status: "unavailable" };
    } catch (error) {
      console.error("Voice chat could not be opened:", error instanceof Error ? error.message : "unknown error");
      return { status: "unavailable" };
    }
  });
