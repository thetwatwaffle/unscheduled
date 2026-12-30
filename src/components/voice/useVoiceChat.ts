import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { markVoiceCall } from "@/lib/voice-in-call";
import { CallNotice } from "./call-notice";
import type { DailyCall, DailyParticipant, DailyTrackState } from "@daily-co/daily-js";
import { sortVoicePeople, type VoicePass, type VoicePerson } from "@/lib/waffle-dash-voice";
import { CAPTION_LINES_SHOWN, CAPTIONS_OFF, cleanCaption, type CaptionLine, type CaptionState, type VoiceCaptionSource } from "@/lib/voice-captions";
import { CaptionStream } from "./caption-stream";
import { listenVolume, NO_PRIORITY, PRIORITY_TALK_LEVEL, priorityTalking, screenShareRequest, type VoicePriority, type VoicePrioritySource } from "@/lib/voice-priority";

export type VoiceStatus = "off" | "joining" | "on";

/** One caption on screen. `key` only tells lines apart. */
export interface ShownCaption { key: string; name: string; text: string; me: boolean }

export interface VoiceChat {
  status: VoiceStatus;
  /** My microphone is off. It starts on when I join. */
  muted: boolean;
  /** My camera is on. It starts off and only I can turn it on. */
  cameraOn: boolean;
  /** I am sharing a window or tab. */
  sharingScreen: boolean;
  /** This browser can share a screen at all (phones cannot). */
  canShareScreen: boolean;
  /** Camera pictures now showing, by `VoicePerson.id` (mine included). */
  pictures: ReadonlyMap<string, MediaStreamTrack>;
  /** Shared screens now showing, by `VoicePerson.id` (mine included). */
  screens: ReadonlyMap<string, MediaStreamTrack>;
  people: VoicePerson[];
  /** Who is talking right now, by `VoicePerson.id`. */
  talkingId: string | null;
  /** The member (`VoicePerson.userId`) the site says is the priority speaker here. */
  prioritySpeakerId: string | null;
  /** I may hand priority speaker to someone. The site decides this, not the browser. */
  canGivePriority: boolean;
  /** Everyone else is turned down for me right now because the priority speaker is talking. */
  quietened: boolean;
  /** A site owner has switched captions on in this room: everyone's voice is turned into text and saved. */
  captionsOn: boolean;
  /** I may switch captions for the room. The site decides this, not the browser. */
  canSwitchCaptions: boolean;
  /** The latest captions, oldest first. */
  captionLines: ShownCaption[];
  error: string | null;
  join: () => void;
  leave: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  toggleScreen: () => void;
  /** Hands priority speaker to a member, or back to the default speaker with null. */
  givePriority: (userId: string | null) => void;
  /** Switches captions for the whole room. Only works for a site owner. */
  toggleCaptions: () => void;
  /** The room's saved text. The site refuses anyone but a site owner. */
  captionLog: () => Promise<CaptionLine[]>;
  /** Every saved line of this room, for the owner's download. */
  captionLogWhole: () => Promise<CaptionLine[]>;
  /** Removes this room's saved text for good (owners only). */
  captionLogClear: () => Promise<void>;
}

const sending = (track: DailyTrackState): boolean => track.state === "playable" || track.state === "loading" || track.state === "interrupted";
const isMuted = (p: DailyParticipant): boolean => p.tracks.audio.state === "off" || p.tracks.audio.state === "blocked";
type Tracks = ReadonlyMap<string, MediaStreamTrack>;

/** The call this browser tab is in. Joining another one hangs this up first, so nobody sits in two rooms and echoes. */
let current: (() => void) | null = null;

/** Turns one person up or down. iPhones ignore volume changes from a web page, so there the person is silenced instead. */
function setLoudness(el: HTMLAudioElement, volume: number) {
  el.volume = volume;
  el.muted = Math.abs(el.volume - volume) > 0.01 && volume < 1;
}

/**
 * One voice call through the voice service (Daily). It lives wherever the hook is mounted, not in the controls
 * that show it, so it keeps going while the page under it changes; the sound plays through elements made here.
 * The camera and a screen share are asked for only when the member turns them on.
 * `getPass` asks the site for a pass into the room; `closedMessage` is shown when the site refuses;
 * `priority` says who the site's priority speaker is, so this browser can turn the others down while they talk.
 */
/** A call lost this soon after the page went away or came back is rejoined without asking. */
const VOICE_RETURN_MS = 30_000;

export function useVoiceChat(getPass: () => Promise<VoicePass>, closedMessage: string, priority?: VoicePrioritySource, captions?: VoiceCaptionSource): VoiceChat {
  const call = useRef<DailyCall | null>(null);
  const players = useRef(new Map<string, HTMLAudioElement>());
  const busy = useRef(false);
  const source = useRef(priority);
  useEffect(() => { source.current = priority; }, [priority]);
  const captionSource = useRef(captions);
  useEffect(() => { captionSource.current = captions; }, [captions]);
  const captionState = useRef<CaptionState>(CAPTIONS_OFF);
  const stream = useRef<CaptionStream | null>(null);
  const lineCount = useRef(0);
  const speaker = useRef<string | null>(null);
  const lastLoud = useRef<number | null>(null);
  const quiet = useRef(false);
  const priorityTimer = useRef<number | null>(null);
  const shared = useRef<MediaStream | null>(null);
  const applyRef = useRef<(next: CaptionState) => void>(() => undefined);
  const [status, setStatus] = useState<VoiceStatus>("off");
  const [muted, setMuted] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [canShareScreen, setCanShareScreen] = useState(false);
  const [pictures, setPictures] = useState<Tracks>(new Map());
  const [screens, setScreens] = useState<Tracks>(new Map());
  const [people, setPeople] = useState<VoicePerson[]>([]);
  const [talkingId, setTalkingId] = useState<string | null>(null);
  const [rank, setRank] = useState<VoicePriority>(NO_PRIORITY);
  const [quietened, setQuietened] = useState(false);
  const [captionRule, setCaptionRule] = useState<CaptionState>(CAPTIONS_OFF);
  const [captionLines, setCaptionLines] = useState<ShownCaption[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setCanShareScreen(typeof navigator.mediaDevices?.getDisplayMedia === "function"); }, []);

  const silence = useCallback((id?: string) => {
    for (const [key, el] of players.current) {
      if (id !== undefined && key !== id) continue;
      el.pause();
      el.srcObject = null;
      players.current.delete(key);
    }
  }, []);

  const dropShare = useCallback(() => {
    shared.current?.getTracks().forEach((track) => track.stop());
    shared.current = null;
  }, []);

  const callToken = useRef({});
  const notice = useRef(new CallNotice());
  const hangUp = useCallback(async () => {
    const ending = call.current;
    call.current = null;
    if (current === hangUpRef.current) current = null;
    markVoiceCall(callToken.current, false);
    notice.current.stop();
    silence();
    dropShare();
    if (priorityTimer.current !== null) window.clearInterval(priorityTimer.current);
    priorityTimer.current = null;
    stream.current?.stop();
    stream.current = null;
    captionState.current = CAPTIONS_OFF;
    setCaptionRule(CAPTIONS_OFF);
    setCaptionLines([]);
    speaker.current = null;
    lastLoud.current = null;
    quiet.current = false;
    setStatus("off");
    setMuted(true);
    setCameraOn(false);
    setSharingScreen(false);
    setPictures(new Map());
    setScreens(new Map());
    setPeople([]);
    setTalkingId(null);
    setRank(NO_PRIORITY);
    setQuietened(false);
    if (!ending) return;
    try { await ending.leave(); } catch { /* already gone */ }
    try { await ending.destroy(); } catch { /* already gone */ }
  }, [silence, dropShare]);
  const droppedAway = useRef(false);
  /** When the page last went off screen or came back. A phone often reports the lost call only just after the return. */
  const awayAt = useRef(0);
  const joinRef = useRef<() => void>(() => undefined);
  // Phones take the microphone and sometimes the sound away from a page that is not on screen, and a page
  // cannot stop that. Coming back puts both right again instead of leaving a silent call.
  useEffect(() => {
    const back = () => {
      const live = call.current;
      awayAt.current = Date.now();
      if (document.hidden) return;
      // The phone cut the whole call while the page was away: come back in, with a fresh pass from the site.
      if (!live) { if (droppedAway.current) { droppedAway.current = false; joinRef.current(); } return; }
      notice.current.wake();
      for (const el of players.current.values()) { if (el.paused) void el.play().catch(() => undefined); }
      const mine = live.participants().local?.tracks.audio.persistentTrack;
      if (!live.localAudio() || !mine || (mine.readyState === "live" && !mine.muted)) return;
      // Give a paused microphone a moment to wake by itself before asking the phone for it again.
      window.setTimeout(() => {
        if (call.current !== live || document.hidden || !live.localAudio()) return;
        const now = live.participants().local?.tracks.audio.persistentTrack;
        if (now && now.readyState === "live" && !now.muted) return;
        live.setLocalAudio(false, { forceDiscardTrack: true });
        live.setLocalAudio(true);
      }, 1500);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  const hangUpRef = useRef<() => void>(() => undefined);
  useEffect(() => { hangUpRef.current = () => { void hangUp(); }; }, [hangUp]);

  // Unmounting the place the call lives in always leaves voice.
  useEffect(() => () => { void hangUp(); }, [hangUp]);

  const join = useCallback(() => {
    if (busy.current || call.current) return;
    busy.current = true;
    droppedAway.current = false;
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
        const addLine = (name: string, text: string, me: boolean) => setCaptionLines((now) => [...now, { key: String(lineCount.current += 1), name, text, me }].slice(-CAPTION_LINES_SHOWN));
        /** Keeps my voice going to the captioning service only while captions are on and I am unmuted. */
        const pump = () => {
          if (call.current !== fresh || !stream.current) return;
          const mine = fresh.participants().local?.tracks.audio.persistentTrack ?? null;
          stream.current.feed(mine, captionState.current.on && fresh.localAudio());
        };
        const applyCaptions = (next: CaptionState) => {
          if (captionState.current.on && !next.on) setCaptionLines([]);
          captionState.current = next;
          setCaptionRule(next);
          pump();
        };
        applyRef.current = applyCaptions;
        const loadCaptions = async () => {
          const from = captionSource.current;
          if (!from) return;
          try {
            const next = await from.load();
            if (call.current === fresh) applyCaptions(next);
          } catch { /* keeps the last answer */ }
        };
        const from = captionSource.current;
        if (from) {
          stream.current = new CaptionStream((rate) => from.open(rate), (text) => {
            if (call.current !== fresh || !captionState.current.on) return;
            addLine(fresh.participants().local?.user_name || "Member", text, true);
            fresh.sendAppMessage({ t: "cc", text }, "*");
            // The site saves it under my own name; it refuses when captions are off.
            void from.save(text).catch(() => undefined);
          });
        }
        const sync = () => {
          if (call.current !== fresh) return;
          pump();
          const all = Object.values(fresh.participants());
          setPeople(sortVoicePeople(all.map((p) => ({ id: p.session_id, userId: p.user_id, name: p.user_name || "Member", me: p.local, muted: isMuted(p), camera: sending(p.tracks.video), screen: sending(p.tracks.screenVideo) }))));
          setMuted(!fresh.localAudio());
          notice.current.update(!fresh.localAudio());
          setCameraOn(fresh.localVideo());
          setSharingScreen(shared.current !== null);
        };
        /** Sets everyone's loudness for me: the others go down while the priority speaker talks. */
        const level = () => {
          if (call.current !== fresh) return;
          const talking = speaker.current !== null && priorityTalking(lastLoud.current, Date.now());
          const everyone = fresh.participants();
          for (const [id, el] of players.current) setLoudness(el, listenVolume(talking, everyone[id]?.user_id === speaker.current));
          if (quiet.current !== talking) { quiet.current = talking; setQuietened(talking); }
        };
        const loadPriority = async () => {
          const from = source.current;
          if (!from) return;
          try {
            const next = await from.load();
            if (call.current !== fresh) return;
            if (speaker.current !== next.speakerId) lastLoud.current = null;
            speaker.current = next.speakerId;
            setRank(next);
            level();
          } catch { /* keeps the last answer */ }
        };
        const show = (set: Dispatch<SetStateAction<Tracks>>, id: string, track: MediaStreamTrack | null) => set((now) => {
          if (call.current !== fresh || (track ? now.get(id) === track : !now.has(id))) return now;
          const next = new Map(now);
          if (track) next.set(id, track);
          else next.delete(id);
          return next;
        });
        fresh.on("participant-joined", sync);
        fresh.on("participant-updated", sync);
        fresh.on("participant-left", (event) => {
          silence(event.participant.session_id);
          show(setPictures, event.participant.session_id, null);
          show(setScreens, event.participant.session_id, null);
          sync();
          level();
        });
        fresh.on("track-started", (event) => {
          const who = event.participant;
          if (!who) return;
          if (event.track.kind === "video") {
            // My own picture and screen show too, so I can see what I am sending.
            if (event.type === "video") show(setPictures, who.session_id, event.track);
            else if (event.type === "screenVideo") show(setScreens, who.session_id, event.track);
            return;
          }
          if (who.local || event.type !== "audio") return;
          silence(who.session_id);
          const el = new Audio();
          el.autoplay = true;
          el.srcObject = new MediaStream([event.track]);
          players.current.set(who.session_id, el);
          level();
          void el.play().catch(() => { /* plays once the member touches the page */ });
        });
        fresh.on("track-stopped", (event) => {
          if (!event.participant) return;
          if (event.type === "video") show(setPictures, event.participant.session_id, null);
          else if (event.type === "screenVideo") show(setScreens, event.participant.session_id, null);
          else if (!event.participant.local && event.type === "audio") silence(event.participant.session_id);
        });
        fresh.on("active-speaker-change", (event) => setTalkingId(event.activeSpeaker.peerId));
        fresh.on("remote-participants-audio-level", (event) => {
          const everyone = fresh.participants();
          for (const [id, loudness] of Object.entries(event.participantsAudioLevel)) {
            if (loudness >= PRIORITY_TALK_LEVEL && speaker.current !== null && everyone[id]?.user_id === speaker.current && !isMutedById(everyone[id])) lastLoud.current = Date.now();
          }
          level();
        });
        // Someone says the priority speaker changed: ask the site, never take their word for who it is.
        fresh.on("app-message", (event) => {
          const note: unknown = event.data;
          if (typeof note !== "object" || note === null) return;
          const kind = (note as Record<string, unknown>)["t"];
          if (kind === "priority") void loadPriority();
          // Someone says captions were switched: ask the site, never take their word for it.
          else if (kind === "captions") void loadCaptions();
          else if (kind === "cc" && captionState.current.on) {
            // The voice service says who sent it; the name is the one the site put in their pass.
            const who = fresh.participants()[event.fromId];
            const text = cleanCaption((note as Record<string, unknown>)["text"]);
            if (who && !who.local && text) addLine(who.user_name || "Member", text, false);
          }
        });
        fresh.on("camera-error", () => setError("Your microphone or camera could not be used. Allow it in your browser, then try again. You can still listen."));
        // The call ended without me leaving. Away from the page, or just back on it, that is the phone's doing: come back in by myself.
        const lost = (message: string | null) => {
          if (call.current !== fresh) return;
          const ended = hangUp();
          if (document.hidden) droppedAway.current = true;
          else if (Date.now() - awayAt.current < VOICE_RETURN_MS) void ended.then(() => { joinRef.current(); });
          else if (message) setError(message);
        };
        fresh.on("left-meeting", () => { lost(null); });
        fresh.on("error", () => { lost("Voice chat was disconnected. Press Join voice to come back."); });
        await fresh.join({ url: pass.url, token: pass.token, startVideoOff: true, startAudioOff: false });
        if (call.current !== fresh) return;
        markVoiceCall(callToken.current, true);
        notice.current.start(!fresh.localAudio(), {
          toggleMute: () => { if (call.current === fresh) fresh.setLocalAudio(!fresh.localAudio()); },
          hangUp: () => { droppedAway.current = false; void hangUp(); },
        });
        setStatus("on");
        sync();
        void loadCaptions();
        priorityTimer.current = window.setInterval(() => { void loadPriority(); void loadCaptions(); }, 60_000);
        if (source.current) {
          void loadPriority();
          void fresh.startRemoteParticipantsAudioLevelObserver(200).catch(() => { /* no priority quietening in this browser */ });
        }
      } catch {
        await hangUp();
        setError("Voice chat could not be joined. Check your connection and try again.");
      } finally {
        busy.current = false;
      }
    })();
  }, [getPass, closedMessage, hangUp, silence]);
  useEffect(() => { joinRef.current = join; }, [join]);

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

  const toggleScreen = useCallback(() => {
    const live = call.current;
    if (!live) return;
    setError(null);
    if (shared.current) {
      live.stopScreenShare();
      dropShare();
      setSharingScreen(false);
      return;
    }
    void (async () => {
      try {
        // The browser's own chooser decides what is sent: one window or one tab, never anything outside it.
        const stream = await navigator.mediaDevices.getDisplayMedia(screenShareRequest() as DisplayMediaStreamOptions);
        if (call.current !== live || shared.current) { stream.getTracks().forEach((track) => track.stop()); return; }
        shared.current = stream;
        // Stopped from the browser's own "Stop sharing" bar.
        stream.getVideoTracks()[0]?.addEventListener("ended", () => {
          if (shared.current !== stream) return;
          shared.current = null;
          if (call.current === live) live.stopScreenShare();
          setSharingScreen(false);
        });
        live.startScreenShare({ mediaStream: stream });
        setSharingScreen(true);
      } catch (problem) {
        // Closing the chooser without picking anything is not an error.
        if (problem instanceof DOMException && (problem.name === "NotAllowedError" || problem.name === "AbortError")) return;
        setError("Your screen could not be shared from this browser. Screen sharing works from a computer.");
      }
    })();
  }, [dropShare]);

  const givePriority = useCallback((userId: string | null) => {
    const live = call.current;
    const from = source.current;
    if (!live || !from) return;
    setError(null);
    void (async () => {
      try {
        const next = await from.give(userId);
        if (call.current !== live) return;
        if (speaker.current !== next.speakerId) lastLoud.current = null;
        speaker.current = next.speakerId;
        setRank(next);
        // Tells the others to ask the site again; the message itself names nobody.
        live.sendAppMessage({ t: "priority" }, "*");
      } catch {
        setError("The priority speaker could not be changed.");
      }
    })();
  }, []);

  const toggleCaptions = useCallback(() => {
    const live = call.current;
    const from = captionSource.current;
    if (!live || !from) return;
    setError(null);
    void (async () => {
      try {
        const next = await from.set(!captionState.current.on);
        if (call.current !== live) return;
        applyRef.current(next);
        // Tells the others to ask the site again; the message itself decides nothing.
        live.sendAppMessage({ t: "captions" }, "*");
      } catch {
        setError("Captions could not be switched.");
      }
    })();
  }, []);

  const captionLog = useCallback(async (): Promise<CaptionLine[]> => captionSource.current ? captionSource.current.log() : [], []);
  const captionLogClear = useCallback(async (): Promise<void> => { await captionSource.current?.clearLog(); }, []);
  const captionLogWhole = useCallback(async (): Promise<CaptionLine[]> => captionSource.current ? captionSource.current.wholeLog() : [], []);

  const leave = useCallback(() => { droppedAway.current = false; void hangUp(); }, [hangUp]);

  return { status, muted, cameraOn, sharingScreen, canShareScreen, pictures, screens, people, talkingId, prioritySpeakerId: rank.speakerId, canGivePriority: rank.canGive, quietened, captionsOn: captionRule.on, canSwitchCaptions: captionRule.canSwitch, captionLines, error, join, leave, toggleMute, toggleCamera, toggleScreen, givePriority, toggleCaptions, captionLog, captionLogWhole, captionLogClear };
}

const isMutedById = (p: DailyParticipant | undefined): boolean => !p || isMuted(p);
