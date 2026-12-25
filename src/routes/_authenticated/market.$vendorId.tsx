import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { StoreOwnersView } from "@/components/market/store-owners";
import { StoreEventsView } from "@/components/market/store-events";
import { StoreReferralsView } from "@/components/market/store-referrals";
import { myStoreOptions } from "@/lib/market-queries";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, MessageSquare } from "lucide-react";
import { vendorChatRoomOptions } from "@/lib/chat-queries";
import { AccountFrame } from "@/components/account-frame";
import { useState } from "react";
import { ProductGrid } from "@/components/market/product-grid";
import { MarketSelect } from "@/components/market/market-select";
import { sortProducts, sortChoices, sortLabels, type ProductSort } from "@/lib/market-search";
import { StoreReviews } from "@/components/market/store-reviews";
import { Stars } from "@/components/market/market-card";
import { storeOptions } from "@/lib/market-queries";
import { StorePoliciesView } from "@/components/market/store-policies-form";
import { storePoliciesOptions } from "@/lib/store-policies";
import { formatUsd } from "@/lib/market-math";

export const Route = createFileRoute("/_authenticated/market/$vendorId")({
  head: () => ({ meta: [
    { title: "Vendor Store — TRS Markets" }, { name: "description", content: "A TRS Markets vendor store." },
    { property: "og:title", content: "TRS Markets store" }, { property: "og:description", content: "Members-only vendor store." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context, params }) => {
    const store = await context.queryClient.ensureQueryData(storeOptions(params.vendorId));
    if (!store) throw notFound();
    await context.queryClient.ensureQueryData(storePoliciesOptions(params.vendorId));
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">This store could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><div className="mx-auto max-w-6xl px-5 py-16"><p>This store doesn't exist.</p><Link to="/market" className="mt-4 inline-block text-primary">Back to TRS Markets</Link></div></AccountFrame>,
  component: StorePage,
});

function StorePage() {
  const { vendorId } = Route.useParams();
  const { data: store } = useSuspenseQuery(storeOptions(vendorId));
  const [sort, setSort] = useState<ProductSort>("newest");
  const { data: chatRoom } = useQuery(vendorChatRoomOptions(vendorId));
  const { data: myStore } = useQuery(myStoreOptions);
  if (!store) return null;
  const rating = store.rating;
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-6xl px-5 py-10">
      <Link to="/market" className="inline-flex items-center gap-2 font-mono text-xs uppercase text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> All vendors</Link>
      <header className="mt-6 flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
        <div className="h-28 w-28 shrink-0 overflow-hidden rounded-full bg-muted">{store.imageUrl && <img src={store.imageUrl} alt="" className="h-full w-full object-cover" />}</div>
        <div className="min-w-0"><h1 className="break-words font-display text-4xl font-semibold">{store.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{rating.review_count ? <><Stars value={Math.round(rating.average_rating)} /> {rating.average_rating.toFixed(1)} store rating · {rating.review_count} review{rating.review_count === 1 ? "" : "s"}</> : "No reviews yet"}</p>
          {store.bio && <p className="mt-3 max-w-2xl whitespace-pre-line text-muted-foreground">{store.bio}</p>}
          {chatRoom ? <Link to="/chat" search={{ room: chatRoom.id }} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 font-mono text-xs font-semibold uppercase tracking-wider text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"><MessageSquare className="h-4 w-4" aria-hidden />Vendor chat room</Link> : null}</div>
      </header>
      <StoreOwnersView owners={store.owners} />
      <StoreEventsView vendorId={vendorId} />
      <StoreReferralsView vendorId={vendorId} ownStore={myStore?.id === vendorId} />
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section className="rounded-lg border border-border p-5">
          <h2 className="font-mono text-xs uppercase text-primary">Accepted payment methods</h2>
          {store.payment_methods.length ? <ul className="mt-3 flex flex-wrap gap-2">{store.payment_methods.map((m) => <li key={m} className="rounded-full border border-border px-3 py-1 text-sm">{m}</li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Not listed yet.</p>}
          <p className="mt-4 text-sm text-muted-foreground">Shipping: {store.shipping_cents ? `${formatUsd(store.shipping_cents)} once per order` : "Free"}</p>
        </section>
        <section className="rounded-lg border border-border p-5">
          <h2 className="font-mono text-xs uppercase text-primary">Contact &amp; payment addresses</h2>
          {store.contacts.length ? <dl className="mt-3 space-y-2 text-sm">{store.contacts.map((c, i) => <div key={i} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2"><dt className="text-muted-foreground">{c.type}</dt><dd className="break-all font-mono text-xs leading-5">{c.value}</dd></div>)}</dl> : <p className="mt-3 text-sm text-muted-foreground">Not listed yet.</p>}
        </section>
      </div>
      <StorePoliciesView vendorId={vendorId} />
      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="font-display text-2xl">Listings <span className="text-muted-foreground">/ {store.products.length}</span></h2><div className="w-full sm:w-60"><MarketSelect label="Sort listings" value={sort} onChange={(value) => { if (sortChoices.some((s) => s === value)) setSort(value as ProductSort); }} options={sortChoices.map((value) => ({ value, label: sortLabels[value] }))} /></div></div>
        {store.products.length === 0 ? <p className="mt-6 text-muted-foreground">No listings yet.</p> : <ProductGrid products={sortProducts(store.products, sort)} />}
      </section>
      <StoreReviews vendorId={vendorId} reviewCount={rating.review_count} averageRating={rating.average_rating} />
    </main>
  </AccountFrame>;
}
