import { MemberBadges } from "@/components/member-badges";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Pencil, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { Stars } from "@/components/market/market-card";
import { ProductStockEditor, ProductStockLine } from "@/components/market/product-stock";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAccountSession } from "@/components/account-session";
import { myAccountOptions } from "@/lib/account-queries";
import { isSoldOut } from "@/lib/product-stock";
import { formatUsd } from "@/lib/market-math";
import { canReviewOptions, myStoreOptions, productOptions, reviewsOptions } from "@/lib/market-queries";

export const Route = createFileRoute("/_authenticated/market/product/$productId")({
  head: () => ({ meta: [
    { title: "Listing — TRS Markets" }, { name: "description", content: "Product details on TRS Markets." },
    { property: "og:title", content: "TRS Markets listing" }, { property: "og:description", content: "Members-only product listing." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context, params }) => {
    const [product] = await Promise.all([
      context.queryClient.ensureQueryData(productOptions(params.productId)),
      context.queryClient.ensureQueryData(reviewsOptions(params.productId)),
      context.queryClient.ensureQueryData(canReviewOptions(params.productId)),
      context.queryClient.ensureQueryData(myAccountOptions),
    ]);
    if (!product) throw notFound();
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">This listing could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><div className="mx-auto max-w-6xl px-5 py-16"><p>This listing doesn't exist.</p><Link to="/market" className="mt-4 inline-block text-primary">Back to TRS Markets</Link></div></AccountFrame>,
  component: ProductPage,
});

function ProductPage() {
  const { productId } = Route.useParams();
  const { data: product } = useSuspenseQuery(productOptions(productId));
  const queryClient = useQueryClient();
  const user = useAccountSession();
  // Either owner of the store may set the stock.
  const { data: myStore } = useQuery(myStoreOptions);
  const navigate = useNavigate();
  const [optionId, setOptionId] = useState(product?.options[0]?.id ?? "");
  const [adding, setAdding] = useState(false);
  if (!product) return null;
  const option = product.options.find((o) => o.id === optionId);
  // The database refuses the order itself (take_order_stock); this only saves the buyer a wasted step.
  const soldOut = isSoldOut(product.stock_quantity);

  async function addToCart() {
    if (!option || !user || soldOut) return;
    setAdding(true);
    try {
      const { data: existing } = await supabase.from("cart_items").select("id,quantity").eq("option_id", option.id).maybeSingle();
      const { error } = existing
        ? await supabase.from("cart_items").update({ quantity: Math.min(99, existing.quantity + 1) }).eq("id", existing.id)
        : await supabase.from("cart_items").insert({ option_id: option.id, user_id: user.id });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["market", "cart"] });
      toast.success("Added to cart", { action: { label: "View cart", onClick: () => { void navigate({ to: "/cart" }); } } });
    } catch { toast.error("Could not add to cart. Please try again."); }
    finally { setAdding(false); }
  }

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-6xl px-5 py-10">
      {product.vendors && <Link to="/market/$vendorId" params={{ vendorId: product.vendors.id }} className="inline-flex items-center gap-2 font-mono text-xs uppercase text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> {product.vendors.name}</Link>}
      <div className="mt-6 grid gap-10 md:grid-cols-2">
        <div className="aspect-square overflow-hidden rounded-lg bg-muted">{product.imageUrl && <img src={product.imageUrl} alt={product.name} className="h-full w-full object-cover" />}</div>
        <div className="min-w-0">
          <h1 className="break-words font-display text-4xl font-semibold">{product.name}</h1>
          {product.description && <p className="mt-4 whitespace-pre-line text-muted-foreground">{product.description}</p>}
          {product.options.length ? <>
            <label htmlFor="option" className="mt-8 block text-sm">Size / option</label>
            <select id="option" aria-required value={optionId} onChange={(e) => setOptionId(e.target.value)} className="mt-2 h-12 w-full rounded-md border border-border bg-background px-3">
              {product.options.map((o) => <option key={o.id} value={o.id}>{o.label} — {formatUsd(o.price_cents)}</option>)}
            </select>
          </> : <p className="mt-8 text-sm text-muted-foreground">No sizes are available for this listing yet.</p>}
          {option && <p className="mt-6 font-display text-3xl">{formatUsd(option.price_cents)}</p>}
          <ProductStockLine quantity={product.stock_quantity} />
          <p className="mt-2 text-sm text-muted-foreground">Shipping: {product.vendors?.shipping_cents ? `${formatUsd(product.vendors.shipping_cents)} per order from this vendor` : "Free"}</p>
          <Button className="mt-6" size="lg" onClick={addToCart} disabled={!option || adding || soldOut}><ShoppingCart /> {adding ? "Adding…" : soldOut ? "Out of stock" : "Add to cart"}</Button>
          {user && myStore?.id === product.vendor_id && <ProductStockEditor productId={product.id} quantity={product.stock_quantity} />}
        </div>
      </div>
      <Reviews productId={productId} />
    </main>
  </AccountFrame>;
}

function Reviews({ productId }: { productId: string }) {
  const { data: reviews } = useSuspenseQuery(reviewsOptions(productId));
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data: canReview } = useSuspenseQuery(canReviewOptions(productId));
  const user = useAccountSession();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; rating: number; comment: string } | null>(null);
  const [editError, setEditError] = useState("");
  // Only admins and moderators may remove a review; the database enforces it.
  const canRemove = account.isAdmin || account.level === "moderator";
  const average = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = event.currentTarget;
    const comment = String(new FormData(form).get("comment") ?? "").trim();
    if (rating < 1) { setError("Choose a star rating."); return; }
    if (!user) return;
    setBusy(true);
    const { error: insertError } = await supabase.from("product_reviews").insert({ product_id: productId, user_id: user.id, author_name: account.profile.display_name, rating, comment: comment.slice(0, 2000) });
    setBusy(false);
    if (insertError) { setError("Your review could not be posted. Please try again."); return; }
    form.reset(); setRating(0);
    await queryClient.invalidateQueries({ queryKey: ["market"] });
  }
  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setEditError("");
    if (!editing) return;
    setBusy(true);
    // The database allows one edit per review and refuses a second.
    const { data, error: updateError } = await supabase.from("product_reviews").update({ rating: editing.rating, comment: editing.comment.trim().slice(0, 2000) }).eq("id", editing.id).select("id");
    setBusy(false);
    if (updateError || !data.length) { setEditError("Your change could not be saved. A review can only be edited once."); return; }
    setEditing(null);
    await queryClient.invalidateQueries({ queryKey: ["market"] });
  }
  async function remove(id: string) {
    await supabase.from("product_reviews").delete().eq("id", id);
    await queryClient.invalidateQueries({ queryKey: ["market"] });
  }

  return <section className="mt-16 border-t border-border pt-10">
    <h2 className="font-display text-2xl">Reviews <span className="text-muted-foreground">/ {reviews.length}</span></h2>
    {reviews.length > 0 && <p className="mt-2 text-sm text-muted-foreground"><Stars value={Math.round(average)} /> {average.toFixed(1)} average</p>}
    {!canReview ? <p className="mt-6 max-w-xl rounded-lg border border-border p-5 text-sm text-muted-foreground">Only members who have bought this product can review it. You can leave a review once your order is marked delivered, or after you open a dispute on it.</p> : <form onSubmit={submit} className="mt-6 max-w-xl space-y-4 rounded-lg border border-border p-5">
      <fieldset><legend className="text-sm">Your rating</legend>
        <div className="mt-2 flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`Rate ${n} star${n > 1 ? "s" : ""}`} aria-pressed={rating === n} onClick={() => setRating(n)} className={`text-3xl leading-none ${n <= rating ? "text-primary" : "text-muted-foreground"}`}>★</button>)}</div>
      </fieldset>
      <div><label htmlFor="comment" className="text-sm">Comment</label><Textarea id="comment" name="comment" maxLength={2000} rows={4} className="mt-2" /></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Posting…" : "Post review"}</Button>
    </form>}
    <ul className="mt-8 divide-y divide-border">
      {reviews.map((r) => <li key={r.id} className="py-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium"><Stars value={r.rating} className="mr-2" />{r.author_name}<MemberBadges userId={r.user_id} /></p>
          <div className="flex items-center gap-2"><time className="font-mono text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}{r.edit_count > 0 && " · edited"}</time>
            {r.user_id === user?.id && r.edit_count === 0 && editing?.id !== r.id && <Button variant="ghost" size="icon" aria-label="Edit my review" onClick={() => { setEditError(""); setEditing({ id: r.id, rating: r.rating, comment: r.comment ?? "" }); }}><Pencil /></Button>}
            {canRemove && <Button variant="ghost" size="icon" aria-label="Remove this review" onClick={() => remove(r.id)}><Trash2 /></Button>}</div></div>
        {editing?.id === r.id ? <form onSubmit={saveEdit} className="mt-3 max-w-xl space-y-4 rounded-lg border border-border p-5">
          <p className="text-sm text-muted-foreground">You can edit a review once. After you save, it can't be changed again.</p>
          <fieldset><legend className="text-sm">Your rating</legend>
            <div className="mt-2 flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`Change to ${n} star${n > 1 ? "s" : ""}`} aria-pressed={editing.rating === n} onClick={() => setEditing({ ...editing, rating: n })} className={`text-3xl leading-none ${n <= editing.rating ? "text-primary" : "text-muted-foreground"}`}>★</button>)}</div>
          </fieldset>
          <div><label htmlFor={`edit-comment-${r.id}`} className="text-sm">Comment</label><Textarea id={`edit-comment-${r.id}`} value={editing.comment} onChange={(e) => setEditing({ ...editing, comment: e.target.value })} maxLength={2000} rows={4} className="mt-2" /></div>
          {editError && <p role="alert" className="text-sm text-destructive">{editError}</p>}
          <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save my one edit"}</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button></div>
        </form> : r.comment && <p className="mt-2 whitespace-pre-line text-muted-foreground">{r.comment}</p>}
      </li>)}
    </ul>
  </section>;
}
