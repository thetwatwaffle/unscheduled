import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { waffleDashTournamentKey, waffleDashTournamentOptions, waffleDashTournamentsOptions } from "@/lib/waffle-dash-tournaments";

/**
 * One tournament, kept fresh: a data-free bell from the site says "something changed" and the page reads
 * the tournament again. A slow re-read covers a missed bell.
 */
export function useTournament(id: string) {
  const client = useQueryClient();
  const query = useQuery({ ...waffleDashTournamentOptions(id), refetchInterval: 8_000 });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void client.invalidateQueries({ queryKey: waffleDashTournamentKey(id) });
        void client.invalidateQueries({ queryKey: waffleDashTournamentsOptions.queryKey });
      }, 150);
    };
    let subscribed = false;
    const channel = supabase.channel(`wd-tournament-${id}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, refresh)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // A reconnect may have missed bells; the first join follows a fresh read.
        if (subscribed) refresh();
        subscribed = true;
      });
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [client, id]);
  return query;
}
