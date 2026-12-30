import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECRET_CHARACTER_ID } from "@/games/waffle-dash/characters";
import { OUTFIT_ATLASES, OUTFIT_PREVIEW_FILES, outfitPreviewFile, outfitPreviewIndex, outfitSheetFile, outfitSheetFilesFor, STRIP_OUTFIT_CHARACTERS } from "@/games/waffle-dash/outfit-atlases";
import { DRESS_SHEET } from "@/games/waffle-dash/outfit-sheet-layout";
import { OUTFIT_SLOTS, PACK_CHARACTERS, WEARABLE_CHARACTERS, lookId, packOnSale } from "@/games/waffle-dash/outfits";
import { dressedSheetFrame } from "@/games/waffle-dash/waffle-sprites";
import type { WaffleOpts } from "@/games/waffle-dash/render";
import { WAFFLE_DASH_FILES } from "@/games/waffle-dash/assetUrls";

const pose = (over: Partial<WaffleOpts>): WaffleOpts => ({ x: 0, y: 0, size: 30, run: 0, stride: 0, sx: 1, sy: 1, tilt: 0, spin: 0, mood: "happy", glow: 0, time: 0, look: 0, ...over });

describe("outfits for the whole roster", () => {
  it("every pack character can wear and sell its pack; Santa cannot", () => {
    for (const c of PACK_CHARACTERS) expect(packOnSale(c.id), c.id).toBe(true);
    expect(WEARABLE_CHARACTERS.size).toBe(PACK_CHARACTERS.length);
    expect(packOnSale(SECRET_CHARACTER_ID)).toBe(false);
  });

  it("every wearable character has a sheet for all five outfits and a try-on picture; Santa has none", () => {
    for (const c of PACK_CHARACTERS) {
      for (const slot of OUTFIT_SLOTS) expect(OUTFIT_ATLASES[lookId(c.id, slot.id)], lookId(c.id, slot.id)).toBe(`${c.id}-outfit-${slot.id}.png`);
      expect(OUTFIT_PREVIEW_FILES).toContain(outfitPreviewFile(c.id));
    }
    expect(OUTFIT_ATLASES[lookId(SECRET_CHARACTER_ID, "xmas")]).toBeUndefined();
    expect([...STRIP_OUTFIT_CHARACTERS].sort()).toEqual(["classic-waffle", "crusader"]);
    expect(OUTFIT_SLOTS.map((o) => outfitPreviewIndex(o.id))).toEqual([0, 1, 2, 3, 4]);
    expect(outfitPreviewIndex("tuxedo")).toBe(-1);
  });
});

describe("paid outfits stay off a member's device until they own the pack", () => {
  it("ships no outfit drawing code in the game", () => {
    expect(existsSync("src/games/waffle-dash/outfit-painters.ts")).toBe(false);
    for (const dir of ["src/games/waffle-dash", "src/components/games/waffle-dash"]) {
      // Sub-folders (such as tournament/) are checked too.
      for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f))) expect(readFileSync(`${dir}/${file}`, "utf8"), file).not.toMatch(/outfit-painters|outfitPainter/);
    }
  });

  it("asks storage only for the sheets of packs the member owns, and never lists a sheet for everyone", () => {
    expect(outfitSheetFilesFor([])).toEqual([]);
    expect(outfitSheetFilesFor(["kryptic"])).toEqual(OUTFIT_SLOTS.map((o) => outfitSheetFile("kryptic", o.id)));
    expect(outfitSheetFilesFor([SECRET_CHARACTER_ID, "nobody"])).toEqual([]);
    for (const file of WAFFLE_DASH_FILES) expect(file).not.toContain("-outfit-");
    for (const file of OUTFIT_PREVIEW_FILES) expect(file).not.toContain("-outfit-");
  });

  it("has the storage refuse an outfit sheet to anyone who does not own that character's pack", () => {
    const sql = readFileSync("drizzle/migrations/0125_outfit_sheets_owner_only.sql", "utf8");
    expect(sql).toMatch(/AS RESTRICTIVE FOR SELECT TO authenticated/);
    expect(sql).toContain("p.user_id = (SELECT auth.uid())");
    const pattern = /\^waffle-dash\/\[a-z0-9-\]\+-outfit-\[a-z0-9-\]\+\\\.png\$/;
    expect(sql).toMatch(pattern);
    // Every sheet name the game uses is one the rule covers, and the open try-on pictures are not.
    const covered = /^waffle-dash\/[a-z0-9-]+-outfit-[a-z0-9-]+\.png$/;
    for (const file of Object.values(OUTFIT_ATLASES)) expect(covered.test(`waffle-dash/${file}`), file).toBe(true);
    for (const file of OUTFIT_PREVIEW_FILES) expect(covered.test(`waffle-dash/${file}`), file).toBe(false);
    // The pack is read from the file name the same way the names are built.
    expect("waffle-dash/classic-waffle-outfit-july-4th.png".match(/^waffle-dash\/([a-z0-9-]+)-outfit-/)?.[1]).toBe("classic-waffle");
  });

  it("only draws an outfit the member owns on the runner; trying one on shows a still picture", () => {
    const src = readFileSync("src/components/games/waffle-dash/OpeningSelectionOverlay.tsx", "utf8");
    expect(src).toContain("wearable && outfitChoice && ownsChoice ? lookId(character.id, outfitChoice) : character.id");
    expect(src).toContain("wearable && outfitChoice && !ownsChoice");
  });
});

describe("a roster outfit sheet", () => {
  it("picks a standing, running, boosted or mood picture inside the sheet", () => {
    const S = DRESS_SHEET;
    expect(dressedSheetFrame(pose({}))).toBe(S.stand);
    expect(dressedSheetFrame(pose({ stride: 1, run: 0.1 }))).toBe(S.run);
    expect(dressedSheetFrame(pose({ stride: 1, run: Math.PI * 2 - 0.1 }))).toBe(S.run + S.runFrames - 1);
    expect(dressedSheetFrame(pose({ stride: 1, run: -0.1 }))).toBe(S.run + S.runFrames - 1);
    expect(dressedSheetFrame(pose({ stride: 1.25, run: Math.PI, mood: "boost" }))).toBe(S.boost + S.runFrames / 2);
    expect(dressedSheetFrame(pose({ mood: "sticky", stride: 0.6, run: 4 }))).toBe(S.sticky + 1);
    expect(dressedSheetFrame(pose({ mood: "dizzy" }))).toBe(S.dizzy);
    expect(dressedSheetFrame(pose({ mood: "ouch", stride: 1 }))).toBe(S.ouch);
    expect(S.ouch).toBeLessThan(S.cols * S.rows);
  });
});
