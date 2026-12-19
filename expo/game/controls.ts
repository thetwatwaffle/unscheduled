// Pure input helpers shared by the touch joystick, the keyboard and the action buttons. No DOM.
import { STEPS_PER_SEC } from "./engine";

/** A Boost or Bacon press stays live this long, so a tap a moment too early still counts. */
export const ACTION_BUFFER_STEPS = Math.round(0.25 * STEPS_PER_SEC);
export const JOY_DEADZONE = 0.12;

/** Remembers a button press for a few simulation steps. Counts whole steps, like the engine. */
export class ActionBuffer {
  private left = 0;

  press(): void {
    this.left = ACTION_BUFFER_STEPS;
  }

  clear(): void {
    this.left = 0;
  }

  /** Call once per simulation step: true while a recent press is still waiting to be used. */
  take(): boolean {
    if (this.left <= 0) return false;
    this.left--;
    return true;
  }
}

export interface JoyVector {
  /** Knob offset in pixels, clamped to the base radius. */
  kx: number;
  ky: number;
  /** Steering -1..1 with the dead zone removed, so it ramps up smoothly from zero. */
  x: number;
  /** Pull-back 0..1 (dragging toward the player brakes). */
  y: number;
}

export function joystickVector(dx: number, dy: number, radius: number, out: JoyVector): JoyVector {
  const r = radius > 0 ? radius : 1;
  let kx = Number.isFinite(dx) ? dx : 0;
  let ky = Number.isFinite(dy) ? dy : 0;
  const len = Math.hypot(kx, ky);
  if (len > r) {
    kx = (kx / len) * r;
    ky = (ky / len) * r;
  }
  const nx = kx / r;
  const ax = Math.abs(nx);
  out.kx = kx;
  out.ky = ky;
  out.x = ax <= JOY_DEADZONE ? 0 : (Math.sign(nx) * (ax - JOY_DEADZONE)) / (1 - JOY_DEADZONE);
  out.y = ky / r;
  return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Keyboard and joystick steering combined into one -1..1 value. */
export const steerInput = (left: boolean, right: boolean, jx: number) =>
  clamp((right ? 1 : 0) - (left ? 1 : 0) + jx, -1, 1);

/** Keyboard and joystick braking combined into one 0..1 value. */
export const brakeInput = (down: boolean, jy: number) =>
  Math.max(down ? 1 : 0, jy > 0.3 ? clamp((jy - 0.3) / 0.6, 0, 1) : 0);
