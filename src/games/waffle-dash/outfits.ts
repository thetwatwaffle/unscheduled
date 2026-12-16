// Paid outfit packs. Pure data: an outfit is a look, never a stat, and the engine does not import this file.
import { CHARACTERS, SECRET_CHARACTER_ID, type Character } from "./characters";

/** The owner's price for one character's pack through Lovable-managed Stripe checkout. */
export const OUTFIT_PACK_PRICE_USD = 9.99;
export const OUTFIT_PACK_PRICE_CENTS = Math.round(OUTFIT_PACK_PRICE_USD * 100);
export const OUTFIT_PACK_PRICE_LABEL = `$${OUTFIT_PACK_PRICE_USD.toFixed(2)}`;

/** Every pack holds these five outfits. Ids are permanent once an outfit is drawn. */
export const OUTFIT_SLOTS = [
  { id: "xmas", name: "Xmas" },
  { id: "halloween", name: "Halloween" },
  { id: "july-4th", name: "4th of July" },
  { id: "custom-1", name: "Custom 1" },
  { id: "custom-2", name: "Custom 2" },
] as const;

/** The five approved outfits in every pack, as shown to buyers. */
export const OUTFIT_PACK_OUTFITS = ["Xmas", "Halloween", "4th of July", "Cyberpunk", "Infernal"] as const;

/** One pack per regular character. Santa is seasonal and has no pack. Must match set_waffle_dash_outfit_pack. */
export const PACK_CHARACTERS: readonly Character[] = CHARACTERS.filter((c) => c.id !== SECRET_CHARACTER_ID);

const PACK_IDS = new Set(PACK_CHARACTERS.map((c) => c.id));
export const isPackCharacterId = (id: unknown): id is string => typeof id === "string" && PACK_IDS.has(id);

/** Permanent catalog ids, shared by test and live checkout. Never reuse one for another pack. */
export const outfitPackProductId = (characterId: string): string => `waffle_dash_${characterId.replaceAll("-", "_")}_outfits`;
export const outfitPackPriceId = (characterId: string): string => `${outfitPackProductId(characterId)}_999_usd`;
export const characterIdForOutfitPackPrice = (priceId: unknown): string | null => {
  if (typeof priceId !== "string") return null;
  return PACK_CHARACTERS.find((c) => outfitPackPriceId(c.id) === priceId)?.id ?? null;
};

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
