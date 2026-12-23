import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useChatFile, useNearScreen } from "@/lib/chat-files";
import { chatImageLayout } from "@/lib/chat-uploads";

function Tile({ path, wanted, label, extra, className, onOpen }: { path: string; wanted: boolean; label: string; extra: number; className: string; onOpen: () => void }) {
  const address = useChatFile("chat-images", path, wanted);
  return <button type="button" onClick={onOpen} aria-label={label} className={`relative overflow-hidden rounded-lg bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`}>
    {address ? <img src={address} alt="" loading="lazy" className="size-full object-cover" /> : null}
    {extra ? <span className="absolute inset-0 flex items-center justify-center bg-black/65 text-2xl font-bold text-white">+{extra}</span> : null}
  </button>;
}

function Viewer({ paths, index, onIndex, onClose }: { paths: string[]; index: number; onIndex: (next: number) => void; onClose: () => void }) {
  const path = paths[index] ?? "";
  const address = useChatFile("chat-images", path);
  const many = paths.length > 1;
  const step = (by: number) => onIndex((index + by + paths.length) % paths.length);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent aria-describedby={undefined} className="max-w-4xl gap-2 p-2 sm:p-3"
      onKeyDown={(event) => { if (!many) return; if (event.key === "ArrowRight") step(1); if (event.key === "ArrowLeft") step(-1); }}>
      <DialogTitle className="px-1 text-sm font-medium text-muted-foreground">Picture {index + 1} of {paths.length}</DialogTitle>
      <div className="relative flex min-h-40 items-center justify-center">
        {address ? <img src={address} alt={`Picture ${index + 1} of ${paths.length}`} className="max-h-[78dvh] max-w-full rounded-md object-contain" /> : <p className="text-sm text-muted-foreground">Loading picture…</p>}
        {many ? <>
          <Button variant="secondary" size="icon" className="absolute top-1/2 left-1 size-10 -translate-y-1/2 rounded-full shadow-md" aria-label="Previous picture" onClick={() => step(-1)}><ChevronLeft aria-hidden /></Button>
          <Button variant="secondary" size="icon" className="absolute top-1/2 right-1 size-10 -translate-y-1/2 rounded-full shadow-md" aria-label="Next picture" onClick={() => step(1)}><ChevronRight aria-hidden /></Button>
        </> : null}
      </div>
    </DialogContent>
  </Dialog>;
}

/** The pictures of one chat message: one wide, two side by side, three as 1+2, four or more as a 2×2 with "+N". */
export function ChatAttachments({ paths }: { paths: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(box);
  const { shown, extra } = chatImageLayout(paths.length);
  return <>
    <div ref={box} className={`mt-1 grid max-w-sm gap-1 text-base ${shown === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
      {paths.slice(0, shown).map((path, i) => <Tile key={path} path={path} wanted={near} extra={i === shown - 1 ? extra : 0}
        label={`Open picture ${i + 1} of ${paths.length}`} onOpen={() => setOpen(i)}
        className={shown === 1 ? "aspect-[4/3]" : shown === 3 && i === 0 ? "col-span-2 aspect-[2/1]" : "aspect-square"} />)}
    </div>
    {open !== null ? <Viewer paths={paths} index={open} onIndex={setOpen} onClose={() => setOpen(null)} /> : null}
  </>;
}
