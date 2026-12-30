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
  it("has a full circle of drawings and a weapon arm for every hero", () => {
    for (const h of HEROES) {
      const rig = RIG[h.id];
      expect(rig.neck).toHaveLength(20);
      expect(rig.hip).toHaveLength(20);
      for (let i = 0; i < 20; i++)
        for (const part of ["b", "h"]) expect(rig.f[`${part}${i}`]).toBeDefined();
      expect(rig.arms.r ?? rig.arms.l).toBeDefined();
    }
  });
});
