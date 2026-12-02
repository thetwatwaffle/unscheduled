import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { formatUsd, ORDER_PERSONAL_INFO_DAYS } from "@/lib/market-math";
import { myStoreOptions, vendorOrdersOptions } from "@/lib/market-queries";

export const Route = createFileRoute("/_authenticated/vendor-orders")({
  head: () => ({ meta: [
    { title: "Orders — TRS Markets" }, { name: "description", content: "Orders and shipping info sent to your TRS Markets store." },
    { property: "og:title", content: "TRS Markets orders" }, { property: "og:description", content: "Vendor orders." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(myStoreOptions),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Orders could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Not found.</p></AccountFrame>,
  component: OrdersPage,
});

function erasesOn(createdAt: string) {
  return new Date(new Date(createdAt).getTime() + ORDER_PERSONAL_INFO_DAYS * 86400000).toLocaleDateString();
}

function OrdersPage() {
  const { data: store } = useSuspenseQuery(myStoreOptions);
  if (!store) return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-16"><h1 className="font-display text-3xl">Orders</h1><p className="mt-4 text-muted-foreground">Your account isn't a vendor account.</p></main></AccountFrame>;
  return <AccountFrame signedIn><OrdersList vendorId={store.id} /></AccountFrame>;
}

function OrdersList({ vendorId }: { vendorId: string }) {
  const { data: orders, isPending, isError } = useQuery(vendorOrdersOptions(vendorId));
  return <main className="mx-auto max-w-4xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">TRS Markets · Vendor</p>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><h1 className="font-display text-4xl font-semibold">Orders</h1><Link to="/vendor" className="text-sm text-primary">My store</Link></div>
    <p className="mt-4 flex gap-2 text-sm leading-6 text-muted-foreground"><ShieldCheck aria-hidden className="mt-1 h-4 w-4 shrink-0 text-primary" />For OPSEC, each buyer's name and shipping address are permanently erased {ORDER_PERSONAL_INFO_DAYS} days after the order is sent. The items, totals and payment proof stay as a record.</p>
    {isPending ? <p className="mt-10 text-muted-foreground">Loading orders…</p> : isError ? <p role="alert" className="mt-10 text-destructive">Orders could not be loaded. Please refresh.</p> :
      !orders?.length ? <p className="mt-10 text-muted-foreground">No orders yet.</p> :
      <ul className="mt-8 space-y-6">{orders.map((o) => <li key={o.id} className="rounded-lg border border-border p-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><div className="min-w-0"><p className="truncate font-medium">From @{o.buyer_username}</p><p className="text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString()}</p></div><p className="font-mono">{formatUsd(o.total_cents)}</p></div>
        <ul className="mt-4 space-y-1 text-sm">{o.items.map((i, n) => <li key={n} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><span className="min-w-0 break-words">{i.quantity} × {i.product} · {i.option}</span><span className="font-mono text-muted-foreground">{formatUsd(i.price_cents * i.quantity)}</span></li>)}
          <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-muted-foreground"><span>Shipping</span><span className="font-mono">{formatUsd(o.shipping_cents)}</span></li></ul>
        <dl className="mt-4 grid gap-2 border-t border-border pt-4 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Payment method</dt><dd>{o.payment_method}</dd>
          <dt className="text-muted-foreground">Payment proof</dt><dd className="break-all font-mono text-xs leading-5">{o.payment_reference || "—"}</dd>
          {o.personal_info_erased_at ? <><dt className="text-muted-foreground">Shipping info</dt><dd className="text-muted-foreground">Erased {new Date(o.personal_info_erased_at).toLocaleDateString()}</dd></> : <>
            <dt className="text-muted-foreground">Name</dt><dd className="break-words">{o.recipient_name}</dd>
            <dt className="text-muted-foreground">Ship to</dt><dd className="whitespace-pre-line break-words">{o.shipping_address}</dd>
            <dt className="text-muted-foreground">Erased on</dt><dd className="text-muted-foreground">{erasesOn(o.created_at)}</dd></>}
        </dl>
      </li>)}</ul>}
  </main>;
}
