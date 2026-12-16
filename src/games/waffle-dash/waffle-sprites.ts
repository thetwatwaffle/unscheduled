import atlas from "@/assets/games/waffle-scientist-atlas.png.asset.json";
import type { WaffleOpts } from "./render";

let image: HTMLImageElement | undefined;
let loaded = false;
let failed = false;
const listeners = new Set<() => void>();

export function onWaffleSpritesReady(redraw: () => void) {
  listeners.add(redraw);
  return () => { listeners.delete(redraw); };
}

/** The approved sheet's standing, running, boosted, stuck, dizzy and hit poses. */
export function waffleSpriteFrame(o: WaffleOpts) {
  if (o.mood === "ouch") return 5;
  if (o.mood === "dizzy") return 4;
  if (o.mood === "sticky") return 3;
  if (o.mood === "boost") return 2;
  return o.stride > 0.1 ? 1 : 0;
}

/** Browser canvas only; retained vector artwork is the network-error fallback. */
export function drawWaffleSprite(ctx: CanvasRenderingContext2D, o: WaffleOpts) {
  if (typeof window === "undefined" || failed) return false;
  if (!image) {
    image = new window.Image();
    image.onload = () => { loaded = true; for (const redraw of listeners) redraw(); };
    image.onerror = () => { failed = true; for (const redraw of listeners) redraw(); };
    image.src = atlas.url;
  }
  // Don't flash the old character while the approved sheet loads.
  if (!loaded) return true;
  const frame = waffleSpriteFrame(o);
  const height = o.size * 2.5;
  const moving = frame === 1 || frame === 2;
  const bounce = moving ? Math.sin(o.run * 2) * o.size * 0.045 : 0;
  ctx.save();
  ctx.translate(o.x, o.y + bounce);
  ctx.rotate(o.tilt + o.spin);
  ctx.scale(o.sx * (moving && Math.sin(o.run) < 0 ? -1 : 1), o.sy);
  ctx.drawImage(image, frame * 256, 0, 256, 256, -height / 2, -height / 2, height, height);
  ctx.restore();
  return true;
}