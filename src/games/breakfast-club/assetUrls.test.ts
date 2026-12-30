import { afterEach, describe, expect, it } from "vitest";
import { assetUrl, BREAKFAST_CLUB_FILES, setAssetUrls } from "./assetUrls";
import { RIG } from "./frames";
import { HEROES } from "./roster";

afterEach(() => setAssetUrls(new Map()));

describe("private files", () => {
  it("lists one picture per hero, with no repeats", () => {
    for (const h of HEROES) expect(BREAKFAST_CLUB_FILES).toContain(`hero_${h.id}.webp`);
    expect(new Set(BREAKFAST_CLUB_FILES).size).toBe(BREAKFAST_CLUB_FILES.length);
  });
  it("answers with an empty address for a missing file instead of failing", () => {
    expect(assetUrl("items.webp")).toBe("");
    setAssetUrls(new Map([["items.webp", "blob:x"]]));
    expect(assetUrl("items.webp")).toBe("blob:x");
  });
  it("has front, back and side drawings with arms for every hero", () => {
    for (const h of HEROES)
      for (const v of ["S", "N", "E"] as const)
        expect(RIG[h.id].v[v]?.arms.length).toBeGreaterThan(0);
  });
});
