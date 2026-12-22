import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

type Props = { orderId: string; workflow: string; status: string; isBuyer: boolean; isStaff: boolean };

export function canCancelOrder({ workflow, status, isBuyer, isStaff }: Omit<Props, "orderId">) {
  if (!isBuyer && !isStaff) return false;
  if (workflow === "manual") return ["manual", "pending", "accepted"].includes(status) || (isStaff && ["shipped", "disputed"].includes(status));
  if (status === "pending" || status === "accepted") return true;
  return workflow === "test_xmr" && isStaff && (status === "escrow" || status === "disputed");
}

export function CancelOrderControl(props: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("cancel_market_order", { _order_id: props.orderId, _reason: reason });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { setOpen(false); void queryClient.invalidateQueries(); },
  });
  if (!canCancelOrder(props)) return null;
  const refundNote = props.workflow === "manual"
    ? "This was a direct payment. Cancelling closes the order here, but any money already sent must be settled between buyer and vendor."
    : "The held XMR is returned to the buyer.";
  return <section className="mt-8 border-t border-border pt-6">
    <h2 className="font-display text-2xl">Cancel order</h2>
    <p className="mt-2 text-sm leading-6 text-muted-foreground">{props.isStaff && !props.isBuyer ? "Staff can cancel this order if something looks wrong." : "You can cancel this order."} {refundNote}</p>
    {!open ? <Button variant="destructive" className="mt-4 min-h-11" onClick={() => setOpen(true)}><XCircle /> Cancel order</Button> :
      <div className="mt-4 space-y-3">
        <label className="block text-sm" htmlFor="cancel-reason">Reason for cancelling</label>
        <Textarea id="cancel-reason" aria-required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        {cancel.error && <p className="text-sm text-destructive">{cancel.error.message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="destructive" className="min-h-11" disabled={cancel.isPending || reason.trim().length < 3} onClick={() => cancel.mutate()}>{cancel.isPending ? "Cancelling…" : "Confirm cancellation"}</Button>
          <Button variant="outline" className="min-h-11" onClick={() => setOpen(false)}>Keep order</Button>
        </div>
      </div>}
  </section>;
}
