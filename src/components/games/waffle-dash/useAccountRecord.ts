import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fasterOf, isRecordableTime, type AccountRecord, type SaveState } from "@/games/waffle-dash/records";
import { submitWaffleDashRun, waffleDashRecordOptions } from "@/lib/waffle-dash-records";

/** Loads and saves the signed-in member's own best time. Guest players never reach this hook. */
export function useAccountRecord(memberId: string): AccountRecord {
  const queryClient = useQueryClient();
  const query = useQuery(waffleDashRecordOptions(memberId));
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  // Kept in memory only: an unsaved time is retried during this visit and never shown as saved.
  const pending = useRef<number | null>(null);
  const busy = useRef(false);

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (pending.current !== null) {
        const timeMs = pending.current;
        setSave({ status: "saving", timeMs });
        const reply = await submitWaffleDashRun(timeMs);
        if (!reply) {
          setSave({ status: "failed", timeMs: pending.current ?? timeMs });
          return;
        }
        if (pending.current === timeMs) pending.current = null;
        if (reply.status === "view-as") {
          pending.current = null;
          setSave(reply);
        } else {
          queryClient.setQueryData(waffleDashRecordOptions(memberId).queryKey, reply.bestMs);
          setSave(reply);
        }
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
      if (!isRecordableTime(timeMs)) return;
      pending.current = fasterOf(pending.current, timeMs);
      void flush();
    },
    [flush],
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
