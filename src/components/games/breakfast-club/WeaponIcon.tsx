import { assetUrl, ITEMS_FILE } from "@/games/breakfast-club/assetUrls";
import { ITEM_FRAMES } from "@/games/breakfast-club/frames";
import type { WeaponId } from "@/games/breakfast-club/types";

const SHEET_WIDTH = 2048;
/** One weapon cut from the item sheet. An empty square when the sheet is missing. */
export function WeaponIcon({ id, size = 46 }: { id: WeaponId; size?: number }) {
  const [x, y, w] = ITEM_FRAMES[`icon/${id}`] ?? [0, 0, 128, 128];
  const url = assetUrl(ITEMS_FILE);
  const k = size / w;
  return (
    <i
      aria-hidden
      className="bc-icon"
      style={{
        width: size,
        height: size,
        ...(url && {
          backgroundImage: `url("${url}")`,
          backgroundPosition: `${-x * k}px ${-y * k}px`,
          backgroundSize: `${SHEET_WIDTH * k}px auto`,
        }),
      }}
    />
  );
}
