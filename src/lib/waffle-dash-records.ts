import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_CHARACTER_ID } from "@/games/waffle-dash/characters";
import { parseRaceReply, parseSaveReply, TRACK_ID, type RaceReply, type SaveReply } from "@/games/waffle-dash/records";

/** The signed-in member's own best time; row-level security returns no one else's. */
export const waffleDashRecordOptions = (memberId: string, characterId: string = DEFAULT_CHARACTER_ID, trackId: string = TRACK_ID) =>
  queryOptions({
    queryKey: ["waffle-dash-record", memberId, trackId, characterId],
    queryFn: async (): Promise<number | null> => {
      const { data, error } = await supabase
        .from("waffle_dash_records")
        .select("best_time_ms")
        .eq("user_id", memberId)
        .eq("track_id", trackId)
        .eq("character_id", characterId)
        .maybeSingle();
      if (error) throw new Error("Could not load the Waffle Dash record.");
      return data?.best_time_ms ?? null;
    },
    staleTime: 60_000,
    retry: 1,
  });

/** Resolves to null whenever the database did not confirm the save. Never throws. */
export async function submitWaffleDashRun(timeMs: number, characterId: string = DEFAULT_CHARACTER_ID, trackId: string = TRACK_ID): Promise<SaveReply | null> {
  try {
    const { data, error } = await supabase.rpc("record_waffle_dash_run", { _track_id: trackId, _character_id: characterId, _time_ms: timeMs });
    return error ? null : parseSaveReply(data);
  } catch {
    return null;
  }
}

/** How many races the signed-in member has finished; row-level security returns no one else's. */
export const waffleDashProgressOptions = (memberId: string) =>
  queryOptions({
    queryKey: ["waffle-dash-progress", memberId],
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase.from("waffle_dash_progress").select("races_finished").eq("user_id", memberId).maybeSingle();
      if (error) throw new Error("Could not load Waffle Dash progress.");
      return data?.races_finished ?? 0;
    },
    staleTime: 60_000,
    retry: 1,
  });

/** Counts one finished race. Resolves to null whenever the database did not confirm it. Never throws. */
export async function submitWaffleDashRace(): Promise<RaceReply | null> {
  try {
    const { data, error } = await supabase.rpc("record_waffle_dash_race");
    return error ? null : parseRaceReply(data);
  } catch {
    return null;
  }
}
