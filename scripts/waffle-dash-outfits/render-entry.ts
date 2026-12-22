// Draws every roster outfit to picture sheets. Run by render.py in a headless browser; the sheets go to
// members-only storage, where only a pack's owner can fetch them. The drawing code here never ships to members.
import { DRESSED_CHARACTER_IDS, outfitPainter } from "./outfit-painters";
import { DRESS_SHEET as S, PREVIEW_CELL } from "../../src/games/waffle-dash/outfit-sheet-layout";
import { OUTFIT_SLOTS } from "../../src/games/waffle-dash/outfits";
import type { Mood, WaffleOpts } from "../../src/games/waffle-dash/render";

const TAU = Math.PI * 2;
/** Cloth sway repeats every 2π/13 s, so eight evenly spaced times loop without a jump. */
const SWAY = TAU / 13;

function frame(i: number): Pick<WaffleOpts, "run" | "stride" | "mood" | "time"> {
  const cycle = (k: number, stride: number, mood: Mood) => ({ run: ((k + 0.5) * TAU) / S.runFrames, stride, mood, time: 1 + (k / S.runFrames) * SWAY });
  if (i >= S.run && i < S.run + S.runFrames) return cycle(i - S.run, 1, "happy");
  if (i >= S.boost && i < S.boost + S.runFrames) return cycle(i - S.boost, 1.25, "boost");
  if (i >= S.sticky && i < S.sticky + S.stickyFrames) return { run: Math.PI / 2 + (i - S.sticky) * Math.PI, stride: 0.6, mood: "sticky", time: 1 };
  if (i === S.dizzy) return { run: 0, stride: 0, mood: "dizzy", time: 1 };
  if (i === S.ouch) return { run: 0, stride: 0, mood: "ouch", time: 1 };
  return { run: 0, stride: 0, mood: "happy", time: 1 };
}

function sheet(characterId: string, outfitId: string): string {
  const paint = outfitPainter(characterId, outfitId);
  if (!paint) throw new Error(`No outfit ${characterId}@${outfitId}`);
  const c = document.createElement("canvas");
  c.width = S.cols * S.cw;
  c.height = S.rows * S.ch;
  const ctx = c.getContext("2d")!;
  for (let i = 0; i <= S.ouch; i++) {
    ctx.save();
    ctx.translate((i % S.cols) * S.cw, Math.floor(i / S.cols) * S.ch);
    ctx.beginPath();
    ctx.rect(0, 0, S.cw, S.ch);
    ctx.clip();
    paint(ctx, { x: S.cw / 2, y: S.anchorY * S.scale, size: 30 * S.scale, sx: 1, sy: 1, tilt: 0, spin: 0, glow: 0, look: 0, ...frame(i) });
    ctx.restore();
  }
  return c.toDataURL("image/png");
}

function preview(characterId: string): string {
  const c = document.createElement("canvas");
  c.width = OUTFIT_SLOTS.length * PREVIEW_CELL;
  c.height = PREVIEW_CELL;
  const ctx = c.getContext("2d")!;
  OUTFIT_SLOTS.forEach((slot, i) => {
    const paint = outfitPainter(characterId, slot.id);
    if (!paint) throw new Error(`No outfit ${characterId}@${slot.id}`);
    ctx.save();
    ctx.translate(i * PREVIEW_CELL, 0);
    paint(ctx, { x: PREVIEW_CELL / 2, y: PREVIEW_CELL * 0.56, size: PREVIEW_CELL * 0.25, sx: 1, sy: 1, tilt: 0, spin: 0, glow: 0, look: 0, run: 0, stride: 0, mood: "happy", time: 1 });
    ctx.restore();
  });
  return c.toDataURL("image/png");
}

/** Six- or seven-pose sheets (Classic Waffle, Crusader): the first cell of each outfit, enlarged. */
async function previewFromSheets(urls: string[]): Promise<string> {
  const c = document.createElement("canvas");
  c.width = urls.length * PREVIEW_CELL;
  c.height = PREVIEW_CELL;
  const ctx = c.getContext("2d")!;
  for (const [i, url] of urls.entries()) {
    const img = new Image();
    img.src = url;
    await img.decode();
    ctx.drawImage(img, 0, 0, img.naturalHeight, img.naturalHeight, i * PREVIEW_CELL, 0, PREVIEW_CELL, PREVIEW_CELL);
  }
  return c.toDataURL("image/png");
}

Object.assign(window, { outfitRender: { characters: DRESSED_CHARACTER_IDS, outfits: OUTFIT_SLOTS.map((o) => o.id), sheet, preview, previewFromSheets } });
