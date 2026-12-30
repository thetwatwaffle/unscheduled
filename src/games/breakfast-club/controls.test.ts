import { describe, expect, it } from "vitest";
import { Controls } from "./controls";

describe("controls", () => {
  it("never moves faster on a diagonal", () => {
    const c = new Controls();
    c.keyDown("KeyD");
    c.keyDown("KeyS");
    const m = c.move();
    expect(Math.hypot(m.x, m.y)).toBeCloseTo(1);
  });
  it("counts one roll per press, even when the key repeats", () => {
    const c = new Controls();
    c.keyDown("ShiftLeft");
    c.keyDown("ShiftLeft");
    expect(c.take("roll")).toBe(true);
    expect(c.take("roll")).toBe(false);
  });
  it("lets go of everything on pause", () => {
    const c = new Controls();
    c.keyDown("Space");
    c.stickX = 1;
    c.reset();
    expect(c.firing).toBe(false);
    expect(c.move()).toEqual({ x: 0, y: 0 });
  });
});
