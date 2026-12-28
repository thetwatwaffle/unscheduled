import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { ArcadeButton } from "../ui";
import type { VoiceChat } from "./useVoiceChat";

/** One person's camera picture. My own is mirrored, like a selfie. */
function Picture({ track, name, me }: { track: MediaStreamTrack; name: string; me: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    void el.play().catch(() => { /* shows once the member touches the page */ });
    return () => { el.srcObject = null; };
  }, [track]);
  return (
    <li data-testid="voice-picture" className="relative aspect-[4/3] overflow-hidden rounded-xl border-[3px] border-foreground bg-foreground">
      <video ref={ref} muted playsInline autoPlay aria-label={`${name}'s camera`} className={cn("size-full object-cover", me && "-scale-x-100")} />
      <span className="absolute inset-x-1 bottom-1 truncate rounded-full bg-foreground/70 px-2 py-0.5 text-center font-display text-xs text-card">{name}{me ? " (you)" : ""}</span>
    </li>
  );
}

/** The voice chat controls on the tournament page. The call itself lives in `useVoiceChat`, so it carries on during a race. */
export function VoicePanel({ voice, canJoin }: { voice: VoiceChat; canJoin: boolean }) {
  if (voice.status === "off" && !canJoin && !voice.error) return null;
  const shown = voice.people.filter((p) => voice.pictures.has(p.id));
  return (
    <section aria-labelledby="wd-voice" className="wd-card min-w-0 rounded-3xl border-[3px] border-foreground bg-card p-4 shadow-chunk">
      <h2 id="wd-voice" className="font-display text-xl uppercase">Voice chat</h2>
      {voice.status === "on" ? (
        <>
          <div className="mt-2 flex flex-wrap gap-2">
            <ArcadeButton variant={voice.muted ? "primary" : "butter"} aria-pressed={!voice.muted} onClick={voice.toggleMute}>
              {voice.muted ? <MicOff aria-hidden className="mr-1.5 inline size-4" /> : <Mic aria-hidden className="mr-1.5 inline size-4" />}
              {voice.muted ? "Unmute" : "Mute"}
            </ArcadeButton>
            <ArcadeButton variant={voice.cameraOn ? "butter" : "plain"} aria-pressed={voice.cameraOn} onClick={voice.toggleCamera}>
              {voice.cameraOn ? <Video aria-hidden className="mr-1.5 inline size-4" /> : <VideoOff aria-hidden className="mr-1.5 inline size-4" />}
              {voice.cameraOn ? "Camera off" : "Camera on"}
            </ArcadeButton>
            <ArcadeButton onClick={voice.leave}>Leave voice</ArcadeButton>
          </div>
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            {voice.muted ? "You are muted. Others cannot hear you." : "Your microphone is on."}
            {voice.cameraOn ? " Your camera is on." : ""} Voice stays connected while you race.
          </p>
          {shown.length > 0 && (
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Cameras">
              {shown.map((p) => {
                const track = voice.pictures.get(p.id);
                return track ? <Picture key={p.id} track={track} name={p.name} me={p.me} /> : null;
              })}
            </ul>
          )}
          <ul className="mt-3 grid gap-1.5" aria-label="In voice chat">
            {voice.people.map((p) => (
              <li key={p.id} data-testid="voice-person" className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-sm">
                <span aria-hidden className={cn("size-3 rounded-full border-2 border-foreground", voice.talkingId === p.id && !p.muted ? "bg-primary" : "bg-card")} />
                <span className="min-w-0 truncate">{p.name}{p.me ? " (you)" : ""}{voice.talkingId === p.id && !p.muted ? <span className="sr-only"> is talking</span> : null}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{p.muted ? "Muted" : ""}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">Talk with everyone at this tournament. Your microphone is on as soon as you join; your camera stays off unless you turn it on.</p>
          {canJoin && (
            <ArcadeButton variant="primary" className="mt-3" disabled={voice.status === "joining"} onClick={voice.join}>
              {voice.status === "joining" ? "Joining…" : "Join voice"}
            </ArcadeButton>
          )}
        </>
      )}
      {voice.error && <p role="alert" className="mt-3 text-sm font-bold text-destructive">{voice.error}</p>}
    </section>
  );
}
