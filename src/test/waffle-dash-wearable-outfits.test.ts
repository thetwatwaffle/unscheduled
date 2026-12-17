import { describe, expect, it } from "vitest";
import { addPlayer, emptyParty, enforceOutfits, lookIdOf, parseParty, setCharacter, setOutfit, startParty, withMemberPlayer } from "@/games/waffle-dash/party";
import { OUTFIT_ATLASES } from "@/games/waffle-dash/outfit-atlases";
import { OUTFIT_SLOTS, WEARABLE_CHARACTERS, lookId, parseLookId } from "@/games/waffle-dash/outfits";

const member = { id: "member-1", name: "Waffler" };
const table = () => addPlayer(withMemberPlayer(emptyParty(), member), "guest-1", "Guest");
const owned = new Set(["classic-waffle"]);
const me = (party: ReturnType<typeof table>) => party.players.find((p) => p.id === member.id)!;

describe("Waffle Dash wearable outfits", () => {
  it("lets the member put on and take off an outfit for a character with outfit art", () => {
    const dressed = setOutfit(table(), member.id, "xmas");
    expect(lookIdOf(me(dressed))).toBe("classic-waffle@xmas");
    expect(lookIdOf(me(setOutfit(dressed, member.id, null)))).toBe("classic-waffle");
    expect(lookIdOf(me(setOutfit(table(), member.id, "not-an-outfit")))).toBe("classic-waffle");
  });

  it("drops the outfit when the character changes and refuses outfits for a character without a pack", () => {
    const kryptic = setCharacter(setOutfit(table(), member.id, "xmas"), member.id, "kryptic");
    expect(me(kryptic).outfitId).toBeUndefined();
    expect(lookIdOf(me(setOutfit(kryptic, member.id, "xmas")))).toBe("kryptic@xmas");
    const santa = setCharacter(table(), member.id, "santa-waffle");
    expect(me(setOutfit(santa, member.id, "xmas")).outfitId).toBeUndefined();
  });

  it("only changes outfits at the table, never mid-round", () => {
    const racing = startParty(table());
    expect(setOutfit(racing, member.id, "xmas")).toBe(racing);
  });

  it("takes off outfits the member does not own, and every guest outfit", () => {
    const dressed = setOutfit(setOutfit(table(), member.id, "halloween"), "guest-1", "xmas");
    const kept = enforceOutfits(dressed, member.id, owned);
    expect(me(kept).outfitId).toBe("halloween");
    expect(kept.players.find((p) => p.id === "guest-1")?.outfitId).toBeUndefined();
    expect(me(enforceOutfits(dressed, member.id, new Set())).outfitId).toBeUndefined();
    const plain = table();
    expect(enforceOutfits(plain, member.id, owned)).toBe(plain);
  });

  it("restores a saved outfit and ignores a made-up one", () => {
    const saved = JSON.stringify(setOutfit(table(), member.id, "custom-1"));
    expect(me(parseParty(saved)).outfitId).toBe("custom-1");
    expect(me(parseParty(saved.replace("custom-1", "gold-plated"))).outfitId).toBeUndefined();
  });

  it("has a sprite sheet for every Classic Waffle outfit", () => {
    for (const slot of OUTFIT_SLOTS) expect(OUTFIT_ATLASES[lookId("classic-waffle", slot.id)]?.url).toBeTruthy();
    expect(Object.keys(OUTFIT_ATLASES).filter((look) => look.startsWith("classic-waffle@"))).toHaveLength(OUTFIT_SLOTS.length);
    for (const slot of OUTFIT_SLOTS) expect(OUTFIT_ATLASES[lookId("crusader", slot.id)]?.url, slot.id).toBeTruthy();
    expect(WEARABLE_CHARACTERS.has("classic-waffle")).toBe(true);
  });

  it("reads a look id back and ignores an outfit the character cannot wear", () => {
    expect(parseLookId("classic-waffle@xmas")).toEqual({ characterId: "classic-waffle", outfitId: "xmas" });
    expect(parseLookId("kryptic@xmas")).toEqual({ characterId: "kryptic", outfitId: "xmas" });
    expect(parseLookId("santa-waffle@xmas")).toEqual({ characterId: "santa-waffle" });
    expect(parseLookId("kryptic@tuxedo")).toEqual({ characterId: "kryptic" });
    expect(parseLookId("syrup")).toEqual({ characterId: "syrup" });
  });
});
