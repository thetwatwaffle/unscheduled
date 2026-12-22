// Outfit sheets, keyed by look id ("character@outfit"). Every outfit is a picture sheet in members-only storage
// that only the pack's owner can fetch (the storage itself refuses everyone else), so no outfit drawing ships
// in the game's code. Classic Waffle and Crusader use their own strips (six and seven poses, the loaded width
// decides, see `stripCellCount`); the rest of the roster uses the grid in `outfit-sheet-layout.ts`, drawn from
// scripts/waffle-dash-outfits. The values are file names (see assetUrls.ts), never open addresses.
import { OUTFIT_SLOTS, WEARABLE_CHARACTERS, lookId } from "./outfits";

/** Characters whose outfit sheets are simple pose strips in their own frame order. */
export const STRIP_OUTFIT_CHARACTERS: ReadonlySet<string> = new Set(["classic-waffle", "crusader"]);

export const outfitSheetFile = (characterId: string, outfitId: string): string => `${characterId}-outfit-${outfitId}.png`;

export const OUTFIT_ATLASES: Readonly<Record<string, string>> = Object.fromEntries(
  [...WEARABLE_CHARACTERS].flatMap((c) => OUTFIT_SLOTS.map((o) => [lookId(c, o.id), outfitSheetFile(c, o.id)] as const)),
);

/** The sheets a member may ask storage for: only their own packs'. Asking for others is refused there anyway. */
export const outfitSheetFilesFor = (ownedCharacterIds: Iterable<string>): string[] =>
  [...ownedCharacterIds].filter((c) => WEARABLE_CHARACTERS.has(c)).sort().flatMap((c) => OUTFIT_SLOTS.map((o) => outfitSheetFile(c, o.id)));

/** The shop's try-on picture for a character: its five outfits standing side by side, open to every member. */
export const outfitPreviewFile = (characterId: string): string => `previews/${characterId}.png`;
export const OUTFIT_PREVIEW_FILES: readonly string[] = [...WEARABLE_CHARACTERS].sort().map(outfitPreviewFile);
/** Which of the five pictures shows an outfit, or -1. */
export const outfitPreviewIndex = (outfitId: string): number => OUTFIT_SLOTS.findIndex((o) => o.id === outfitId);
