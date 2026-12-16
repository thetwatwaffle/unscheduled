// Paid outfit packs. Pure data: an outfit is a look, never a stat, and the engine does not import this file.
import { CHARACTERS, SECRET_CHARACTER_ID, type Character } from "./characters";

/** The owner's price for one character's pack, paid to the owner directly outside the site. */
export const OUTFIT_PACK_PRICE_USD = 9.99;
export const OUTFIT_PACK_PRICE_LABEL = `$${OUTFIT_PACK_PRICE_USD.toFixed(2)}`;

/** Every pack holds these five outfits. Ids are permanent once an outfit is drawn. */
export const OUTFIT_SLOTS = [
  { id: "xmas", name: "Xmas" },
  { id: "halloween", name: "Halloween" },
  { id: "july-4th", name: "4th of July" },
  { id: "custom-1", name: "Custom 1" },
  { id: "custom-2", name: "Custom 2" },
] as const;

/** One pack per regular character. Santa is seasonal and has no pack. Must match set_waffle_dash_outfit_pack. */
export const PACK_CHARACTERS: readonly Character[] = CHARACTERS.filter((c) => c.id !== SECRET_CHARACTER_ID);

const PACK_IDS = new Set(PACK_CHARACTERS.map((c) => c.id));
export const isPackCharacterId = (id: unknown): id is string => typeof id === "string" && PACK_IDS.has(id);

export interface OwnedPack { readonly userId: string; readonly characterId: string }

/** Keeps only well-formed rows for known characters. */
export function parseOwnedPacks(data: unknown): OwnedPack[] {
  if (!Array.isArray(data)) return [];
  const out: OwnedPack[] = [];
  for (const row of data as unknown[]) {
    if (typeof row !== "object" || row === null) continue;
    const r = row as Record<string, unknown>;
    const userId = r["user_id"];
    const characterId = r["character_id"];
    if (typeof userId === "string" && isPackCharacterId(characterId)) out.push({ userId, characterId });
  }
  return out;
}

export const ownsPack = (packs: readonly OwnedPack[], userId: string, characterId: string): boolean =>
  packs.some((p) => p.userId === userId && p.characterId === characterId);
