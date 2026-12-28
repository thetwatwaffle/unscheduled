import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseRaceClose, parseRaceStart, parseTournament, parseTournamentList, type RaceClose, type RaceStart, type Tournament, type TournamentSummary } from "@/games/waffle-dash/tournament";

/** Open, running and recently finished tournaments; any active member may read the list and watch. */
export const waffleDashTournamentsOptions = queryOptions({
  queryKey: ["waffle-dash-tournaments"],
  queryFn: async (): Promise<TournamentSummary[]> => {
    const { data, error } = await supabase.rpc("waffle_dash_tournaments_list");
    if (error) throw new Error("Could not load the tournaments.");
    return parseTournamentList(data);
  },
  staleTime: 10_000,
  retry: 1,
});

export const waffleDashTournamentKey = (id: string) => ["waffle-dash-tournament", id] as const;

/** One tournament's racers, turns and times. Null when it does not exist. */
export const waffleDashTournamentOptions = (id: string) =>
  queryOptions({
    queryKey: waffleDashTournamentKey(id),
    queryFn: async (): Promise<Tournament | null> => {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const { data, error } = await supabase.rpc("waffle_dash_tournament_state", { _id: id });
      if (error) throw new Error("Could not load the tournament.");
      return parseTournament(data);
    },
    staleTime: 2_000,
    retry: 1,
  });

/** The site's own wording for a refused action, or a plain fallback. */
const reason = (error: { message?: string; code?: string } | null, fallback: string) =>
  error && (error.code === "22023" || error.code === "42501") && error.message ? error.message : fallback;

async function act(run: () => PromiseLike<{ error: { message?: string; code?: string } | null }>, fallback: string): Promise<void> {
  const { error } = await run();
  if (error) throw new Error(reason(error, fallback));
}

export async function createTournament(title: string, trackId: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_waffle_dash_tournament", { _title: title, _track_id: trackId });
  if (error || typeof data !== "string") throw new Error(reason(error, "The tournament could not be created."));
  return data;
}
export const joinTournament = (id: string) => act(() => supabase.rpc("join_waffle_dash_tournament", { _id: id }), "Could not join the tournament.");
export const leaveTournament = (id: string) => act(() => supabase.rpc("leave_waffle_dash_tournament", { _id: id }), "Could not leave the tournament.");
export const removeTournamentRacer = (id: string, position: number) => act(() => supabase.rpc("remove_waffle_dash_tournament_entrant", { _id: id, _position: position }), "Could not remove that racer.");
export const startTournament = (id: string) => act(() => supabase.rpc("start_waffle_dash_tournament", { _id: id }), "Could not start the tournament.");
export const endTournament = (id: string) => act(() => supabase.rpc("end_waffle_dash_tournament", { _id: id }), "Could not end the tournament.");
export const skipTournamentTurn = (id: string) => act(() => supabase.rpc("skip_waffle_dash_tournament_turn", { _id: id }), "Could not skip that racer.");

/** `outfitId` is what the racer wears; the site keeps it only when they own that character's pack. */
export async function startTournamentRace(id: string, characterId: string, outfitId?: string): Promise<RaceStart> {
  const { data, error } = await supabase.rpc("start_waffle_dash_tournament_race", { _id: id, _character_id: characterId, ...(outfitId ? { _outfit_id: outfitId } : {}) });
  const reply = error ? null : parseRaceStart(data);
  if (!reply) throw new Error(reason(error, "The race could not be started."));
  return reply;
}

/** Hands in the current race (the site uses the time it confirmed itself) or gives it up. Null when the site did not answer. */
export async function closeTournamentRace(id: string, forfeit: boolean): Promise<RaceClose | null> {
  try {
    const { data, error } = await supabase.rpc("close_waffle_dash_tournament_race", { _id: id, _forfeit: forfeit });
    return error ? null : parseRaceClose(data);
  } catch {
    return null;
  }
}

/** Passes a piece of the race in progress on to the watchers. Never throws; false when it did not go out. */
export async function pushTournamentSteps(id: string, from: number, data: string): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("push_waffle_dash_tournament_steps", { _id: id, _from: from, _data: data });
    return !error;
  } catch {
    return false;
  }
}

/** A watcher asks the racer's device for the race so far. Never throws. */
export async function requestTournamentSync(id: string): Promise<void> {
  try {
    await supabase.rpc("request_waffle_dash_tournament_sync", { _id: id });
  } catch {
    // the next piece will show the gap again
  }
}
