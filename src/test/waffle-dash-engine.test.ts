import { describe, expect, it } from "vitest";
import { generateCourse, forkExtension, type CourseObj } from "@/games/waffle-dash/course";
import {
  createGame,
  HARD_LIMIT,
  INVINCIBLE_SECONDS,
  isInvincible,
  NO_EVENT_TIME,
  PLAYER_R,
  step,
  STEP,
  STEPS_PER_SEC,
  type GameState,
  type Input,
} from "@/games/waffle-dash/engine";
import { getTrack, HALF_W, newTrackPoint, sampleTrack } from "@/games/waffle-dash/track";

const idle: Input = { x: 0, brake: 0, boost: false, bacon: false };

function run(g: GameState, input: (g: GameState) => Input, maxSeconds = 120): number {
  for (let i = 0; i < maxSeconds * STEPS_PER_SEC && g.status !== "finished"; i++) step(g, input(g));
  expect(g.status).toBe("finished");
  return (g.finishMs ?? 0) / 1000;
}

const obj = (o: Partial<CourseObj> & Pick<CourseObj, "kind" | "s">): CourseObj => ({
  id: 0,
  d: 0,
  r: 24,
  side: 1,
  period: 2,
  phase: 0,
  reach: 0,
  taken: false,
  ...o,
});

describe("track", () => {
  it("bends gently enough for its width", () => {
    const t = getTrack();
    const a = newTrackPoint();
    const b = newTrackPoint();
    let maxTurn = 0;
    for (let s = 0; s < t.length; s += 20) {
      sampleTrack(t, s, a);
      sampleTrack(t, s + 20, b);
      let d = Math.abs(b.angle - a.angle);
      if (d > Math.PI) d = Math.PI * 2 - d;
      maxTurn = Math.max(maxTurn, d / 20);
    }
    // radius of curvature stays well above the track half-width
    expect(1 / maxTurn).toBeGreaterThan(HALF_W * 2);
  });
});

describe("course", () => {
  it("is identical for every player", () => {
    expect(generateCourse(17000, 7)).toEqual(generateCourse(17000, 7));
  });

  it("has every hazard and pickup", () => {
    const g = createGame();
    const kinds = new Set(g.objs.map((o) => o.kind));
    expect([...kinds].sort()).toEqual(["bacon", "butter", "fork", "jam", "syrup"]);
  });

  it("forks retract fully and thrust fully", () => {
    const f = obj({ kind: "fork", s: 0, period: 2 });
    expect(forkExtension(f, 0.2)).toBe(0);
    expect(forkExtension(f, 1.4)).toBe(1);
  });
});

describe("race timing", () => {
  it("a clean run on an empty course takes 42 seconds", () => {
    const t = run(createGame({ objs: [], countdown: 0.01 }), () => idle);
    // only the short launch acceleration separates it from the nominal time
    expect(t).toBeGreaterThan(NO_EVENT_TIME);
    expect(t).toBeLessThan(NO_EVENT_TIME + 0.5);
  });

  it("the real course finishes between 30 and 60 seconds, whatever the player does", () => {
    const hands: ((g: GameState) => Input)[] = [
      () => idle,
      () => ({ x: 0, brake: 1, boost: false, bacon: false }),
      (g) => ({ x: Math.sin(g.elapsed * 3), brake: 0, boost: true, bacon: true }),
      (g) => ({ x: g.steps % 240 < 120 ? 1 : -1, brake: 0, boost: true, bacon: false }),
    ];
    for (const hand of hands) {
      const t = run(createGame(), hand);
      expect(t).toBeGreaterThanOrEqual(30);
      expect(t).toBeLessThanOrEqual(60);
      expect(t).toBeLessThanOrEqual(HARD_LIMIT + 0.5);
    }
  });
});

describe("hazards and pickups", () => {
  const start = (objs: CourseObj[]) => {
    const g = createGame({ objs, countdown: 0.01 });
    step(g, idle);
    step(g, idle);
    expect(g.status).toBe("running");
    return g;
  };
  const until = (g: GameState, ev: string, input: Input = idle) => {
    for (let i = 0; i < 20 * STEPS_PER_SEC; i++) {
      g.events.length = 0;
      step(g, input);
      if (g.events.includes(ev as never)) return;
    }
    throw new Error(`never saw ${ev}`);
  };

  it("bacon gives exactly 3 seconds of invincibility", () => {
    const g = start([obj({ kind: "bacon", s: 300 })]);
    until(g, "bacon_pick");
    expect(g.p.bacon).toBe(1);
    expect(isInvincible(g)).toBe(false);
    g.events.length = 0;
    step(g, { ...idle, bacon: true });
    expect(g.p.bacon).toBe(0);
    let active = 1; // the activation step itself
    while (isInvincible(g)) {
      step(g, idle);
      active++;
    }
    expect(active * STEP).toBeCloseTo(INVINCIBLE_SECONDS, 9);
    expect(active).toBe(INVINCIBLE_SECONDS * STEPS_PER_SEC);
  });

  it("the bacon and boost buttons do nothing without a pickup", () => {
    const g = start([]);
    step(g, { ...idle, boost: true, bacon: true });
    expect(isInvincible(g)).toBe(false);
    expect(g.events).not.toContain("boost");
  });

  it("jam boost makes the runner faster than base speed", () => {
    const g = start([obj({ kind: "jam", s: 300 })]);
    until(g, "jam");
    step(g, { ...idle, boost: true });
    for (let i = 0; i < STEPS_PER_SEC; i++) step(g, idle);
    expect(g.p.speed).toBeGreaterThan(g.baseSpeed * 1.3);
  });

  it("syrup slows the runner", () => {
    const g = start([obj({ kind: "syrup", s: 1500, r: 60 })]);
    until(g, "syrup");
    for (let i = 0; i < 12; i++) step(g, idle);
    expect(g.p.speed).toBeLessThan(g.baseSpeed * 0.9);
  });

  it("butter slides the runner sideways", () => {
    const g = start([obj({ kind: "butter", s: 1500, d: 10 })]);
    until(g, "butter");
    for (let i = 0; i < 30; i++) step(g, idle);
    expect(Math.abs(g.p.d)).toBeGreaterThan(PLAYER_R);
  });

  it("an extended fork stuns, but not while invincible", () => {
    // period so long the fork is fully out for the whole approach
    const fork = () => obj({ kind: "fork", s: 1500, side: 1, period: 1000, phase: 700, reach: 185 });
    const hit = start([fork()]);
    until(hit, "fork");
    expect(hit.p.speed).toBeLessThan(hit.baseSpeed * 0.5);

    const safe = start([obj({ kind: "bacon", s: 900 }), fork()]);
    until(safe, "bacon_pick");
    while (safe.p.dist < 1300) step(safe, idle);
    safe.events.length = 0;
    step(safe, { ...idle, bacon: true });
    for (let i = 0; i < STEPS_PER_SEC; i++) step(safe, idle);
    expect(safe.p.dist).toBeGreaterThan(1550);
    expect(safe.events).not.toContain("fork");
  });
});
