import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Shirt } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { OutfitPackCheckout } from "@/components/games/outfit-pack-checkout";
import { CharacterAvatar } from "@/components/games/waffle-dash/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OUTFIT_PACK_OUTFITS, OUTFIT_PACK_PRICE_LABEL, PACK_CHARACTERS, ownsPack, packOnSale } from "@/games/waffle-dash/outfits";
import { myAccountOptions } from "@/lib/account-queries";
import { getStripeEnvironment } from "@/lib/stripe";
import { outfitSalesAllowed } from "@/lib/waffle-dash-outfit-sales";
import { outfitPacksOptions } from "@/lib/waffle-dash-outfits";

const TITLE = "Outfit Shop — TRS Games";
const DESCRIPTION = "Waffle Dash outfit packs for members of The Reference Vault.";
/** After paying, the pack appears once the payment is confirmed; look for it for about half a minute. */
const CONFIRM_POLL_MS = 2_000;
const CONFIRM_WINDOW_MS = 30_000;

/** Null when this build has no payment setup at all. */
function paymentEnvironment() {
  try { return getStripeEnvironment(); } catch { return null; }
}

export const Route = createFileRoute("/_authenticated/games/outfit-shop")({
  validateSearch: (search: Record<string, unknown>): { session_id?: string } =>
    typeof search["session_id"] === "string" ? { session_id: search["session_id"] } : {},
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(myAccountOptions), context.queryClient.ensureQueryData(outfitPacksOptions)]),
  errorComponent: () => <p className="p-6">The outfit shop could not load. Please refresh.</p>,
  notFoundComponent: () => <p className="p-6">Page not found.</p>,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;800;900&display=swap" }],
  }),
  component: OutfitShopPage,
});

function OutfitShopPage() {
  const { session_id: returned } = Route.useSearch();
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const [buying, setBuying] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(Boolean(returned));
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setWaiting(false), CONFIRM_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  const { data: packs = [] } = useQuery({ ...outfitPacksOptions, refetchInterval: waiting ? CONFIRM_POLL_MS : false });
  const userId = account.id;
  const environment = paymentEnvironment();
  const canBuy = environment !== null && outfitSalesAllowed(environment, account.isAdmin);
  const buyingCharacter = PACK_CHARACTERS.find((c) => c.id === buying);

  return <AccountFrame signedIn>
    {account.isAdmin && <PaymentTestModeBanner />}
    <main className="mx-auto max-w-6xl px-5 py-12 md:px-6 md:py-20">
      <header className="border-b border-border pb-8">
        <Link to="/games" className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"><ArrowLeft aria-hidden className="size-4" />Back to Games</Link>
        <h1 className="games-title mt-4 flex items-center gap-4 font-display text-5xl font-semibold tracking-widest sm:text-6xl"><Shirt aria-hidden className="size-10 shrink-0 sm:size-12" />OUTFIT SHOP</h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Each Waffle Dash character has one pack of five outfits for {OUTFIT_PACK_PRICE_LABEL}: {OUTFIT_PACK_OUTFITS.join(", ")}. Outfits are looks only and never change how a character races. A pack is saved to your TRS account, not this device. You can also buy and try on outfits inside Waffle Dash, under the character preview.</p>
        {!canBuy && <p role="status" className="mt-4 font-mono text-xs uppercase tracking-widest text-foreground">Coming soon — packs are not on sale yet.</p>}
      </header>
      {(returned || waiting) && <p role="status" className="mt-8 rounded-md border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
        {waiting ? "Thanks! Your pack appears here as soon as the payment is confirmed, usually within a few seconds." : "If your new pack is not marked Owned yet, refresh this page in a minute. Delayed payment methods can take longer."}
      </p>}
      <section aria-label="Outfit packs" className="grid gap-6 py-10 sm:grid-cols-2 lg:grid-cols-3">
        {PACK_CHARACTERS.map((character) => {
          const owned = ownsPack(packs, userId, character.id);
          return <article key={character.id} className="waffle-dash flex items-center gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
            <CharacterAvatar characterId={character.id} size={72} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-display text-xl">{character.name}</h2>
              <p className="text-sm text-muted-foreground">Five outfits · {OUTFIT_PACK_PRICE_LABEL}</p>
              {owned
                ? <p className="mt-3 inline-flex items-center gap-1 text-sm font-bold"><Check aria-hidden className="size-4" />Owned</p>
                : !canBuy || !packOnSale(character.id) ? <p className="mt-3 text-sm font-bold text-muted-foreground">Coming soon</p>
                : <Button className="mt-3" size="sm" onClick={() => setBuying(character.id)} aria-label={`Buy the ${character.name} outfit pack for ${OUTFIT_PACK_PRICE_LABEL}`}>Buy {OUTFIT_PACK_PRICE_LABEL}</Button>}
            </div>
          </article>;
        })}
      </section>
    </main>
    <Dialog open={Boolean(buyingCharacter)} onOpenChange={(open) => { if (!open) setBuying(null); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{buyingCharacter?.name} outfit pack</DialogTitle>
          <DialogDescription>One payment of {OUTFIT_PACK_PRICE_LABEL} plus any tax. The pack unlocks on your TRS account once the payment is confirmed.</DialogDescription>
        </DialogHeader>
        {buyingCharacter && <OutfitPackCheckout key={buyingCharacter.id} characterId={buyingCharacter.id} onComplete={() => { setBuying(null); setWaiting(true); }} />}
      </DialogContent>
    </Dialog>
  </AccountFrame>;
}
