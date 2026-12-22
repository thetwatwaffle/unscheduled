import { useSyncExternalStore } from "react";
import { onWaffleAssetUrls, waffleAssetUrl } from "@/games/waffle-dash/assetUrls";
import { outfitPreviewFile, outfitPreviewIndex } from "@/games/waffle-dash/outfit-atlases";
import { OUTFIT_SLOTS } from "@/games/waffle-dash/outfits";
import { cn } from "@/lib/utils";
import { CharacterAvatar } from "./ui";

/**
 * The shop's try-on picture: one still of a character in an outfit the member does not own yet. It is a
 * picture for looking only; the sheet a runner actually wears is handed out only to the pack's owner.
 */
export function OutfitPreview({ characterId, outfitId, size, className }: { characterId: string; outfitId: string; size: number; className?: string }) {
  const url = useSyncExternalStore(onWaffleAssetUrls, () => waffleAssetUrl(outfitPreviewFile(characterId)), () => "");
  const index = outfitPreviewIndex(outfitId);
  if (!url || index < 0) return <CharacterAvatar characterId={characterId} size={size} className={className ?? ""} />;
  const last = OUTFIT_SLOTS.length - 1;
  return (
    <div
      aria-hidden
      data-testid="outfit-preview"
      data-outfit={outfitId}
      style={{ width: size, height: size, backgroundImage: `url("${url}")`, backgroundSize: `${OUTFIT_SLOTS.length * 100}% 100%`, backgroundPosition: `${(index / last) * 100}% 0`, backgroundRepeat: "no-repeat" }}
      className={cn("shrink-0", className)}
    />
  );
}
