import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Crown, Phone, Star } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { myStoreOptions } from "@/lib/market-queries";
import { guardMemberFeatureAccess } from "@/lib/member-route-access";
import { PRIORITY_SUPPORT_MONTHLY_CENTS } from "@/lib/vendor-premium";

export const Route = createFileRoute("/_authenticated/vendor-premium")({
  beforeLoad: ({ context, location }) => guardMemberFeatureAccess(context.queryClient, location.pathname),
  head: () => ({ meta: [{ title: "Vendor Premium Features — TRS Markets" }, { name: "description", content: "Vendor-only premium placement and priority support." }, { property: "og:title", content: "Vendor Premium Features — TRS Markets" }, { property: "og:description", content: "Vendor-only premium placement and priority support." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(myStoreOptions),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">This page could not be loaded. Please refresh.</p></AccountFrame>,
  component: VendorPremiumPage,
});

const spots = [
  { slot: "#1", price: "$100", glow: "shadow-[0_0_40px_rgba(168,85,247,0.55)] border-purple-400/60", text: "First card on the market, neon purple glow." },
  { slot: "#2", price: "$85", glow: "shadow-[0_0_40px_rgba(236,72,153,0.5)] border-pink-400/60", text: "Second card on the market, neon pink glow." },
];

function VendorPremiumPage() {
  const { data: store } = useSuspenseQuery(myStoreOptions);
  if (!store) return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-16"><h1 className="font-display text-3xl">Premium features</h1><p className="mt-4 text-muted-foreground">These features are only for vendor accounts.</p></main></AccountFrame>;
  return <AccountFrame signedIn><main className="mx-auto max-w-5xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">TRS Markets · Vendor only</p>
    <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">Premium features</h1>
    <p className="mt-3 max-w-2xl text-muted-foreground">Grow your store with top placement and a direct line to the founder.</p>

    <h2 className="mt-10 flex items-center gap-2 font-display text-2xl"><Crown className="text-primary" /> Featured store spots</h2>
    <div className="mt-5 grid gap-5 sm:grid-cols-2">{spots.map(s => <div key={s.slot} className={`border bg-card p-6 ${s.glow}`}>
      <p className="font-mono text-xs uppercase text-primary">Spot {s.slot}</p>
      <p className="mt-2 font-display text-4xl">{s.price}<span className="text-base text-muted-foreground"> / month</span></p>
      <p className="mt-3 text-sm text-muted-foreground">{s.text} Shown with the note "*This is a paid for promotion". Renews monthly — an unpaid month frees the spot.</p>
    </div>)}</div>

    <h2 className="mt-12 flex items-center gap-2 font-display text-2xl"><Phone className="text-primary" /> Priority Support</h2>
    <div className="mt-5 border border-border bg-card p-6">
      <p className="text-sm leading-6">Get your own unique phone number to call or text the founder directly whenever you need help with your store or orders.</p>
      <p className="mt-3 font-display text-4xl">${PRIORITY_SUPPORT_MONTHLY_CENTS / 100}<span className="text-base text-muted-foreground"> / month</span></p>
    </div>

    <div className="mt-10 flex flex-wrap items-center gap-3"><Button asChild className="min-h-11"><Link to="/support"><Star /> Request a premium feature</Link></Button><p className="text-sm text-muted-foreground">Message TheTwatWaffler to sign up and arrange payment.</p></div>
  </main></AccountFrame>;
}
