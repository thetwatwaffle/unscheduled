import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { MarketOrderView } from "@/lib/market-order-queries";
import { manualOrderActions, manualOrderSteps, type ManualOrderAction } from "@/lib/market-orders";

type Props = { order: MarketOrderView; isBuyer?: boolean; isVendor?: boolean; isAdmin?: boolean; compact?: boolean };

/** Step-by-step status for direct-payment orders. `compact` shows the steps only, without buttons. */
export function ManualOrderTracker({ order, isBuyer = false, isVendor = false, isAdmin = false, compact = false }: Props) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<ManualOrderAction | null>(null);
  const [note, setNote] = useState("");
  const step = useMutation({
    mutationFn: async (action: ManualOrderAction) => {
      const { error } = await supabase.rpc("advance_manual_order", { _order_id: order.id, _action: action, _note: note });
      if (error) throw new Error(error.message || "The order could not be updated. Please try again.");
    },
    onSuccess: () => { setAsking(null); setNote(""); void queryClient.invalidateQueries({ queryKey: ["market"] }); },
  });
  const actions = compact ? [] : manualOrderActions({ status: order.status, isBuyer, isVendor, isAdmin });
  const can = (action: ManualOrderAction) => actions.includes(action);
  const steps = manualOrderSteps(order);
  const closed = order.status === "rejected" || order.status === "cancelled";
  const open = (action: ManualOrderAction) => { step.reset(); setNote(""); setAsking(action); };
  const minNote = asking === "dispute" ? 10 : asking === "settle" ? 3 : 0;

  return <div className={compact ? "mt-4" : "mt-5"}>
    <ol className={compact ? "space-y-1.5 text-sm" : "space-y-3 text-base"}>
      {steps.map((item) => {
        const action = item.key === "delivered" ? "delivered" : item.key === "dispute" ? "dispute" : null;
        const clickable = action !== null && !item.done && can(action);
        const mark = item.kind === "light"
          ? <span aria-hidden className={`inline-block size-3.5 shrink-0 rounded-full ${item.done ? "bg-primary shadow-[0_0_10px_2px] shadow-primary/70" : "border border-muted-foreground/50"}`} />
          : <span aria-hidden className={`inline-flex size-5 shrink-0 items-center justify-center rounded-sm border ${item.done ? "border-emerald-500 bg-emerald-500 text-white" : clickable ? "border-primary" : "border-muted-foreground/50"}`}>{item.done && <Check className="size-4" strokeWidth={3} />}</span>;
        const text = <span className={item.done ? "text-foreground" : "text-muted-foreground"}>{item.label}</span>;
        return <li key={item.key} className="flex min-h-6 items-center gap-3">
          {clickable && action
            ? <button type="button" onClick={() => open(action)} className="-my-2 flex min-h-11 items-center gap-3 text-left" aria-label={action === "delivered" ? "Mark as delivered" : "Open a dispute"}>{text}{mark}</button>
            : <>{text}{mark}<span className="sr-only">{item.done ? "done" : "not yet"}</span></>}
        </li>;
      })}
    </ol>
    {closed && <p className="mt-3 text-sm text-destructive">{order.status === "rejected" ? "The vendor rejected this order." : "This order was cancelled."}</p>}
    {order.status === "disputed" && <p className="mt-3 text-sm text-muted-foreground">An admin is looking into this dispute. No funds are held on direct-payment orders, so the admin can only help both sides settle it.</p>}

    {!compact && (can("accept") || can("ship")) && !asking && <div className="mt-5 flex flex-wrap gap-2">
      {can("accept") && <Button className="min-h-11" disabled={step.isPending} onClick={() => step.mutate("accept")}>Accept order</Button>}
      {can("reject") && <Button variant="destructive" className="min-h-11" disabled={step.isPending} onClick={() => open("reject")}>Reject order</Button>}
      {can("ship") && <Button className="min-h-11" disabled={step.isPending} onClick={() => step.mutate("ship")}>Mark as shipped</Button>}
    </div>}
    {!compact && can("settle") && !asking && <Button className="mt-5 min-h-11" onClick={() => open("settle")}>Settle dispute</Button>}
    {!compact && isAdmin && order.status === "disputed" && (isBuyer || isVendor) && <p className="mt-3 text-sm text-muted-foreground">Another admin must settle a dispute on your own order.</p>}

    {asking && <div className="mt-5 space-y-3 rounded-md border border-border p-4">
      <p className="text-sm leading-6">{{
        delivered: "Confirm that your order arrived. This completes the order and can't be undone.",
        dispute: "Tell the admin what went wrong. No funds are held on this order, so the admin can't refund you — they can only help you and the vendor settle it.",
        reject: "Reject this order? You can add a reason for the buyer.",
        settle: "Close this dispute. No funds are held or moved; add a note on how it was settled for the buyer and vendor to see.",
        accept: "", ship: "",
      }[asking]}</p>
      {asking !== "delivered" && <Textarea aria-required={minNote > 0 || undefined} aria-label={asking === "reject" ? "Reason (optional)" : asking === "dispute" ? "What went wrong" : "How it was settled"} maxLength={asking === "reject" ? 400 : 1000} value={note} onChange={(event) => setNote(event.target.value)} />}
      <div className="flex flex-wrap gap-2">
        <Button variant={asking === "reject" ? "destructive" : "default"} className="min-h-11" disabled={step.isPending || note.trim().length < minNote} onClick={() => step.mutate(asking)}>{step.isPending ? "Saving…" : { delivered: "Yes, it was delivered", dispute: "Open dispute", reject: "Reject order", settle: "Settle dispute", accept: "Accept", ship: "Shipped" }[asking]}</Button>
        <Button variant="outline" className="min-h-11" disabled={step.isPending} onClick={() => setAsking(null)}>Go back</Button>
      </div>
    </div>}
    {step.error && <p role="alert" className="mt-3 text-sm text-destructive">{step.error.message}</p>}
  </div>;
}
