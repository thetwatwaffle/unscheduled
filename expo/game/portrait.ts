import type { Ctx2D } from "./canvas2d";
import { drawRunner } from "./render";

/** One runner standing or jogging on the spot, for the pickers and the result. */
export function drawPortrait(ctx: Ctx2D, look: string, w: number, h: number, time: number, jog: boolean) {
  drawRunner(ctx, look, {
    x: w / 2,
    y: h * 0.56,
    size: Math.min(w, h) * 0.27,
    run: jog ? time * 9 : 0,
    stride: jog ? 1 : 0,
    sx: 1,
    sy: 1,
    tilt: 0,
    spin: 0,
    mood: "happy",
    glow: 0,
    time,
    look: 0,
  });
}
