import { XMR_ESCROW_OFFERED } from "@/lib/escrow-availability";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileCheck2, ShieldCheck } from "lucide-react";
import { PrivateEvidenceFile } from "@/components/private-evidence";
import { AccountFrame } from "@/components/account-frame";
import { TestXmrOrderActions } from "@/components/test-xmr-order-actions";
import { ManualOrderTracker } from "@/components/manual-order-tracker";
import { CancelOrderControl } from "@/components/cancel-order-control";
import { MainnetXmrOrderActions } from "@/components/mainnet-xmr-order-actions";
import { myAccountOptions } from "@/lib/account-queries";
import { myStoreOptions } from "@/lib/market-queries";
import { orderDetailOptions } from "@/lib/market-order-queries";
import { orderDeadline, orderStatusLabels } from "@/lib/market-orders";
import { formatUsd, ORDER_PERSONAL_INFO_DAYS } from "@/lib/market-math";
import { formatOrderXmr, orderWorkflowLabel } from "@/lib/order-xmr";
import { formatMainnetXmr, MAINNET_CONFIRMATIONS } from "@/lib/monero-mainnet";
import { guardMemberFeatureAccess } from "@/lib/member-route-access";

export const Route = createFileRoute("/_authenticated/orders_/$orderId")({
  beforeLoad: ({ context, location }) => guardMemberFeatureAccess(context.queryClient, location.pathname),
  head: () => ({ meta: [
    { title: "Order Details — TRS Markets" },
    { name: "description", content: "Private TRS market order products, totals, status, deadlines and history." },
    { property: "og:title", content: "TRS Market Order Details" },
    { property: "og:description", content: "Members-only order details and status." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(myAccountOptions),
      context.queryClient.ensureQueryData(myStoreOptions),
      context.queryClient.ensureQueryData(orderDetailOptions(params.orderId)),
    ]);
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">This order could not be loaded. Please refresh.</p></AccountFrame>,
  component: OrderDetailPage,
});

const eventLabels: Record<string, string> = {
  order_placed: "Order placed and test XMR moved to market hold",
  acceptance_expired: "Vendor acceptance expired; buyer fully refunded",
  vendor_accepted: "Vendor accepted the order",
  vendor_rejected: "Vendor rejected the order; buyer fully refunded",
  shipping_submitted: "Vendor submitted shipping evidence",
  shipping_approved: "Shipping approved; test XMR moved to escrow hold",
  shipping_rejected: "Shipping evidence rejected; vendor may resubmit",
  finalization_extended: "Buyer extended auto-finalization by 10 days",
  buyer_finalized: "Buyer confirmed delivery and finalized",
  auto_finalized: "Order auto-finalized",
  dispute_opened: "Buyer opened a dispute; finalization paused",
  dispute_resolved: "Admin resolved the dispute",
  mainnet_order_placed: "Order placed; real-XMR funding started with buyer-paid fee reserve",
  mainnet_transfer_relayed: "Real-XMR transaction broadcast; waiting for confirmations",
  mainnet_transfer_confirmed: "Real-XMR transaction reached ten confirmations and unlocked",
  buyer_finalization_started: "Buyer confirmed delivery; vendor payout and reserve return started",
  manual_order_placed: "Order placed",
  manual_vendor_rejected: "Vendor rejected the order",
  manual_shipped: "Vendor marked the order as shipped",
  manual_delivered: "Buyer marked the order as delivered",
  manual_dispute_opened: "Buyer opened a dispute",
  manual_dispute_settled: "An admin settled the dispute",
  buyer_cancelled: "Buyer cancelled the order",
  staff_cancelled: "Staff cancelled the order",
  auto_finalization_started: "Automatic vendor payout and buyer reserve return started",
};

function OrderDetailPage() {
  const { orderId } = Route.useParams();
  const { data } = useSuspenseQuery(orderDetailOptions(orderId));
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data: store } = useSuspenseQuery(myStoreOptions);
  if (!data) return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-16"><h1 className="font-display text-3xl">Order unavailable</h1><p className="mt-4 text-muted-foreground">This order does not exist or your account cannot view it.</p><Link to="/orders" className="mt-6 inline-flex min-h-11 items-center text-primary">Back to my orders</Link></main></AccountFrame>;
  const { order, events, shipment, transfers } = data;
  const deadline = orderDeadline(order);
  const isBuyer = account.id === order.buyer_id;
  const isVendor = store?.id === order.vendor_id;
  const canReviewShipping = account.isAdmin || account.level === "moderator";
  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <Link to={account.isAdmin ? "/admin/orders" : isVendor && !isBuyer ? "/vendor-orders" : "/orders"} className="text-sm text-primary">Back to orders</Link>
    <div className="mt-5 flex flex-wrap items-start justify-between gap-4"><div><p className="font-mono text-xs uppercase text-primary">TRS Markets · {orderWorkflowLabel(order.workflow)}</p><h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">Order details</h1></div><span className="border border-primary/50 px-3 py-2 font-mono text-xs uppercase text-primary">{orderStatusLabels[order.status] ?? order.status}</span></div>
    <p className="mt-4 break-all font-mono text-xs text-muted-foreground">{order.id}</p>
    <dl className="mt-7 grid gap-4 border-y border-border py-6 text-sm sm:grid-cols-2">
      <div><dt className="text-muted-foreground">Vendor</dt><dd className="mt-1 break-words">{order.vendorName}</dd></div>
      <div><dt className="text-muted-foreground">Buyer</dt><dd className="mt-1 break-words">@{order.buyer_username}</dd></div>
      <div><dt className="text-muted-foreground">Submitted</dt><dd className="mt-1">{new Date(order.created_at).toLocaleString()}</dd></div>
      <div><dt className="text-muted-foreground">Payment</dt><dd className="mt-1">{order.payment_method}</dd></div>
      {deadline && <div className="sm:col-span-2"><dt className="text-muted-foreground">{deadline.label}</dt><dd className="mt-1 text-primary">{new Date(deadline.at).toLocaleString()}</dd></div>}
      {order.status === "disputed" && <div className="sm:col-span-2"><dt className="text-muted-foreground">Auto-finalization</dt><dd className="mt-1 text-primary">Paused for admin review</dd></div>}
    </dl>

    {order.workflow === "manual" && order.status !== "manual" && <section className="mt-8"><h2 className="font-display text-2xl">Order status</h2><ManualOrderTracker order={order} isBuyer={isBuyer} isVendor={Boolean(isVendor)} isAdmin={account.isAdmin} /></section>}

    <section className="mt-8"><h2 className="font-display text-2xl">Products</h2><ul className="mt-4 divide-y divide-border border-y border-border">{order.items.map((item, index) => <li key={`${item.product}-${index}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 py-4"><div className="min-w-0"><p className="break-words font-medium">{item.quantity} × {item.product}</p><p className="mt-1 break-words text-sm text-muted-foreground">{item.option} · {formatUsd(item.price_cents)} each</p></div><p className="font-mono text-sm">{formatUsd(item.price_cents * item.quantity)}</p></li>)}</ul>
      <dl className="mt-5 space-y-2 text-sm"><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Items</dt><dd className="font-mono">{formatUsd(order.items_cents)}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Vendor shipping</dt><dd className="font-mono">{formatUsd(order.shipping_cents)}</dd></div><div className="flex justify-between gap-4 border-t border-border pt-3 text-base"><dt>Total</dt><dd className="text-right font-mono">{formatUsd(order.total_cents)}{formatOrderXmr(order) && <span className="mt-1 block text-primary">{formatOrderXmr(order)}</span>}</dd></div></dl>
    </section>

    {order.workflow === "mainnet_xmr" && order.network_fee_reserve_atomic && <section className="mt-8 border-t border-border pt-6"><h2 className="font-display text-2xl">Buyer-paid network fees</h2><dl className="mt-4 space-y-2 text-sm"><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Maximum fee reserve</dt><dd className="font-mono">{formatMainnetXmr(order.network_fee_reserve_atomic)} XMR</dd></div><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Actual fees recorded</dt><dd className="font-mono">{formatMainnetXmr(transfers.reduce((sum, transfer) => sum + BigInt(transfer.fee_atomic ?? "0"), 0n).toString())} XMR</dd></div></dl><p className="mt-3 text-xs leading-5 text-muted-foreground">The vendor's order principal is never reduced by network fees. Final vendor payout returns the unused reserve to the buyer.</p></section>}

    {transfers.length > 0 && <section className="mt-8 border-t border-border pt-6"><h2 className="font-display text-2xl">On-chain transfers</h2><ul className="mt-4 divide-y divide-border border-y border-border">{transfers.map(transfer => <li key={transfer.operation_id} className="py-4"><div className="flex flex-wrap justify-between gap-3"><span className="font-mono text-sm capitalize">{transfer.kind.replaceAll("_", " ")}</span><span className="text-sm capitalize text-primary">{transfer.state}{transfer.state === "relayed" ? ` · ${transfer.confirmations}/${MAINNET_CONFIRMATIONS}` : ""}</span></div><p className="mt-2 break-all font-mono text-xs text-muted-foreground">{transfer.txid ?? `Operation ${transfer.operation_id}`}</p><div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">{transfer.fee_atomic && <span>Fee: {formatMainnetXmr(transfer.fee_atomic)} XMR</span>}{transfer.recipient_amount_atomic && <span>Recipient: {formatMainnetXmr(transfer.recipient_amount_atomic)} XMR</span>}{transfer.reserve_recipient_amount_atomic && <span>Buyer reserve return: {formatMainnetXmr(transfer.reserve_recipient_amount_atomic)} XMR</span>}</div></li>)}</ul></section>}

    {(order.recipient_name || order.shipping_address || order.personal_info_erased_at) && <section className="mt-8 border-t border-border pt-6"><h2 className="font-display text-2xl">Delivery information</h2>{order.personal_info_erased_at ? <p className="mt-4 flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck aria-hidden className="mt-0.5 size-4 text-primary" />Personal information was permanently erased on {new Date(order.personal_info_erased_at).toLocaleDateString()}.</p> : <dl className="mt-4 space-y-3 text-sm">{order.recipient_name && <div><dt className="text-muted-foreground">Name</dt><dd className="mt-1 break-words">{order.recipient_name}</dd></div>}<div><dt className="text-muted-foreground">Shipping address</dt><dd className="mt-1 whitespace-pre-line break-words">{order.shipping_address}</dd></div><p className="text-xs text-muted-foreground">Permanently erased {ORDER_PERSONAL_INFO_DAYS} days after submission.</p></dl>}</section>}

    {order.manual_acknowledgement_at && <p className="mt-8 border-t border-border pt-6 text-sm leading-6 text-muted-foreground">Buyer acknowledged on {new Date(order.manual_acknowledgement_at).toLocaleString()} that {XMR_ESCROW_OFFERED ? "this manual-payment order has no escrow and that " : ""}an admin can help settle a dispute but cannot hold, return or refund money.</p>}

    {order.dispute_reason && <section className="mt-8 border-t border-border pt-6"><h2 className="font-display text-2xl">Buyer dispute</h2><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{order.dispute_reason}</p>{order.dispute_winner && <p className="mt-4 text-sm text-primary">Awarded to the {order.dispute_winner}. {order.close_reason}</p>}{!order.dispute_winner && order.dispute_resolved_at && order.close_reason && <p className="mt-4 break-words text-sm text-primary">{order.close_reason}</p>}</section>}

    {shipment && <section className="mt-8 border-t border-border pt-6"><h2 className="flex items-center gap-2 font-display text-2xl"><FileCheck2 className="text-primary" />Shipping evidence</h2><p className="mt-3 text-sm capitalize text-primary">{shipment.review_status}{shipment.late_submission ? " · submitted after the 72-hour target" : ""}</p><p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6">{shipment.evidence_text}</p>{shipment.evidence_path && <PrivateEvidenceFile path={shipment.evidence_path} />}{shipment.review_note && <p className="mt-4 text-sm text-muted-foreground">Review note: {shipment.review_note}</p>}</section>}

    <TestXmrOrderActions order={order} shipment={shipment} isBuyer={isBuyer} isVendor={Boolean(isVendor)} isAdmin={account.isAdmin} canReviewShipping={canReviewShipping} />
    <MainnetXmrOrderActions order={order} shipment={shipment} isBuyer={isBuyer} isVendor={Boolean(isVendor)} isAdmin={account.isAdmin} canReviewShipping={canReviewShipping} />
    <CancelOrderControl orderId={order.id} workflow={order.workflow} status={order.status} isBuyer={isBuyer} isStaff={canReviewShipping} />

    {events.length > 0 && <section className="mt-10 border-t border-border pt-6"><h2 className="font-display text-2xl">Order history</h2><ol className="mt-5 space-y-4">{events.map((event) => <li key={event.id} className="border-l-2 border-primary/40 pl-4"><p className="text-sm">{eventLabels[event.kind] ?? event.kind.replaceAll("_", " ")}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(event.created_at).toLocaleString()}</p></li>)}</ol></section>}
  </main></AccountFrame>;
}
