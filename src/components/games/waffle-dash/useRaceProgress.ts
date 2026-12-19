import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { justUnlockedSecret, SECRET_UNLOCK_RACES } from "@/games/waffle-dash/characters";
import type { RaceProgress } from "@/games/waffle-dash/records";
import { submitWaffleDashRace, waffleDashProgressOptions } from "@/lib/waffle-dash-records";

/**
 * Counts the signed-in member's own finished races on their account and says when the fifth one
 * unlocks the secret character. Guest players never reach this hook.
 */
export function useRaceProgress(memberId: string): RaceProgress {
  const queryClient = useQueryClient();
  const query = useQuery(waffleDashProgressOptions(memberId));
  const [celebrate, setCelebrate] = useState(false);
  // Kept in memory only: a race the database has not confirmed is retried during this visit.
  const pending = useRef(0);
  const busy = useRef(false);

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (pending.current > 0) {
        const reply = await submitWaffleDashRace();
        if (!reply) return;
        if (reply.status === "view-as") {
          pending.current = 0;
          return;
        }
        pending.current -= 1;
        // The site refused to count it (no timed start behind it): drop it rather than ask again.
        if (reply.status === "not-counted") continue;
        const key = waffleDashProgressOptions(memberId).queryKey;
        const before = queryClient.getQueryData(key);
        queryClient.setQueryData(key, reply.racesFinished);
        if (justUnlockedSecret(before, reply.racesFinished)) setCelebrate(true);
      }
    } finally {
      busy.current = false;
    }
  }, [memberId, queryClient]);

  useEffect(() => {
    const retry = () => void flush();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [flush]);

  const countRace = useCallback(() => {
    pending.current += 1;
    void flush();
  }, [flush]);
  const dismissCelebration = useCallback(() => setCelebrate(false), []);

  const racesFinished = query.data ?? null;
  return { racesFinished, secretUnlocked: (racesFinished ?? 0) >= SECRET_UNLOCK_RACES, countRace, celebrate, dismissCelebration };
}
