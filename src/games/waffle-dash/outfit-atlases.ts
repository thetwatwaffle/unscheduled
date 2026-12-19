// Outfit sheets, keyed by look id ("character@outfit"). Same frame order and cell size as that character's own sheet:
// six poses for Classic Waffle, seven for Crusader (the loaded width decides, see `stripCellCount`).
// The values are file names in members-only storage (see assetUrls.ts), never open addresses.
import type { WaffleDashFile } from "./assetUrls";

export const OUTFIT_ATLASES: Readonly<Record<string, WaffleDashFile>> = {
  "classic-waffle@xmas": "classic-waffle-outfit-xmas.png",
  "classic-waffle@halloween": "classic-waffle-outfit-halloween.png",
  "classic-waffle@july-4th": "classic-waffle-outfit-july-4th.png",
  "classic-waffle@custom-1": "classic-waffle-outfit-custom-1.png",
  "classic-waffle@custom-2": "classic-waffle-outfit-custom-2.png",
  "crusader@xmas": "crusader-outfit-xmas.png",
  "crusader@halloween": "crusader-outfit-halloween.png",
  "crusader@july-4th": "crusader-outfit-july-4th.png",
  "crusader@custom-1": "crusader-outfit-custom-1.png",
  "crusader@custom-2": "crusader-outfit-custom-2.png",
};
