import { manualPaymentAcknowledgement, XMR_ESCROW_OFFERED } from "@/lib/escrow-availability";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Minus, Plus, Send, ShieldAlert, Ticket, Trash2, Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AccountFrame } from "@/components/account-frame";
import { MainnetCheckout } from "@/components/mainnet-checkout";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { assertManualPaymentAcknowledged, currencies, formatPrice, groupCartByVendor, ORDER_PERSONAL_INFO_DAYS, paymentReferenceRule, type Currency, type StoreCart } from "@/lib/market-math";
import { cartOptions, ratesOptions } from "@/lib/market-queries";
import { myEventEntriesOptions } from "@/lib/event-drawing";
import { testXmrBalanceOptions } from "@/lib/market-order-queries";
import { placeTestXmrOrder } from "@/lib/market-orders.functions";
import { quoteTestXmrAtomic } from "@/lib/market-orders";
import { formatTestXmr } from "@/lib/monero-testnet";

export const Route = createFileRoute("/_authenticated/cart")({
  head: () => ({ meta: [
    { title: "My Cart — TRS Markets" }, { name: "description", content: "Your TRS Markets cart, kept separate for each vendor." },
    { property: "og:title", content: "TRS Markets cart" }, { property: "og:description", content: "Members-only cart." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(cartOptions),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Your cart could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Not found.</p></AccountFrame>,
  component: CartPage,
});

/** The member's tickets in running raffles and giveaways, so they can see they are entered. */
function EventTickets() {
  const { data: tickets } = useQuery(myEventEntriesOptions);
  if (!tickets?.length) return null;
  return <section aria-labelledby="cart-event-tickets" className="mt-7 rounded-lg border border-primary/60 p-5">
    <h2 id="cart-event-tickets" className="flex items-center gap-2 font-display text-xl"><Ticket className="h-5 w-5 text-primary" aria-hidden />Your event tickets</h2>
    <ul className="mt-3 divide-y divide-border">{tickets.map((t) => <li key={`${t.vendorId}-${t.ticketNumber}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
      <div className="min-w-0"><p className="break-words font-medium">{t.eventName || (t.kind === "giveaway" ? "Giveaway" : "Raffle")}</p>
        <p className="truncate text-sm text-muted-foreground">{t.storeName} · ticket <span className="font-mono">#{t.ticketNumber}</span></p></div>
      <Button asChild variant="outline" size="sm"><Link to="/market/$vendorId/drawing" params={{ vendorId: t.vendorId }}>Drawing</Link></Button>
    </li>)}</ul>
  </section>;
}

function CartPage() {
  const { data: lines } = useSuspenseQuery(cartOptions);
  const { data: rateData, isError } = useQuery(ratesOptions);
  const queryClient = useQueryClient();
  const [currency, setCurrency] = useState<Currency>("USD");
  const rates = rateData?.rates ?? null;
  const stores = groupCartByVendor(lines);
  const price = (cents: number) => formatPrice(cents, currency, rates);

  async function setQuantity(id: string, quantity: number) {
    if (quantity < 1) await supabase.from("cart_items").delete().eq("id", id);
    else await supabase.from("cart_items").update({ quantity: Math.min(99, quantity) }).eq("id", id);
    await queryClient.invalidateQueries({ queryKey: ["market", "cart"] });
  }

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="font-mono text-xs uppercase text-primary">TRS Markets</p><h1 className="mt-2 font-display text-4xl font-semibold">My cart</h1></div>
        <div role="group" aria-label="Show prices in" className="flex rounded-md border border-border p-1">
          {currencies.map((c) => <button key={c} type="button" aria-pressed={currency === c} onClick={() => setCurrency(c)} disabled={c !== "USD" && !rates}
            className={`rounded px-3 py-1.5 font-mono text-xs disabled:opacity-40 ${currency === c ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{c}</button>)}
        </div>
      </div>
      {currency !== "USD" && rates && <p className="mt-3 text-xs text-muted-foreground">Approximate, at 1 {currency} = {formatPrice(Math.round(rates[currency] * 100), "USD", null)}. Confirm the exact amount with the vendor.</p>}
      {isError || (rateData && !rates) ? <p className="mt-3 text-xs text-muted-foreground">Coin prices are unavailable right now, so totals show in USD.</p> : null}
      <EventTickets />
      {XMR_ESCROW_OFFERED ? <section aria-label="Escrow and payment protection" className="mt-7 rounded-lg border border-neon-pink/40 bg-destructive/5 p-5">
        <h2 className="flex items-center gap-2 font-display text-xl text-destructive"><ShieldAlert aria-hidden />Escrow & payment protection</h2>
        <ul className="mt-3 list-disc space-y-3 pl-5 text-sm leading-6">
          <li><strong>Only website-XMR purchases can qualify for escrow protection, where an admin can hold and award the funds.</strong> Every other payment method—including cryptocurrency sent directly to a vendor—is outside escrow.</li>
          <li>For manual-payment orders, you can open a dispute and an admin can help you and the vendor settle it, but TRS never holds your payment and cannot withhold, return or refund any money. TRS makes no guarantee about the outcome; any resolution depends on the buyer and vendor agreeing. Proceed with caution; use the website-XMR escrow system if you want your funds protected during a dispute.</li>
          <li>TRS solely provides a platform for two individuals to buy and sell items, whether candy, tools, or anything else, and does not limit or restrict item categories. TRS is not responsible or liable for negative transactions or what a buyer and vendor do with their own money or relationship. Buyers and vendors must comply with all applicable federal and state laws.</li>
        </ul>
      </section> : <section aria-label="Payment protection" className="mt-7 rounded-lg border border-neon-pink/40 bg-destructive/5 p-5">
        <h2 className="flex items-center gap-2 font-display text-xl text-destructive"><ShieldAlert aria-hidden />Payment protection</h2>
        <ul className="mt-3 list-disc space-y-3 pl-5 text-sm leading-6">
          <li><strong>You pay the vendor directly. TRS never holds your payment and cannot withhold, return or refund any money.</strong></li>
          <li>You can open a dispute and an admin can help you and the vendor settle it, but TRS makes no guarantee about the outcome; any resolution depends on the buyer and vendor agreeing. Proceed with caution.</li>
          <li>TRS solely provides a platform for two individuals to buy and sell items, whether candy, tools, or anything else, and does not limit or restrict item categories. TRS is not responsible or liable for negative transactions or what a buyer and vendor do with their own money or relationship. Buyers and vendors must comply with all applicable federal and state laws.</li>
        </ul>
      </section>}
      {stores.length === 0 ? <div className="mt-10"><p className="text-muted-foreground">Your cart is empty.</p><Button asChild className="mt-4"><Link to="/market">Browse TRS Markets</Link></Button></div> :
        <div className="mt-10 space-y-8">
          <p className="text-sm text-muted-foreground">Item prices are locked for 12 hours after adding them. After that, current listing prices apply. Sent orders are removed from your cart. Each vendor is a separate order. Items from different stores can't be combined.</p>
          {stores.map((store) => <section key={store.vendorId} aria-label={`Order from ${store.vendorName}`} className="rounded-lg border border-border p-5">
            <h2 className="font-display text-2xl"><Link to="/market/$vendorId" params={{ vendorId: store.vendorId }} className="hover:text-primary">{store.vendorName}</Link></h2>
            <ul className="mt-4 divide-y divide-border">
              {store.lines.map((l) => <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4">
                <div className="min-w-0"><Link to="/market/product/$productId" params={{ productId: l.productId }} className="break-words font-medium hover:text-primary">{l.productName}</Link>
                  <p className="text-sm text-muted-foreground">{l.optionLabel} · {price(l.priceCents)} each</p>
                  <div className="mt-2 flex items-center gap-1">
                    <Button variant="outline" size="icon" className="h-8 w-8" aria-label={`Decrease ${l.productName}`} onClick={() => setQuantity(l.id, l.quantity - 1)}><Minus /></Button>
                    <span className="w-8 text-center font-mono text-sm">{l.quantity}</span>
                    <Button variant="outline" size="icon" className="h-8 w-8" aria-label={`Increase ${l.productName}`} onClick={() => setQuantity(l.id, l.quantity + 1)}><Plus /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove ${l.productName}`} onClick={() => setQuantity(l.id, 0)}><Trash2 /></Button>
                  </div></div>
                <p className="font-mono text-sm">{price(l.priceCents * l.quantity)}</p>
              </li>)}
            </ul>
            <dl className="mt-2 space-y-1 border-t border-border pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Items</dt><dd className="font-mono">{price(store.itemsCents)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Shipping</dt><dd className="font-mono">{price(store.shippingCents)}</dd></div>
              <div className="flex justify-between pt-2 text-base font-semibold"><dt>Total</dt><dd className="font-mono">{price(store.totalCents)}</dd></div>
            </dl>
            {XMR_ESCROW_OFFERED && <><MainnetCheckout store={store} /><TestXmrCheckout store={store} /></>}
            <CheckoutForm store={store} methods={lines.find((l) => l.vendorId === store.vendorId)?.paymentMethods ?? []} />
          </section>)}
        </div>}
    </main>
  </AccountFrame>;
}

function TestXmrCheckout({ store }: { store: StoreCart }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const placeOrder = useServerFn(placeTestXmrOrder);
  const { data: rateData } = useQuery(ratesOptions);
  const { data: balance } = useQuery(testXmrBalanceOptions);
  const [open, setOpen] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const rate = rateData?.rates?.XMR;
  const quote = rate ? quoteTestXmrAtomic(store.totalCents, Math.round(rate * 100)) : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await placeOrder({ data: { requestId, vendorId: store.vendorId, expectedTotalCents: store.totalCents, recipientName: String(form.get("xmrRecipient") ?? ""), shippingAddress: String(form.get("xmrAddress") ?? "") } });
      await queryClient.invalidateQueries({ queryKey: ["market"] });
      await navigate({ to: "/orders/$orderId", params: { orderId: result.orderId } });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your order could not be placed. Your cart and balance were not changed."); await queryClient.invalidateQueries({ queryKey: ["market", "cart"] }); }
    finally { setBusy(false); }
  }

  return <div className="mt-5 border-t border-border pt-5">
    <h3 className="flex items-center gap-2 font-display text-xl"><Wallet className="text-primary" />Website test XMR</h3>
    <p className="mt-2 text-xs leading-5 text-muted-foreground">Testnet only. Enough confirmed test XMR must be available; the exact quoted amount is held when you submit. No real funds move.</p>
    {balance && <p className="mt-2 break-all font-mono text-xs text-primary">Available: {formatTestXmr(balance.available_atomic)} test XMR</p>}
    {!open ? <Button className="mt-4" onClick={() => setOpen(true)} disabled={!quote}><Wallet />{quote ? `Pay ${formatTestXmr(quote)} test XMR` : "XMR quote unavailable"}</Button> : <form onSubmit={submit} aria-label={`Pay ${store.vendorName} with website test XMR`} className="mt-4 space-y-4">
      {quote && <p className="text-sm">Current quote: <span className="font-mono text-primary">{formatTestXmr(quote)} test XMR</span>. The server refreshes the quote at submission.</p>}
      <div><label htmlFor={`xmr-name-${store.vendorId}`} className="text-sm">Name for shipping label</label><Input id={`xmr-name-${store.vendorId}`} name="xmrRecipient" required maxLength={120} autoComplete="off" className="mt-2" /></div>
      <div><label htmlFor={`xmr-address-${store.vendorId}`} className="text-sm">Shipping address</label><Textarea id={`xmr-address-${store.vendorId}`} name="xmrAddress" required minLength={5} maxLength={600} rows={3} autoComplete="off" className="mt-2" /></div>
      <p className="flex gap-2 text-xs leading-5 text-muted-foreground"><ShieldAlert aria-hidden className="h-4 w-4 shrink-0 text-primary" />Personal information is permanently erased {ORDER_PERSONAL_INFO_DAYS} days after submission.</p>
      {error && <p role="alert" className="text-sm leading-5 text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? "Placing order…" : "Submit test-XMR order"}</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </form>}
  </div>;
}

function CheckoutForm({ store, methods }: { store: StoreCart; methods: string[] }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // With manual payment as the only way to pay, its form is already open.
  const [open, setOpen] = useState(!XMR_ESCROW_OFFERED);
  const [method, setMethod] = useState(methods[0] ?? "");
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const rule = paymentReferenceRule(method);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    const reference = String(form.get("reference") ?? "").trim();
    const name = String(form.get("recipient") ?? "").trim();
    const address = String(form.get("address") ?? "").trim();
    const acknowledged = form.get("acknowledgeNoEscrow") === "yes";
    try { assertManualPaymentAcknowledged(acknowledged); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Acknowledge the manual-payment terms."); return; }
    if (!method) { setError("Choose a payment method."); return; }
    if (address.length < 5) { setError("Enter the full shipping address."); return; }
    setBusy(true);
    const { data: orderId, error: rpcError } = await supabase.rpc("place_market_order_checked", { _request_id: requestId, _vendor_id: store.vendorId, _expected_total_cents: store.totalCents, _payment_method: method, _payment_reference: reference, _recipient_name: name, _shipping_address: address, _acknowledge_no_escrow: acknowledged });
    setBusy(false);
    if (rpcError || !orderId) { setError(rpcError?.code === "P0001" ? rpcError.message : "Your order could not be sent. Please try again."); await queryClient.invalidateQueries({ queryKey: ["market", "cart"] }); return; }
    await queryClient.invalidateQueries({ queryKey: ["market"] });
    await navigate({ to: "/orders/$orderId", params: { orderId } });
  }

  if (!methods.length) return <p className="mt-5 text-sm text-muted-foreground">This vendor hasn't listed payment methods yet, so orders can't be sent.</p>;
  if (!open) return <Button className="mt-5" variant="outline" onClick={() => setOpen(true)}><Send /> Use a manual payment method</Button>;
  return <form onSubmit={submit} aria-label={`Send manual payment order to ${store.vendorName}`} className="mt-5 space-y-4 border-t border-border pt-5">
    <h3 className="font-display text-xl">{XMR_ESCROW_OFFERED ? "Manual payment & shipping info" : "Payment & shipping info"}</h3>
    <p className="flex gap-2 text-xs leading-5 text-muted-foreground"><ShieldAlert aria-hidden className="h-4 w-4 shrink-0 text-primary" />Only {store.vendorName} can see this. Your name and address are permanently erased from the website {ORDER_PERSONAL_INFO_DAYS} days after you send it; the rest of the order is kept as a record.</p>
    <div><label htmlFor={`method-${store.vendorId}`} className="text-sm">Payment method used <span aria-hidden className="text-primary">*</span></label>
      <select id={`method-${store.vendorId}`} value={method} onChange={(e) => setMethod(e.target.value)} required className="mt-2 h-10 w-full rounded-md border border-border bg-background px-2 text-sm sm:max-w-xs">
        {methods.map((m) => <option key={m}>{m}</option>)}</select></div>
    <div><label htmlFor={`ref-${store.vendorId}`} className="text-sm">{rule.label}</label>
      <Input id={`ref-${store.vendorId}`} name="reference" maxLength={200} className="mt-2 font-mono text-xs" /></div>
    <div><label htmlFor={`name-${store.vendorId}`} className="text-sm">Name for shipping label (optional)</label>
      <Input id={`name-${store.vendorId}`} name="recipient" maxLength={120} autoComplete="off" className="mt-2" /></div>
    <div><label htmlFor={`addr-${store.vendorId}`} className="text-sm">Shipping address <span aria-hidden className="text-primary">*</span></label>
      <Textarea id={`addr-${store.vendorId}`} name="address" required minLength={5} maxLength={600} rows={3} autoComplete="off" placeholder={"Twat Waffler\n6969 Waffles St.\nTwat, WF, 06969"} className="mt-2" /></div>
    <label htmlFor={`acknowledge-${store.vendorId}`} className="flex items-start gap-3 rounded-md border border-neon-pink/40 p-4 text-sm leading-6">
      <input id={`acknowledge-${store.vendorId}`} name="acknowledgeNoEscrow" type="checkbox" value="yes" required className="mt-1.5 size-4 shrink-0 accent-primary" />
      <span>{manualPaymentAcknowledgement()}</span>
    </label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send order"}</Button>{XMR_ESCROW_OFFERED && <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>}</div>
  </form>;
}
