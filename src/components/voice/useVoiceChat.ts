import { useCallback, useEffect, useRef, useState } from "react";
import type { DailyCall, DailyParticipant } from "@daily-co/daily-js";
import { sortVoicePeople, type VoicePass, type VoicePerson } from "@/lib/waffle-dash-voice";

export type VoiceStatus = "off" | "joining" | "on";

export interface VoiceChat {
  status: VoiceStatus;
  /** My microphone is off. It starts on when I join. */
  muted: boolean;
  /** My camera is on. It starts off and only I can turn it on. */
  cameraOn: boolean;
  /** Camera pictures now showing, by `VoicePerson.id` (mine included). */
  pictures: ReadonlyMap<string, MediaStreamTrack>;
  people: VoicePerson[];
  /** Who is talking right now, by `VoicePerson.id`. */
  talkingId: string | null;
  error: string | null;
  join: () => void;
  leave: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
}

const hasCamera = (p: DailyParticipant): boolean => p.tracks.video.state === "playable" || p.tracks.video.state === "loading" || p.tracks.video.state === "interrupted";
const isMuted = (p: DailyParticipant): boolean => p.tracks.audio.state === "off" || p.tracks.audio.state === "blocked";

/** The call this browser tab is in. Joining another one hangs this up first, so nobody sits in two rooms and echoes. */
let current: (() => void) | null = null;

/**
 * One voice call through the voice service (Daily). It lives wherever the hook is mounted, not in the controls
 * that show it, so it keeps going while the page under it changes; the sound plays through elements made here.
 * The camera is asked for only when the member turns it on; screens are never shared.
 * `getPass` asks the site for a pass into the room; `closedMessage` is shown when the site refuses.
 */
export function useVoiceChat(getPass: () => Promise<VoicePass>, closedMessage: string): VoiceChat {
  const call = useRef<DailyCall | null>(null);
  const players = useRef(new Map<string, HTMLAudioElement>());
  const busy = useRef(false);
  const [status, setStatus] = useState<VoiceStatus>("off");
  const [muted, setMuted] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [pictures, setPictures] = useState<ReadonlyMap<string, MediaStreamTrack>>(new Map());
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
    const ending = call.current;
    call.current = null;
    if (current === hangUpRef.current) current = null;
    silence();
    setStatus("off");
    setMuted(true);
    setCameraOn(false);
    setPictures(new Map());
    setPeople([]);
    setTalkingId(null);
    if (!ending) return;
    try { await ending.leave(); } catch { /* already gone */ }
    try { await ending.destroy(); } catch { /* already gone */ }
  }, [silence]);
  const hangUpRef = useRef<() => void>(() => undefined);
  useEffect(() => { hangUpRef.current = () => { void hangUp(); }; }, [hangUp]);

  // Unmounting the place the call lives in always leaves voice.
  useEffect(() => () => { void hangUp(); }, [hangUp]);

  const join = useCallback(() => {
    if (busy.current || call.current) return;
    busy.current = true;
    if (current && current !== hangUpRef.current) current();
    current = hangUpRef.current;
    setError(null);
    setStatus("joining");
    void (async () => {
      try {
        const pass = await getPass();
        if (pass.status !== "ready") {
          setStatus("off");
          if (current === hangUpRef.current) current = null;
          setError(pass.status === "closed" ? closedMessage : "Voice chat is not available right now.");
          return;
        }
        const { default: Daily } = await import("@daily-co/daily-js");
        const fresh = Daily.createCallObject({ videoSource: true, audioSource: true, dailyConfig: { avoidEval: true } });
        call.current = fresh;
        const sync = () => {
          if (call.current !== fresh) return;
          const all = Object.values(fresh.participants());
          setPeople(sortVoicePeople(all.map((p) => ({ id: p.session_id, name: p.user_name || "Member", me: p.local, muted: isMuted(p), camera: hasCamera(p) }))));
          setMuted(!fresh.localAudio());
          setCameraOn(fresh.localVideo());
        };
        fresh.on("participant-joined", sync);
        fresh.on("participant-updated", sync);
        fresh.on("participant-left", (event) => {
          silence(event.participant.session_id);
          showPicture(event.participant.session_id, null);
          sync();
        });
        const showPicture = (id: string, track: MediaStreamTrack | null) => setPictures((now) => {
          if (call.current !== fresh || (track ? now.get(id) === track : !now.has(id))) return now;
          const next = new Map(now);
          if (track) next.set(id, track);
          else next.delete(id);
          return next;
        });
        fresh.on("track-started", (event) => {
          const who = event.participant;
          if (!who) return;
          if (event.track.kind === "video") {
            // Camera pictures only; my own shows too so I can see what I am sending.
            if (event.type === "video") showPicture(who.session_id, event.track);
            return;
          }
          if (who.local || event.track.kind !== "audio") return;
          silence(who.session_id);
          const el = new Audio();
          el.autoplay = true;
          el.srcObject = new MediaStream([event.track]);
          players.current.set(who.session_id, el);
          void el.play().catch(() => { /* plays once the member touches the page */ });
        });
        fresh.on("track-stopped", (event) => {
          if (!event.participant) return;
          if (event.track.kind === "video") showPicture(event.participant.session_id, null);
          else if (!event.participant.local && event.track.kind === "audio") silence(event.participant.session_id);
        });
        fresh.on("active-speaker-change", (event) => setTalkingId(event.activeSpeaker.peerId));
        fresh.on("camera-error", () => setError("Your microphone or camera could not be used. Allow it in your browser, then try again. You can still listen."));
        fresh.on("left-meeting", () => { if (call.current === fresh) void hangUp(); });
        fresh.on("error", () => {
          if (call.current !== fresh) return;
          void hangUp();
          setError("Voice chat was disconnected. Press Join voice to come back.");
        });
        await fresh.join({ url: pass.url, token: pass.token, startVideoOff: true, startAudioOff: false });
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
  }, [getPass, closedMessage, hangUp, silence]);

  const toggleMute = useCallback(() => {
    const live = call.current;
    if (!live) return;
    const on = !live.localAudio();
    setError(null);
    live.setLocalAudio(on);
    setMuted(!on);
  }, []);

  const toggleCamera = useCallback(() => {
    const live = call.current;
    if (!live) return;
    const on = !live.localVideo();
    setError(null);
    live.setLocalVideo(on);
    setCameraOn(on);
  }, []);

  const leave = useCallback(() => { void hangUp(); }, [hangUp]);

  return { status, muted, cameraOn, pictures, people, talkingId, error, join, leave, toggleMute, toggleCamera };
}
