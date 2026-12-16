/** Screen effects that respect the player's "reduce motion" setting: no shake and no flash when it is on. */
import type * as Phaser from "phaser";

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function shake(scene: Phaser.Scene, ms: number, intensity: number): void {
  if (!reducedMotion()) scene.cameras.main.shake(ms, intensity);
}

export function flash(scene: Phaser.Scene, ms: number, r: number, g: number, b: number): void {
  if (!reducedMotion()) scene.cameras.main.flash(ms, r, g, b);
}
