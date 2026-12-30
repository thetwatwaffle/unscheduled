/** What the player is asking for right now. Touch, keyboard and mouse all write here; the game reads it. */
export type Tap = "roll" | "swap";
export class Controls {
  /** Touch stick, -1 to 1. */
  stickX = 0;
  stickY = 0;
  fireHeld = false;
  mouseHeld = false;
  /** Pointer place inside the game, as fractions of its size; null until a mouse is used. */
  mouse: { x: number; y: number } | null = null;
  touch = false;
  private readonly keys = new Set<string>();
  private readonly taps = new Set<Tap>();

  keyDown(code: string): void {
    if (this.keys.has(code)) return;
    this.keys.add(code);
    if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyK") this.tap("roll");
    if (code === "KeyQ" || code === "KeyE") this.tap("swap");
  }
  keyUp(code: string): void {
    this.keys.delete(code);
  }
  tap(what: Tap): void {
    this.taps.add(what);
  }
  /** True once per tap. */
  take(what: Tap): boolean {
    return this.taps.delete(what);
  }
  /** Direction asked for, never longer than 1. */
  move(): { x: number; y: number } {
    const on = (...codes: string[]): number => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const x = this.stickX + on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft");
    const y = this.stickY + on("KeyS", "ArrowDown") - on("KeyW", "ArrowUp");
    const l = Math.hypot(x, y);
    return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  get firing(): boolean {
    return this.fireHeld || this.mouseHeld || this.keys.has("Space") || this.keys.has("KeyJ");
  }
  /** Let go of everything, e.g. when the game pauses. */
  reset(): void {
    this.stickX = this.stickY = 0;
    this.fireHeld = this.mouseHeld = false;
    this.keys.clear();
    this.taps.clear();
  }
}
/** Keys the game uses, so the page can stop them scrolling. */
export const GAME_KEYS: ReadonlySet<string> = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyQ",
  "KeyE",
  "KeyJ",
  "KeyK",
  "Space",
  "ShiftLeft",
  "ShiftRight",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);
