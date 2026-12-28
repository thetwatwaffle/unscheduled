import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Captions, CaptionsOff, Copy, Download, FileText, ScrollText, Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { copyText, deliverFile } from "@/lib/file-download";
import { captionDocument, captionFileName, captionText } from "@/lib/voice-caption-export";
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

type WordFile = { state: "idle" } | { state: "making" } | { state: "failed" } | { state: "ready"; blob: Blob; name: string; text: string; tapped: boolean; copied: "no" | "yes" | "failed" };

/** A room's saved text as a Word document. Two taps on purpose: the file is made first, so the download starts the instant the owner taps it (phones refuse a late one).
 *  A browser never says whether it saved a file, and some phone apps and embedded previews silently refuse, so after the tap the owner is told what to look for and can copy the text instead. */
export function CaptionWordDownload({ label, load }: { label: string; load: () => Promise<CaptionLine[]> }) {
  const [file, setFile] = useState<WordFile>({ state: "idle" });
  const make = async () => {
    setFile({ state: "making" });
    try {
      const now = new Date();
      const lines = await load();
      const blob = await captionDocument(label, lines, now);
      setFile({ state: "ready", blob, name: captionFileName(label, now), text: captionText(label, lines), tapped: false, copied: "no" });
    } catch { setFile({ state: "failed" }); }
  };
  if (file.state === "ready") return <div className="col-span-full grid min-w-0 basis-full gap-2" data-testid="caption-download">
    <p className="text-xs font-semibold" role="status">The Word document is ready.</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => { setFile({ ...file, tapped: true }); void deliverFile(file.blob, file.name); }}><Download aria-hidden />Download</Button>
      <Button variant="outline" size="sm" onClick={() => { void copyText(file.text).then((ok) => setFile((now) => now.state === "ready" ? { ...now, copied: ok ? "yes" : "failed" } : now)); }}><Copy aria-hidden />Copy text</Button>
    </div>
    {file.tapped ? <p className="break-words text-xs text-muted-foreground" role="status">Look in your device's Downloads for <span className="font-semibold text-foreground">{file.name}</span>. If nothing was saved, this app or preview does not allow saving files: open the site in your phone's browser, or use Copy text and paste it into your notes.</p> : null}
    {file.copied === "yes" ? <p className="text-xs text-muted-foreground" role="status">Copied. Paste it wherever you keep notes.</p> : file.copied === "failed" ? <p className="text-xs text-destructive" role="alert">The text could not be copied here.</p> : null}
  </div>;
  return <>
    <Button variant="outline" size="sm" className="shrink-0" disabled={file.state === "making"} onClick={() => void make()}><FileText aria-hidden />{file.state === "making" ? "Preparing…" : "Word document"}</Button>
    {file.state === "failed" ? <p className="text-xs text-destructive" role="alert">The Word document could not be made. Please try again.</p> : null}
  </>;
}

/** Clears a room's saved text for good, after the owner confirms. */
export function CaptionClear({ label, clear, onCleared }: { label: string; clear: () => Promise<void>; onCleared: () => void }) {
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"idle" | "clearing" | "failed">("idle");
  const run = async () => {
    setState("clearing");
    try { await clear(); setState("idle"); setAsking(false); onCleared(); } catch { setState("failed"); }
  };
  return <>
    <Button variant="outline" size="sm" className="shrink-0 text-destructive" onClick={() => { setState("idle"); setAsking(true); }}><Trash2 aria-hidden />Clear</Button>
    <AlertDialog open={asking} onOpenChange={(open) => { if (state !== "clearing") setAsking(open); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear the saved text?</AlertDialogTitle>
          <AlertDialogDescription>Everything saved for {label} is removed for all owners and cannot be brought back. Copies already downloaded stay on the devices that have them.</AlertDialogDescription>
        </AlertDialogHeader>
        {state === "failed" ? <p className="text-sm text-destructive" role="alert">The saved text could not be cleared. Please try again.</p> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={state === "clearing"}>Keep it</AlertDialogCancel>
          <Button variant="destructive" disabled={state === "clearing"} onClick={() => void run()}>{state === "clearing" ? "Clearing…" : "Clear saved text"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
          {log.data.length ? <div className="flex flex-wrap items-center gap-2"><CaptionWordDownload label={label} load={voice.captionLogWhole} /><CaptionClear label="this room" clear={voice.captionLogClear} onCleared={() => void log.refetch()} /></div> : null}
          <CaptionLogList lines={log.data} />
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}
