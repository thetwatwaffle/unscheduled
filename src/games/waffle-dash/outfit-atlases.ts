// Six-pose outfit sheets, keyed by look id ("character@outfit"). Same frame order and size as the base atlas.
import xmas from "@/assets/games/classic-waffle-outfit-xmas.png.asset.json";
import halloween from "@/assets/games/classic-waffle-outfit-halloween.png.asset.json";
import july4th from "@/assets/games/classic-waffle-outfit-july-4th.png.asset.json";
import cyberpunk from "@/assets/games/classic-waffle-outfit-custom-1.png.asset.json";
import infernal from "@/assets/games/classic-waffle-outfit-custom-2.png.asset.json";

export const OUTFIT_ATLASES: Readonly<Record<string, { url: string }>> = {
  "classic-waffle@xmas": xmas,
  "classic-waffle@halloween": halloween,
  "classic-waffle@july-4th": july4th,
  "classic-waffle@custom-1": cyberpunk,
  "classic-waffle@custom-2": infernal,
};
