/** Touch input shared between the HUD (which owns the on-screen controls) and the game. No Phaser. */

export interface PadState {
  /** True once on-screen controls are in use. */
  active: boolean;
  /** Joystick, each -1..1. */
  x: number;
  y: number;
  /** FIRE is held. */
  fire: boolean;
  /** Set by a tap, cleared by the game when it has acted on it. */
  skill: boolean;
  use: boolean;
}

export const newPad = (): PadState => ({ active: false, x: 0, y: 0, fire: false, skill: false, use: false });

/** What the swap button does right now. */
export type UseLabel = "SWAP" | "PICK UP" | "BUY" | "OPEN";

/**
 * Joystick reading for a thumb at (dx, dy) from where it landed: nothing inside
 * the dead zone, then growing to full tilt at the ring's radius.
 */
export function stickVector(dx: number, dy: number, radius: number, deadZone = 0.18): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  const tilt = Math.min(1, len / radius);
  if (len === 0 || tilt < deadZone) return { x: 0, y: 0 };
  const scaled = (tilt - deadZone) / (1 - deadZone);
  return { x: (dx / len) * scaled, y: (dy / len) * scaled };
}
