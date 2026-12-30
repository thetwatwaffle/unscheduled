import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import { z } from "zod";
import { useSuspenseQuery } from "@tanstack/react-query";
import { AccountFrame } from "@/components/account-frame";
import { VendorCard } from "@/components/market/vendor-card";
import { FeaturedVendors } from "@/components/market/featured-vendors";
import { ProductSearch } from "@/components/market/product-search";
import { ProductBrowser } from "@/components/market/product-browser";
import { browseProductsOptions, categoriesOptions, featuredVendorsOptions, vendorsOptions, type BrowseFilters } from "@/lib/market-queries";
import { browseCategoryPair, browsePage, browseSort } from "@/lib/market-search";

const searchDefaults = { view: "vendors", sort: "newest", category: "", subcategory: "", page: 1 };
const marketSearch = z.object({
  view: z.string().default("vendors").catch("vendors"),
  sort: z.string().default("newest").catch("newest"),
  category: z.string().default("").catch(""),
  subcategory: z.string().default("").catch(""),
  page: z.number().int().default(1).catch(1),
});
type Taxonomy = Parameters<typeof browseCategoryPair>[2];
function browseFilters(search: { sort: string; category: string; subcategory: string; page: number }, taxonomy: Taxonomy): BrowseFilters {
  return { ...browseCategoryPair(search.category, search.subcategory, taxonomy), sort: browseSort(search.sort), page: browsePage(search.page) };
}

export const Route = createFileRoute("/_authenticated/market/")({
  head: () => ({ meta: [
    { title: "TRS Markets — The Reference Standard" }, { name: "description", content: "Members-only TRS Markets: browse community vendor stores." },
    { property: "og:title", content: "TRS Markets" }, { property: "og:description", content: "A Higher Standard of Commerce." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  validateSearch: marketSearch,
  search: { middlewares: [stripSearchParams(searchDefaults)] },
  loaderDeps: ({ search }) => ({ view: search.view, sort: search.sort, category: search.category, subcategory: search.subcategory, page: search.page }),
  loader: async ({ context, deps }) => {
    const [, taxonomy] = await Promise.all([context.queryClient.ensureQueryData(vendorsOptions), context.queryClient.ensureQueryData(categoriesOptions), context.queryClient.ensureQueryData(featuredVendorsOptions)]);
    if (deps.view === "products") await context.queryClient.ensureQueryData(browseProductsOptions(browseFilters(deps, taxonomy)));
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">TRS Markets could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Not found.</p></AccountFrame>,
  component: MarketPage,
});

function MarketPage() {
  const { data: vendors } = useSuspenseQuery(vendorsOptions);
  const { data: featured } = useSuspenseQuery(featuredVendorsOptions);
  const { data: taxonomy } = useSuspenseQuery(categoriesOptions);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const products = search.view === "products";
  const featuredIds = new Set(featured.map((row) => row.vendor_id));
  const remainingVendors = vendors.filter((vendor) => !featuredIds.has(vendor.id));
  return <AccountFrame signedIn>
    <section className="border-b border-border bg-linear-to-b from-primary/20 to-background">
      <div className="mx-auto max-w-6xl px-5 py-8 text-center md:py-24">
        <h1 className="font-display text-3xl font-semibold md:text-6xl">TRS Markets</h1>
        <p className="mt-4 font-mono text-sm uppercase tracking-widest text-primary">Verified Vendors. Private Commerce.</p>
        <p className="mt-3 text-base text-muted-foreground md:text-lg">A Higher Standard of Commerce.</p>
      </div>
    </section>
    <main className="mx-auto max-w-6xl px-5 py-6 md:py-12">
      <ProductSearch action={<Link to="/market" search={{ view: products ? "vendors" : "products" }} className="ml-auto inline-flex min-h-10 shrink-0 items-center rounded-full bg-primary px-3 font-mono text-xs font-semibold uppercase tracking-wider text-primary-foreground shadow-[0_0_18px_0_oklch(0.72_0.19_305_/_45%)] transition-shadow hover:shadow-[0_0_26px_2px_oklch(0.72_0.19_305_/_60%)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">{products ? "View all Vendors" : "View All Products"}</Link>} />
      {products ? <ProductBrowser filters={browseFilters(search, taxonomy)} onChange={(next) => { void navigate({ to: ".", search: { view: "products", ...next } }); }} /> : <>
      <FeaturedVendors rows={featured} vendors={vendors} />
      <h2 className="font-display text-2xl">All vendors <span className="text-muted-foreground">/ {vendors.length}</span></h2>
      {vendors.length === 0 ? <p className="mt-6 text-muted-foreground">No vendor stores are open yet.</p> : remainingVendors.length === 0 ? <p className="mt-6 text-muted-foreground">Every open store is featured above.</p> :
        <ul className="mt-6 grid grid-cols-2 gap-4">
          {remainingVendors.map((v) => <li key={v.id} className="min-w-0"><Link to="/market/$vendorId" params={{ vendorId: v.id }} className="block h-full"><VendorCard vendor={v} /></Link></li>)}
        </ul>}
      </>}
    </main>
  </AccountFrame>;
}
