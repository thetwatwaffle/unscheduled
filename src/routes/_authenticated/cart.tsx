import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { currencies, formatPrice, groupCartByVendor, type Currency } from "@/lib/market-math";
import { cartOptions, ratesOptions } from "@/lib/market-queries";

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
      {stores.length === 0 ? <div className="mt-10"><p className="text-muted-foreground">Your cart is empty.</p><Button asChild className="mt-4"><Link to="/market">Browse TRS Markets</Link></Button></div> :
        <div className="mt-10 space-y-8">
          <p className="text-sm text-muted-foreground">Each vendor is a separate order. Items from different stores can't be combined.</p>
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
          </section>)}
        </div>}
    </main>
  </AccountFrame>;
}
