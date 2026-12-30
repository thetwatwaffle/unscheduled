import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** A page section that folds under its heading. The body stays mounted while closed, so typing and unsaved drafts inside it are kept. */
export function CollapsibleSection({ title, icon, hint, defaultOpen = false, className, children }: { title: ReactNode; icon?: ReactNode; hint?: ReactNode; defaultOpen?: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return <section className={className}>
    <h2 className="font-display text-2xl">
      <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md py-2 text-left outline-hidden focus-visible:ring-3 focus-visible:ring-ring">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{icon}<span className="min-w-0 break-words">{title}</span>{hint ? <span className="font-sans text-sm font-normal text-muted-foreground">{hint}</span> : null}</span>
        <span className="flex shrink-0 items-center gap-1 font-sans text-xs font-normal text-muted-foreground">{open ? "Hide" : "Show"}<ChevronDown aria-hidden className={`h-5 w-5 text-primary transition-transform ${open ? "rotate-180" : ""}`} /></span>
      </button>
    </h2>
    <div id={bodyId} hidden={!open}>{children}</div>
  </section>;
}
