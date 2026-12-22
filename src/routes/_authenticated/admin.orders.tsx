import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { AccountFrame } from "@/components/account-frame";
import { MarketOrderCard } from "@/components/market-order-card";
import { myAccountOptions } from "@/lib/account-queries";
import { adminOrdersOptions } from "@/lib/market-order-queries";

export const Route = createFileRoute("/_authenticated/admin/orders")({
  head: () => ({ meta: [
    { title: "All Market Orders — TRS Admin" },
    { name: "description", content: "Private administrator oversight of every ongoing TRS market order and dispute." },
    { property: "og:title", content: "TRS Admin Order Oversight" },
    { property: "og:description", content: "Admin-only market order and dispute review." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    await context.queryClient.ensureQueryData(adminOrdersOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-5xl px-5 py-16">Order oversight could not be loaded. Please refresh.</p></AccountFrame>,
  component: AdminOrdersPage,
});

const groups = [
  { title: "Disputes awaiting a decision", statuses: ["disputed"] },
  { title: "Escrow", statuses: ["escrow"] },
  { title: "Shipped (direct payment)", statuses: ["shipped"] },
  { title: "Accepted / awaiting shipping", statuses: ["accepted"] },
  { title: "Pending vendor acceptance", statuses: ["pending"] },
  { title: "Funding / refunds / payouts processing", statuses: ["funding", "refunding", "finalizing"] },
  { title: "Completed", statuses: ["completed"] },
  { title: "Cancelled / rejected", statuses: ["cancelled", "rejected"] },
] as const;

function AdminOrdersPage() {
  const { data: orders } = useSuspenseQuery(adminOrdersOptions);
  const websiteOrders = orders.filter((order) => order.status !== "manual");
  return <AccountFrame signedIn><main className="mx-auto max-w-6xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">Administration · Market oversight</p>
    <h1 className="mt-3 font-display text-4xl font-semibold">All ongoing orders</h1>
    <p className="mt-4 max-w-3xl text-sm leading-6 text-muted-foreground">Follow every order from submission through completion. Only admins decide disputes; on direct-payment orders no funds are held, so a dispute there is settled by talking it through. Moderators can review shipping evidence from their own queue.</p>
    {!websiteOrders.length && <p className="mt-10 text-muted-foreground">No orders yet.</p>}
    {groups.map((group) => {
      const matching = websiteOrders.filter((order) => (group.statuses as readonly string[]).includes(order.status));
      if (!matching.length) return null;
      return <section key={group.title} className="mt-10 border-t border-border pt-6"><h2 className="font-display text-2xl">{group.title}</h2><div className="mt-5 grid gap-4 lg:grid-cols-2">{matching.map((order) => <MarketOrderCard key={order.id} order={order} showBuyer />)}</div></section>;
    })}
  </main></AccountFrame>;
}
