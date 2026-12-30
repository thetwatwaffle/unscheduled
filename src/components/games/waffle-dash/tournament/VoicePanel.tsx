import { MemberBadges } from "@/components/member-badges";
import { Megaphone, Mic, MicOff, MonitorOff, MonitorUp, Video, VideoOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { ArcadeButton } from "../ui";
import type { VoiceChat } from "@/components/voice/useVoiceChat";
import { VoicePicture } from "@/components/voice/voice-picture";
import { VoiceCaptions } from "@/components/voice/voice-captions";

/** The voice chat controls on the tournament page. The call itself lives in `useVoiceChat`, so it carries on during a race. */
export function VoicePanel({ voice, canJoin }: { voice: VoiceChat; canJoin: boolean }) {
  if (voice.status === "off" && !canJoin && !voice.error) return null;
  const cameras = voice.people.filter((p) => voice.pictures.has(p.id));
  const screens = voice.people.filter((p) => voice.screens.has(p.id));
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
            {voice.canShareScreen && (
              <ArcadeButton variant={voice.sharingScreen ? "butter" : "plain"} aria-pressed={voice.sharingScreen} onClick={voice.toggleScreen}>
                {voice.sharingScreen ? <MonitorOff aria-hidden className="mr-1.5 inline size-4" /> : <MonitorUp aria-hidden className="mr-1.5 inline size-4" />}
                {voice.sharingScreen ? "Stop sharing" : "Share screen"}
              </ArcadeButton>
            )}
            <ArcadeButton onClick={voice.leave}>Leave voice</ArcadeButton>
          </div>
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            {voice.muted ? "You are muted. Others cannot hear you." : "Your microphone is on."}
            {voice.cameraOn ? " Your camera is on." : ""}{voice.sharingScreen ? " You are sharing a window or tab." : ""} Voice stays connected while you race.
            {voice.quietened ? " Others are turned down while the priority speaker talks." : ""}
          </p>
          <VoiceCaptions voice={voice} />
          {(screens.length > 0 || cameras.length > 0) && (
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Screens and cameras">
              {screens.map((p) => {
                const track = voice.screens.get(p.id);
                return track ? <VoicePicture key={`screen-${p.id}`} screen track={track} name={p.name} me={p.me} className="rounded-xl border-[3px] border-foreground bg-foreground" labelClassName="bg-foreground/70 font-display text-card" /> : null;
              })}
              {cameras.map((p) => {
                const track = voice.pictures.get(p.id);
                return track ? <VoicePicture key={p.id} track={track} name={p.name} me={p.me} className="rounded-xl border-[3px] border-foreground bg-foreground" labelClassName="bg-foreground/70 font-display text-card" /> : null;
              })}
            </ul>
          )}
          <ul className="mt-3 grid gap-1.5" aria-label="In voice chat">
            {voice.people.map((p) => {
              const priority = voice.prioritySpeakerId !== null && p.userId === voice.prioritySpeakerId;
              return (
                <li key={p.id} data-testid="voice-person" className="grid min-h-9 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-sm">
                  <span aria-hidden className={cn("size-3 rounded-full border-2 border-foreground", voice.talkingId === p.id && !p.muted ? "bg-primary" : "bg-card")} />
                  <span className="min-w-0 truncate">{p.name}<MemberBadges userId={p.userId} />{p.me ? " (you)" : ""}{voice.talkingId === p.id && !p.muted ? <span className="sr-only"> is talking</span> : null}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {priority && <span className="inline-flex items-center gap-1 font-bold text-foreground"><Megaphone aria-hidden className="size-3.5" />Priority</span>}
                    {p.screen && <MonitorUp className="size-3.5" aria-label="Sharing a screen" />}
                    {p.muted ? "Muted" : ""}
                    {voice.canGivePriority && !priority && <button type="button" className="min-h-9 rounded-full border-2 border-foreground bg-card px-2.5 font-bold text-foreground" aria-label={`Make ${p.name} the priority speaker`} onClick={() => voice.givePriority(p.userId)}>Give priority</button>}
                    {voice.canGivePriority && priority && !p.me && <button type="button" className="min-h-9 rounded-full border-2 border-foreground bg-card px-2.5 font-bold text-foreground" aria-label={`Take priority speaker back from ${p.name}`} onClick={() => voice.givePriority(null)}>Take back</button>}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">Talk with everyone at this tournament. Your microphone is on as soon as you join; your camera stays off unless you turn it on. From a computer you can also share one window or tab.</p>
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
