import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import type { DailyCall, DailyParticipant } from "@daily-co/daily-js";
import { sortVoicePeople, type VoicePass, type VoicePerson } from "@/lib/waffle-dash-voice";
import { joinTournamentVoice } from "@/lib/waffle-dash-voice.functions";

export type VoiceStatus = "off" | "joining" | "on";

export interface VoiceChat {
  status: VoiceStatus;
  /** My microphone is off. Voice always starts muted. */
  muted: boolean;
  people: VoicePerson[];
  /** Who is talking right now, by `VoicePerson.id`. */
  talkingId: string | null;
  error: string | null;
  join: () => void;
  leave: () => void;
  toggleMute: () => void;
}

const isMuted = (p: DailyParticipant): boolean => p.tracks.audio.state === "off" || p.tracks.audio.state === "blocked";

/**
 * Voice chat for one tournament, through the voice service (Daily). Lives in the tournament room so it keeps
 * going while the page swaps between the race and the lobby; the sound plays through elements made here,
 * not through anything on screen. Voice only: no camera or screen is ever asked for.
 */
/** `getPass` replaces the site's own pass request; only checks use it. */
export function useVoiceChat(tournamentId: string, getPass?: () => Promise<VoicePass>): VoiceChat {
  const askSite = useServerFn(joinTournamentVoice);
  const call = useRef<DailyCall | null>(null);
  const players = useRef(new Map<string, HTMLAudioElement>());
  const busy = useRef(false);
  const [status, setStatus] = useState<VoiceStatus>("off");
  const [muted, setMuted] = useState(true);
  const [people, setPeople] = useState<VoicePerson[]>([]);
  const [talkingId, setTalkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const silence = useCallback((id?: string) => {
    for (const [key, el] of players.current) {
      if (id !== undefined && key !== id) continue;
      el.pause();
      el.srcObject = null;
      players.current.delete(key);
    }
  }, []);

  const hangUp = useCallback(async () => {
    const current = call.current;
    call.current = null;
    silence();
    setStatus("off");
    setMuted(true);
    setPeople([]);
    setTalkingId(null);
    if (!current) return;
    try { await current.leave(); } catch { /* already gone */ }
    try { await current.destroy(); } catch { /* already gone */ }
  }, [silence]);

  // Leaving the tournament page always leaves voice.
  useEffect(() => () => { void hangUp(); }, [hangUp]);

  const join = useCallback(() => {
    if (busy.current || call.current) return;
    busy.current = true;
    setError(null);
    setStatus("joining");
    void (async () => {
      try {
        const pass = getPass ? await getPass() : await askSite({ data: { id: tournamentId } });
        if (pass.status !== "ready") {
          setStatus("off");
          setError(pass.status === "closed" ? "Voice chat is open only while the tournament is open or running." : "Voice chat is not available right now.");
          return;
        }
        const { default: Daily } = await import("@daily-co/daily-js");
        const fresh = Daily.createCallObject({ videoSource: false, audioSource: true, dailyConfig: { avoidEval: true } });
        call.current = fresh;
        const sync = () => {
          if (call.current !== fresh) return;
          const all = Object.values(fresh.participants());
          setPeople(sortVoicePeople(all.map((p) => ({ id: p.session_id, name: p.user_name || "Member", me: p.local, muted: isMuted(p) }))));
          setMuted(!fresh.localAudio());
        };
        fresh.on("participant-joined", sync);
        fresh.on("participant-updated", sync);
        fresh.on("participant-left", (event) => {
          silence(event.participant.session_id);
          sync();
        });
        fresh.on("track-started", (event) => {
          const who = event.participant;
          if (!who || who.local || event.track.kind !== "audio") return;
          silence(who.session_id);
          const el = new Audio();
          el.autoplay = true;
          el.srcObject = new MediaStream([event.track]);
          players.current.set(who.session_id, el);
          void el.play().catch(() => { /* plays once the member touches the page */ });
        });
        fresh.on("track-stopped", (event) => {
          if (event.participant && !event.participant.local && event.track.kind === "audio") silence(event.participant.session_id);
        });
        fresh.on("active-speaker-change", (event) => setTalkingId(event.activeSpeaker.peerId));
        fresh.on("camera-error", () => setError("Your microphone could not be used. Allow it in your browser, then press Unmute again. You can still listen."));
        fresh.on("left-meeting", () => { if (call.current === fresh) void hangUp(); });
        fresh.on("error", () => {
          if (call.current !== fresh) return;
          void hangUp();
          setError("Voice chat was disconnected. Press Join voice to come back.");
        });
        await fresh.join({ url: pass.url, token: pass.token, startVideoOff: true, startAudioOff: true });
        if (call.current !== fresh) return;
        setStatus("on");
        sync();
      } catch {
        await hangUp();
        setError("Voice chat could not be joined. Check your connection and try again.");
      } finally {
        busy.current = false;
      }
    })();
  }, [askSite, getPass, tournamentId, hangUp, silence]);

  const toggleMute = useCallback(() => {
    const current = call.current;
    if (!current) return;
    const on = !current.localAudio();
    setError(null);
    current.setLocalAudio(on);
    setMuted(!on);
  }, []);

  const leave = useCallback(() => { void hangUp(); }, [hangUp]);

  return { status, muted, people, talkingId, error, join, leave, toggleMute };
}
