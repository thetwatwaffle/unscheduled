// A finished race as a list of the buttons held at every simulation step. Pure and DOM-free: the browser
// records it while the member races and the site plays it back through the same engine, so a saved time
// is the time the site worked out itself, never one the browser claimed.
import { createGame, HARD_LIMIT, step, STEPS_PER_SEC, type GameState, type Input } from "./engine";

/** No race outlasts HARD_LIMIT, so a longer list is never a real run. */
export const MAX_LOG_STEPS = (HARD_LIMIT + 2) * STEPS_PER_SEC;
const BYTES_PER_STEP = 3;
/** Longest accepted text form of a run (base64 of MAX_LOG_STEPS steps). */
export const MAX_LOG_CHARS = Math.ceil((MAX_LOG_STEPS * BYTES_PER_STEP) / 3) * 4;
const BOOST = 1;
const BACON = 2;

const hundredths = (v: number, lo: number) => Math.round(Math.max(lo, Math.min(1, Number.isFinite(v) ? v : 0)) * 100);

/**
 * Steering and braking rounded to hundredths. The race is stepped with exactly these values, so the
 * site's playback sees the same numbers the member's device did.
 */
function fromBytes(steer: number, brake: number, flags: number): Input {
  return { x: (steer - 100) / 100, brake: brake / 100, boost: (flags & BOOST) !== 0, bacon: (flags & BACON) !== 0 };
}

/** Records one race. `record` returns the input the engine must be stepped with. */
export class RunLog {
  private readonly bytes = new Uint8Array(MAX_LOG_STEPS * BYTES_PER_STEP);
  private steps = 0;
  private overflow = false;

  record(x: number, brake: number, boost: boolean, bacon: boolean): Input {
    const steer = hundredths(x, -1) + 100;
    const slow = hundredths(brake, 0);
    const flags = (boost ? BOOST : 0) | (bacon ? BACON : 0);
    if (this.steps >= MAX_LOG_STEPS) this.overflow = true;
    else {
      const at = this.steps * BYTES_PER_STEP;
      this.bytes[at] = steer;
      this.bytes[at + 1] = slow;
      this.bytes[at + 2] = flags;
      this.steps++;
    }
    return fromBytes(steer, slow, flags);
  }

  /** How many live steps have been recorded so far. */
  get length(): number {
    return this.steps;
  }

  /** Steps `from` up to `to` as text, for passing a race in progress on to watchers. Empty when there are none. */
  encodeRange(from: number, to: number = this.steps): string {
    const start = Math.max(0, Math.min(from, this.steps));
    const end = Math.max(start, Math.min(to, this.steps));
    const part = this.bytes.subarray(start * BYTES_PER_STEP, end * BYTES_PER_STEP);
    let binary = "";
    for (let i = 0; i < part.length; i += 8190) binary += String.fromCharCode(...part.subarray(i, i + 8190));
    return btoa(binary);
  }

  /** The run as text, or null when it could not be recorded in full. */
  encode(): string | null {
    if (this.overflow || this.steps === 0) return null;
    const used = this.bytes.subarray(0, this.steps * BYTES_PER_STEP);
    let binary = "";
    for (let i = 0; i < used.length; i += 8190) binary += String.fromCharCode(...used.subarray(i, i + 8190));
    return btoa(binary);
  }
}

/** The finish time once a step has ended the race, else null. */
const finishedMs = (game: GameState): number | null => (game.status === "finished" ? game.finishMs : null);

export interface ReplayResult {
  timeMs: number;
  steps: number;
}

/**
 * Plays a recorded run back on the given track. Null unless the text is well formed and the run
 * really reaches the finish line with nothing left over.
 */
export function replayRun(trackId: string, log: string): ReplayResult | null {
  if (typeof log !== "string" || log.length === 0 || log.length > MAX_LOG_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(log)) return null;
  let binary: string;
  try {
    binary = atob(log);
  } catch {
    return null;
  }
  if (binary.length === 0 || binary.length % BYTES_PER_STEP !== 0) return null;
  const count = binary.length / BYTES_PER_STEP;
  if (count > MAX_LOG_STEPS) return null;
  const game = createGame({ trackId });
  const idle: Input = { x: 0, brake: 0, boost: false, bacon: false };
  for (let guard = 0; game.status === "countdown" && guard < 100 * STEPS_PER_SEC; guard++) step(game, idle);
  if (game.status !== "running") return null;
  for (let i = 0; i < count; i++) {
    const at = i * BYTES_PER_STEP;
    const steer = binary.charCodeAt(at);
    const brake = binary.charCodeAt(at + 1);
    const flags = binary.charCodeAt(at + 2);
    if (steer > 200 || brake > 100 || flags > (BOOST | BACON)) return null;
    step(game, fromBytes(steer, brake, flags));
    game.events.length = 0;
    // The finish must be the very last step: a real recording stops there.
    const done = finishedMs(game);
    if (done !== null) return i === count - 1 ? { timeMs: done, steps: count } : null;
  }
  return null;
}

/**
 * A race still being run, as a watcher receives it: pieces of the racer's recording arrive in order and the
 * watcher's own engine plays them. Looks only; times always come from the site's own replay.
 */
export class StepStream {
  private readonly bytes = new Uint8Array(MAX_LOG_STEPS * BYTES_PER_STEP);
  private steps = 0;

  /** Steps known so far, without gaps from the start. */
  get length(): number {
    return this.steps;
  }

  /**
   * Adds a piece that starts at step `from`. "gap" means earlier steps are missing, so the piece was not
   * used and the whole race so far must be asked for; "bad" means the piece is not a recording.
   */
  accept(from: number, text: string): "ok" | "gap" | "bad" {
    if (!Number.isInteger(from) || from < 0 || typeof text !== "string" || text.length > MAX_LOG_CHARS || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return "bad";
    let binary: string;
    try {
      binary = atob(text);
    } catch {
      return "bad";
    }
    if (binary.length % BYTES_PER_STEP !== 0) return "bad";
    const count = binary.length / BYTES_PER_STEP;
    if (from + count > MAX_LOG_STEPS) return "bad";
    if (from > this.steps) return "gap";
    for (let i = this.steps - from; i < count; i++) {
      const at = i * BYTES_PER_STEP;
      const steer = binary.charCodeAt(at);
      const brake = binary.charCodeAt(at + 1);
      const flags = binary.charCodeAt(at + 2);
      if (steer > 200 || brake > 100 || flags > (BOOST | BACON)) return "bad";
      const to = this.steps * BYTES_PER_STEP;
      this.bytes[to] = steer;
      this.bytes[to + 1] = brake;
      this.bytes[to + 2] = flags;
      this.steps++;
    }
    return "ok";
  }

  /** The buttons held at one known step. */
  inputAt(index: number): Input {
    const at = index * BYTES_PER_STEP;
    return fromBytes(this.bytes[at] ?? 100, this.bytes[at + 1] ?? 0, this.bytes[at + 2] ?? 0);
  }
}
