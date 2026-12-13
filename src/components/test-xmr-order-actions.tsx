import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, PackageCheck, Scale, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { isIndependentOfOrder } from "@/lib/private-files";
import type { MarketOrderView, ShipmentView } from "@/lib/market-order-queries";
import { canExtendTestXmrOrder, canOpenTestXmrDispute, disputeAvailableAt, nextExtensionAvailableAt, ORDER_EXTENSION_LIMIT } from "@/lib/market-orders";
import { uploadShippingEvidence } from "@/lib/market-order-queries";
import { resolveTestXmrDispute } from "@/lib/market-disputes.functions";

type Props = {
  order: MarketOrderView;
  shipment: ShipmentView | null;
  isBuyer: boolean;
  isVendor: boolean;
  isAdmin: boolean;
  canReviewShipping: boolean;
};

export function TestXmrOrderActions({ order, shipment, isBuyer, isVendor, isAdmin, canReviewShipping }: Props) {
  const queryClient = useQueryClient();
  const resolveDispute = useServerFn(resolveTestXmrDispute);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [showDispute, setShowDispute] = useState(false);

  async function run(action: () => Promise<string>) {
    setBusy(true); setError(""); setStatus("");
    try {
      const message = await action();
      await queryClient.invalidateQueries({ queryKey: ["market"] });
      setStatus(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The order could not be updated. Please try again.");
    } finally { setBusy(false); }
  }

  async function vendorResponse(accept: boolean) {
    if (!accept && !window.confirm("Reject this order and fully refund the buyer's test XMR?")) return;
    await run(async () => {
      const { data, error: rpcError } = await supabase.rpc("respond_test_xmr_order", { _order_id: order.id, _accept: accept });
      if (rpcError) throw new Error(rpcError.code === "P0001" ? rpcError.message : "The order response could not be saved.");
      return data === "accepted" ? "Order accepted. Submit shipping evidence within 72 hours." : "Order rejected and the buyer received a full test-XMR refund.";
    });
  }

  async function submitShipping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const evidenceText = String(form.get("evidence") ?? "").trim();
    const file = (form.get("evidenceFile") as File | null)?.size ? form.get("evidenceFile") as File : null;
    await run(async () => {
      const path = file ? await uploadShippingEvidence(order.id, file) : "";
      const { error: rpcError } = await supabase.rpc("submit_test_xmr_shipment", { _order_id: order.id, _evidence_text: evidenceText, _evidence_path: path });
      if (rpcError) throw new Error(rpcError.code === "P0001" ? rpcError.message : "Shipping evidence could not be submitted.");
      formElement.reset();
      return "Shipping evidence sent for admin/moderator review.";
    });
  }

  async function reviewShipping(approve: boolean) {
    const form = new FormData(document.getElementById(`shipping-review-${order.id}`) as HTMLFormElement);
    await run(async () => {
      const { error: rpcError } = await supabase.rpc("review_test_xmr_shipment", { _order_id: order.id, _approve: approve, _review_note: String(form.get("reviewNote") ?? "") });
      if (rpcError) throw new Error(rpcError.code === "P0001" ? rpcError.message : "Shipping review could not be saved.");
      return approve ? "Shipping approved. The order is now in escrow and the five-day countdown has started." : "Shipping evidence rejected. The vendor can submit new evidence.";
    });
  }

  async function extend() {
    await run(async () => {
      const { data, error: rpcError } = await supabase.rpc("extend_test_xmr_order", { _order_id: order.id });
      if (rpcError) throw new Error(rpcError.code === "P0001" ? rpcError.message : "The extension could not be saved.");
      return `Extension ${order.extension_count + 1} of ${ORDER_EXTENSION_LIMIT} saved. Auto-finalization is now ${new Date(data).toLocaleString()}.`;
    });
  }

  async function finalize() {
    if (!window.confirm("Confirm that you received the package and finalize this order?")) return;
    await run(async () => {
      const { error: rpcError } = await supabase.rpc("finalize_test_xmr_order", { _order_id: order.id });
      if (rpcError) throw new Error(rpcError.code === "P0001" ? rpcError.message : "The order could not be finalized.");
      return "Order completed. The vendor received the held test-XMR ledger credit.";
    });
  }

  async function openDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    await run(async () => {
      const { error: rpcError } = await supabase.rpc("open_test_xmr_dispute", { _order_id: order.id, _reason: reason });
      if (rpcError) throw new Error(rpcError.code === "P0001" ? rpcError.message : "The dispute could not be opened.");
      return "Dispute opened. Auto-finalization is paused for admin review.";
    });
  }

  async function decideDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const winner = String(form.get("winner") ?? "");
    if (winner !== "buyer" && winner !== "vendor") { setError("Choose who receives the test XMR."); return; }
    if (!window.confirm(`Award this dispute to the ${winner}? This also adds a permanent dispute loss to the other account.`)) return;
    await run(async () => {
      const result = await resolveDispute({ data: { orderId: order.id, winner, resolution: String(form.get("resolution") ?? "").trim() } });
      if (!result.success) throw new Error(result.message);
      return result.message;
    });
  }

  if (order.workflow !== "test_xmr") return null;
  const independent = isIndependentOfOrder(isBuyer, isVendor);
  const nextExtension = order.escrow_at && order.extension_count < ORDER_EXTENSION_LIMIT ? nextExtensionAvailableAt(order.escrow_at, order.last_extended_at) : null;
  const nextDispute = order.last_extended_at ? disputeAvailableAt(order.last_extended_at) : null;

  return <section className="mt-8 border-t border-border pt-6" aria-label="Order actions">
    <h2 className="font-display text-2xl">Order actions</h2>
    {isVendor && order.status === "pending" && <div className="mt-5"><p className="text-sm text-muted-foreground">Accept within 48 hours of submission, or reject to refund the buyer in full.</p><div className="mt-4 flex flex-wrap gap-3"><Button disabled={busy} onClick={() => void vendorResponse(true)}><Check />Accept order</Button><Button disabled={busy} variant="outline" onClick={() => void vendorResponse(false)}><X />Reject & refund</Button></div></div>}

    {isVendor && order.status === "accepted" && <form onSubmit={submitShipping} className="mt-5 space-y-4">
      <h3 className="flex items-center gap-2 font-display text-xl"><Truck className="text-primary" />Submit shipping evidence</h3>
      <p className="text-sm text-muted-foreground">Provide tracking or other shipment proof. Evidence is private to your store and admins/moderators. Do not include buyer names or addresses in uploaded evidence.</p>
      <div><label htmlFor={`evidence-${order.id}`} className="text-sm">Tracking and shipment details</label><Textarea id={`evidence-${order.id}`} name="evidence" required minLength={3} maxLength={2000} rows={4} className="mt-2" /></div>
      <div><label htmlFor={`evidence-file-${order.id}`} className="text-sm">Optional image or PDF</label><Input id={`evidence-file-${order.id}`} name="evidenceFile" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="mt-2 h-auto min-h-11 py-2" /></div>
      <Button type="submit" disabled={busy}>Submit for review</Button>
    </form>}

    {canReviewShipping && order.status === "accepted" && shipment && !independent && <p className="mt-5 text-sm leading-6 text-muted-foreground">You are part of this order, so another admin or moderator must review its shipping evidence.</p>}
    {independent && canReviewShipping && order.status === "accepted" && shipment && <form id={`shipping-review-${order.id}`} className="mt-5 space-y-4" onSubmit={(event) => event.preventDefault()}>
      <h3 className="font-display text-xl">Shipping review</h3>
      <label htmlFor={`review-note-${order.id}`} className="text-sm">Review note</label><Textarea id={`review-note-${order.id}`} name="reviewNote" maxLength={1000} rows={3} />
      <div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => void reviewShipping(true)}><Check />Approve & start escrow</Button><Button disabled={busy} variant="outline" onClick={() => void reviewShipping(false)}><X />Reject evidence</Button></div>
    </form>}

    {isBuyer && order.status === "escrow" && <div className="mt-5 space-y-5">
      <div><h3 className="font-display text-xl">Received your package?</h3><p className="mt-2 text-sm text-muted-foreground">Finalize to complete the order and credit the vendor's test-XMR ledger balance.</p><Button className="mt-4" disabled={busy} onClick={() => void finalize()}><PackageCheck />Finalize order</Button></div>
      <div className="border-t border-border pt-5"><h3 className="font-display text-xl">Need more time?</h3><p className="mt-2 text-sm text-muted-foreground">Two extensions are allowed, 10 days each. Extension {Math.min(order.extension_count + 1, ORDER_EXTENSION_LIMIT)} of {ORDER_EXTENSION_LIMIT}{nextExtension && !canExtendTestXmrOrder(order) ? ` becomes available ${new Date(nextExtension).toLocaleString()}` : " is available now"}. A dispute becomes available 48 hours after each extension.</p>{canExtendTestXmrOrder(order) && <Button className="mt-4" variant="outline" disabled={busy} onClick={() => void extend()}>Extend auto-finalization by 10 days</Button>}</div>
      {order.extension_count > 0 && order.last_extended_at && <div className="border-t border-border pt-5"><h3 className="flex items-center gap-2 font-display text-xl"><Scale className="text-primary" />Problem with your order?</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">Dispute a package that never arrived, rocks or other wrong items, or an out-of-stock item replaced without an equal-product, equal-value replacement. An admin will review the evidence.</p>{canOpenTestXmrDispute(order) ? (!showDispute ? <Button className="mt-4" variant="outline" disabled={busy} onClick={() => setShowDispute(true)}>Open a dispute</Button> : <form onSubmit={openDispute} className="mt-4 space-y-3"><label htmlFor={`reason-${order.id}`} className="text-sm">Explain the delivery or item problem</label><Textarea id={`reason-${order.id}`} name="reason" required minLength={10} maxLength={2000} rows={4} placeholder="Describe what happened, including tracking, wrong items, or replacement details." /><Button type="submit" disabled={busy}>Pause order for admin review</Button></form>) : nextDispute && <p className="mt-3 text-sm text-primary">Dispute available {new Date(nextDispute).toLocaleString()}.</p>}</div>}
    </div>}

    {isAdmin && order.status === "disputed" && !independent && <p className="mt-5 text-sm leading-6 text-muted-foreground">You are part of this order, so another admin must decide this dispute.</p>}
    {independent && isAdmin && order.status === "disputed" && <form onSubmit={decideDispute} className="mt-5 space-y-4">
      <h3 className="flex items-center gap-2 font-display text-xl"><Scale className="text-primary" />Resolve dispute</h3>
      <p className="text-sm text-destructive">The loser receives a permanent dispute-loss blemish. A third loss permanently bans that account and revokes private chat.</p>
      <div><label htmlFor={`winner-${order.id}`} className="text-sm">Award the held test XMR to</label><select id={`winner-${order.id}`} name="winner" required className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3 text-sm"><option value="buyer">Buyer — full refund</option><option value="vendor">Vendor — order payment</option></select></div>
      <div><label htmlFor={`resolution-${order.id}`} className="text-sm">Evidence and decision</label><Textarea id={`resolution-${order.id}`} name="resolution" required minLength={10} maxLength={2000} rows={4} className="mt-2" /></div>
      <Button type="submit" disabled={busy}>Save final dispute decision</Button>
    </form>}

    {error && <p role="alert" className="mt-5 text-sm leading-6 text-destructive">{error}</p>}
    {status && <p role="status" className="mt-5 text-sm leading-6 text-primary">{status}</p>}
  </section>;
}
