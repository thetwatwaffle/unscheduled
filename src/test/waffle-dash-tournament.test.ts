import { describe, expect, it } from "vitest";
import { createGame, step, STEPS_PER_SEC } from "@/games/waffle-dash/engine";
import { replayRun, RunLog, StepStream } from "@/games/waffle-dash/replay";
import { entrantLook, nextRacer, outfitsOnShow, parseTournament, RACES_EACH, racesLeft, standings, type Entrant } from "@/games/waffle-dash/tournament";

const racer = (position: number, over: Partial<Entrant> = {}): Entrant => ({
  position, name: `Racer ${position}`, characterId: null, outfitId: null, racesUsed: 0, timesMs: [], bestMs: null, bestAt: null, done: false, racing: false, current: false, me: false, ...over,
});

describe("tournament leaderboard", () => {
  it("gives every racer three races", () => {
    expect(RACES_EACH).toBe(3);
    expect(racesLeft(racer(1, { racesUsed: 1 }))).toBe(2);
    expect(racesLeft(racer(1, { racesUsed: 3, done: true }))).toBe(0);
  });

  it("puts the shortest best time first and the longest last", () => {
    const board = standings([
      racer(1, { bestMs: 45_000, bestAt: "2026-12-28T10:00:00Z" }),
      racer(2, { bestMs: 39_500, bestAt: "2026-12-28T10:05:00Z" }),
      racer(3, { bestMs: 52_100, bestAt: "2026-12-28T10:10:00Z" }),
    ]);
    expect(board.map((s) => [s.place, s.entrant.position])).toEqual([[1, 2], [2, 1], [3, 3]]);
  });

  it("lists racers without a time after everyone who has one, without a place", () => {
    const board = standings([racer(1), racer(2, { bestMs: 50_000, bestAt: "a" }), racer(3)]);
    expect(board.map((s) => [s.place, s.entrant.position])).toEqual([[1, 2], [null, 1], [null, 3]]);
  });

  it("breaks equal times in favour of whoever set theirs first", () => {
    const board = standings([racer(1, { bestMs: 40_000, bestAt: "2026-12-28T10:09:00Z" }), racer(2, { bestMs: 40_000, bestAt: "2026-12-28T10:01:00Z" })]);
    expect(board.map((s) => s.entrant.position)).toEqual([2, 1]);
  });

  it("names the next racer on the list after the current one", () => {
    const t = parseTournament({ id: "t", title: "Raffle", track_id: "breakfast-table", status: "running", host_name: "H", is_host: false, can_watch: true, entrants: [
      { position: 1, name: "A", races_used: 3, done: true, times_ms: [41000] , best_time_ms: 41000 },
      { position: 2, name: "B", races_used: 1, current: true, racing: true },
      { position: 4, name: "C" },
    ] });
    expect(t).not.toBeNull();
    expect(nextRacer(t!)?.name).toBe("C");
  });

  it("refuses a reply for an unknown track", () => {
    expect(parseTournament({ id: "t", status: "open", track_id: "nope", entrants: [] })).toBeNull();
  });
});

describe("live race feed", () => {
  const record = (n: number) => {
    const log = new RunLog();
    for (let i = 0; i < n; i++) log.record((i % 5) / 5 - 0.4, i % 7 === 0 ? 0.5 : 0, i === 3, i === 9);
    return log;
  };

  it("replays the pieces a racer sends exactly, in order", () => {
    const log = record(40);
    const stream = new StepStream();
    expect(stream.accept(0, log.encodeRange(0, 15))).toBe("ok");
    expect(stream.accept(15, log.encodeRange(15, 40))).toBe("ok");
    expect(stream.length).toBe(40);
    const whole = new StepStream();
    whole.accept(0, log.encodeRange(0));
    for (let i = 0; i < 40; i++) expect(stream.inputAt(i)).toEqual(whole.inputAt(i));
    expect(stream.inputAt(3).boost).toBe(true);
    expect(stream.inputAt(9).bacon).toBe(true);
  });

  it("reports a gap instead of skipping steps, and a full resend heals it", () => {
    const log = record(30);
    const stream = new StepStream();
    stream.accept(0, log.encodeRange(0, 10));
    expect(stream.accept(20, log.encodeRange(20, 30))).toBe("gap");
    expect(stream.length).toBe(10);
    expect(stream.accept(0, log.encodeRange(0, 30))).toBe("ok");
    expect(stream.length).toBe(30);
  });

  it("ignores steps it already has and refuses anything that is not a recording", () => {
    const log = record(12);
    const stream = new StepStream();
    stream.accept(0, log.encodeRange(0, 12));
    expect(stream.accept(4, log.encodeRange(4, 12))).toBe("ok");
    expect(stream.length).toBe(12);
    expect(stream.accept(12, "!!!")).toBe("bad");
    expect(stream.accept(12, btoa("ab"))).toBe("bad");
    expect(stream.accept(12, btoa(String.fromCharCode(255, 0, 0)))).toBe("bad");
  });

  it("shows watchers the same race, to the millisecond, that the site times", () => {
    const idle = { x: 0, brake: 0, boost: false, bacon: false };
    const racer = createGame({ trackId: "breakfast-table" });
    while (racer.status === "countdown") step(racer, idle);
    const log = new RunLog();
    const watcher = createGame({ trackId: "breakfast-table" });
    while (watcher.status === "countdown") step(watcher, idle);
    const stream = new StepStream();
    let sent = 0;
    let played = 0;
    for (let i = 0; racer.status === "running" && i < 70 * STEPS_PER_SEC; i++) {
      step(racer, log.record(Math.sin(i / 40) * 0.6, 0, i % 240 === 0, i % 600 === 0));
      racer.events.length = 0;
      // a piece goes out four times a second, as in a live race
      if (i % 30 === 29 || racer.status !== "running") {
        expect(stream.accept(sent, log.encodeRange(sent))).toBe("ok");
        sent = log.length;
        while (played < stream.length) { step(watcher, stream.inputAt(played++)); watcher.events.length = 0; }
      }
    }
    expect(racer.status).toBe("finished");
    expect(watcher.status).toBe("finished");
    expect(watcher.finishMs).toBe(racer.finishMs);
    expect(replayRun("breakfast-table", log.encode() ?? "")?.timeMs).toBe(racer.finishMs);
  });
});

describe("paid outfits in a tournament", () => {
  it("shows a racer in the outfit the site recorded for them", () => {
    expect(entrantLook(racer(1, { characterId: "kryptic", outfitId: "xmas" }))).toBe("kryptic@xmas");
    expect(entrantLook(racer(1, { characterId: "kryptic" }))).toBe("kryptic");
    expect(entrantLook(racer(1, { characterId: "kryptic", outfitId: "not-an-outfit" }))).toBe("kryptic");
  });

  it("asks for other racers' outfit pictures only while the tournament runs", () => {
    const entrants = [racer(1, { characterId: "kryptic", outfitId: "xmas" }), racer(2, { characterId: "kryptic", outfitId: "xmas" }), racer(3, { characterId: "syrup" })];
    expect(outfitsOnShow({ status: "running", entrants })).toEqual([{ characterId: "kryptic", outfitId: "xmas" }]);
    expect(outfitsOnShow({ status: "finished", entrants })).toEqual([]);
    expect(outfitsOnShow({ status: "open", entrants })).toEqual([]);
  });
});
