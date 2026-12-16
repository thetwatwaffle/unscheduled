import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_CHARACTER_ID } from "@/games/waffle-dash/characters";
import { parseRaceReply, parseSaveReply, parseStartReply, TRACK_ID, type RaceReply, type SaveReply, type StartReply } from "@/games/waffle-dash/records";
import { parseTopScores, type TopScore } from "@/games/waffle-dash/top-scores";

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

/** Asks the site to note that the member's race began. Resolves to null when it did not confirm. Never throws. */
export async function startWaffleDashRace(trackId: string = TRACK_ID): Promise<StartReply | null> {
  try {
    const { data, error } = await supabase.rpc("start_waffle_dash_race", { _track_id: trackId });
    return error ? null : parseStartReply(data);
  } catch {
    return null;
  }
}

/** Resolves to null whenever the database did not answer. Never throws. */
export async function submitWaffleDashRun(timeMs: number, characterId: string, trackId: string, raceId: string): Promise<SaveReply | null> {
  try {
    const { data, error } = await supabase.rpc("record_waffle_dash_run", { _track_id: trackId, _character_id: characterId, _time_ms: timeMs, _race_id: raceId });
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

/** The 10 fastest members on one track (each member's best run); any active member may read it. */
export const waffleDashTopScoresOptions = (trackId: string) =>
  queryOptions({
    queryKey: ["waffle-dash-top-scores", trackId],
    queryFn: async (): Promise<TopScore[]> => {
      const { data, error } = await supabase.rpc("waffle_dash_top_scores", { _track_id: trackId });
      if (error) throw new Error("Could not load the top scores.");
      return parseTopScores(data);
    },
    staleTime: 30_000,
    retry: 1,
  });
