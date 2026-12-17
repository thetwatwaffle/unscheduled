// Outfit sheets, keyed by look id ("character@outfit"). Same frame order and cell size as that character's own sheet:
// six poses for Classic Waffle, seven for Crusader (the loaded width decides, see `stripCellCount`).
import xmas from "@/assets/games/classic-waffle-outfit-xmas.png.asset.json";
import halloween from "@/assets/games/classic-waffle-outfit-halloween.png.asset.json";
import july4th from "@/assets/games/classic-waffle-outfit-july-4th.png.asset.json";
import cyberpunk from "@/assets/games/classic-waffle-outfit-custom-1.png.asset.json";
import infernal from "@/assets/games/classic-waffle-outfit-custom-2.png.asset.json";
import crusaderXmas from "@/assets/games/crusader-outfit-xmas.png.asset.json";
import crusaderHalloween from "@/assets/games/crusader-outfit-halloween.png.asset.json";
import crusaderJuly4th from "@/assets/games/crusader-outfit-july-4th.png.asset.json";
import crusaderCyberpunk from "@/assets/games/crusader-outfit-custom-1.png.asset.json";
import crusaderInfernal from "@/assets/games/crusader-outfit-custom-2.png.asset.json";

export const OUTFIT_ATLASES: Readonly<Record<string, { url: string }>> = {
  "classic-waffle@xmas": xmas,
  "classic-waffle@halloween": halloween,
  "classic-waffle@july-4th": july4th,
  "classic-waffle@custom-1": cyberpunk,
  "classic-waffle@custom-2": infernal,
  "crusader@xmas": crusaderXmas,
  "crusader@halloween": crusaderHalloween,
  "crusader@july-4th": crusaderJuly4th,
  "crusader@custom-1": crusaderCyberpunk,
  "crusader@custom-2": crusaderInfernal,
};
