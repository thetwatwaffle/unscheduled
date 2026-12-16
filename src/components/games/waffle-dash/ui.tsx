import { cva, type VariantProps } from "class-variance-authority";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";

import { mulberry32, type ObjKind } from "@/games/waffle-dash/course";
import { DEFAULT_CHARACTER_ID, getCharacter, SECRET_CHARACTER_ID, visibleCharacters } from "@/games/waffle-dash/characters";
import { lookId, OUTFIT_SLOTS } from "@/games/waffle-dash/outfits";
import { sfx } from "@/games/waffle-dash/audio";
import { drawIcon, drawRunner } from "@/games/waffle-dash/render";
import { onKrypticSpritesReady } from "@/games/waffle-dash/kryptic-sprites";
import { onWaffleSpritesReady } from "@/games/waffle-dash/waffle-sprites";
import { cn } from "@/lib/utils";

const arcadeButton = cva(
  "wd-bevel inline-flex items-center justify-center gap-2 rounded-2xl border-[3px] border-foreground font-display uppercase tracking-wide shadow-chunk transition-transform select-none active:translate-y-1 active:shadow-chunk-sm disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground",
        butter: "bg-secondary text-secondary-foreground",
        plain: "bg-card text-card-foreground",
        syrup: "bg-accent text-accent-foreground",
      },
      size: {
        xl: "min-h-16 px-7 text-2xl",
        lg: "min-h-14 px-5 text-lg",
        md: "min-h-12 px-4 text-base",
        icon: "size-12 shrink-0 text-lg",
      },
    },
    defaultVariants: { variant: "plain", size: "md" },
  },
);

export function ArcadeButton({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof arcadeButton>) {
  return <button type={type} className={cn(arcadeButton({ variant, size }), className)} {...props} />;
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard focus for a pop-up: moves focus into it when it opens, keeps Tab inside it while it is
 * open, and hands focus back to whatever opened it when it closes.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, onEscape?: () => void) {
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const items = () => Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE));
    (box.querySelector<HTMLElement>("[data-autofocus]") ?? items()[0] ?? box).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && escape.current) {
        e.preventDefault();
        escape.current();
        return;
      }
      if (e.key !== "Tab") return;
      const list = items();
      const first = list[0];
      const last = list[list.length - 1];
      if (!first || !last) {
        e.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (!box.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [ref]);
}

function useCanvas(size: number, draw: (ctx: CanvasRenderingContext2D, time: number) => void, animate: boolean, redrawKey: string) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    let raf = 0;
    const still = !animate || prefersReducedMotion();
    const frame = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      drawRef.current(ctx, still ? 0.4 : now / 1000);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const redraw = () => {
      if (still) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(frame);
      }
    };
    const unsubscribe = onKrypticSpritesReady(redraw);
    const unsubscribeWaffle = onWaffleSpritesReady(redraw);
    return () => { unsubscribe(); unsubscribeWaffle(); cancelAnimationFrame(raf); };
  }, [size, animate, redrawKey]);
  return ref;
}

/** A runner on the spot, drawn as the given character (the classic waffle by default). Decorative. */
export function WaffleHero({
  size = 150,
  className,
  cheer = false,
  characterId = DEFAULT_CHARACTER_ID,
}: {
  size?: number;
  characterId?: string;
  className?: string;
  /** Sprint face the whole time, for a winner. */
  cheer?: boolean;
}) {
  const ref = useCanvas(
    size,
    (ctx, t) => {
      drawRunner(ctx, characterId, {
        x: size / 2,
        y: size / 2,
        size: size * 0.29,
        run: t * 11,
        stride: 1,
        sx: 1,
        sy: 1,
        tilt: Math.sin(t * 2.2) * 0.12,
        spin: 0,
        mood: cheer || Math.floor(t / 3) % 3 === 2 ? "boost" : "happy",
        glow: 0,
        time: t,
        look: Math.sin(t * 2.2),
      });
    },
    true,
    characterId,
  );
  return <canvas ref={ref} aria-hidden style={{ width: size, height: size }} className={className} />;
}

/** A small still portrait of a character, for lists. Decorative: the name is always written beside it. */
export function CharacterAvatar({ characterId, size = 36, className }: { characterId: string; size?: number; className?: string }) {
  const ref = useCanvas(
    size,
    (ctx) =>
      drawRunner(ctx, characterId, { x: size / 2, y: size * 0.47, size: size * 0.3, run: 0, stride: 0, sx: 1, sy: 1, tilt: 0, spin: 0, mood: "happy", glow: 0, time: 0.4, look: 0 }),
    false,
    characterId,
  );
  return <canvas ref={ref} aria-hidden style={{ width: size, height: size }} className={cn("shrink-0", className)} />;
}

/** Pick a look for one player. Every character runs the same race; only the artwork differs. */
export function CharacterPicker({
  playerName,
  selectedId,
  racesFinished = 0,
  onPick,
  onClose,
}: {
  playerName: string;
  selectedId: string;
  /** A locked secret character is left out of the list entirely. */
  racesFinished?: number;
  onPick: (characterId: string) => void;
  onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  useDialogFocus(boxRef, onClose);
  const current = getCharacter(selectedId).id;
  // A tap only previews a character (and its voice); nothing changes until Done.
  const [choice, setChoice] = useState(current);
  const selected = choice;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="wd-character-title" className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-3">
      <div
        ref={boxRef}
        tabIndex={-1}
        className="wd-card animate-pop-in flex max-h-full w-full max-w-md flex-col rounded-3xl border-[3px] border-foreground bg-card p-4 shadow-chunk focus-visible:outline-hidden"
      >
        <h2 id="wd-character-title" className="text-center font-display text-2xl break-words uppercase">
          Character for {playerName}
        </h2>
        <p className="mt-1 text-center text-sm text-muted-foreground">Looks only — every character runs at the same speed. Tap one, then Done.</p>
        <ul className="mt-3 grid min-h-0 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3" aria-label="Characters">
          {visibleCharacters(racesFinished).map((c) => {
            const ready = c.status === "ready";
            const on = c.id === selected;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={!ready}
                  aria-pressed={ready ? on : undefined}
                  {...(on ? { "data-autofocus": true } : {})}
                  onClick={() => {
                    sfx.voice(c.id);
                    setChoice(c.id);
                  }}
                  className={cn(
                    "flex size-full min-h-32 flex-col items-center justify-start gap-1 rounded-2xl border-[3px] p-2 text-center focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-hidden",
                    ready ? "wd-bevel border-foreground shadow-chunk-sm active:translate-y-0.5" : "border-dashed border-border",
                    on ? "bg-secondary" : ready ? "bg-card" : "bg-muted",
                  )}
                >
                  {ready ? (
                    <CharacterAvatar characterId={c.id} size={64} />
                  ) : (
                    <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-background font-display text-3xl text-muted-foreground">
                      ?
                    </span>
                  )}
                  <span className="font-display text-base leading-tight uppercase">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{ready ? (on ? "Selected" : c.blurb) : "Art coming soon"}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <ArcadeButton variant="butter" size="lg" className="mt-3" onClick={() => (choice === current ? onClose() : onPick(choice))}>
          Done
        </ArcadeButton>
      </div>
    </div>
  );
}

/** Pick an outfit from a pack the member owns. Looks only; a tap previews and Done confirms. */
export function OutfitPicker({
  characterId,
  selectedOutfitId,
  onPick,
  onClose,
}: {
  characterId: string;
  selectedOutfitId: string | null;
  onPick: (outfitId: string | null) => void;
  onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  useDialogFocus(boxRef, onClose);
  const [choice, setChoice] = useState(selectedOutfitId);
  const options: { id: string | null; name: string }[] = [{ id: null, name: "No outfit" }, ...OUTFIT_SLOTS];
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="wd-outfit-title" className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-3">
      <div
        ref={boxRef}
        tabIndex={-1}
        className="wd-card animate-pop-in flex max-h-full w-full max-w-md flex-col rounded-3xl border-[3px] border-foreground bg-card p-4 shadow-chunk focus-visible:outline-hidden"
      >
        <h2 id="wd-outfit-title" className="text-center font-display text-2xl break-words uppercase">
          Outfit for {getCharacter(characterId).name}
        </h2>
        <p className="mt-1 text-center text-sm text-muted-foreground">Looks only — outfits never change the race. Tap one, then Done.</p>
        <ul className="mt-3 grid min-h-0 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3" aria-label="Outfits">
          {options.map((o) => {
            const on = o.id === choice;
            return (
              <li key={o.id ?? "none"}>
                <button
                  type="button"
                  aria-pressed={on}
                  {...(on ? { "data-autofocus": true } : {})}
                  onClick={() => {
                    sfx.click();
                    setChoice(o.id);
                  }}
                  className={cn(
                    "wd-bevel flex size-full min-h-28 flex-col items-center justify-start gap-1 rounded-2xl border-[3px] border-foreground p-2 text-center shadow-chunk-sm active:translate-y-0.5 focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-hidden",
                    on ? "bg-secondary" : "bg-card",
                  )}
                >
                  <CharacterAvatar characterId={lookId(characterId, o.id ?? undefined)} size={64} />
                  <span className="font-display text-base leading-tight uppercase">{o.name}</span>
                  {on && <span className="text-xs text-muted-foreground">Selected</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <ArcadeButton variant="butter" size="lg" className="mt-3" onClick={() => (choice === selectedOutfitId ? onClose() : onPick(choice))}>
          Done
        </ArcadeButton>
      </div>
    </div>
  );
}

export function ItemIcon({ kind, size = 44, className, trackId }: { kind: ObjKind; size?: number; className?: string; trackId?: string | undefined }) {
  const ref = useCanvas(size, (ctx) => drawIcon(ctx, kind, size, 0, trackId), false, `${trackId ?? ""}:${kind}`);
  return <canvas ref={ref} aria-hidden style={{ width: size, height: size }} className={cn("shrink-0", className)} />;
}

export function SoundButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <ArcadeButton size="icon" aria-pressed={on} aria-label={on ? "Sound on" : "Sound off"} onClick={onToggle}>
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {on ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
    </ArcadeButton>
  );
}

/** A yes/no question in the game's own style, used instead of the browser's grey box. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = "Keep playing",
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  useDialogFocus(boxRef, onCancel);
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="wd-confirm-title"
      aria-describedby="wd-confirm-text"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4"
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        className="wd-card animate-pop-in max-h-full w-full max-w-sm overflow-y-auto rounded-3xl border-[3px] border-foreground bg-card p-5 text-center shadow-chunk focus-visible:outline-hidden"
      >
        <h2 id="wd-confirm-title" className="font-display text-2xl uppercase">
          {title}
        </h2>
        <p id="wd-confirm-text" className="mt-2 text-sm text-muted-foreground">
          {children}
        </p>
        <div className="mt-4 flex flex-col gap-3">
          <ArcadeButton variant="butter" size="lg" data-autofocus onClick={onCancel}>
            {cancelLabel}
          </ArcadeButton>
          <ArcadeButton variant="primary" size="lg" onClick={onConfirm}>
            {confirmLabel}
          </ArcadeButton>
        </div>
      </div>
    </div>
  );
}

const CONFETTI = ["#e5383b", "#ffe45c", "#ffc940", "#c26a1c", "#fff4dc", "#ff8fa0"];

/** One short shower of breakfast-coloured confetti. Never shown to players who prefer reduced motion. */
export function Confetti({ pieces = 70, seconds = 3.4, className = "z-10" }: { pieces?: number; seconds?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || prefersReducedMotion()) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const rng = mulberry32(1215);
    const parts = Array.from({ length: pieces }, (_, i) => ({
      x: rng() * w,
      y: -20 - rng() * h * 0.5,
      vx: (rng() - 0.5) * 70,
      vy: 150 + rng() * 190,
      rot: rng() * 6.28,
      vr: (rng() - 0.5) * 9,
      size: 6 + rng() * 7,
      color: CONFETTI[i % CONFETTI.length] ?? "#fff",
    }));
    let raf = 0;
    let start = 0;
    let last = 0;
    const frame = (now: number) => {
      if (!start) {
        start = now;
        last = now;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const age = (now - start) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (age >= seconds) return; // finished: the last frame is blank and the loop ends
      ctx.globalAlpha = Math.min(1, (seconds - age) / 0.6);
      for (const p of parts) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [pieces, seconds]);
  return <canvas ref={ref} aria-hidden className={cn("pointer-events-none fixed inset-0 size-full", className)} />;
}

/** Shown once, right after the race that unlocks the secret character. */
export function UnlockDialog({ onClose }: { onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  useDialogFocus(boxRef, onClose);
  const secretName = getCharacter(SECRET_CHARACTER_ID).name;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="wd-unlock-title" aria-describedby="wd-unlock-text" className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4">
      <div
        ref={boxRef}
        tabIndex={-1}
        className="wd-card animate-pop-in flex max-h-full w-full max-w-sm flex-col items-center overflow-y-auto rounded-3xl border-[3px] border-foreground bg-card p-5 text-center shadow-chunk focus-visible:outline-hidden"
      >
        <WaffleHero size={150} characterId={SECRET_CHARACTER_ID} cheer />
        <h2 id="wd-unlock-title" className="font-display text-2xl leading-tight uppercase">
          Congratulations, You unlocked {secretName}!
        </h2>
        <p id="wd-unlock-text" className="mt-2 text-sm text-muted-foreground">
          Pick {secretName} from the character list before your next race.
        </p>
        <ArcadeButton variant="primary" size="lg" className="mt-4 w-full" data-autofocus onClick={onClose}>
          Ho ho go!
        </ArcadeButton>
      </div>
      <Confetti pieces={110} seconds={5} className="z-[60]" />
    </div>
  );
}
