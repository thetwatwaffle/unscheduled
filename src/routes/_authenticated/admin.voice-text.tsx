import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { CaptionClear, CaptionLogList, CaptionWordDownload } from "@/components/voice/voice-captions";
import { myAccountOptions } from "@/lib/account-queries";
import { CAPTION_DAYS } from "@/lib/voice-captions";
import { captionLogOptions, captionRoomsOptions, clearCaptionLog, loadWholeCaptionLog } from "@/lib/voice-captions-queries";

export const Route = createFileRoute("/_authenticated/admin/voice-text")({
  head: () => ({ meta: [
    { title: "Voice Chat Text — TRS Administration" },
    { name: "description", content: "Private owner view of saved voice chat captions." },
    { property: "og:title", content: "TRS Voice Chat Text" },
    { property: "og:description", content: "Private owner view of saved voice chat captions." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    // The database refuses everyone but site owners; this only keeps others off an empty page.
    if (!account.isOwner) throw redirect({ to: "/vault" });
    await context.queryClient.ensureQueryData(captionRoomsOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p role="alert" className="mx-auto max-w-4xl px-5 py-16">Saved voice chat text could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: VoiceTextPage,
});

const day = (at: string): string => {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

function VoiceTextPage() {
  const { data: rooms } = useSuspenseQuery(captionRoomsOptions);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const log = useQuery({ ...captionLogOptions(open ?? ""), enabled: open !== null });
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12 md:py-20">
      <p className="font-mono text-xs uppercase text-primary">Administration</p>
      <h1 className="mt-4 font-display text-4xl font-semibold">Voice chat text.</h1>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">What was said in voice while captions were on. Only site owners can read this, and each line is removed {CAPTION_DAYS} days after it was said. Captions are switched on and off from inside a voice room. A Word document you download stays on your device and is not removed with the rest. Clear removes a room's saved text straight away.</p>
      {rooms.length ? <ul className="mt-8 grid gap-3">
        {rooms.map((room) => <li key={room.room} className="min-w-0 rounded-lg border border-border p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <h2 className="truncate font-semibold">{room.label}</h2>
              <p className="text-xs text-muted-foreground">{room.lines} {room.lines === 1 ? "line" : "lines"} · last {day(room.last)}</p>
            </div>
            <Button variant="outline" size="sm" className="shrink-0" aria-expanded={open === room.room} onClick={() => setOpen(open === room.room ? null : room.room)}>{open === room.room ? "Close" : "Read"}</Button>
            <div className="col-span-full flex min-w-0 flex-wrap items-center gap-2">
              <CaptionWordDownload label={room.label} load={() => loadWholeCaptionLog(room.room)} />
              <CaptionClear label={room.label} clear={() => clearCaptionLog(room.room)} onCleared={() => { if (open === room.room) setOpen(null); void queryClient.invalidateQueries({ queryKey: ["voice-caption-rooms"] }); queryClient.removeQueries({ queryKey: ["voice-caption-log", room.room] }); }} />
            </div>
          </div>
          {open === room.room ? <div className="mt-4 border-t border-border pt-4">
            {log.isPending ? <p className="text-sm text-muted-foreground" role="status">Loading…</p> : log.isError ? <p className="text-sm text-destructive" role="alert">The saved text could not be loaded.</p> : <>
              {log.data.length >= 200 ? <p className="mb-3 text-xs text-muted-foreground">Showing the latest 200 lines.</p> : null}
              <CaptionLogList lines={log.data} />
            </>}
          </div> : null}
        </li>)}
      </ul> : <p className="mt-8 text-sm text-muted-foreground">Nothing has been saved in the last {CAPTION_DAYS} days.</p>}
    </main>
  </AccountFrame>;
}
