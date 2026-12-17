import { describe, expect, it } from "vitest";
import { spriteStripFlips, spriteStripFrame, stripCellCount, waffleSpriteFrame } from "@/games/waffle-dash/waffle-sprites";
import type { Mood, WaffleOpts } from "@/games/waffle-dash/render";

const pose: WaffleOpts = { x: 0, y: 0, size: 30, run: 0, stride: 0, sx: 1, sy: 1, tilt: 0, spin: 0, mood: "happy", glow: 0, time: 0, look: 0 };
const moods: readonly Mood[] = ["happy", "boost", "sticky", "dizzy", "ouch"];

describe("approved waffle scientist poses", () => {
  it("uses standing for portraits and running for a moving waffle", () => {
    expect(waffleSpriteFrame(pose)).toBe(0);
    expect(waffleSpriteFrame({ ...pose, stride: 1 })).toBe(1);
  });
  it.each([["boost", 2], ["sticky", 3], ["dizzy", 4], ["ouch", 5]] as const)("uses the approved %s pose", (mood, frame) => {
    expect(waffleSpriteFrame({ ...pose, stride: 1, mood })).toBe(frame);
  });
});

describe("sprite strip widths", () => {
  it("keeps a 1536px sheet on six cells and a 1792px sheet on seven", () => {
    expect(stripCellCount(1536)).toBe(6);
    expect(stripCellCount(1792, 6)).toBe(7);
    expect(stripCellCount(0, 6)).toBe(6);
    expect(stripCellCount(0, 7)).toBe(7);
  });

  it("leaves every six-cell pose and its mirror on the approved sheet", () => {
    for (const mood of moods) {
      for (const stride of [0, 0.1, 1]) {
        for (const run of [0, 0.2, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]) {
          const o = { ...pose, mood, stride, run };
          const frame = waffleSpriteFrame(o);
          const moving = frame === 1 || frame === 2;
          expect(spriteStripFrame(o, 6)).toBe(frame);
          expect(spriteStripFlips(o, 6)).toBe(moving && Math.sin(run) < 0);
        }
      }
    }
  });
});

describe("seven-frame crusader strip", () => {
  it("stands until the runner is actually moving", () => {
    expect(spriteStripFrame(pose, 7)).toBe(0);
    expect(spriteStripFrame({ ...pose, stride: 0.1, run: 2 }, 7)).toBe(0);
  });

  it("alternates run_a and run_b and never flips the sheet", () => {
    expect(spriteStripFrame({ ...pose, stride: 1, run: Math.PI / 2 }, 7)).toBe(1);
    expect(spriteStripFrame({ ...pose, stride: 1, run: (Math.PI * 3) / 2 }, 7)).toBe(2);
    expect(spriteStripFlips({ ...pose, stride: 1, run: (Math.PI * 3) / 2 }, 7)).toBe(false);
    expect(spriteStripFlips({ ...pose, stride: 1, mood: "boost", run: (Math.PI * 3) / 2 }, 7)).toBe(false);
  });

  it.each([["boost", 3], ["sticky", 4], ["dizzy", 5], ["ouch", 6]] as const)("maps %s to its own cell", (mood, frame) => {
    expect(spriteStripFrame({ ...pose, stride: 1, run: 2, mood }, 7)).toBe(frame);
  });
});