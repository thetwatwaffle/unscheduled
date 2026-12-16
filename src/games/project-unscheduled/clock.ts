/**
 * The one gameplay clock. GameScene owns it: a fresh one per map, starting at 0
 * and advanced only while the game is actually being played (not paused, not in
 * hit-stop, not during the boss intro or a transition). Every cooldown, spawn
 * delay and gameplay timer reads this, never Phaser's scene or loop time.
 * No Phaser here.
 */
export interface Clock {
  /** Played time of this map, ms. */
  readonly now: number;
  /** Runs fn once, ms of played time from now. Timers die with the clock (a map change or restart). */
  after(ms: number, fn: () => void): void;
}

/** Longest step one frame may add, so a stalled tab never skips whole cooldowns. */
export const MAX_STEP_MS = 100;

export class GameClock implements Clock {
  now = 0;
  private timers: { at: number; fn: () => void }[] = [];

  /** Moves time on and runs every timer that came due, earliest first. */
  advance(deltaMs: number): void {
    if (!(deltaMs > 0)) return;
    this.now += Math.min(deltaMs, MAX_STEP_MS);
    if (this.timers.length === 0) return;
    const due = this.timers.filter((t) => t.at <= this.now).sort((a, b) => a.at - b.at);
    if (due.length === 0) return;
    this.timers = this.timers.filter((t) => t.at > this.now);
    // A callback may add timers of its own; they wait for a later step.
    for (const t of due) t.fn();
  }

  after(ms: number, fn: () => void): void {
    this.timers.push({ at: this.now + Math.max(0, ms), fn });
  }

  /** Drops every pending timer (the map is being torn down). */
  clear(): void {
    this.timers = [];
  }

  get pending(): number {
    return this.timers.length;
  }
}
