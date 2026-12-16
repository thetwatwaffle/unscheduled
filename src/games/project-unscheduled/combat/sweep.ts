/** How finely a fast bullet's path is checked. No Phaser. */

/** A bullet is tested every this many pixels of the distance it covered in a frame, so it can never jump over a target or a thin wall. */
export const SWEEP_STEP = 12;

/** How many pieces a frame's travel is cut into (at least one). */
export function sweepSteps(distance: number): number {
  return Math.max(1, Math.ceil(distance / SWEEP_STEP));
}
