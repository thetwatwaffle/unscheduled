import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, PackageCheck, RefreshCw, Scale, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isIndependentOfOrder } from "@/lib/private-files";
import type { MarketOrderView, ShipmentView } from "@/lib/market-order-queries";
import { uploadShippingEvidence } from "@/lib/market-order-queries";
import { canExtendTestXmrOrder, canOpenTestXmrDispute, disputeAvailableAt, nextExtensionAvailableAt, ORDER_EXTENSION_LIMIT } from "@/lib/market-orders";
import { extendMainnetXmrOrder, finalizeMainnetXmrOrder, openMainnetXmrDispute, resolveMainnetXmrDispute, respondMainnetXmrOrder, reviewMainnetXmrShipment, submitMainnetXmrShipment, syncMainnetXmrOrder } from "@/lib/market-mainnet-orders.functions";

type Props = { order: MarketOrderView; shipment: ShipmentView | null; isBuyer: boolean; isVendor: boolean; isAdmin: boolean; canReviewShipping: boolean };

export function MainnetXmrOrderActions({ order, shipment, isBuyer, isVendor, isAdmin, canReviewShipping }: Props) {
  const queryClient = useQueryClient();
  const respond = useServerFn(respondMainnetXmrOrder);
  const submitShipment = useServerFn(submitMainnetXmrShipment);
  const reviewShipment = useServerFn(reviewMainnetXmrShipment);
  const extendOrder = useServerFn(extendMainnetXmrOrder);
  const finalizeOrder = useServerFn(finalizeMainnetXmrOrder);
  const openDisputeFn = useServerFn(openMainnetXmrDispute);
  const resolveDispute = useServerFn(resolveMainnetXmrDispute);
  const syncOrder = useServerFn(syncMainnetXmrOrder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [showDispute, setShowDispute] = useState(false);

  async function run(action: () => Promise<string>) {
    setBusy(true); setError(""); setStatus("");
    try {
      const message = await action();
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["market"] }), queryClient.invalidateQueries({ queryKey: ["monero-mainnet-wallet"] })]);
      setStatus(message);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The real-XMR order could not be updated. Retry the same operation."); }
    finally { setBusy(false); }
  }

  if (order.workflow !== "mainnet_xmr") return null;
  const independent = isIndependentOfOrder(isBuyer, isVendor);
  const nextExtension = order.escrow_at && order.extension_count < ORDER_EXTENSION_LIMIT ? nextExtensionAvailableAt(order.escrow_at, order.last_extended_at) : null;
  const nextDispute = order.last_extended_at ? disputeAvailableAt(order.last_extended_at) : null;
  const transferPending = ["funding", "refunding", "finalizing"].includes(order.status) || (order.status === "accepted" && shipment?.review_status === "approved");

  return <section className="mt-8 border-t border-border pt-6" aria-label="Real-XMR order actions">
    <h2 className="font-display text-2xl">Real-XMR order actions</h2>
    {order.status === "funding" && <p className="mt-4 text-sm leading-6 text-muted-foreground">The buyer's funding transaction needs ten confirmations and unlocked funds before the vendor can accept.</p>}
    {order.status === "refunding" && <p className="mt-4 text-sm leading-6 text-primary">The on-chain buyer refund is processing. Fees come from the buyer's reserve.</p>}
    {order.status === "finalizing" && <p className="mt-4 text-sm leading-6 text-primary">The vendor payout and buyer's unused-reserve return are processing on-chain.</p>}
    {transferPending && (isBuyer || isVendor || isAdmin) && <Button className="mt-4" variant="outline" disabled={busy} onClick={() => void run(async () => { const result = await syncOrder({ data: { orderId: order.id } }); return `Checked ${result.checked} transfer${result.checked === 1 ? "" : "s"}; ${result.confirmed} newly confirmed.`; })}><RefreshCw />Check real-XMR transfer</Button>}

    {isVendor && order.status === "pending" && <div className="mt-5"><p className="text-sm text-muted-foreground">Accept within 48 hours of confirmed funding, or reject to start the buyer's on-chain refund.</p><div className="mt-4 flex flex-wrap gap-3"><Button disabled={busy} onClick={() => void run(async () => { await respond({ data: { orderId: order.id, accept: true } }); return "Order accepted. Submit shipping evidence within 72 hours."; })}><Check />Accept order</Button><Button disabled={busy} variant="outline" onClick={() => { if (window.confirm("Reject this order and start the buyer's real-XMR refund?")) void run(async () => { await respond({ data: { orderId: order.id, accept: false } }); return "Rejection saved. The buyer's real-XMR refund is processing."; }); }}><X />Reject & refund</Button></div></div>}

    {isVendor && order.status === "accepted" && shipment?.review_status !== "approved" && <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement); const file = (form.get("evidenceFile") as File | null)?.size ? form.get("evidenceFile") as File : null; void run(async () => { const path = file ? await uploadShippingEvidence(order.id, file) : ""; await submitShipment({ data: { orderId: order.id, evidenceText: String(form.get("evidence") ?? ""), evidencePath: path } }); formElement.reset(); return "Shipping evidence sent for admin/moderator review."; }); }} className="mt-5 space-y-4">
      <h3 className="flex items-center gap-2 font-display text-xl"><Truck className="text-primary" />Submit shipping evidence</h3><p className="text-sm text-muted-foreground">Evidence is private to your store and admins/moderators. Do not include buyer names or addresses.</p>
      <div><label htmlFor={`mainnet-evidence-${order.id}`} className="text-sm">Tracking and shipment details</label><Textarea id={`mainnet-evidence-${order.id}`} name="evidence" required minLength={3} maxLength={2000} rows={4} className="mt-2" /></div>
      <div><label htmlFor={`mainnet-evidence-file-${order.id}`} className="text-sm">Optional image or PDF</label><Input id={`mainnet-evidence-file-${order.id}`} name="evidenceFile" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="mt-2 h-auto min-h-11 py-2" /></div>
      <Button type="submit" disabled={busy}>Submit for review</Button>
    </form>}

    {canReviewShipping && order.status === "accepted" && shipment?.review_status === "pending" && !independent && <p className="mt-5 text-sm leading-6 text-muted-foreground">You are part of this order, so another admin or moderator must review its shipping evidence.</p>}
    {independent && canReviewShipping && order.status === "accepted" && shipment?.review_status === "pending" && <form id={`mainnet-shipping-review-${order.id}`} className="mt-5 space-y-4" onSubmit={event => event.preventDefault()}>
      <h3 className="font-display text-xl">Shipping review</h3><label htmlFor={`mainnet-review-note-${order.id}`} className="text-sm">Review note</label><Textarea id={`mainnet-review-note-${order.id}`} name="reviewNote" maxLength={1000} rows={3} />
      <div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => { const form = new FormData(document.getElementById(`mainnet-shipping-review-${order.id}`) as HTMLFormElement); void run(async () => { await reviewShipment({ data: { orderId: order.id, approve: true, reviewNote: String(form.get("reviewNote") ?? "") } }); return "Shipping approved. The real-XMR escrow transfer is processing."; }); }}><Check />Approve & move to escrow</Button><Button disabled={busy} variant="outline" onClick={() => { const form = new FormData(document.getElementById(`mainnet-shipping-review-${order.id}`) as HTMLFormElement); void run(async () => { await reviewShipment({ data: { orderId: order.id, approve: false, reviewNote: String(form.get("reviewNote") ?? "") } }); return "Shipping evidence rejected. The vendor can submit new evidence."; }); }}><X />Reject evidence</Button></div>
    </form>}

    {isBuyer && order.status === "escrow" && <div className="mt-5 space-y-5">
      <div><h3 className="font-display text-xl">Received your package?</h3><p className="mt-2 text-sm text-muted-foreground">Finalize to start the full vendor payout and return your unused network-fee reserve.</p><Button className="mt-4" disabled={busy} onClick={() => { if (window.confirm("Confirm delivery and start the real-XMR vendor payout?")) void run(async () => { await finalizeOrder({ data: { orderId: order.id } }); return "Finalization saved. The vendor payout and reserve return are processing."; }); }}><PackageCheck />Finalize order</Button></div>
      <div className="border-t border-border pt-5"><h3 className="font-display text-xl">Need more time?</h3><p className="mt-2 text-sm text-muted-foreground">Two extensions are allowed, 10 days each. Extension {Math.min(order.extension_count + 1, ORDER_EXTENSION_LIMIT)} of {ORDER_EXTENSION_LIMIT}{nextExtension && !canExtendTestXmrOrder(order) ? ` becomes available ${new Date(nextExtension).toLocaleString()}` : " is available now"}.</p>{canExtendTestXmrOrder(order) && <Button className="mt-4" variant="outline" disabled={busy} onClick={() => void run(async () => { const result = await extendOrder({ data: { orderId: order.id } }); return `Extension saved. Auto-finalization is now ${new Date(result.finalizeAt).toLocaleString()}.`; })}>Extend auto-finalization by 10 days</Button>}</div>
      {order.extension_count > 0 && order.last_extended_at && <div className="border-t border-border pt-5"><h3 className="flex items-center gap-2 font-display text-xl"><Scale className="text-primary" />Problem with your order?</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">Dispute non-delivery, wrong items, or an unequal out-of-stock replacement 48 hours after either extension.</p>{canOpenTestXmrDispute(order) ? (!showDispute ? <Button className="mt-4" variant="outline" disabled={busy} onClick={() => setShowDispute(true)}>Open a dispute</Button> : <form onSubmit={event => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get("reason") ?? ""); void run(async () => { await openDisputeFn({ data: { orderId: order.id, reason } }); return "Dispute opened. Auto-finalization is paused for admin review."; }); }} className="mt-4 space-y-3"><label htmlFor={`mainnet-reason-${order.id}`} className="text-sm">Explain the delivery or item problem</label><Textarea id={`mainnet-reason-${order.id}`} name="reason" required minLength={10} maxLength={2000} rows={4} /><Button type="submit" disabled={busy}>Pause order for admin review</Button></form>) : nextDispute && <p className="mt-3 text-sm text-primary">Dispute available {new Date(nextDispute).toLocaleString()}.</p>}</div>}
    </div>}

    {isAdmin && order.status === "disputed" && !independent && <p className="mt-5 text-sm leading-6 text-muted-foreground">You are part of this order, so another admin must decide this dispute.</p>}
    {independent && isAdmin && order.status === "disputed" && <form onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); const winner = String(form.get("winner") ?? ""); if (winner !== "buyer" && winner !== "vendor") { setError("Choose who receives the real XMR."); return; } if (!window.confirm(`Award this dispute to the ${winner} and record a permanent loss for the other account?`)) return; void run(async () => (await resolveDispute({ data: { orderId: order.id, winner, resolution: String(form.get("resolution") ?? "") } })).message); }} className="mt-5 space-y-4">
      <h3 className="flex items-center gap-2 font-display text-xl"><Scale className="text-primary" />Resolve dispute</h3><p className="text-sm text-destructive">The loser receives a permanent blemish. A third loss permanently bans that account and revokes private chat.</p>
      <div><label htmlFor={`mainnet-winner-${order.id}`} className="text-sm">Award the held real XMR to</label><select id={`mainnet-winner-${order.id}`} name="winner" required className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3 text-sm"><option value="buyer">Buyer — on-chain refund less network fees</option><option value="vendor">Vendor — full order amount</option></select></div>
      <div><label htmlFor={`mainnet-resolution-${order.id}`} className="text-sm">Evidence and decision</label><Textarea id={`mainnet-resolution-${order.id}`} name="resolution" required minLength={10} maxLength={2000} rows={4} className="mt-2" /></div><Button type="submit" disabled={busy}>Save decision & start settlement</Button>
    </form>}
    {error && <p role="alert" className="mt-5 text-sm leading-6 text-destructive">{error}</p>}{status && <p role="status" className="mt-5 text-sm leading-6 text-primary">{status}</p>}
  </section>;
}
