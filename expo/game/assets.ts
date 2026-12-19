import { useImage, useTypeface } from "@shopify/react-native-skia";

import { setCanvasTypeface } from "./canvas2d";
import { setSpriteSheet } from "./waffle-sprites";

/** The family name the screens use for their own lettering. */
export const DISPLAY = "LilitaOne_400Regular";

/** Loads the runner sheets and the lettering the game draws with. True once everything is in. */
export function useGameAssets(): boolean {
  const waffle = useImage(require("../assets/game/waffle-atlas.png"));
  const crusader = useImage(require("../assets/game/crusader-strip.png"));
  const face = useTypeface(require("@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf"));
  // Handed over while rendering, so pictures painted by this render's children already have them.
  setSpriteSheet("waffle", waffle);
  setSpriteSheet("crusader", crusader);
  setCanvasTypeface(face);
  return waffle !== null && crusader !== null && face !== null;
}
