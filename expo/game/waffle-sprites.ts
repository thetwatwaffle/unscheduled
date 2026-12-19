// The picture-sheet runners (Classic Waffle and Crusader) on the phone. The sheets ship inside
// the app; `setSpriteSheet` hands them over once they have loaded.
import type { SkImage } from "@shopify/react-native-skia";

import type { Ctx2D } from "./canvas2d";
import type { WaffleOpts } from "./render";

const CELL = 256;
const sheets: { waffle: SkImage | null; crusader: SkImage | null } = { waffle: null, crusader: null };

export function setSpriteSheet(key: "waffle" | "crusader", image: SkImage | null) {
  sheets[key] = image;
}

export function waffleSpriteFrame(o: WaffleOpts) {
  if (o.mood === "ouch") return 5;
  if (o.mood === "dizzy") return 4;
  if (o.mood === "sticky") return 3;
  if (o.mood === "boost") return 2;
  return o.stride > 0.1 ? 1 : 0;
}

/** Six-pose sheets flip one running pose; seven-pose sheets carry two and never flip. */
function frameOf(o: WaffleOpts, cells: number): { frame: number; flip: boolean; moving: boolean } {
  if (cells >= 7) {
    if (o.mood === "ouch") return { frame: 6, flip: false, moving: false };
    if (o.mood === "dizzy") return { frame: 5, flip: false, moving: false };
    if (o.mood === "sticky") return { frame: 4, flip: false, moving: false };
    if (o.mood === "boost") return { frame: 3, flip: false, moving: false };
    const run = o.stride > 0.1;
    return { frame: run ? (Math.sin(o.run) < 0 ? 2 : 1) : 0, flip: false, moving: run };
  }
  const frame = waffleSpriteFrame(o);
  const moving = frame === 1 || frame === 2;
  return { frame, flip: moving && Math.sin(o.run) < 0, moving };
}

function drawFrame(ctx: Ctx2D, image: SkImage, o: WaffleOpts) {
  const cells = Math.max(1, Math.round(image.width() / CELL));
  const { frame, flip, moving } = frameOf(o, cells);
  const height = o.size * 2.5;
  const bounce = moving ? Math.sin(o.run * 2) * o.size * 0.045 : 0;
  ctx.save();
  ctx.translate(o.x, o.y + bounce);
  ctx.rotate(o.tilt + o.spin);
  ctx.scale(o.sx * (flip ? -1 : 1), o.sy);
  ctx.drawImage(image, frame * CELL, 0, CELL, CELL, -height / 2, -height / 2, height, height);
  ctx.restore();
}

/** False until the sheet is ready, so the drawn waffle stands in. */
export function drawWaffleSprite(ctx: Ctx2D, o: WaffleOpts) {
  if (!sheets.waffle) return false;
  drawFrame(ctx, sheets.waffle, o);
  return true;
}

export function drawCrusaderSprite(ctx: Ctx2D, o: WaffleOpts) {
  if (!sheets.crusader) return false;
  drawFrame(ctx, sheets.crusader, o);
  return true;
}

/** Outfits are not part of the phone game yet. */
export function drawOutfitSprite(_ctx: Ctx2D, _look: string, _o: WaffleOpts) {
  return false;
}
