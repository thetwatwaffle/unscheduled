import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShieldAlert, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { StoreCart } from "@/lib/market-math";
import { ORDER_PERSONAL_INFO_DAYS } from "@/lib/market-math";
import { mainnetWalletOptions } from "@/lib/monero-mainnet-queries";
import { placeMainnetXmrOrder, quoteMainnetXmrOrder } from "@/lib/market-mainnet-orders.functions";
import { formatMainnetXmr } from "@/lib/monero-mainnet";

export function MainnetCheckout({ store }: { store: StoreCart }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const wallet = useQuery(mainnetWalletOptions);
  const quoteFn = useServerFn(quoteMainnetXmrOrder);
  const placeOrder = useServerFn(placeMainnetXmrOrder);
  const quote = useQuery({
    queryKey: ["mainnet-checkout-quote", store.vendorId],
    queryFn: () => quoteFn({ data: { vendorId: store.vendorId } }),
    enabled: wallet.data?.configured === true,
    retry: false,
    refetchInterval: 60_000,
  });
  const [open, setOpen] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await placeOrder({ data: { requestId, vendorId: store.vendorId, expectedTotalCents: store.totalCents, recipientName: String(form.get("mainnetRecipient") ?? ""), shippingAddress: String(form.get("mainnetAddress") ?? "") } });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["market"] }), queryClient.invalidateQueries({ queryKey: ["monero-mainnet-wallet"] })]);
      await navigate({ to: "/orders/$orderId", params: { orderId: result.orderId } });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your order could not be placed."); await queryClient.invalidateQueries({ queryKey: ["market", "cart"] }); }
    finally { setBusy(false); }
  }

  return <div className="mt-5 border-t border-border pt-5">
    <h3 className="flex items-center gap-2 font-display text-xl"><Wallet className="text-primary" />Website real XMR</h3>
    <p className="mt-2 text-xs leading-5 text-muted-foreground">Mainnet escrow with on-chain refunds and vendor payouts. You pay all network fees through the reserve shown before submission; unused reserve is returned to you at settlement.</p>
    {!wallet.data?.configured ? <p className="mt-3 text-sm text-muted-foreground">Real-XMR checkout is unavailable until the owner-operated mainnet wallet is connected.</p> : quote.isError ? <p role="alert" className="mt-3 text-sm text-destructive">{quote.error instanceof Error ? quote.error.message : "The real-XMR quote is unavailable."}</p> : quote.isPending ? <p className="mt-3 text-sm text-muted-foreground">Preparing the real-XMR quote…</p> : <>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Order amount</dt><dd className="font-mono">{formatMainnetXmr(quote.data.xmr_atomic)} XMR</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Maximum network-fee reserve</dt><dd className="font-mono">{formatMainnetXmr(quote.data.fee_reserve_atomic)} XMR</dd></div>
        <div className="flex justify-between gap-3 border-t border-border pt-2 font-semibold"><dt>Maximum total debit</dt><dd className="font-mono text-primary">{formatMainnetXmr(quote.data.total_debit_atomic)} XMR</dd></div>
      </dl>
      <p className="mt-2 break-all font-mono text-xs text-muted-foreground">Available: {formatMainnetXmr(quote.data.available_atomic)} XMR</p>
      {!open ? <Button className="mt-4" onClick={() => setOpen(true)}><Wallet />Use real-XMR escrow</Button> : <form onSubmit={submit} aria-label={`Pay ${store.vendorName} with website real XMR`} className="mt-4 space-y-4">
        <p className="text-xs leading-5 text-muted-foreground">The server refreshes the XMR price and network-fee quote at submission. The vendor receives the full order amount; actual fees and any unused reserve appear on the order.</p>
        <div><label htmlFor={`mainnet-name-${store.vendorId}`} className="text-sm">Name for shipping label</label><Input id={`mainnet-name-${store.vendorId}`} name="mainnetRecipient" required maxLength={120} autoComplete="off" className="mt-2" /></div>
        <div><label htmlFor={`mainnet-address-${store.vendorId}`} className="text-sm">Shipping address</label><Textarea id={`mainnet-address-${store.vendorId}`} name="mainnetAddress" required minLength={5} maxLength={600} rows={3} autoComplete="off" className="mt-2" /></div>
        <p className="flex gap-2 text-xs leading-5 text-muted-foreground"><ShieldAlert aria-hidden className="h-4 w-4 shrink-0 text-primary" />Personal information is permanently erased {ORDER_PERSONAL_INFO_DAYS} days after submission.</p>
        {error && <p role="alert" className="text-sm leading-5 text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? "Starting real-XMR escrow…" : "Submit real-XMR order"}</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
      </form>}
    </>}
  </div>;
}
