import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** One person's camera picture. My own is mirrored, like a selfie. */
export function VoicePicture({ track, name, me, className, labelClassName }: { track: MediaStreamTrack; name: string; me: boolean; className?: string; labelClassName?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    void el.play().catch(() => { /* shows once the member touches the page */ });
    return () => { el.srcObject = null; };
  }, [track]);
  return (
    <li data-testid="voice-picture" className={cn("relative aspect-[4/3] overflow-hidden", className)}>
      <video ref={ref} muted playsInline autoPlay aria-label={`${name}'s camera`} className={cn("size-full object-cover", me && "-scale-x-100")} />
      <span className={cn("absolute inset-x-1 bottom-1 truncate rounded-full px-2 py-0.5 text-center text-xs", labelClassName)}>{name}{me ? " (you)" : ""}</span>
    </li>
  );
}
