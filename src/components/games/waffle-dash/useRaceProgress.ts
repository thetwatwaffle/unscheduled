import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { justUnlockedSecret, SECRET_UNLOCK_RACES } from "@/games/waffle-dash/characters";
import type { RaceProgress } from "@/games/waffle-dash/records";
import { waffleDashProgressOptions } from "@/lib/waffle-dash-records";

/**
 * Shows how many of the signed-in member's own races the site has confirmed and says when the fifth one
 * unlocks the secret character. The count only ever comes from the site, after it replayed the race
 * (see useAccountRecord). Guest players never reach this hook.
 */
export function useRaceProgress(memberId: string): RaceProgress {
  const queryClient = useQueryClient();
  const query = useQuery(waffleDashProgressOptions(memberId));
  const [celebrate, setCelebrate] = useState(false);

  const noteCount = useCallback(
    (racesFinished: number) => {
      if (!Number.isInteger(racesFinished) || racesFinished < 1) return;
      const key = waffleDashProgressOptions(memberId).queryKey;
      const before = queryClient.getQueryData(key);
      queryClient.setQueryData(key, racesFinished);
      if (justUnlockedSecret(before, racesFinished)) setCelebrate(true);
    },
    [memberId, queryClient],
  );
  const dismissCelebration = useCallback(() => setCelebrate(false), []);

  const racesFinished = query.data ?? null;
  return { racesFinished, secretUnlocked: (racesFinished ?? 0) >= SECRET_UNLOCK_RACES, noteCount, celebrate, dismissCelebration };
}
