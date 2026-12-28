import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chatVoiceRoomName, MAX_VOICE_ROOMS_SHOWN, type ChatVoicePresence } from "./chat-voice";
import type { VoicePass } from "./waffle-dash-voice";

/**
 * Lets the signed-in member into a voice channel. The database decides whether they may (active, unlocked
 * session, not viewing as a member, allowed to open that channel) and supplies their username; the browser
 * sends nothing but the channel id.
 */
export const joinChatVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ roomId: z.string().uuid() }))
  .handler(async ({ context, data }): Promise<VoicePass> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const access = await context.supabase.rpc("chat_voice_room_access", { _room_id: data.roomId });
    if (access.error) return { status: "closed" };
    const answer = access.data as { status?: unknown; name?: unknown } | null;
    if (answer?.status !== "open" || typeof answer.name !== "string" || !answer.name) return { status: "closed" };
    const { openVoiceRoom } = await import("./daily.server");
    try {
      const room = await openVoiceRoom(chatVoiceRoomName(data.roomId), answer.name, context.userId);
      return room ? { status: "ready", ...room } : { status: "unavailable" };
    } catch (error) {
      console.error("Voice channel could not be opened:", error instanceof Error ? error.message : "unknown error");
      return { status: "unavailable" };
    }
  });

/** Who is in each voice channel the member is allowed to open. Channels they cannot open are never looked into. */
export const chatVoicePresence = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ChatVoicePresence> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    // The member's own access rules decide which rows come back.
    const rooms = await context.supabase.from("chat_rooms").select("id").eq("kind", "voice").order("position").order("id").limit(MAX_VOICE_ROOMS_SHOWN);
    if (rooms.error || !rooms.data.length) return {};
    const { voiceRoomPeople } = await import("./daily.server");
    const found = await Promise.all(rooms.data.map(async ({ id }) => {
      try { return [id, await voiceRoomPeople(chatVoiceRoomName(id))] as const; } catch { return [id, [] as string[]] as const; }
    }));
    return Object.fromEntries(found);
  });
