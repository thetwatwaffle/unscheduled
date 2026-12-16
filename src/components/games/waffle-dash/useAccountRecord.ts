import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_CHARACTER_ID, isPlayableCharacter } from "@/games/waffle-dash/characters";
import { fasterOf, isRecordableTime, TRACK_ID, type AccountRecord, type SaveState } from "@/games/waffle-dash/records";
import { isTrackId } from "@/games/waffle-dash/tracks";
import { submitWaffleDashRun, waffleDashRecordOptions } from "@/lib/waffle-dash-records";

/**
 * Loads and saves the signed-in member's own best time for the track and character they are racing.
 * Guest players never reach this hook.
 */
export function useAccountRecord(memberId: string, characterId: string = DEFAULT_CHARACTER_ID, trackId: string = TRACK_ID): AccountRecord {
  const queryClient = useQueryClient();
  const query = useQuery(waffleDashRecordOptions(memberId, characterId, trackId));
  // One slot per track and character: neither id contains a space.
  const slot = `${trackId} ${characterId}`;
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  // Kept in memory only: an unsaved time is retried during this visit and never shown as saved.
  // One slot per track and character, so a waiting time can never land on another track or character.
  const pending = useRef(new Map<string, number>());
  const busy = useRef(false);
  const character = useRef(slot);
  useEffect(() => {
    if (character.current === slot) return;
    character.current = slot;
    const waiting = pending.current.get(slot);
    setSave(waiting === undefined ? { status: "idle" } : { status: "failed", timeMs: waiting });
  }, [slot]);

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (;;) {
        const next = pending.current.entries().next();
        if (next.done) return;
        const [id, timeMs] = next.value;
        const shown = () => character.current === id;
        if (shown()) setSave({ status: "saving", timeMs });
        const [track = TRACK_ID, who = DEFAULT_CHARACTER_ID] = id.split(" ");
        const reply = await submitWaffleDashRun(timeMs, who, track);
        if (!reply) {
          if (shown()) setSave({ status: "failed", timeMs: pending.current.get(id) ?? timeMs });
          return;
        }
        if (reply.status === "view-as" || pending.current.get(id) === timeMs) pending.current.delete(id);
        if (reply.status !== "view-as") queryClient.setQueryData(waffleDashRecordOptions(memberId, who, track).queryKey, reply.bestMs);
        if (shown()) setSave(reply);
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

  const submit = useCallback(
    (timeMs: number) => {
      // Only a playable character has a record; the database refuses anything else too.
      if (!isRecordableTime(timeMs) || !isPlayableCharacter(characterId) || !isTrackId(trackId)) return;
      pending.current.set(slot, fasterOf(pending.current.get(slot) ?? null, timeMs));
      void flush();
    },
    [flush, characterId, trackId, slot],
  );

  return {
    load: query.isPending ? "loading" : query.isError ? "error" : "ready",
    bestMs: query.data ?? null,
    save,
    submit,
    retryLoad: () => void query.refetch(),
    retrySave: () => void flush(),
  };
}
