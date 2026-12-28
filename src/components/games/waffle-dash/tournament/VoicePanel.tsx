import { Mic, MicOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { ArcadeButton } from "../ui";
import type { VoiceChat } from "./useVoiceChat";

/** The voice chat controls on the tournament page. The call itself lives in `useVoiceChat`, so it carries on during a race. */
export function VoicePanel({ voice, canJoin }: { voice: VoiceChat; canJoin: boolean }) {
  if (voice.status === "off" && !canJoin && !voice.error) return null;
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
            <ArcadeButton onClick={voice.leave}>Leave voice</ArcadeButton>
          </div>
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            {voice.muted ? "You are muted. Others cannot hear you." : "Your microphone is on."} Voice stays connected while you race.
          </p>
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
          <p className="mt-1 text-sm text-muted-foreground">Talk with everyone at this tournament. Voice only, and your microphone starts muted.</p>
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
