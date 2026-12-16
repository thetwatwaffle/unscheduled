import atlas from "@/assets/games/waffle-scientist-atlas.png.asset.json";
import { OUTFIT_ATLASES } from "./outfit-atlases";
import type { WaffleOpts } from "./render";

interface Sheet { image?: HTMLImageElement; loaded: boolean; failed: boolean; readonly url: string }
const base: Sheet = { loaded: false, failed: false, url: atlas.url };
const outfits = new Map<string, Sheet>();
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

function load(sheet: Sheet) {
  if (sheet.image) return;
  sheet.image = new window.Image();
  sheet.image.onload = () => { sheet.loaded = true; for (const redraw of listeners) redraw(); };
  sheet.image.onerror = () => { sheet.failed = true; for (const redraw of listeners) redraw(); };
  sheet.image.src = sheet.url;
}

function drawFrame(ctx: CanvasRenderingContext2D, image: HTMLImageElement, o: WaffleOpts) {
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
}

/** Browser canvas only; retained vector artwork is the network-error fallback. */
export function drawWaffleSprite(ctx: CanvasRenderingContext2D, o: WaffleOpts) {
  if (typeof window === "undefined" || base.failed) return false;
  load(base);
  // Don't flash the old character while the approved sheet loads.
  if (base.loaded && base.image) drawFrame(ctx, base.image, o);
  return true;
}

/** Draws a paid outfit's sheet. False while it loads or when it is missing, so the plain character shows instead. */
export function drawOutfitSprite(ctx: CanvasRenderingContext2D, look: string, o: WaffleOpts) {
  const source = OUTFIT_ATLASES[look];
  if (typeof window === "undefined" || !source) return false;
  let sheet = outfits.get(look);
  if (!sheet) { sheet = { loaded: false, failed: false, url: source.url }; outfits.set(look, sheet); }
  if (sheet.failed) return false;
  load(sheet);
  if (!sheet.loaded || !sheet.image) return false;
  drawFrame(ctx, sheet.image, o);
  return true;
}
