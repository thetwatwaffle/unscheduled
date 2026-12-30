import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CAPTIONS_OFF, readCaptionState, type CaptionLine, type VoiceCaptionSource } from "./voice-captions";
import { CAPTION_EXPORT_PAGE, collectCaptionLog } from "./voice-caption-export";
import { startVoiceCaptions } from "./voice-captions.functions";

/** Saved lines of one room, oldest first. The database refuses anyone but a site owner. */
export async function loadCaptionLog(room: string): Promise<CaptionLine[]> {
  const { data, error } = await supabase.rpc("voice_caption_log", { _room: room });
  if (error) throw new Error("The saved text could not be loaded.");
  return (data ?? []).map((row) => ({ id: row.id, name: row.speaker_name, text: row.body, at: row.said_at })).reverse();
}

/** Every saved line of one room, oldest first, for the owner's download. The database refuses anyone but a site owner. */
export const loadWholeCaptionLog = (room: string): Promise<CaptionLine[]> => collectCaptionLog(async (before) => {
  const { data, error } = await supabase.rpc("voice_caption_log", { _room: room, _limit: CAPTION_EXPORT_PAGE, ...(before ? { _before: before } : {}) });
  if (error) throw new Error("The saved text could not be loaded.");
  return (data ?? []).map((row) => ({ id: row.id, name: row.speaker_name, text: row.body, at: row.said_at }));
});

/** Removes every saved line of one room for good. The database refuses anyone but a site owner. */
export async function clearCaptionLog(room: string): Promise<void> {
  const { error } = await supabase.rpc("clear_voice_caption_log", { _room: room });
  if (error) throw new Error("The saved text could not be cleared.");
}

/** Captions for one voice room, straight from the database, which decides who may switch them and who may be captioned. */
export function voiceCaptionSource(room: () => string | null): VoiceCaptionSource {
  return {
    load: async () => {
      const name = room();
      if (!name) return CAPTIONS_OFF;
      const { data, error } = await supabase.rpc("voice_captions_state", { _room: name });
      if (error) throw new Error("Captions could not be loaded.");
      return readCaptionState(data);
    },
    set: async (on) => {
      const name = room();
      if (!name) return CAPTIONS_OFF;
      const { data, error } = await supabase.rpc("set_voice_captions", { _room: name, _on: on });
      if (error) throw new Error("Captions could not be switched.");
      return readCaptionState(data);
    },
    open: async (sampleRate) => {
      const name = room();
      return name ? (await startVoiceCaptions({ data: { room: name, sampleRate } })).url : null;
    },
    save: async (text) => {
      const name = room();
      if (name) await supabase.rpc("save_voice_caption", { _room: name, _text: text });
    },
    log: async () => {
      const name = room();
      return name ? loadCaptionLog(name) : [];
    },
    clearLog: async () => {
      const name = room();
      if (name) await clearCaptionLog(name);
    },
    wholeLog: async () => {
      const name = room();
      return name ? loadWholeCaptionLog(name) : [];
    },
  };
}

export interface CaptionRoom { room: string; label: string; lines: number; last: string }

/** Voice rooms with saved text. Site owners only; the database refuses everyone else. */
export const captionRoomsOptions = queryOptions({
  queryKey: ["voice-caption-rooms"],
  staleTime: 30_000,
  queryFn: async (): Promise<CaptionRoom[]> => {
    const { data, error } = await supabase.rpc("voice_caption_rooms_list");
    if (error) throw new Error("The saved text could not be loaded.");
    return (data ?? []).map((row) => ({ room: row.room, label: row.label, lines: Number(row.line_count), last: row.last_said }));
  },
});

export const captionLogOptions = (room: string) => queryOptions({
  queryKey: ["voice-caption-log", room],
  staleTime: 15_000,
  queryFn: () => loadCaptionLog(room),
});
