import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_CHARACTER_ID, isPlayableCharacter } from "@/games/waffle-dash/characters";
import { fasterOf, isRecordableTime, type AccountRecord, type SaveState } from "@/games/waffle-dash/records";
import { submitWaffleDashRun, waffleDashRecordOptions } from "@/lib/waffle-dash-records";

/**
 * Loads and saves the signed-in member's own best time for the character they are racing as.
 * Guest players never reach this hook.
 */
export function useAccountRecord(memberId: string, characterId: string = DEFAULT_CHARACTER_ID): AccountRecord {
  const queryClient = useQueryClient();
  const query = useQuery(waffleDashRecordOptions(memberId, characterId));
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  // Kept in memory only: an unsaved time is retried during this visit and never shown as saved.
  // One slot per character, so a time waiting to be saved can never land on another character.
  const pending = useRef(new Map<string, number>());
  const busy = useRef(false);
  const character = useRef(characterId);
  useEffect(() => {
    if (character.current === characterId) return;
    character.current = characterId;
    const waiting = pending.current.get(characterId);
    setSave(waiting === undefined ? { status: "idle" } : { status: "failed", timeMs: waiting });
  }, [characterId]);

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
        const reply = await submitWaffleDashRun(timeMs, id);
        if (!reply) {
          if (shown()) setSave({ status: "failed", timeMs: pending.current.get(id) ?? timeMs });
          return;
        }
        if (reply.status === "view-as" || pending.current.get(id) === timeMs) pending.current.delete(id);
        if (reply.status !== "view-as") queryClient.setQueryData(waffleDashRecordOptions(memberId, id).queryKey, reply.bestMs);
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
      if (!isRecordableTime(timeMs) || !isPlayableCharacter(characterId)) return;
      pending.current.set(characterId, fasterOf(pending.current.get(characterId) ?? null, timeMs));
      void flush();
    },
    [flush, characterId],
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
