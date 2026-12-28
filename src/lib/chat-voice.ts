// Voice channels in group chat. Browser-safe; the voice service's keys never come near this file.

/** One voice-service room per voice channel, named by the channel's own id. */
export const chatVoiceRoomName = (roomId: string): string => `chat-${roomId.toLowerCase()}`;

/** A member left alone in a voice channel is taken out after this long, so an empty room does not keep using paid minutes. */
export const VOICE_ALONE_MINUTES = 10;

/** True once the member has been the only one in the room for the whole waiting time. */
export function aloneTooLong(aloneSinceMs: number | null, nowMs: number): boolean {
  return aloneSinceMs !== null && nowMs - aloneSinceMs >= VOICE_ALONE_MINUTES * 60_000;
}

/** How many voice channels one presence check looks into. */
export const MAX_VOICE_ROOMS_SHOWN = 12;

/** Who is in each voice channel right now, by channel id. */
export type ChatVoicePresence = Record<string, string[]>;

/** Names from the voice service's answer, tidied for the channel list: no blanks, no repeats, in order. */
export function voiceNames(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  const names = rows.flatMap((row) => {
    const name = typeof row === "object" && row !== null ? (row as Record<string, unknown>)["userName"] : null;
    return typeof name === "string" && name.trim() ? [name.trim().slice(0, 60)] : [];
  });
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}
