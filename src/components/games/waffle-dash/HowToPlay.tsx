import { useEffect, useRef } from "react";

import type { ObjKind } from "@/games/waffle-dash/course";
import { ArcadeButton, ItemIcon } from "./ui";

const ITEMS: { kind: ObjKind; name: string; text: string; good: boolean }[] = [
  { kind: "jam", name: "Strawberry jam", text: "Grab it, then tap BOOST for a 2-second sprint. Hold up to 3.", good: true },
  { kind: "bacon", name: "Bacon", text: "Grab it, then tap BACON for exactly 3 seconds of glowing invincibility. Hold up to 2.", good: true },
  { kind: "syrup", name: "Syrup puddle", text: "Sticky! Slows you down while you wade through it.", good: false },
  { kind: "fork", name: "Forks", text: "Stab in from both sides on a rhythm. A red ! warns you. Getting poked stuns you.", good: false },
  { kind: "butter", name: "Butter pat", text: "Sends you spinning sideways, out of control for a moment.", good: false },
];

export function HowToPlay({ onClose, closeLabel = "Got it" }: { onClose: () => void; closeLabel?: string }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/60 p-3 sm:items-center"
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      <div className="animate-pop-in flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-3xl border-[3px] border-foreground bg-card shadow-chunk">
        <div className="border-b-[3px] border-foreground bg-secondary px-5 py-3">
          <h2 id="how-title" className="font-display text-2xl uppercase tracking-wide">
            How to play
          </h2>
        </div>
        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <p className="text-base">
            Your waffle runs by itself for 3 laps of the breakfast table. Steer around trouble, grab the good stuff, and
            post the <strong className="text-primary">fastest time</strong>.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-2xl bg-muted p-3">
              <h3 className="font-display text-base uppercase">Touch</h3>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                <li>Left thumb: drag the joystick to steer, pull back to brake.</li>
                <li>Right thumb: BOOST and BACON buttons.</li>
              </ul>
            </div>
            <div className="rounded-2xl bg-muted p-3">
              <h3 className="font-display text-base uppercase">Keyboard</h3>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                <li>A / D or ← / → steer, S or ↓ brakes.</li>
                <li>Space = BOOST, Shift = BACON, P = pause.</li>
              </ul>
            </div>
          </div>
          <ul className="space-y-2">
            {ITEMS.map((it) => (
              <li key={it.kind} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                <ItemIcon kind={it.kind} size={48} />
                <div className="min-w-0">
                  <h3 className="font-display text-base uppercase">
                    {it.name}{" "}
                    <span className={it.good ? "text-syrup" : "text-primary"}>{it.good ? "· pickup" : "· hazard"}</span>
                  </h3>
                  <p className="text-muted-foreground">{it.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="border-t-[3px] border-foreground bg-muted p-3">
          <ArcadeButton ref={closeRef} variant="primary" size="lg" className="w-full" onClick={onClose}>
            {closeLabel}
          </ArcadeButton>
        </div>
      </div>
    </div>
  );
}
