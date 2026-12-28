import { Link } from "@tanstack/react-router";
import { ArrowLeft, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { outfitPacksOptions } from "@/lib/waffle-dash-outfits";
import { getStripeEnvironment } from "@/lib/stripe";
import { outfitSalesAllowed } from "@/lib/waffle-dash-outfit-sales";
import { OutfitPackCheckout } from "@/components/games/outfit-pack-checkout";
import { myAccountOptions } from "@/lib/account-queries";
import { usePrivateGameFiles } from "@/components/games/use-private-game-files";
import { markWaffleAssetsUnavailable, setWaffleAssetUrls, WAFFLE_DASH_FILES } from "@/games/waffle-dash/assetUrls";
import { DEFAULT_CHARACTER_ID } from "@/games/waffle-dash/characters";
import { OUTFIT_PREVIEW_FILES, outfitSheetFilesFor } from "@/games/waffle-dash/outfit-atlases";
import { DEFAULT_TRACK_ID } from "@/games/waffle-dash/tracks";
import { WaffleDashApp } from "./WaffleDashApp";
import { useAccountRecord } from "./useAccountRecord";
import { useRaceProgress } from "./useRaceProgress";

export function WaffleDashPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  // Pictures and voices are members-only: hand the game this member's private addresses once they arrive.
  const [characterId, setCharacterId] = useState(DEFAULT_CHARACTER_ID);
  const [trackId, setTrackId] = useState(DEFAULT_TRACK_ID);
  const progress = useRaceProgress(account.id);
  const record = useAccountRecord(account.id, characterId, trackId, progress.noteCount);
  // After a payment, look for the new pack every two seconds for half a minute.
  const [awaitingPack, setAwaitingPack] = useState(false);
  useEffect(() => {
    if (!awaitingPack) return;
    const timer = window.setTimeout(() => setAwaitingPack(false), 30_000);
    return () => window.clearTimeout(timer);
  }, [awaitingPack]);
  const packs = useQuery({ ...outfitPacksOptions, refetchInterval: awaitingPack ? 2_000 : false });
  // Admins can read every member's packs, so keep only this account's. A failed read means no outfits.
  const ownedPacks = useMemo(
    () => (packs.isPending ? undefined : new Set((packs.data ?? []).filter((p) => p.userId === account.id).map((p) => p.characterId))),
    [packs.isPending, packs.data, account.id],
  );
  // Pictures and voices are members-only: hand the game this member's private addresses once they arrive.
  // Outfit sheets are asked for only for packs this member owns; storage refuses anyone else's request.
  const ownedKey = ownedPacks ? [...ownedPacks].sort().join(" ") : "";
  const fileList = useMemo(
    () => [...WAFFLE_DASH_FILES, ...OUTFIT_PREVIEW_FILES, ...outfitSheetFilesFor(ownedKey ? ownedKey.split(" ") : [])],
    [ownedKey],
  );
  const files = usePrivateGameFiles("waffle-dash/", fileList);
  useEffect(() => {
    if (files) setWaffleAssetUrls(files);
    else if (files === null) markWaffleAssetsUnavailable();
  }, [files]);
  const outfitShop = useMemo(() => {
    let canBuy = false;
    try { canBuy = outfitSalesAllowed(getStripeEnvironment(), account.isAdmin); } catch { /* payments are not set up in this build */ }
    return {
      canBuy,
      onPaid: () => setAwaitingPack(true),
      renderCheckout: (packCharacterId: string, onPaid: () => void) => <OutfitPackCheckout key={packCharacterId} characterId={packCharacterId} onComplete={onPaid} />,
    };
  }, [account.isAdmin]);
  // The link sits before the game and carries no z-index, so the full-screen race covers it.
  return <div className="waffle-dash wd-depth relative min-h-dvh bg-background">
    <nav aria-label="Game pages" className="absolute left-3 top-3 flex gap-2">
      <Link to="/games" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[3px] border-foreground bg-card wd-bevel px-3 font-display text-sm uppercase tracking-wide text-foreground shadow-chunk-sm focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60">
        <ArrowLeft aria-hidden className="size-4" />Games
      </Link>
      <Link to="/games/waffle-dash-tournament" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[3px] border-foreground bg-card wd-bevel px-3 font-display text-sm uppercase tracking-wide text-foreground shadow-chunk-sm focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60">
        <Trophy aria-hidden className="size-4" />Tournaments
      </Link>
    </nav>
    <WaffleDashApp key={account.id} memberId={account.id} memberName={account.profile.display_name} record={record} progress={progress} onMemberCharacter={setCharacterId} onTrack={setTrackId} ownedPacks={ownedPacks} outfitShop={outfitShop} openingSelection />
  </div>;
}
