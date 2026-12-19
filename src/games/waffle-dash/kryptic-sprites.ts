import { waffleAssetUrl } from "./assetUrls";
import data from "@/assets/games/kryptic-sprite-test.json";
import type { WaffleOpts } from "./render";

// Experiment parked at the owner's request; use the original painter everywhere.
export const KRYPTIC_SPRITE_TEST = false;
type Direction = "E" | "SE" | "S" | "SW" | "W" | "NW" | "N" | "NE";
const directions: Direction[] = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
const cardinal: Record<Direction, Direction> = { E: "E", SE: "S", S: "S", SW: "S", W: "W", NW: "N", N: "N", NE: "N" };
const animations: Record<string, { frames: string[]; fps: number; loop: boolean }> = data.animations;
const frames: Record<string, { x: number; y: number; w: number; h: number }> = data.frames;
let image: HTMLImageElement | undefined;
let loaded = false;
const listeners = new Set<() => void>();

/** Static portraits redraw once when the shared sheet finishes loading. */
export function onKrypticSpritesReady(redraw: () => void) {
  listeners.add(redraw);
  return () => { listeners.delete(redraw); };
}

export function krypticFrame(o: WaffleOpts) {
  const direction = o.facing === undefined ? "S" : (directions[(Math.round(o.facing / (Math.PI / 4)) % 8 + 8) % 8] ?? "S");
  const state = o.mood === "ouch" ? "hit" : o.mood === "dizzy" ? "dizzy" : o.mood === "sticky" ? "stuck" : o.mood === "boost" ? "boost" : o.stride > 0.1 ? "run" : "idle";
  const key = `${state}_${state === "hit" || state === "dizzy" || state === "stuck" ? cardinal[direction] : direction}`;
  const animation = animations[key];
  if (!animation) return undefined;
  const elapsed = Math.max(0, Math.floor(o.time * animation.fps));
  const index = animation.loop ? elapsed % animation.frames.length : Math.min(elapsed, animation.frames.length - 1);
  const name = animation.frames[index];
  return name ? { name, rect: frames[name] } : undefined;
}

/** Called only by canvas effects/race loops, never during React rendering. */
export function drawKrypticSprite(ctx: CanvasRenderingContext2D, o: WaffleOpts): boolean {
  if (!KRYPTIC_SPRITE_TEST || typeof window === "undefined") return false;
  if (!image) {
    const url = waffleAssetUrl("kryptic-sprite-test.png");
    if (!url) return false;
    image = new window.Image();
    image.onload = () => { loaded = true; for (const redraw of listeners) redraw(); };
    image.src = url;
  }
  if (!loaded) return false;
  const rect = krypticFrame(o)?.rect;
  if (!rect) return false;
  // Keep the existing runner's visual height and center; feet are anchored at (128, 250).
  const scale = o.size * 2.5 / 256;
  ctx.save();
  ctx.translate(o.x, o.y + o.size * 1.25);
  ctx.rotate(o.tilt + o.spin);
  ctx.scale(o.sx, o.sy);
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, -128 * scale, -250 * scale, rect.w * scale, rect.h * scale);
  ctx.restore();
  return true;
}