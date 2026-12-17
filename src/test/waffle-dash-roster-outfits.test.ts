import { describe, expect, it } from "vitest";
import { DEFAULT_CHARACTER_ID, SECRET_CHARACTER_ID } from "@/games/waffle-dash/characters";
import { OUTFIT_ATLASES } from "@/games/waffle-dash/outfit-atlases";
import { DRESSED_CHARACTER_IDS, outfitPainter } from "@/games/waffle-dash/outfit-painters";
import { OUTFIT_SLOTS, PACK_CHARACTERS, WEARABLE_CHARACTERS, lookId, packOnSale } from "@/games/waffle-dash/outfits";

/** Characters whose outfits are picture sheets rather than dressed drawings. */
const SHEET_CHARACTERS = [DEFAULT_CHARACTER_ID, "crusader"];

describe("outfits for the whole roster", () => {
  it("every pack character can wear and sell its pack; Santa cannot", () => {
    for (const c of PACK_CHARACTERS) expect(packOnSale(c.id), c.id).toBe(true);
    expect(WEARABLE_CHARACTERS.size).toBe(PACK_CHARACTERS.length);
    expect(packOnSale(SECRET_CHARACTER_ID)).toBe(false);
  });

  it("every wearable character has all five outfits drawn", () => {
    for (const c of PACK_CHARACTERS) {
      for (const slot of OUTFIT_SLOTS) {
        const drawn = SHEET_CHARACTERS.includes(c.id) ? Boolean(OUTFIT_ATLASES[lookId(c.id, slot.id)]) : Boolean(outfitPainter(c.id, slot.id));
        expect(drawn, lookId(c.id, slot.id)).toBe(true);
      }
    }
    expect([...DRESSED_CHARACTER_IDS, ...SHEET_CHARACTERS].sort()).toEqual([...WEARABLE_CHARACTERS].sort());
  });

  it("draws nothing for an unknown character, an unknown outfit or Santa", () => {
    expect(outfitPainter("nobody", "xmas")).toBeUndefined();
    expect(outfitPainter("kryptic", "tuxedo")).toBeUndefined();
    expect(outfitPainter(SECRET_CHARACTER_ID, "xmas")).toBeUndefined();
  });
});
