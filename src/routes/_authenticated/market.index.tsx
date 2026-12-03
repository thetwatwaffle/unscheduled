import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { AccountFrame } from "@/components/account-frame";
import { MarketCard } from "@/components/market/market-card";
import { FeaturedVendors } from "@/components/market/featured-vendors";
import { ProductSearch } from "@/components/market/product-search";
import { categoriesOptions, featuredVendorsOptions, vendorsOptions } from "@/lib/market-queries";

export const Route = createFileRoute("/_authenticated/market/")({
  head: () => ({ meta: [
    { title: "TRS Markets — The Reference Standard" }, { name: "description", content: "Members-only TRS Markets: browse community vendor stores." },
    { property: "og:title", content: "TRS Markets" }, { property: "og:description", content: "Where the Community Connects." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(vendorsOptions), context.queryClient.ensureQueryData(categoriesOptions), context.queryClient.ensureQueryData(featuredVendorsOptions)]),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">TRS Markets could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Not found.</p></AccountFrame>,
  component: MarketPage,
});

function MarketPage() {
  const { data: vendors } = useSuspenseQuery(vendorsOptions);
  const { data: featured } = useSuspenseQuery(featuredVendorsOptions);
  const featuredIds = new Set(featured.map((row) => row.vendor_id));
  const remainingVendors = vendors.filter((vendor) => !featuredIds.has(vendor.id));
  return <AccountFrame signedIn>
    <section className="border-b border-border bg-linear-to-b from-primary/20 to-background">
      <div className="mx-auto max-w-6xl px-5 py-8 text-left md:py-24 md:text-center">
        <h1 className="font-display text-3xl font-semibold md:text-6xl">Welcome to TRS Markets</h1>
        <p className="mt-4 font-mono text-sm uppercase tracking-widest text-primary">Where the Community Connects</p>
      </div>
    </section>
    <main className="mx-auto max-w-6xl px-5 py-6 md:py-12">
      <FeaturedVendors rows={featured} />
      <ProductSearch />
      <h2 className="font-display text-2xl">All vendors <span className="text-muted-foreground">/ {vendors.length}</span></h2>
      {vendors.length === 0 ? <p className="mt-6 text-muted-foreground">No vendor stores are open yet.</p> : remainingVendors.length === 0 ? <p className="mt-6 text-muted-foreground">Every open store is featured above.</p> :
        <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {remainingVendors.map((v) => <li key={v.id}><Link to="/market/$vendorId" params={{ vendorId: v.id }} className="block h-full"><MarketCard imageUrl={v.imageUrl} name={v.name} round /></Link></li>)}
        </ul>}
    </main>
  </AccountFrame>;
}
