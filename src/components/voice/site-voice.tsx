import { MemberBadges } from "@/components/member-badges";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Megaphone, Mic, MicOff, MonitorOff, MonitorUp, PhoneOff, Video, VideoOff, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { aloneTooLong, chatVoiceRoomName, VOICE_ALONE_MINUTES, type ChatVoicePresence } from "@/lib/chat-voice";
import { voicePrioritySource } from "@/lib/voice-priority-queries";
import { voiceCaptionSource } from "@/lib/voice-captions-queries";
import { chatVoicePresence, joinChatVoice } from "@/lib/chat-voice.functions";
import type { VoicePass } from "@/lib/waffle-dash-voice";
import { useVoiceChat, type VoiceChat } from "./useVoiceChat";
import { VoicePicture } from "./voice-picture";
import { VoiceCaptions } from "./voice-captions";

export interface VoiceRoom { id: string; name: string }

interface SiteVoice {
  voice: VoiceChat;
  /** The voice channel this member is in, or was last in. */
  room: VoiceRoom | null;
  /** Joins a voice channel, leaving any other call first. */
  joinRoom: (room: VoiceRoom) => void;
}

const SiteVoiceContext = createContext<SiteVoice | null>(null);

export function useSiteVoice(): SiteVoice {
  const value = use(SiteVoiceContext);
  if (!value) throw new Error("Voice chat is only available on member pages.");
  return value;
}

/** Who is in each voice channel, asked again every so often while a page shows it. */
export const chatVoicePresenceOptions = queryOptions({
  queryKey: ["chat-voice-presence"],
  staleTime: 10_000,
  refetchInterval: 20_000,
  queryFn: (): Promise<ChatVoicePresence> => chatVoicePresence(),
});

/**
 * Holds the member's voice channel call above every member page, so it carries on while they move around the
 * site. It sits inside the device lock and the signed-in layout: locking the device or signing out ends the call.
 */
/** `testPass` replaces the site's own pass request; only checks use it. */
export function SiteVoiceProvider({ children, testPass }: { children: ReactNode; testPass?: (roomId: string) => Promise<VoicePass> }) {
  const ask = useServerFn(joinChatVoice);
  const client = useQueryClient();
  const roomRef = useRef<VoiceRoom | null>(null);
  const [room, setRoom] = useState<VoiceRoom | null>(null);
  const [open, setOpen] = useState(false);
  const getPass = useCallback(async (): Promise<VoicePass> => {
    const wanted = roomRef.current;
    if (!wanted) return { status: "closed" };
    return testPass ? testPass(wanted.id) : ask({ data: { roomId: wanted.id } });
  }, [ask, testPass]);
  const priority = useMemo(() => voicePrioritySource(() => roomRef.current ? chatVoiceRoomName(roomRef.current.id) : null), []);
  const captions = useMemo(() => voiceCaptionSource(() => roomRef.current ? chatVoiceRoomName(roomRef.current.id) : null), []);
  const voice = useVoiceChat(getPass, "You can't join this voice channel right now.", testPass ? undefined : priority, testPass ? undefined : captions);
  const { status, join, leave, error } = voice;

  const joinRoom = useCallback((next: VoiceRoom) => {
    if (status === "joining" || (status === "on" && roomRef.current?.id === next.id)) return;
    if (status === "on") leave();
    roomRef.current = next;
    setRoom(next);
    join();
  }, [status, join, leave]);

  // The channel list shows who is in voice; it should follow my own coming and going at once.
  useEffect(() => { void client.invalidateQueries({ queryKey: chatVoicePresenceOptions.queryKey }); }, [client, status]);
  useEffect(() => { if (error) toast.error(error); }, [error]);
  useEffect(() => { if (status === "off") setOpen(false); }, [status]);

  const alone = status === "on" && voice.people.length <= 1;
  useEffect(() => {
    if (!alone) return;
    const since = Date.now();
    const timer = window.setInterval(() => {
      if (!aloneTooLong(since, Date.now())) return;
      leave();
      toast.info(`You were the only one in voice for ${VOICE_ALONE_MINUTES} minutes, so you were taken out.`);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [alone, leave]);

  const value = useMemo(() => ({ voice, room, joinRoom }), [voice, room, joinRoom]);
  return <SiteVoiceContext value={value}>
    {children}
    {status !== "off" && room && !open ? <div data-testid="voice-bubble" className="fixed right-2 bottom-[calc(10rem+env(safe-area-inset-bottom,0px))] z-[60] flex items-center overflow-hidden rounded-full border border-primary bg-background text-foreground shadow-lg md:right-6 md:bottom-6">
      {status === "joining" ? <span className="flex h-12 items-center gap-2 px-4 text-sm" role="status"><Loader2 className="size-4 animate-spin" aria-hidden />Joining voice…</span> : <>
        <Button variant="ghost" size="icon" className="size-12 rounded-none" aria-pressed={!voice.muted} aria-label={voice.muted ? "Unmute" : "Mute"} onClick={voice.toggleMute}>
          {voice.muted ? <MicOff className="text-destructive" aria-hidden /> : <Mic aria-hidden />}
        </Button>
        <Button variant="ghost" className="h-12 gap-1.5 rounded-none border-l border-border px-3" aria-label={`Voice chat in ${room.name}, ${voice.people.length} here. Open voice controls`} onClick={() => setOpen(true)}>
          <Volume2 className="text-primary" aria-hidden /><span className="font-mono text-sm">{voice.people.length}</span>
        </Button>
      </>}
    </div> : null}
    <Dialog open={open && status === "on"} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Volume2 className="size-5 shrink-0 text-primary" aria-hidden /><span className="truncate">{room?.name ?? "Voice chat"}</span></DialogTitle>
          <DialogDescription>Voice stays on while you use the rest of the site.</DialogDescription>
        </DialogHeader>
        <VoiceCallControls voice={voice} />
        {room ? <Button asChild variant="outline" onClick={() => setOpen(false)}><Link to="/chat" search={{ room: room.id }}>Open the channel</Link></Button> : null}
      </DialogContent>
    </Dialog>
  </SiteVoiceContext>;
}

/** Mute, camera, screen share and leave, the pictures and who is here. Shown in the voice channel and in the floating controls. */
export function VoiceCallControls({ voice }: { voice: VoiceChat }) {
  const cameras = voice.people.filter((p) => voice.pictures.has(p.id));
  const screens = voice.people.filter((p) => voice.screens.has(p.id));
  return <div className="min-w-0">
    <div className="flex flex-wrap gap-2">
      <Button variant={voice.muted ? "default" : "secondary"} aria-pressed={!voice.muted} onClick={voice.toggleMute}>{voice.muted ? <MicOff aria-hidden /> : <Mic aria-hidden />}{voice.muted ? "Unmute" : "Mute"}</Button>
      <Button variant={voice.cameraOn ? "default" : "secondary"} aria-pressed={voice.cameraOn} onClick={voice.toggleCamera}>{voice.cameraOn ? <Video aria-hidden /> : <VideoOff aria-hidden />}{voice.cameraOn ? "Camera off" : "Camera on"}</Button>
      {voice.canShareScreen ? <Button variant={voice.sharingScreen ? "default" : "secondary"} aria-pressed={voice.sharingScreen} onClick={voice.toggleScreen}>{voice.sharingScreen ? <MonitorOff aria-hidden /> : <MonitorUp aria-hidden />}{voice.sharingScreen ? "Stop sharing" : "Share screen"}</Button> : null}
      <Button variant="destructive" onClick={voice.leave}><PhoneOff aria-hidden />Leave voice</Button>
    </div>
    <p className="mt-2 text-xs text-muted-foreground" role="status">{voice.muted ? "You are muted. Others cannot hear you." : "Your microphone is on."}{voice.cameraOn ? " Your camera is on." : ""}{voice.sharingScreen ? " You are sharing a window or tab." : ""}{voice.quietened ? " Others are turned down while the priority speaker talks." : ""}</p>
    <VoiceCaptions voice={voice} />
    {screens.length || cameras.length ? <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Screens and cameras">
      {screens.map((p) => {
        const track = voice.screens.get(p.id);
        return track ? <VoicePicture key={`screen-${p.id}`} screen track={track} name={p.name} me={p.me} className="rounded-lg border border-border bg-black" labelClassName="bg-black/70 text-white" /> : null;
      })}
      {cameras.map((p) => {
        const track = voice.pictures.get(p.id);
        return track ? <VoicePicture key={p.id} track={track} name={p.name} me={p.me} className="rounded-lg border border-border bg-black" labelClassName="bg-black/70 text-white" /> : null;
      })}
    </ul> : null}
    <ul className="mt-3 grid gap-1.5" aria-label="In voice chat">
      {voice.people.map((p) => {
        const talking = voice.talkingId === p.id && !p.muted;
        const priority = voice.prioritySpeakerId !== null && p.userId === voice.prioritySpeakerId;
        return <li key={p.id} data-testid="voice-person" className="grid min-h-9 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <span aria-hidden className={cn("size-3 rounded-full border border-muted-foreground", talking && "border-primary bg-primary")} />
          <span className="min-w-0 truncate">{p.name}<MemberBadges userId={p.userId} />{p.me ? " (you)" : ""}{talking ? <span className="sr-only"> is talking</span> : null}</span>
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            {priority ? <span className="inline-flex items-center gap-1 font-semibold text-primary"><Megaphone className="size-3.5" aria-hidden />Priority</span> : null}
            {p.screen ? <MonitorUp className="size-3.5" aria-label="Sharing a screen" /> : null}
            {p.camera ? <Video className="size-3.5" aria-label="Camera on" /> : null}
            {p.muted ? "Muted" : ""}
            {voice.canGivePriority && !priority ? <Button variant="outline" size="sm" aria-label={`Make ${p.name} the priority speaker`} onClick={() => voice.givePriority(p.userId)}>Give priority</Button> : null}
            {voice.canGivePriority && priority && !p.me ? <Button variant="outline" size="sm" aria-label={`Take priority speaker back from ${p.name}`} onClick={() => voice.givePriority(null)}>Take back</Button> : null}
          </span>
        </li>;
      })}
    </ul>
  </div>;
}
