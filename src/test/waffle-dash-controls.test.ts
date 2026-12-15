import { describe, expect, it } from "vitest";
import {
  ACTION_BUFFER_STEPS,
  ActionBuffer,
  brakeInput,
  joystickVector,
  JOY_DEADZONE,
  steerInput,
  type JoyVector,
} from "@/games/waffle-dash/controls";
import { mulberry32, type CourseObj } from "@/games/waffle-dash/course";
import {
  BOOST_SECONDS,
  createGame,
  HARD_LIMIT,
  isBoosting,
  isSlipping,
  PLAYER_R,
  step,
  STEPS_PER_SEC,
  type GameState,
  type Input,
} from "@/games/waffle-dash/engine";
import { Fx, lightOffset, MAX_PARTICLES } from "@/games/waffle-dash/render";
import { HALF_W } from "@/games/waffle-dash/track";

const idle: Input = { x: 0, brake: 0, boost: false, bacon: false };
const vec = (): JoyVector => ({ kx: 0, ky: 0, x: 0, y: 0 });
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
const started = (objs: CourseObj[]): GameState => {
  const g = createGame({ objs, countdown: 0 });
  step(g, idle);
  return g;
};

describe("joystick", () => {
  it("ignores small wobbles around the centre", () => {
    expect(joystickVector(52 * JOY_DEADZONE * 0.9, 0, 52, vec()).x).toBe(0);
    expect(joystickVector(0, 0, 52, vec())).toEqual({ kx: 0, ky: 0, x: 0, y: 0 });
  });

  it("ramps smoothly from the dead zone to full steering", () => {
    const just = joystickVector(52 * (JOY_DEADZONE + 0.01), 0, 52, vec()).x;
    expect(just).toBeGreaterThan(0);
    expect(just).toBeLessThan(0.05);
    expect(joystickVector(52, 0, 52, vec()).x).toBeCloseTo(1);
    expect(joystickVector(-52, 0, 52, vec()).x).toBeCloseTo(-1);
  });

  it("keeps the knob inside its base however far the finger travels", () => {
    const v = joystickVector(900, -1200, 52, vec());
    expect(Math.hypot(v.kx, v.ky)).toBeCloseTo(52);
    expect(Math.abs(v.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(v.y)).toBeLessThanOrEqual(1);
  });

  it("never produces a broken value from a bad reading", () => {
    const v = joystickVector(Number.NaN, Number.POSITIVE_INFINITY, 0, vec());
    expect([v.kx, v.ky, v.x, v.y].every(Number.isFinite)).toBe(true);
  });

  it("combines keys and stick without exceeding full steering or braking", () => {
    expect(steerInput(false, true, 0.8)).toBe(1);
    expect(steerInput(true, false, 0.4)).toBeCloseTo(-0.6);
    expect(steerInput(true, true, 0)).toBe(0);
    expect(brakeInput(false, 0.2)).toBe(0);
    expect(brakeInput(false, 1)).toBe(1);
    expect(brakeInput(true, 0)).toBe(1);
  });
});

describe("button press buffer", () => {
  it("holds a press for a quarter of a second, then forgets it", () => {
    const b = new ActionBuffer();
    expect(b.take()).toBe(false);
    b.press();
    let live = 0;
    while (b.take()) live++;
    expect(live).toBe(ACTION_BUFFER_STEPS);
    expect(ACTION_BUFFER_STEPS / STEPS_PER_SEC).toBeCloseTo(0.25);
    b.press();
    b.clear();
    expect(b.take()).toBe(false);
  });

  it("a Boost tap just before the current boost ends starts the next one", () => {
    const g = started([]);
    g.p.jam = 2;
    step(g, { ...idle, boost: true });
    expect(g.p.jam).toBe(1);
    // run to 0.1s before the boost ends, then tap early
    while (g.p.boostUntil - g.steps > 0.1 * STEPS_PER_SEC) step(g, idle);
    const b = new ActionBuffer();
    b.press();
    for (let i = 0; i < 0.2 * STEPS_PER_SEC; i++) step(g, { ...idle, boost: b.take() });
    expect(g.p.jam).toBe(0);
    expect(isBoosting(g)).toBe(true);
    // and the early tap did not stack extra time on top of a full boost
    expect((g.p.boostUntil - g.steps) / STEPS_PER_SEC).toBeLessThanOrEqual(BOOST_SECONDS);
  });

  it("a forgotten tap does not fire later", () => {
    const g = started([]);
    const b = new ActionBuffer();
    b.press();
    for (let i = 0; i < STEPS_PER_SEC; i++) step(g, { ...idle, boost: b.take() });
    g.p.jam = 1;
    for (let i = 0; i < STEPS_PER_SEC; i++) step(g, { ...idle, boost: b.take() });
    expect(g.p.jam).toBe(1);
    expect(isBoosting(g)).toBe(false);
  });
});

describe("fairness", () => {
  it("a runner already sliding on butter does not slip again on the next pat", () => {
    const g = started([obj({ kind: "butter", s: 300, d: 0 }), obj({ id: 1, kind: "butter", s: 360, d: 0 })]);
    const events: string[] = [];
    let firstEnd = 0;
    for (let i = 0; i < 2 * STEPS_PER_SEC; i++) {
      step(g, idle);
      if (g.events.includes("butter") && firstEnd === 0) firstEnd = g.p.slipUntil;
      events.push(...g.events);
      g.events.length = 0;
    }
    expect(events.filter((e) => e === "butter")).toHaveLength(1);
    expect(g.p.slipUntil).toBe(firstEnd);
    expect(g.objs[1]?.taken).toBe(false);
  });

  it("butter still catches a runner who is not sliding", () => {
    const g = started([obj({ kind: "butter", s: 300, d: 0 })]);
    for (let i = 0; i < STEPS_PER_SEC && !isSlipping(g); i++) step(g, idle);
    expect(isSlipping(g)).toBe(true);
  });

  it("no input pattern can leave the lane, stall the runner or run past the time limit", () => {
    for (const seed of [1, 2, 3]) {
      const rng = mulberry32(seed);
      const g = createGame();
      let input: Input = idle;
      let last = -1;
      for (let i = 0; g.status !== "finished"; i++) {
        expect(i).toBeLessThan((HARD_LIMIT + 5) * STEPS_PER_SEC);
        if (i % 12 === 0)
          input = { x: rng() * 3 - 1.5, brake: rng() < 0.3 ? 1 : 0, boost: rng() < 0.5, bacon: rng() < 0.5 };
        step(g, input);
        g.events.length = 0;
        expect(Math.abs(g.p.d)).toBeLessThanOrEqual(HALF_W - PLAYER_R + 1e-9);
        expect(Number.isFinite(g.p.speed) && Number.isFinite(g.p.dist)).toBe(true);
        if (g.status === "running") {
          expect(g.p.dist).toBeGreaterThanOrEqual(last);
          last = g.p.dist;
        }
      }
      expect((g.finishMs ?? 0) / 1000).toBeLessThanOrEqual(HARD_LIMIT + 0.01);
    }
  });
});

describe("effects", () => {
  it("never holds more than the particle cap", () => {
    const fx = new Fx();
    for (let i = 0; i < 40; i++) fx.burst(0, 0, ["#fff"], 30, 100);
    fx.ring(0, 0, 50, "#fff");
    fx.puff(0, 0, 1, "#fff");
    expect(fx.parts.length).toBeLessThanOrEqual(MAX_PARTICLES);
  });

  it("clears finished particles and settles back to rest", () => {
    const fx = new Fx();
    fx.burst(0, 0, ["#fff"], 20, 100);
    fx.popup(0, 0, "GO!", "#fff");
    fx.shake = 1;
    fx.flash = 1;
    fx.squash(1);
    for (let i = 0; i < 240; i++) fx.update(1 / 60, 300);
    expect(fx.parts).toHaveLength(0);
    expect(fx.shake).toBe(0);
    expect(fx.flash).toBe(0);
    expect(Math.abs(fx.sq)).toBeLessThan(0.01);
  });

  it("reduced motion drops the shake, the rings and most of the confetti", () => {
    const fx = new Fx();
    fx.reduced = true;
    fx.burst(0, 0, ["#fff"], 30, 100);
    expect(fx.parts).toHaveLength(10);
    fx.ring(0, 0, 50, "#fff");
    fx.puff(0, 0, 1, "#fff");
    expect(fx.parts).toHaveLength(10);
    fx.shake = 1;
    fx.update(1 / 60, 0);
    expect(fx.shake).toBe(0);
  });
});

describe("lighting", () => {
  it("keeps shadows falling down-right on screen whichever way the track turns", () => {
    const out = { x: 0, y: 0 };
    for (const angle of [0, 0.7, Math.PI / 2, 2.4, Math.PI, -1.9]) {
      lightOffset(angle, 7, 12, out);
      // the camera draws the table rotated by -(90° + heading): apply it and the offset must come back
      const view = -Math.PI / 2 - angle;
      const sx = out.x * Math.cos(view) - out.y * Math.sin(view);
      const sy = out.x * Math.sin(view) + out.y * Math.cos(view);
      expect(sx).toBeCloseTo(7, 9);
      expect(sy).toBeCloseTo(12, 9);
    }
  });
});
