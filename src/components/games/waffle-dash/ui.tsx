import { cva, type VariantProps } from "class-variance-authority";
import { useEffect, useRef, type ComponentProps } from "react";

import type { ObjKind } from "@/games/waffle-dash/course";
import { drawIcon, drawWaffle } from "@/games/waffle-dash/render";
import { cn } from "@/lib/utils";

const arcadeButton = cva(
  "inline-flex items-center justify-center gap-2 rounded-2xl border-[3px] border-foreground font-display uppercase tracking-wide shadow-chunk transition-transform select-none active:translate-y-1 active:shadow-chunk-sm disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60",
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

function useCanvas(size: number, draw: (ctx: CanvasRenderingContext2D, time: number) => void, animate: boolean) {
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
    const still = !animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      drawRef.current(ctx, still ? 0.4 : now / 1000);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size, animate]);
  return ref;
}

/** The waffle runner, running on the spot. Decorative. */
export function WaffleHero({ size = 150, className }: { size?: number; className?: string }) {
  const ref = useCanvas(
    size,
    (ctx, t) => {
            drawWaffle(ctx, {
        x: size / 2,
        y: size / 2,
        size: size * 0.29,
        run: t * 11,
        stride: 1,
        sx: 1,
        sy: 1,
        tilt: Math.sin(t * 2.2) * 0.12,
        spin: 0,
        mood: Math.floor(t / 3) % 3 === 2 ? "boost" : "happy",
        glow: 0,
        time: t,
        look: Math.sin(t * 2.2),
      });
    },
    true,
  );
  return <canvas ref={ref} aria-hidden style={{ width: size, height: size }} className={className} />;
}

export function ItemIcon({ kind, size = 44, className }: { kind: ObjKind; size?: number; className?: string }) {
  const ref = useCanvas(size, (ctx) => drawIcon(ctx, kind, size), false);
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
