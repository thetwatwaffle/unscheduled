import { createFileRoute, redirect } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { AccountFrame } from "@/components/account-frame";
import { OutfitPackManager } from "@/components/games/outfit-pack-manager";
import { memberAccountsOptions, myAccountOptions } from "@/lib/account-queries";
import { outfitPacksOptions } from "@/lib/waffle-dash-outfits";

export const Route = createFileRoute("/_authenticated/admin/outfit-packs")({
  head: () => ({ meta: [
    { title: "Outfit Packs — TRS Administration" },
    { name: "description", content: "Private administration of Waffle Dash outfit packs." },
    { property: "og:title", content: "TRS Outfit Pack Administration" },
    { property: "og:description", content: "Administrator-only Waffle Dash outfit pack management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    await Promise.all([
      context.queryClient.ensureQueryData(memberAccountsOptions),
      context.queryClient.ensureQueryData(outfitPacksOptions),
    ]);
  },
  errorComponent: (_props: ErrorComponentProps) => <AccountFrame signedIn><p role="alert" className="mx-auto max-w-4xl px-5 py-16">Outfit packs could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: OutfitPacksAdminPage,
});

function OutfitPacksAdminPage() {
  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12 md:px-6 md:py-16">
    <p className="font-mono text-xs uppercase tracking-widest text-primary">Administration · Games</p>
    <OutfitPackManager />
  </main></AccountFrame>;
}
