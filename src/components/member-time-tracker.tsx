import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useAccountSession } from "./account-session";
import { recordMemberTime } from "@/lib/member-time.functions";
import { MAX_MEMBER_INTERVAL_MS, MEMBER_HEARTBEAT_MS, shouldTrackMemberTime } from "@/lib/member-time";

export function MemberTimeTracker() {
  const userId = useAccountSession()?.id;
  const memberPage = useRouterState({ select: (state) => state.matches.some((match) => match.routeId === "/_authenticated") });
  const record = useServerFn(recordMemberTime);
  const recordRef = useRef(record);
  recordRef.current = record;

  useEffect(() => {
    if (!userId || !memberPage) return;
    let sessionId: string | null = null;
    let previous = 0;
    let queue = Promise.resolve();

    function send(elapsedMs: number, id: string, active = true) {
      // Serialize start/heartbeat/stop so slow requests cannot reverse intervals.
      queue = queue.then(async () => {
        try { await recordRef.current({ data: { sessionId: id, elapsedMs, active } }); }
        catch { /* Tracking must never block browsing; disconnected time is not backfilled. */ }
      });
    }
    function heartbeat() {
      if (!sessionId) return;
      const now = performance.now();
      const gap = now - previous;
      previous = now;
      send(gap > 60_000 ? 0 : Math.min(MAX_MEMBER_INTERVAL_MS, Math.max(0, Math.floor(gap))), sessionId);
    }
    function stop() {
      heartbeat();
      if (sessionId) send(0, sessionId, false);
      sessionId = null;
    }
    function visibilityChanged() {
      if (!shouldTrackMemberTime(Boolean(userId), memberPage, document.visibilityState === "visible")) { stop(); return; }
      if (sessionId) return;
      sessionId = crypto.randomUUID();
      previous = performance.now();
      send(0, sessionId);
    }
    visibilityChanged();
    const timer = window.setInterval(heartbeat, MEMBER_HEARTBEAT_MS);
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", visibilityChanged);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", visibilityChanged);
      stop();
    };
  }, [userId, memberPage]);

  return null;
}