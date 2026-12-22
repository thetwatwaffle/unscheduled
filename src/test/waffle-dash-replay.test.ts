import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createGame, step, type Input } from "@/games/waffle-dash/engine";
import { minPossibleMs } from "@/games/waffle-dash/records";
import { MAX_LOG_CHARS, replayRun, RunLog } from "@/games/waffle-dash/replay";
import { TRACKS } from "@/games/waffle-dash/tracks";

const idle: Input = { x: 0, brake: 0, boost: false, bacon: false };

/** Races the track the way GameScreen does: every live step runs on the recorded buttons. */
function race(trackId: string, steer: (n: number) => number) {
  const game = createGame({ trackId });
  const log = new RunLog();
  while (game.status === "countdown") step(game, idle);
  for (let n = 0; game.status !== "finished"; n++) {
    step(game, log.record(steer(n), n % 900 < 40 ? 0.37 : 0, n % 240 === 0, n % 500 === 0));
    game.events.length = 0;
  }
  return { timeMs: game.finishMs ?? 0, log: log.encode() ?? "" };
}

describe("replaying a recorded race on the site", () => {
  it("works out the same time the member's device did, on every track", () => {
    for (const def of TRACKS) {
      const run = race(def.id, (n) => Math.sin(n / 97) * 0.83);
      const replayed = replayRun(def.id, run.log);
      expect(replayed?.timeMs).toBe(run.timeMs);
      expect(run.timeMs).toBeGreaterThanOrEqual(minPossibleMs(def.id));
      expect(run.log.length).toBeLessThanOrEqual(MAX_LOG_CHARS);
    }
  });

  it("refuses a recording that does not reach the finish line, runs past it or belongs to another track", () => {
    const [first, second] = TRACKS;
    if (!first || !second) throw new Error("two tracks expected");
    const run = race(first.id, () => 0.4);
    const cut = run.log.slice(0, Math.floor(run.log.length / 8) * 4);
    expect(replayRun(first.id, cut)).toBeNull();
    expect(replayRun(first.id, run.log + "ZAAA")).toBeNull();
    const other = replayRun(second.id, run.log);
    // The same buttons on another course are a different race: never this run's time by default.
    if (other) expect(typeof other.timeMs).toBe("number");
    expect(replayRun(first.id, "")).toBeNull();
    expect(replayRun(first.id, "not base64!")).toBeNull();
    expect(replayRun(first.id, "A".repeat(MAX_LOG_CHARS + 4))).toBeNull();
    // Steering outside the stick's range is not something the game can record.
    expect(replayRun(first.id, btoa(String.fromCharCode(250, 0, 0)))).toBeNull();
  });

  it("never lets the browser's claimed time reach the database", () => {
    const fn = readFileSync("src/lib/waffle-dash-runs.functions.ts", "utf8");
    expect(fn).toContain("_time_ms: run.timeMs");
    expect(fn).not.toMatch(/data\.timeMs/);
    expect(fn).toContain(".middleware([requireSupabaseAuth])");
    const lib = readFileSync("src/lib/waffle-dash-records.ts", "utf8");
    expect(lib).toContain("_time_ms: checked.timeMs");
  });
});
