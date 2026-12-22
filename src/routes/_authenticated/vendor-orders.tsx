import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { MarketOrderCard } from "@/components/market-order-card";
import { ORDER_PERSONAL_INFO_DAYS } from "@/lib/market-math";
import { myStoreOptions } from "@/lib/market-queries";
import { vendorWorkflowOrdersOptions } from "@/lib/market-order-queries";
import { guardMemberFeatureAccess } from "@/lib/member-route-access";

export const Route = createFileRoute("/_authenticated/vendor-orders")({
  beforeLoad: ({ context, location }) => guardMemberFeatureAccess(context.queryClient, location.pathname),
  head: () => ({ meta: [
    { title: "Store Orders — TRS Markets" }, { name: "description", content: "Private vendor order acceptance, shipping evidence and order history." },
    { property: "og:title", content: "TRS Markets store orders" }, { property: "og:description", content: "Vendor-only store order management." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(myStoreOptions),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Orders could not be loaded. Please refresh.</p></AccountFrame>,
  component: VendorOrdersPage,
});

const sections = [
  { title: "Funding confirmations", statuses: ["funding"] },
  { title: "Pending — accept or reject", statuses: ["pending"] },
  { title: "Accepted orders", statuses: ["accepted"] },
  { title: "Shipped", statuses: ["shipped"] },
  { title: "Escrow", statuses: ["escrow"] },
  { title: "Admin dispute review", statuses: ["disputed"] },
  { title: "Refunds / payouts processing", statuses: ["refunding", "finalizing"] },
  { title: "Completed", statuses: ["completed"] },
  { title: "Cancelled / rejected", statuses: ["cancelled", "rejected"] },
] as const;

function VendorOrdersPage() {
  const { data: store } = useSuspenseQuery(myStoreOptions);
  if (!store) return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-16"><h1 className="font-display text-3xl">Orders</h1><p className="mt-4 text-muted-foreground">Your account isn't a vendor account.</p></main></AccountFrame>;
  return <AccountFrame signedIn><OrdersList vendorId={store.id} /></AccountFrame>;
}

function OrdersList({ vendorId }: { vendorId: string }) {
  const { data: orders } = useSuspenseQuery(vendorWorkflowOrdersOptions(vendorId));
  const websiteOrders = orders.filter((order) => order.status !== "manual");
  const manualOrders = orders.filter((order) => order.status === "manual");
  return <main className="mx-auto max-w-5xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">TRS Markets · Vendor</p>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><h1 className="font-display text-4xl font-semibold">Store orders</h1><Link to="/vendor" className="inline-flex min-h-11 items-center text-sm text-primary">My store</Link></div>
    <p className="mt-4 flex gap-2 text-sm leading-6 text-muted-foreground"><ShieldCheck aria-hidden className="mt-1 h-4 w-4 shrink-0 text-primary" />Buyer names and addresses are permanently erased {ORDER_PERSONAL_INFO_DAYS} days after submission. Products, totals, status history and non-personal transaction evidence remain.</p>
    {!orders.length && <p className="mt-10 text-muted-foreground">No orders yet.</p>}
    {sections.map((section) => {
      const matching = websiteOrders.filter((order) => (section.statuses as readonly string[]).includes(order.status));
      if (!matching.length) return null;
      return <section key={section.title} className="mt-10 border-t border-border pt-6"><h2 className="font-display text-2xl">{section.title}</h2><div className="mt-5 grid gap-4 lg:grid-cols-2">{matching.map((order) => <MarketOrderCard key={order.id} order={order} showBuyer />)}</div></section>;
    })}
    {manualOrders.length > 0 && <section className="mt-10 border-t border-border pt-6"><h2 className="font-display text-2xl">Manual payment history</h2><div className="mt-5 grid gap-4 lg:grid-cols-2">{manualOrders.map((order) => <MarketOrderCard key={order.id} order={order} showBuyer />)}</div></section>}
  </main>;
}
