import { XMR_ESCROW_OFFERED } from "@/lib/escrow-availability";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { MarketOrderCard } from "@/components/market-order-card";
import { buyerOrdersOptions } from "@/lib/market-order-queries";
import { guardMemberFeatureAccess } from "@/lib/member-route-access";

export const Route = createFileRoute("/_authenticated/orders")({
  beforeLoad: ({ context, location }) => guardMemberFeatureAccess(context.queryClient, location.pathname),
  head: () => ({ meta: [
    { title: "My Orders — TRS Markets" },
    { name: "description", content: "Private buyer order status and history for TRS Markets." },
    { property: "og:title", content: "My TRS Market Orders" },
    { property: "og:description", content: "Members-only TRS Markets order tracking." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(buyerOrdersOptions),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-5xl px-5 py-16">Orders could not be loaded. Please refresh.</p></AccountFrame>,
  component: BuyerOrdersPage,
});

const sections = [
  { status: "funding", title: "Funding confirmations", detail: "Real-XMR funding needs ten confirmations before vendor acceptance." },
  { status: "pending", title: "Pending orders", detail: "Waiting for the vendor to accept or reject." },
  { status: "accepted", title: "Accepted orders", detail: "The vendor accepted the order and is preparing it." },
  { status: "shipped", title: "Shipped orders", detail: "The vendor marked these as shipped. Mark an order delivered when it arrives, or open a dispute." },
  { status: "escrow", title: "Escrow orders", detail: "Shipping was verified. Finalize when your package arrives." },
  { status: "disputed", title: "Admin dispute review", detail: "An admin is looking into these orders." },
  { status: "refunding", title: "Refunds processing", detail: "Real-XMR buyer refunds are confirming on-chain." },
  { status: "finalizing", title: "Payouts processing", detail: "Vendor payouts and unused buyer reserves are confirming on-chain." },
  { status: "completed", title: "Completed orders", detail: "Finalized orders and resolved disputes." },
  { status: "closed", title: "Cancelled / rejected", detail: XMR_ESCROW_OFFERED ? "Closed orders. Website-XMR orders here were fully refunded." : "Closed orders." },
] as const;

function BuyerOrdersPage() {
  const { data: orders } = useSuspenseQuery(buyerOrdersOptions);
  const websiteOrders = orders.filter((order) => order.status !== "manual");
  const manualOrders = orders.filter((order) => order.status === "manual");
  return <AccountFrame signedIn><main className="mx-auto max-w-5xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">TRS Markets · Buyer</p>
    <h1 className="mt-3 font-display text-4xl font-semibold">My orders</h1>
    <p className="mt-4 flex items-start gap-2 text-sm leading-6 text-muted-foreground"><ShieldCheck aria-hidden className="mt-1 size-4 shrink-0 text-primary" />Follow each order step by step as the vendor moves it along.{XMR_ESCROW_OFFERED && " Each order is clearly labeled test XMR or real mainnet XMR. Real-XMR orders show on-chain transfer status, actual network fees, and unused reserve returns."}</p>
    {!orders.length && <div className="mt-10 border-y border-border py-8"><p className="text-muted-foreground">You have no orders yet.</p><Link to="/market" className="mt-4 inline-flex min-h-11 items-center text-primary">Browse TRS Markets</Link></div>}
    {sections.map((section) => {
      const matching = websiteOrders.filter((order) => section.status === "closed" ? ["cancelled", "rejected"].includes(order.status) : order.status === section.status);
      if (!matching.length) return null;
      return <section key={section.status} className="mt-10 border-t border-border pt-6">
        <h2 className="font-display text-2xl">{section.title}</h2><p className="mt-2 text-sm text-muted-foreground">{section.detail}</p>
        <div className="mt-5 grid gap-4 lg:grid-cols-2">{matching.map((order) => <MarketOrderCard key={order.id} order={order} />)}</div>
      </section>;
    })}
    {manualOrders.length > 0 && <section className="mt-10 border-t border-border pt-6"><h2 className="font-display text-2xl">Manual payment history</h2><p className="mt-2 text-sm text-muted-foreground">These earlier orders used payment details sent directly to the vendor.</p><div className="mt-5 grid gap-4 lg:grid-cols-2">{manualOrders.map((order) => <MarketOrderCard key={order.id} order={order} />)}</div></section>}
  </main></AccountFrame>;
}
