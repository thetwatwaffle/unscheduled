import { describe, expect, mock, test } from "bun:test";

mock.module("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {} },
}));

const { emptySave, parseSave, withFinish, bestKey } = await import("./save");

describe("phone save", () => {
  test("a finished race counts and keeps only the faster time", () => {
    let r = withFinish(emptySave(), "breakfast-table", "classic-waffle", 40_000);
    expect(r.best).toBe(true);
    expect(r.save.races).toBe(1);
    r = withFinish(r.save, "breakfast-table", "classic-waffle", 45_000);
    expect(r.best).toBe(false);
    expect(r.previous).toBe(40_000);
    expect(r.save.races).toBe(2);
    expect(r.save.bests[bestKey("breakfast-table", "classic-waffle")]).toBe(40_000);
  });

  test("times over a minute are never kept as a best", () => {
    const r = withFinish(emptySave(), "breakfast-table", "classic-waffle", 60_001);
    expect(r.best).toBe(false);
    expect(Object.keys(r.save.bests)).toHaveLength(0);
  });

  test("the secret runner cannot be restored before five races or out of season", () => {
    const raw = (races: number) => JSON.stringify({ characterId: "santa-waffle", trackId: "the-internet", races, bests: {} });
    const december = new Date(Date.UTC(2026, 11, 19));
    expect(parseSave(raw(4), december).characterId).toBe("classic-waffle");
    expect(parseSave(raw(5), december).characterId).toBe("santa-waffle");
    expect(parseSave(raw(5), new Date(Date.UTC(2026, 5, 1))).characterId).toBe("classic-waffle");
    expect(parseSave(raw(5), december).trackId).toBe("the-internet");
  });
});
