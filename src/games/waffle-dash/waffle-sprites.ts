import { onWaffleAssetUrls, waffleAssetUrl, waffleAssetsUnavailable, type WaffleDashFile } from "./assetUrls";
import { OUTFIT_ATLASES } from "./outfit-atlases";
import type { WaffleOpts } from "./render";

const CELL = 256;

interface Sheet { image?: HTMLImageElement; loaded: boolean; failed: boolean; readonly file: WaffleDashFile; readonly cells: number }
const base: Sheet = { loaded: false, failed: false, file: "waffle-scientist-atlas.png", cells: 6 };
const crusader: Sheet = { loaded: false, failed: false, file: "crusader_strip_7f.png", cells: 7 };
const outfits = new Map<string, Sheet>();
const listeners = new Set<() => void>();

export function onWaffleSpritesReady(redraw: () => void) {
  listeners.add(redraw);
  return () => { listeners.delete(redraw); };
}

/**
 * How many 256px cells a strip contains. A loaded image's width wins, so a 1536px sheet stays
 * on the six-pose path and a 1792px sheet takes the seven-pose path.
 */
export function stripCellCount(width: number, declared = 6): number {
  if (width > 0 && width % CELL === 0) return width / CELL;
  return declared;
}

/** The approved sheet's standing, running, boosted, stuck, dizzy and hit poses. */
export function waffleSpriteFrame(o: WaffleOpts) {
  if (o.mood === "ouch") return 5;
  if (o.mood === "dizzy") return 4;
  if (o.mood === "sticky") return 3;
  if (o.mood === "boost") return 2;
  return o.stride > 0.1 ? 1 : 0;
}

/**
 * Frame index for a strip. Six-cell sheets keep the approved poses. Seven-cell sheets use
 * standing, run_a, run_b, boosted, stuck, dizzy and hit, in that order.
 */
export function spriteStripFrame(o: WaffleOpts, cells: number): number {
  if (cells >= 7) {
    if (o.mood === "ouch") return 6;
    if (o.mood === "dizzy") return 5;
    if (o.mood === "sticky") return 4;
    if (o.mood === "boost") return 3;
    return o.stride > 0.1 ? (Math.sin(o.run) < 0 ? 2 : 1) : 0;
  }
  return waffleSpriteFrame(o);
}

/**
 * Six-cell sheets flip the single run pose (and the boost pose, which shares that cell range)
 * so the stride reads as two steps. Seven-cell sheets never flip: run_a and run_b are drawn
 * facing the same way, so a sword and shield stay in the hands they were painted in.
 */
export function spriteStripFlips(o: WaffleOpts, cells: number): boolean {
  if (cells >= 7) return false;
  const frame = waffleSpriteFrame(o);
  const moving = frame === 1 || frame === 2;
  return moving && Math.sin(o.run) < 0;
}

// The sheets are members-only: nothing loads until the page has this member's private addresses. When they
// arrive or are renewed, a sheet that failed gets another try and every portrait redraws.
onWaffleAssetUrls(() => {
  for (const sheet of [base, crusader, ...outfits.values()]) {
    if (sheet.failed) { sheet.failed = false; delete sheet.image; }
  }
  for (const redraw of listeners) redraw();
});

function load(sheet: Sheet) {
  if (sheet.image) return;
  const url = waffleAssetUrl(sheet.file);
  if (!url) return;
  sheet.image = new window.Image();
  sheet.image.onload = () => { sheet.loaded = true; for (const redraw of listeners) redraw(); };
  sheet.image.onerror = () => { sheet.failed = true; for (const redraw of listeners) redraw(); };
  sheet.image.src = url;
}

function drawSixFrame(ctx: CanvasRenderingContext2D, image: HTMLImageElement, o: WaffleOpts) {
  const frame = waffleSpriteFrame(o);
  const height = o.size * 2.5;
  const moving = frame === 1 || frame === 2;
  const bounce = moving ? Math.sin(o.run * 2) * o.size * 0.045 : 0;
  ctx.save();
  ctx.translate(o.x, o.y + bounce);
  ctx.rotate(o.tilt + o.spin);
  ctx.scale(o.sx * (spriteStripFlips(o, 6) ? -1 : 1), o.sy);
  ctx.drawImage(image, frame * CELL, 0, CELL, CELL, -height / 2, -height / 2, height, height);
  ctx.restore();
}

function drawSevenFrame(ctx: CanvasRenderingContext2D, image: HTMLImageElement, o: WaffleOpts) {
  const frame = spriteStripFrame(o, 7);
  const height = o.size * 2.5;
  const moving = frame === 1 || frame === 2;
  const bounce = moving ? Math.sin(o.run * 2) * o.size * 0.045 : 0;
  ctx.save();
  ctx.translate(o.x, o.y + bounce);
  ctx.rotate(o.tilt + o.spin);
  ctx.scale(o.sx * (spriteStripFlips(o, 7) ? -1 : 1), o.sy);
  ctx.drawImage(image, frame * CELL, 0, CELL, CELL, -height / 2, -height / 2, height, height);
  ctx.restore();
}

function drawFrame(ctx: CanvasRenderingContext2D, image: HTMLImageElement, o: WaffleOpts, cells: number) {
  const count = stripCellCount(image.naturalWidth || image.width, cells);
  if (count >= 7) {
    drawSevenFrame(ctx, image, o);
    return;
  }
  drawSixFrame(ctx, image, o);
}

/** Browser canvas only; retained vector artwork is the network-error fallback. */
export function drawWaffleSprite(ctx: CanvasRenderingContext2D, o: WaffleOpts) {
  if (typeof window === "undefined" || base.failed || waffleAssetsUnavailable()) return false;
  load(base);
  // Don't flash the old character while the approved sheet loads.
  if (base.loaded && base.image) drawFrame(ctx, base.image, o, base.cells);
  return true;
}

/** The Crusader's seven-pose sheet. False only when it cannot be shown, so the painter does not substitute another runner. */
export function drawCrusaderSprite(ctx: CanvasRenderingContext2D, o: WaffleOpts) {
  if (typeof window === "undefined" || crusader.failed || waffleAssetsUnavailable()) return false;
  load(crusader);
  if (crusader.loaded && crusader.image) drawFrame(ctx, crusader.image, o, crusader.cells);
  return true;
}

/** Draws a paid outfit's sheet. False while it loads or when it is missing, so the plain character shows instead. */
export function drawOutfitSprite(ctx: CanvasRenderingContext2D, look: string, o: WaffleOpts) {
  const source = OUTFIT_ATLASES[look];
  if (typeof window === "undefined" || !source) return false;
  let sheet = outfits.get(look);
  if (!sheet) { sheet = { loaded: false, failed: false, file: source, cells: 6 }; outfits.set(look, sheet); }
  if (sheet.failed) return false;
  load(sheet);
  if (!sheet.loaded || !sheet.image) return false;
  drawFrame(ctx, sheet.image, o, sheet.cells);
  return true;
}
