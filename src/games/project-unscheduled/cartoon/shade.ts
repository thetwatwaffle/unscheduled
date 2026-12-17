/**
 * Cartoon cel bands and ink contours on raw pixels. No Phaser: the tile grid and the
 * character sheets both run through here, and the tests check the bands without a canvas.
 */
import { LOOK } from "../config";

export interface FrameBox { x: number; y: number; w: number; h: number }

/** Luma gap that counts as a drawn edge. Below this, smooth shading stays smooth. */
export const INK_DELTA = 56;
const CLEAR = 8;
const ALREADY_INK = 28;

export type CelBand = 0 | 1 | 2;

/** Upper-left light, split into shadow / mid / highlight. nx and ny are 0..1 inside one frame. */
export function celBand(nx: number, ny: number): CelBand {
  const light = (1 - nx) * 0.58 + (1 - ny) * 0.42;
  if (light >= LOOK.cel.highlightAt) return 2;
  if (light >= LOOK.cel.midAt) return 1;
  return 0;
}

const clamp = (n: number): number => (n < 0 ? 0 : n > 255 ? 255 : Math.round(n));

/**
 * Paints three-band cel light into each frame, then (when asked) a black contour on strong
 * edges. The contour is measured before the bands, so the band boundary itself is not inked.
 */
export function shadeFrames(data: Uint8ClampedArray, width: number, frames: readonly FrameBox[], ink: boolean): void {
  for (const frame of frames) {
    if (frame.w <= 0 || frame.h <= 0) continue;
    const mask = ink ? edgeMask(data, width, frame) : null;
    const gains = LOOK.cel.gains;
    for (let y = 0; y < frame.h; y++) {
      const ny = frame.h <= 1 ? 0 : y / (frame.h - 1);
      for (let x = 0; x < frame.w; x++) {
        const i = ((frame.y + y) * width + (frame.x + x)) * 4;
        const a = data[i + 3] ?? 0;
        if (a < CLEAR) continue;
        if (mask?.[y * frame.w + x]) {
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          continue;
        }
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        if (0.299 * r + 0.587 * g + 0.114 * b < ALREADY_INK) continue;
        const nx = frame.w <= 1 ? 0 : x / (frame.w - 1);
        const gain = gains[celBand(nx, ny)] ?? 1;
        data[i] = clamp(r * gain);
        data[i + 1] = clamp(g * gain);
        data[i + 2] = clamp(b * gain);
      }
    }
  }
}

/** Darker side of a strong step, grown by one pixel so the line reads about two pixels wide. */
function edgeMask(data: Uint8ClampedArray, width: number, frame: FrameBox): Uint8Array {
  const { x: fx, y: fy, w, h } = frame;
  const luma = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((fy + y) * width + (fx + x)) * 4;
      luma[y * w + x] = 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
    }
  }
  const mark = new Uint8Array(w * h);
  const at = (x: number, y: number) => luma[y * w + x] ?? 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = at(x, y);
      const darker =
        (x > 0 && l + INK_DELTA <= at(x - 1, y)) ||
        (x + 1 < w && l + INK_DELTA <= at(x + 1, y)) ||
        (y > 0 && l + INK_DELTA <= at(x, y - 1)) ||
        (y + 1 < h && l + INK_DELTA <= at(x, y + 1));
      if (darker) mark[y * w + x] = 1;
    }
  }
  const grown = mark.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mark[y * w + x]) continue;
      if (x > 0) grown[y * w + x - 1] = 1;
      if (x + 1 < w) grown[y * w + x + 1] = 1;
      if (y > 0) grown[(y - 1) * w + x] = 1;
      if (y + 1 < h) grown[(y + 1) * w + x] = 1;
    }
  }
  return grown;
}

const copyPx = (data: Uint8ClampedArray, from: number, to: number): void => {
  data[to] = data[from] ?? 0;
  data[to + 1] = data[from + 1] ?? 0;
  data[to + 2] = data[from + 2] ?? 0;
  data[to + 3] = data[from + 3] ?? 0;
};

/**
 * Cel and ink each tile of a padded grid, then repeat the new edge pixels into the padding
 * so smooth filtering still cannot pull in the tile next door.
 */
export function styleTileGrid(data: Uint8ClampedArray, width: number, tile: number, pad: number, count: number, cols: number): void {
  const step = tile + pad * 2;
  for (let i = 0; i < count; i++) {
    const dx = (i % cols) * step + pad;
    const dy = Math.floor(i / cols) * step + pad;
    shadeFrames(data, width, [{ x: dx, y: dy, w: tile, h: tile }], true);
    stampPadding(data, width, dx, dy, tile, pad);
  }
}

function stampPadding(data: Uint8ClampedArray, width: number, dx: number, dy: number, tile: number, pad: number): void {
  for (let y = 0; y < tile; y++) {
    const row = dy + y;
    const left = (row * width + dx) * 4;
    const right = (row * width + dx + tile - 1) * 4;
    for (let p = 1; p <= pad; p++) {
      copyPx(data, left, (row * width + dx - p) * 4);
      copyPx(data, right, (row * width + dx + tile - 1 + p) * 4);
    }
  }
  for (let x = -pad; x < tile + pad; x++) {
    const col = dx + Math.min(tile - 1, Math.max(0, x));
    const top = (dy * width + col) * 4;
    const bottom = ((dy + tile - 1) * width + col) * 4;
    for (let p = 1; p <= pad; p++) {
      copyPx(data, top, ((dy - p) * width + dx + x) * 4);
      copyPx(data, bottom, ((dy + tile - 1 + p) * width + dx + x) * 4);
    }
  }
}

/** Chebyshev ring of `px` around a sprite: a closed black contour with no corner gaps. */
export function outlineOffsets(px: number): [number, number][] {
  const offsets: [number, number][] = [];
  for (const y of [-px, 0, px]) {
    for (const x of [-px, 0, px]) {
      if (x !== 0 || y !== 0) offsets.push([x, y]);
    }
  }
  return offsets;
}
