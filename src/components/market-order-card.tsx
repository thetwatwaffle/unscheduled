import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Clock3 } from "lucide-react";
import type { MarketOrderView } from "@/lib/market-order-queries";
import { orderDeadline, orderStatusLabels } from "@/lib/market-orders";
import { formatUsd } from "@/lib/market-math";
import { ManualOrderTracker } from "@/components/manual-order-tracker";
import { formatOrderXmr } from "@/lib/order-xmr";

export function MarketOrderCard({ order, showBuyer = false }: { order: MarketOrderView; showBuyer?: boolean }) {
  const deadline = orderDeadline(order);
  return <article className="border border-border p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="break-all font-mono text-xs text-muted-foreground">{order.id}</p>
        <h3 className="mt-2 break-words font-display text-xl">{order.vendorName}</h3>
        {showBuyer && <p className="mt-1 break-words text-sm text-muted-foreground">Buyer: @{order.buyer_username}</p>}
      </div>
      <span className="border border-primary/50 px-2 py-1 font-mono text-[11px] uppercase text-primary">{orderStatusLabels[order.status] ?? order.status}</span>
    </div>
    <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
      <p className="text-muted-foreground">Submitted <span className="text-foreground">{new Date(order.created_at).toLocaleString()}</span></p>
      <p className="sm:text-right"><span className="font-mono">{formatUsd(order.total_cents)}</span>{formatOrderXmr(order) && <span className="block font-mono text-primary">{formatOrderXmr(order)}</span>}</p>
    </div>
    {order.workflow === "manual" && order.status !== "manual" && <ManualOrderTracker order={order} compact />}
    {deadline && <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground"><Clock3 aria-hidden className="mt-0.5 size-4 shrink-0" />{deadline.label}: {new Date(deadline.at).toLocaleString()}</p>}
    {order.close_reason && <p className="mt-3 text-sm text-muted-foreground">{order.close_reason}</p>}
    <Link to="/orders/$orderId" params={{ orderId: order.id }} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm text-primary">View order <ArrowUpRight aria-hidden className="size-4" /></Link>
  </article>;
}
