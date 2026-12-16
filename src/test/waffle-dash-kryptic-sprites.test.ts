import { describe, expect, it, vi } from "vitest";
import { drawKrypticSprite, krypticFrame } from "@/games/waffle-dash/kryptic-sprites";
import type { WaffleOpts } from "@/games/waffle-dash/render";

const pose: WaffleOpts = { x: 0, y: 0, size: 30, run: 0, stride: 0, sx: 1, sy: 1, tilt: 0, spin: 0, mood: "happy", glow: 0, time: 0, look: 0 };
describe("temporary Kryptic sprite frames", () => {
  it("leaves the original Kryptic painter in use without drawing the test atlas", () => {
    const drawImage = vi.fn();
    const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
    expect(drawKrypticSprite(ctx, pose)).toBe(false);
    expect(drawImage).not.toHaveBeenCalled();
  });
  it("uses front-facing idle for portraits and advances run frames at 12fps", () => {
    expect(krypticFrame(pose)?.name).toBe("idle_S_00");
    expect(krypticFrame({ ...pose, stride: 1, facing: -Math.PI / 2, time: 0.25 })?.name).toBe("run_N_03");
    expect(krypticFrame({ ...pose, stride: 1, facing: 0, time: 1 })?.name).toBe("run_E_04");
  });
  it("maps the race effects to supplied animations and snaps four-way effects", () => {
    expect(krypticFrame({ ...pose, mood: "boost", facing: -Math.PI / 4, time: 0.1 })?.name).toBe("boost_NE_01");
    expect(krypticFrame({ ...pose, mood: "sticky", facing: Math.PI / 4 })?.name).toBe("stuck_S_00");
    expect(krypticFrame({ ...pose, mood: "dizzy", facing: -Math.PI / 4, time: 0.25 })?.name).toBe("dizzy_N_01");
    expect(krypticFrame({ ...pose, mood: "ouch", time: 5 })?.name).toBe("hit_S_01");
  });
});