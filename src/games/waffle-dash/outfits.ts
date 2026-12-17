// Paid outfit packs. Pure data: an outfit is a look, never a stat, and the engine does not import this file.
import { CHARACTERS, DEFAULT_CHARACTER_ID, SECRET_CHARACTER_ID, type Character } from "./characters";

/** The owner's price for one character's pack through Lovable-managed Stripe checkout. */
export const OUTFIT_PACK_PRICE_USD = 9.99;
export const OUTFIT_PACK_PRICE_CENTS = Math.round(OUTFIT_PACK_PRICE_USD * 100);
export const OUTFIT_PACK_PRICE_LABEL = `$${OUTFIT_PACK_PRICE_USD.toFixed(2)}`;

/** Every pack holds these five outfits. Ids are permanent once an outfit is drawn. */
export const OUTFIT_SLOTS = [
  { id: "xmas", name: "Xmas" },
  { id: "halloween", name: "Halloween" },
  { id: "july-4th", name: "4th of July" },
  { id: "custom-1", name: "Cyberpunk" },
  { id: "custom-2", name: "Infernal" },
] as const;

/** The five approved outfits in every pack, as shown to buyers. */
export const OUTFIT_PACK_OUTFITS = OUTFIT_SLOTS.map((o) => o.name);

const OUTFIT_IDS = new Set<string>(OUTFIT_SLOTS.map((o) => o.id));
export const isOutfitId = (id: unknown): id is string => typeof id === "string" && OUTFIT_IDS.has(id);

/** A look is a character plus an optional outfit, written "character@outfit". Only drawing code reads it. */
export const lookId = (characterId: string, outfitId?: string): string => (outfitId ? `${characterId}@${outfitId}` : characterId);
export function parseLookId(look: string): { characterId: string; outfitId?: string } {
  const at = look.indexOf("@");
  if (at < 0) return { characterId: look };
  const characterId = look.slice(0, at);
  const outfitId = look.slice(at + 1);
  return canWearOutfit(characterId, outfitId) ? { characterId, outfitId } : { characterId };
}

/**
 * One pack per character whose outfits are drawn and listed in set_waffle_dash_outfit_pack.
 * Santa is seasonal. Crusader is playable, but has no outfit art and is not in that allow-list yet.
 */
const WITHOUT_PACK = new Set<string>([SECRET_CHARACTER_ID, "crusader"]);
export const PACK_CHARACTERS: readonly Character[] = CHARACTERS.filter((c) => !WITHOUT_PACK.has(c.id));

const PACK_IDS = new Set(PACK_CHARACTERS.map((c) => c.id));
export const isPackCharacterId = (id: unknown): id is string => typeof id === "string" && PACK_IDS.has(id);

/** Characters whose five outfits are drawn in the game: Classic Waffle's sheets (`OUTFIT_ATLASES`) and the rest of the roster's dressed looks (`outfit-painters.ts`). A new character joins only once its outfits are drawn. */
export const WEARABLE_CHARACTERS: ReadonlySet<string> = new Set([
  DEFAULT_CHARACTER_ID, "kryptic", "rasta-scientist", "waffle-professor", "funky-skunky", "tentacle-wizard", "masked-operative",
  "grey-alien", "dj-speaker", "straw-hat", "thinklikeh20", "syrup", "joe-b", "nymphmare",
]);
/** A pack is sold only once its outfits can be worn. The server refuses checkout for the rest. */
export const packOnSale = (characterId: unknown): characterId is string => isPackCharacterId(characterId) && WEARABLE_CHARACTERS.has(characterId);
export const canWearOutfit = (characterId: string, outfitId: unknown): outfitId is string => WEARABLE_CHARACTERS.has(characterId) && isOutfitId(outfitId);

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
