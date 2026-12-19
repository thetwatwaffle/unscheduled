import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Crown, Phone, Star } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { myStoreOptions } from "@/lib/market-queries";
import { guardMemberFeatureAccess } from "@/lib/member-route-access";
import { getVendorPremiumOffers } from "@/lib/vendor-premium.functions";

export const Route = createFileRoute("/_authenticated/vendor-premium")({
  beforeLoad: ({ context, location }) => guardMemberFeatureAccess(context.queryClient, location.pathname),
  head: () => ({ meta: [{ title: "Vendor Premium Features — TRS Markets" }, { name: "description", content: "Members-only page." }, { property: "og:title", content: "Vendor Premium Features — TRS Markets" }, { property: "og:description", content: "Members-only page." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(myStoreOptions),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">This page could not be loaded. Please refresh.</p></AccountFrame>,
  component: VendorPremiumPage,
});

const GLOWS = ["shadow-[0_0_40px_rgba(168,85,247,0.55)] border-purple-400/60", "shadow-[0_0_40px_rgba(236,72,153,0.5)] border-pink-400/60"];

function VendorPremiumPage() {
  const { data: store } = useSuspenseQuery(myStoreOptions);
  const getOffers = useServerFn(getVendorPremiumOffers);
  // The offers are sent only to vendors, after the server has checked the session; nothing about them is in the page code.
  const offers = useQuery({ queryKey: ["vendor-premium-offers"], queryFn: () => getOffers(), enabled: Boolean(store), staleTime: 5 * 60_000 });
  const shell = (children: React.ReactNode) => <AccountFrame signedIn><main className="mx-auto max-w-5xl px-5 py-12"><h1 className="font-display text-3xl font-semibold sm:text-4xl">Premium features</h1>{children}</main></AccountFrame>;
  if (!store || offers.data === null) return shell(<p className="mt-4 text-muted-foreground">These features are only for vendor accounts.</p>);
  if (offers.isError) return shell(<p role="alert" className="mt-4 text-muted-foreground">This page could not be loaded. Please refresh.</p>);
  if (!offers.data) return shell(<p className="mt-4 text-muted-foreground">Loading…</p>);
  const o = offers.data;
  return shell(<>
    <p className="mt-3 max-w-2xl text-muted-foreground">{o.intro}</p>

    <h2 className="mt-10 flex items-center gap-2 font-display text-2xl"><Crown className="text-primary" /> {o.spotsTitle}</h2>
    <div className="mt-5 grid gap-5 sm:grid-cols-2">{o.spots.map((s, i) => <div key={s.slot} className={`border bg-card p-6 ${GLOWS[i % GLOWS.length]}`}>
      <p className="font-mono text-xs uppercase text-primary">Spot {s.slot}</p>
      <p className="mt-2 font-display text-4xl">{s.price}<span className="text-base text-muted-foreground"> / month</span></p>
      <p className="mt-3 text-sm text-muted-foreground">{s.text} {o.spotNote}</p>
    </div>)}</div>

    <h2 className="mt-12 flex items-center gap-2 font-display text-2xl"><Phone className="text-primary" /> {o.supportTitle}</h2>
    <div className="mt-5 border border-border bg-card p-6">
      <p className="text-sm leading-6">{o.supportText}</p>
      <p className="mt-3 font-display text-4xl">{o.supportPrice}<span className="text-base text-muted-foreground"> / month</span></p>
    </div>

    <div className="mt-10 flex flex-wrap items-center gap-3"><Button asChild className="min-h-11"><Link to="/support"><Star /> Request a premium feature</Link></Button><p className="text-sm text-muted-foreground">{o.signup}</p></div>
  </>);
}
