import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Captions, CaptionsOff, Download, FileText, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deliverFile } from "@/lib/file-download";
import { captionDocument, captionFileName } from "@/lib/voice-caption-export";
import { CAPTION_DAYS, CAPTION_NOTICE, type CaptionLine } from "@/lib/voice-captions";
import type { VoiceChat } from "./useVoiceChat";

const when = (at: string): string => {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

/** Saved lines, oldest first, as owners read them. */
export function CaptionLogList({ lines }: { lines: readonly CaptionLine[] }) {
  if (!lines.length) return <p className="text-sm text-muted-foreground">Nothing has been saved here in the last {CAPTION_DAYS} days.</p>;
  return <ol className="grid gap-2 text-sm" aria-label="Saved voice chat text">
    {lines.map((line) => <li key={line.id} className="min-w-0">
      <p className="text-xs text-muted-foreground"><span className="font-semibold text-foreground">{line.name}</span> · <time dateTime={line.at}>{when(line.at)}</time></p>
      <p className="break-words">{line.text}</p>
    </li>)}
  </ol>;
}

type WordFile = { state: "idle" } | { state: "making" } | { state: "failed" } | { state: "ready"; blob: Blob; name: string };

/** A room's saved text as a Word document. Two taps on purpose: the file is made first, so the download starts the instant the owner taps it (phones refuse a late one). */
export function CaptionWordDownload({ label, load }: { label: string; load: () => Promise<CaptionLine[]> }) {
  const [file, setFile] = useState<WordFile>({ state: "idle" });
  const make = async () => {
    setFile({ state: "making" });
    try {
      const now = new Date();
      const blob = await captionDocument(label, await load(), now);
      setFile({ state: "ready", blob, name: captionFileName(label, now) });
    } catch { setFile({ state: "failed" }); }
  };
  if (file.state === "ready") return <Button size="sm" className="shrink-0" onClick={() => void deliverFile(file.blob, file.name)}><Download aria-hidden />Download</Button>;
  return <>
    <Button variant="outline" size="sm" className="shrink-0" disabled={file.state === "making"} onClick={() => void make()}><FileText aria-hidden />{file.state === "making" ? "Preparing…" : "Word document"}</Button>
    {file.state === "failed" ? <p className="text-xs text-destructive" role="alert">The Word document could not be made. Please try again.</p> : null}
  </>;
}

/** The captions part of a voice call: the notice everyone sees, the latest lines, and the owner's switch and saved text. */
export function VoiceCaptions({ voice, label = "Voice chat" }: { voice: VoiceChat; label?: string }) {
  const [reading, setReading] = useState(false);
  const log = useQuery({ queryKey: ["voice-caption-log", "in-call"], queryFn: voice.captionLog, enabled: reading && voice.canSwitchCaptions, staleTime: 0, gcTime: 0 });
  if (!voice.captionsOn && !voice.canSwitchCaptions) return null;
  return <div className="mt-3 min-w-0 rounded-lg border border-border p-3" data-testid="voice-captions">
    {voice.canSwitchCaptions ? <div className="flex flex-wrap gap-2">
      <Button variant={voice.captionsOn ? "default" : "secondary"} size="sm" aria-pressed={voice.captionsOn} onClick={voice.toggleCaptions}>{voice.captionsOn ? <CaptionsOff aria-hidden /> : <Captions aria-hidden />}{voice.captionsOn ? "Turn captions off" : "Turn captions on"}</Button>
      <Button variant="outline" size="sm" onClick={() => setReading(true)}><ScrollText aria-hidden />Saved text</Button>
    </div> : null}
    {voice.captionsOn ? <>
      <p className="mt-2 text-xs font-semibold text-foreground first:mt-0" role="status">{CAPTION_NOTICE}{voice.muted ? " Nothing is captured while you are muted." : ""}</p>
      <ul className="mt-2 grid gap-1 text-sm" aria-live="polite" aria-label="Live captions">
        {voice.captionLines.length ? voice.captionLines.map((line) => <li key={line.key} className="min-w-0 break-words"><span className="font-semibold">{line.name}{line.me ? " (you)" : ""}:</span> {line.text}</li>) : <li className="text-muted-foreground">Captions appear here as people talk.</li>}
      </ul>
    </> : voice.canSwitchCaptions ? <p className="mt-2 text-xs text-muted-foreground">Captions are off. Turning them on captions everyone in this room, shows them a notice, and saves the text for site owners for {CAPTION_DAYS} days.</p> : null}
    <Dialog open={reading} onOpenChange={setReading}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Saved text</DialogTitle>
          <DialogDescription>What was said in this room while captions were on. Only site owners can read this; it is removed after {CAPTION_DAYS} days.</DialogDescription>
        </DialogHeader>
        {log.isPending ? <p className="text-sm text-muted-foreground" role="status">Loading…</p> : log.isError ? <p className="text-sm text-destructive" role="alert">The saved text could not be loaded.</p> : <>
          {log.data.length ? <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2"><CaptionWordDownload label={label} load={voice.captionLogWhole} /></div> : null}
          <CaptionLogList lines={log.data} />
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}
