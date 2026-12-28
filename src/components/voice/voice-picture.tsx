import { useEffect, useRef } from "react";
import { Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** One person's camera picture or shared screen. My own camera is mirrored, like a selfie; a screen never is and is shown whole. */
export function VoicePicture({ track, name, me, screen = false, className, labelClassName }: { track: MediaStreamTrack; name: string; me: boolean; screen?: boolean; className?: string; labelClassName?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    void el.play().catch(() => { /* shows once the member touches the page */ });
    return () => { el.srcObject = null; };
  }, [track]);
  const what = screen ? "screen" : "camera";
  return (
    <li data-testid={screen ? "voice-screen" : "voice-picture"} className={cn("relative overflow-hidden", screen ? "col-span-full aspect-video" : "aspect-[4/3]", className)}>
      <video ref={ref} muted playsInline autoPlay aria-label={`${name}'s ${what}`} className={cn("size-full", screen ? "object-contain" : "object-cover", me && !screen && "-scale-x-100")} />
      <span className={cn("absolute bottom-1 left-1 max-w-[calc(100%-3.5rem)] truncate rounded-full px-2 py-0.5 text-xs", !screen && "inset-x-1 max-w-none text-center", labelClassName)}>{name}{me ? " (you)" : ""}{screen ? " · screen" : ""}</span>
      {screen ? <button type="button" aria-label={`Show ${name}'s screen full size`} className={cn("absolute right-1 bottom-1 grid size-11 place-items-center rounded-full", labelClassName)} onClick={() => { void ref.current?.requestFullscreen?.().catch(() => undefined); }}><Maximize2 className="size-4" aria-hidden /></button> : null}
    </li>
  );
}
