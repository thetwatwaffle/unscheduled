import { describe, expect, it } from "vitest";
import { waffleSpriteFrame } from "@/games/waffle-dash/waffle-sprites";
import type { WaffleOpts } from "@/games/waffle-dash/render";

const pose: WaffleOpts = { x: 0, y: 0, size: 30, run: 0, stride: 0, sx: 1, sy: 1, tilt: 0, spin: 0, mood: "happy", glow: 0, time: 0, look: 0 };

describe("approved waffle scientist poses", () => {
  it("uses standing for portraits and running for a moving waffle", () => {
    expect(waffleSpriteFrame(pose)).toBe(0);
    expect(waffleSpriteFrame({ ...pose, stride: 1 })).toBe(1);
  });
  it.each([["boost", 2], ["sticky", 3], ["dizzy", 4], ["ouch", 5]] as const)("uses the approved %s pose", (mood, frame) => {
    expect(waffleSpriteFrame({ ...pose, stride: 1, mood })).toBe(frame);
  });
});