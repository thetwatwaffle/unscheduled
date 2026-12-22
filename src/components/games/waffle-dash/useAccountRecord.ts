import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_CHARACTER_ID, isPlayableCharacter } from "@/games/waffle-dash/characters";
import { isRecordableTime, TRACK_ID, type AccountRecord, type SaveState, type StartReply } from "@/games/waffle-dash/records";
import { isTrackId } from "@/games/waffle-dash/tracks";
import { startWaffleDashRace, submitWaffleDashRun, waffleDashRecordOptions } from "@/lib/waffle-dash-records";

/**
 * Loads and saves the signed-in member's own best time for the track and character they are racing.
 * Guest players never reach this hook.
 */
/** A finished run waiting to be saved, with the site's answer about when its race began. */
interface PendingRun {
  timeMs: number;
  /** The race as recorded step by step; the site replays it. */
  log: string | null;
  race: Promise<StartReply | null>;
}

/** One quiet second try, so a brief network blip at the start line does not cost the member their run. */
async function noteRaceStart(trackId: string): Promise<StartReply | null> {
  const first = await startWaffleDashRace(trackId);
  if (first) return first;
  await new Promise((done) => setTimeout(done, 1000));
  return startWaffleDashRace(trackId);
}

export function useAccountRecord(memberId: string, characterId: string = DEFAULT_CHARACTER_ID, trackId: string = TRACK_ID, onRaceCounted?: (racesFinished: number) => void): AccountRecord {
  const queryClient = useQueryClient();
  const query = useQuery(waffleDashRecordOptions(memberId, characterId, trackId));
  // One slot per track and character: neither id contains a space.
  const slot = `${trackId} ${characterId}`;
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  // Kept in memory only: an unsaved time is retried during this visit and never shown as saved.
  // One slot per track and character, so a waiting time can never land on another track or character.
  const pending = useRef(new Map<string, PendingRun>());
  // The race now being run. A finished run takes it along, so it can never be saved against another race.
  const race = useRef<Promise<StartReply | null> | null>(null);
  const busy = useRef(false);
  const counted = useRef(onRaceCounted);
  counted.current = onRaceCounted;
  const character = useRef(slot);
  useEffect(() => {
    if (character.current === slot) return;
    character.current = slot;
    const waiting = pending.current.get(slot);
    setSave(waiting === undefined ? { status: "idle" } : { status: "failed", timeMs: waiting.timeMs });
  }, [slot]);

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (;;) {
        const next = pending.current.entries().next();
        if (next.done) return;
        const [id, run] = next.value;
        const { timeMs } = run;
        const shown = () => character.current === id;
        if (shown()) setSave({ status: "saving", timeMs });
        const [track = TRACK_ID, who = DEFAULT_CHARACTER_ID] = id.split(" ");
        const started = await run.race;
        if (started?.status !== "started") {
          // Without the site's own start time there is nothing to check the run against, so it is never sent.
          if (pending.current.get(id) === run) pending.current.delete(id);
          if (shown()) setSave(started ? { status: "view-as" } : { status: "rejected" });
          continue;
        }
        if (run.log === null) {
          // No recording, nothing for the site to check: the run is never sent.
          if (pending.current.get(id) === run) pending.current.delete(id);
          if (shown()) setSave({ status: "rejected" });
          continue;
        }
        const answer = await submitWaffleDashRun(who, track, started.raceId, run.log);
        if (answer && answer.racesFinished !== null) counted.current?.(answer.racesFinished);
        const reply = answer?.save;
        if (!reply) {
          if (shown()) setSave({ status: "failed", timeMs: pending.current.get(id)?.timeMs ?? timeMs });
          return;
        }
        if (reply.status === "view-as" || pending.current.get(id) === run) pending.current.delete(id);
        if (reply.status === "saved" || reply.status === "kept") queryClient.setQueryData(waffleDashRecordOptions(memberId, who, track).queryKey, reply.bestMs);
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

  const begin = useCallback(() => {
    race.current = isTrackId(trackId) ? noteRaceStart(trackId) : null;
  }, [trackId]);

  const submit = useCallback(
    (timeMs: number, log: string | null = null) => {
      // Each race start is used once: a finished run takes it, and the next race needs its own.
      const started = race.current ?? Promise.resolve(null);
      race.current = null;
      // Only a playable character has a record; the database refuses anything else too.
      if (!isRecordableTime(timeMs) || !isPlayableCharacter(characterId) || !isTrackId(trackId)) return;
      // An unsaved time waits for a retry; a faster run replaces it, a slower one does not.
      const waiting = pending.current.get(slot);
      if (!waiting || timeMs < waiting.timeMs) pending.current.set(slot, { timeMs, log, race: started });
      void flush();
    },
    [flush, characterId, trackId, slot],
  );

  return {
    load: query.isPending ? "loading" : query.isError ? "error" : "ready",
    bestMs: query.data ?? null,
    save,
    begin,
    submit,
    retryLoad: () => void query.refetch(),
    retrySave: () => void flush(),
  };
}
