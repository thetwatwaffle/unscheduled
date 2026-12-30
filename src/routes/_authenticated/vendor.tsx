import { createFileRoute, Link } from "@tanstack/react-router";
import { StoreInviteAccess } from "@/components/market/store-invite-access";
import { StoreOwnersForm } from "@/components/market/store-owners";
import { StoreEventsForm } from "@/components/market/store-events";
import { StoreReferralsForm } from "@/components/market/store-referrals";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Suspense, useState, type FormEvent, type FocusEvent } from "react";
import { z } from "zod";
import { useFieldAutosave } from "@/hooks/use-field-autosave";
import { AutosaveStatus } from "@/components/autosave-status";
import { formDraftOptions, draftText, writeFormDraft, clearFormDraft } from "@/lib/form-drafts";
import { ClipboardList, Sparkles, Pencil, Plus, Store, Trash2, X } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { formatUsd, parseCents } from "@/lib/market-math";
import { StorePoliciesForm } from "@/components/market/store-policies-form";
import { validateVendorSlogan, VENDOR_SLOGAN_LIMIT } from "@/lib/vendor-card";
import { storePoliciesOptions } from "@/lib/store-policies";
import { MarketSelect } from "@/components/market/market-select";
import { validCategoryPair } from "@/lib/market-search";
import { StoreSharedNote } from "@/components/market/store-second-owner";
import { categoriesOptions, contactTypeChoices, myStoreOptions, paymentAddressChoices, paymentMethodChoices, uploadMarketImage, toContacts, type Contact } from "@/lib/market-queries";

export const Route = createFileRoute("/_authenticated/vendor")({
  head: () => ({ meta: [
    { title: "My Store — TRS Markets" }, { name: "description", content: "Manage your TRS Markets vendor store and listings." },
    { property: "og:title", content: "TRS Markets vendor store" }, { property: "og:description", content: "Vendor store management." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => { const [store] = await Promise.all([context.queryClient.ensureQueryData(myStoreOptions), context.queryClient.ensureQueryData(categoriesOptions)]); if (store) await context.queryClient.ensureQueryData(storePoliciesOptions(store.id)); },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Your store could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Not found.</p></AccountFrame>,
  component: VendorPage,
});

type MyStore = NonNullable<Awaited<ReturnType<NonNullable<typeof myStoreOptions.queryFn>>>>;
type MyProduct = MyStore["products"][number];

function VendorPage() {
  const { data: store } = useSuspenseQuery(myStoreOptions);
  const [editing, setEditing] = useState<MyProduct | "new" | null>(null);
  if (!store) return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-16"><h1 className="font-display text-3xl">My store</h1><p className="mt-4 text-muted-foreground">Your account isn't a vendor account. Ask an admin to make you a vendor.</p></main></AccountFrame>;
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12">
      <p className="font-mono text-xs uppercase text-primary">TRS Markets · Vendor</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3"><h1 className="font-display text-4xl font-semibold">My store</h1>
        <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/vendor-orders"><ClipboardList /> Orders</Link></Button><Button asChild variant="outline"><Link to="/vendor-premium"><Sparkles /> Premium features</Link></Button><Button asChild variant="outline"><Link to="/market/$vendorId" params={{ vendorId: store.id }}><Store /> View my store</Link></Button></div></div>
      <StoreSharedNote vendorId={store.id} viewerId={store.viewerId} />
      <Suspense fallback={<p className="mt-8" role="status">Loading store draft…</p>}><StoreForm store={store} /></Suspense>
      <StoreOwnersForm vendorId={store.id} owners={store.owners} />
      <Suspense fallback={<p className="mt-8" role="status">Loading policy draft…</p>}><StorePoliciesForm vendorId={store.id} /></Suspense>
      <Suspense fallback={<p className="mt-8" role="status">Loading events…</p>}><StoreEventsForm vendorId={store.id} userId={store.viewerId} /></Suspense>
      <Suspense fallback={<p className="mt-8" role="status">Loading referrals…</p>}><StoreReferralsForm vendorId={store.id} userId={store.viewerId} /></Suspense>
      <StoreInviteAccess vendorId={store.id} />
      <section className="mt-12 border-t border-border pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl">Listings <span className="text-muted-foreground">/ {store.products.length}</span></h2>
          {editing === null && <Button onClick={() => setEditing("new")}><Plus /> New listing</Button>}</div>
        {editing !== null && <Suspense fallback={<p role="status">Loading listing draft…</p>}><ProductForm key={editing === "new" ? "new" : editing.id} userId={store.viewerId} vendorId={store.id} product={editing === "new" ? null : editing} onDone={() => setEditing(null)} /></Suspense>}
        <ul className="mt-6 divide-y divide-border">
          {store.products.map((p) => <ProductRow key={p.id} product={p} onEdit={() => setEditing(p)} />)}
        </ul>
      </section>
    </main>
  </AccountFrame>;
}

function StoreForm({ store }: { store: MyStore }) {
  const queryClient = useQueryClient();
  const formKey = `store:${store.id}`;
  const { data: draft } = useSuspenseQuery(formDraftOptions(store.viewerId, formKey));
  const [methods, setMethods] = useState<string[]>(store.payment_methods);
  const [customMethod, setCustomMethod] = useState(draftText(draft, "customMethod", ""));
  const [slogan, setSlogan] = useState(draftText(draft, "slogan", store.slogan));
  const savedContacts = Array.isArray(draft["contacts"]) ? toContacts(draft["contacts"]) : store.contacts;
  const addressTypes: readonly string[] = paymentAddressChoices.map((a) => a.type);
  const [addresses, setAddresses] = useState<Record<string, string>>(Object.fromEntries(paymentAddressChoices.map(a => [a.type, draftText(draft, `addr-${a.type}`, savedContacts.find(c => c.type === a.type)?.value ?? "")])));
  const otherContacts = savedContacts.filter((c) => !addressTypes.includes(c.type));
  const [contacts, setContacts] = useState<Contact[]>(otherContacts.length ? otherContacts : [{ type: "Signal", value: "" }]);
  const [status, setStatus] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const allMethods = [...new Set([...paymentMethodChoices, ...methods])];

  const autosave = useFieldAutosave(async (key, value) => {
    await writeFormDraft(store.viewerId, formKey, key, value, queryClient);
    if (key === "customMethod") return;
    let patch: { name?: string; bio?: string; slogan?: string; shipping_cents?: number; contacts?: Contact[] } = {};
    if (key === "name" && typeof value === "string") {
      if (!value.trim()) throw new Error("Store name draft saved. Enter a name before it can be applied.");
      patch = { name: value.trim().slice(0, 80) };
    } else if (key === "bio" && typeof value === "string") patch = { bio: value.trim().slice(0, 1000) };
    else if (key === "slogan" && typeof value === "string") patch = { slogan: validateVendorSlogan(value) };
    else if (key === "storeShipping" && typeof value === "string") {
      const cents = parseCents(value || "0");
      if (cents === null || cents > 100000) throw new Error("Shipping draft saved. Enter a dollar amount, like 5.00, before it can be applied.");
      patch = { shipping_cents: cents };
    } else if (key === "contacts") patch = { contacts: toContacts(value).map(c => ({ type: c.type, value: c.value.trim().slice(0, 300) })).filter(c => c.value) };
    else return;
    const { data, error } = await supabase.from("vendors").update(patch).eq("id", store.id).select("id").single();
    if (error || !data) throw new Error("Your draft is saved, but the store update failed. Leave the field again or use Save store to retry.");
    await clearFormDraft(store.viewerId, formKey, key);
    queryClient.setQueryData<Record<string, unknown>>(formDraftOptions(store.viewerId, formKey).queryKey, previous => { const next = { ...previous }; delete next[key]; return next; });
    await queryClient.invalidateQueries({ queryKey: ["market", "my-store"] });
    await queryClient.invalidateQueries({ queryKey: ["market", "vendors"] });
    await queryClient.invalidateQueries({ queryKey: ["market", "store", store.id] });
  });
  function autosaveStore(event: FocusEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    if (target.id.startsWith("addr-") || target.name === "contactDetails") {
      void autosave.saveField("contacts", [...paymentAddressChoices.map(a => ({type:a.type,value:addresses[a.type] ?? ""})), ...contacts]);
    } else autosave.onBlur(event);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const element = event.currentTarget; await autosave.flush(); setStatus(""); setError("");
    const form = new FormData(element);
    const name = String(form.get("name") ?? "").trim();
    if (!name) { setError("Enter a store name."); return; }
    const shipping = parseCents(String(form.get("storeShipping") ?? "0") || "0");
    if (shipping === null || shipping > 100000) { setError("Enter shipping as a dollar amount, like 5.00."); return; }
    setBusy(true);
    try {
      const file = form.get("avatar");
      const update: { name: string; bio: string; slogan: string; payment_methods: string[]; contacts: Contact[]; shipping_cents: number; avatar_url?: string } = {
        slogan: validateVendorSlogan(slogan),
        name: name.slice(0, 80), bio: String(form.get("bio") ?? "").trim().slice(0, 1000), payment_methods: methods,
        shipping_cents: shipping,
        contacts: [...paymentAddressChoices.map((a) => ({ type: a.type, value: (addresses[a.type] ?? "").trim().slice(0, 300) })), ...contacts.map((c) => ({ type: c.type, value: c.value.trim() }))].filter((c) => c.value),
      };
      if (file instanceof File && file.size > 0) update.avatar_url = await uploadMarketImage(file);
      const { error: saveError } = await supabase.from("vendors").update(update).eq("id", store.id);
      if (saveError) throw new Error("Your store could not be saved.");
      await clearFormDraft(store.viewerId, formKey);
      await queryClient.invalidateQueries({ queryKey: formDraftOptions(store.viewerId, formKey).queryKey });
      await queryClient.invalidateQueries({ queryKey: ["market"] });
      setStatus("Store saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Your store could not be saved."); }
    finally { setBusy(false); }
  }

  return <form onSubmit={save} onBlur={autosaveStore} onChange={autosave.onChange} className="mt-8 space-y-6">
    <div className="flex items-center gap-4">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-muted">{store.imageUrl && <img src={store.imageUrl} alt="" className="h-full w-full object-cover" />}</div>
      <div><label htmlFor="avatar" className="text-sm">Profile picture</label><Input id="avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-2" /></div>
    </div>
    <div><label htmlFor="storeName" className="text-sm">Store name</label><Input id="storeName" name="name" defaultValue={draftText(draft, "name", store.name)} required maxLength={80} className="mt-2 h-12" /></div>
    <div><label htmlFor="storeSlogan" className="text-sm">Store slogan</label><Textarea id="storeSlogan" name="slogan" value={slogan} onChange={(event) => setSlogan(event.target.value)} maxLength={VENDOR_SLOGAN_LIMIT} rows={2} className="mt-2" /><p className="mt-1 text-right text-xs text-muted-foreground">{Array.from(slogan).length}/{VENDOR_SLOGAN_LIMIT}</p></div>
    <div><label htmlFor="bio" className="text-sm">Short bio</label><Textarea id="bio" name="bio" defaultValue={draftText(draft, "bio", store.bio)} maxLength={1000} rows={4} className="mt-2" /></div>
    <fieldset><legend className="text-sm">Accepted payment methods</legend>
      <div className="mt-2 flex flex-wrap gap-2">{allMethods.map((m) => <label key={m} className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm has-checked:border-primary has-checked:text-primary">
        <input type="checkbox" checked={methods.includes(m)} onChange={(e) => setMethods(e.target.checked ? [...methods, m] : methods.filter((x) => x !== m))} />{m}</label>)}</div>
      <div className="mt-3 flex gap-2"><Input name="customMethod" aria-label="Other payment method" placeholder="Other method" value={customMethod} maxLength={40} onChange={(e) => setCustomMethod(e.target.value)} className="max-w-xs" />
        <Button type="button" variant="outline" onClick={() => { const m = customMethod.trim(); if (m && !methods.includes(m)) setMethods([...methods, m]); setCustomMethod(""); }}>Add</Button></div>
    </fieldset>
    <div><label htmlFor="storeShipping" className="text-sm">Shipping cost per order (USD)</label><Input id="storeShipping" name="storeShipping" inputMode="decimal" defaultValue={draftText(draft, "storeShipping", (store.shipping_cents / 100).toFixed(2))} className="mt-2 max-w-40" />
      <p className="mt-1 text-xs text-muted-foreground">Charged once per order from your store, no matter how many items.</p></div>
    <fieldset><legend className="text-sm">Payment addresses</legend>
      <p className="mt-1 text-xs text-muted-foreground">Shown on your store so buyers know where to send payment. Leave blank any you don't use.</p>
      <div className="mt-2 space-y-2">{paymentAddressChoices.map((a) => <div key={a.type} className="grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-2">
        <label htmlFor={`addr-${a.type}`} className="text-sm text-muted-foreground">{a.type}</label>
        <Input id={`addr-${a.type}`} placeholder={a.placeholder} value={addresses[a.type] ?? ""} maxLength={300} className="font-mono text-xs" onChange={(e) => setAddresses({ ...addresses, [a.type]: e.target.value })} />
      </div>)}</div>
    </fieldset>
    <fieldset><legend className="text-sm">Contact info</legend>
      <div className="mt-2 space-y-2">{contacts.map((c, i) => <div key={i} className="grid grid-cols-[8rem_minmax(0,1fr)_auto] gap-2">
        <select aria-label={`Contact ${i + 1} type`} value={c.type} onChange={(e) => setContacts(contacts.map((x, j) => j === i ? { ...x, type: e.target.value } : x))} className="h-10 rounded-md border border-border bg-background px-2 text-sm">
          {contactTypeChoices.map((t) => <option key={t}>{t}</option>)}</select>
        <Input name="contactDetails" aria-label={`Contact ${i + 1} details`} value={c.value} maxLength={200} onChange={(e) => setContacts(contacts.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove contact ${i + 1}`} onClick={() => setContacts(contacts.filter((_, j) => j !== i))}><X /></Button>
      </div>)}</div>
      <Button type="button" variant="outline" className="mt-2" onClick={() => setContacts([...contacts, { type: "Email", value: "" }])}><Plus /> Add contact</Button>
    </fieldset>
    <p className="text-xs text-muted-foreground">Text saves when you leave a field. Use Save store for pictures, payment methods and contact removals.</p>
    <AutosaveStatus status={autosave.status} error={autosave.error} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {status && <p role="status" className="text-sm text-primary">{status}</p>}
    <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save store"}</Button>
  </form>;
}

type OptionDraft = { id?: string | undefined; label: string; price: string };

const listingDraftSchema = z.object({ name: z.string(), description: z.string(), category: z.string(), subcategory: z.string(), options: z.array(z.object({ id: z.string().optional(), label: z.string(), price: z.string() })) });
function ProductForm(props: { userId: string; vendorId: string; product: MyProduct | null; onDone: () => void }) {
  const { data: draft } = useSuspenseQuery(formDraftOptions(props.userId, `listing:${props.vendorId}:${props.product?.id ?? "new"}`));
  const restored = listingDraftSchema.safeParse(draft["listing"]);
  return <ProductEditor {...props} draft={restored.success ? restored.data : null} />;
}
function ProductEditor({ userId, vendorId, product, onDone, draft }: { userId: string; vendorId: string; product: MyProduct | null; onDone: () => void; draft: z.infer<typeof listingDraftSchema> | null }) {
  const queryClient = useQueryClient();
  const { data: taxonomy } = useSuspenseQuery(categoriesOptions);
  const [category, setCategory] = useState(draft?.category ?? product?.category_id ?? "");
  const [subcategory, setSubcategory] = useState(draft?.subcategory ?? product?.subcategory_id ?? "");
  const [options, setOptions] = useState<OptionDraft[]>(draft?.options ?? (product?.options.length ? product.options.map((o) => ({ id: o.id, label: o.label, price: (o.price_cents / 100).toFixed(2) })) : [{ label: "", price: "" }]));
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);

  const formKey = `listing:${vendorId}:${product?.id ?? "new"}`;
  const autosave = useFieldAutosave(async (key, value) => { await writeFormDraft(userId, formKey, key, value, queryClient); }, "Listing draft saved. Use Save listing to make changes visible to buyers.");
  function autosaveListing(event: FocusEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) || target.type === "file") return;
    const form = new FormData(event.currentTarget);
    void autosave.saveField("listing", { name: String(form.get("name") ?? ""), description: String(form.get("description") ?? ""), category, subcategory, options: options.map(o => ({ ...(o.id ? {id:o.id} : {}), label:o.label, price:o.price })) });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const element = event.currentTarget; await autosave.flush(); setError("");
    const form = new FormData(element);
    const name = String(form.get("name") ?? "").trim();
    const parsed = options.filter((o) => o.label.trim() || o.price.trim()).map((o) => ({ ...o, label: o.label.trim(), cents: parseCents(o.price) }));
    if (!name) { setError("Enter a product name."); return; }
    if (!validCategoryPair(category, subcategory, taxonomy.subcategories)) { setError("Choose a category and matching subcategory. Ask an admin if none are available."); return; }
    if (!parsed.length || parsed.some((o) => !o.label || o.cents === null)) { setError("Each size needs a name and a price, like 10.00."); return; }
    setBusy(true);
    try {
      const file = form.get("image");
      const fields: { name: string; description: string; category_id: string; subcategory_id: string; image_url?: string } = { category_id: category, subcategory_id: subcategory, name: name.slice(0, 120), description: String(form.get("description") ?? "").trim().slice(0, 4000) };
      if (file instanceof File && file.size > 0) fields.image_url = await uploadMarketImage(file);
      let productId = product?.id;
      if (productId) { const { error: e } = await supabase.from("products").update(fields).eq("id", productId); if (e) throw e; }
      else { const { data, error: e } = await supabase.from("products").insert({ ...fields, vendor_id: vendorId }).select("id").single(); if (e) throw e; productId = data.id; }
      const keep = parsed.flatMap((o) => o.id ? [o.id] : []);
      const removed = (product?.options ?? []).filter((o) => !keep.includes(o.id)).map((o) => o.id);
      if (removed.length) { const { error: e } = await supabase.from("product_options").delete().in("id", removed); if (e) throw e; }
      for (const [i, o] of parsed.entries()) {
        const row = { label: o.label.slice(0, 80), price_cents: o.cents ?? 0, sort_order: i };
        const { error: e } = o.id ? await supabase.from("product_options").update(row).eq("id", o.id) : await supabase.from("product_options").insert({ ...row, product_id: productId });
        if (e) throw e;
      }
      await queryClient.invalidateQueries({ queryKey: ["market"] });
      await clearFormDraft(userId, formKey);
      await queryClient.invalidateQueries({ queryKey: formDraftOptions(userId, formKey).queryKey });
      onDone();
    } catch (e) { setError(e instanceof Error && e.message.includes("picture") ? e.message : "The listing could not be saved. Please try again."); }
    finally { setBusy(false); }
  }

  return <form onSubmit={save} onBlur={autosaveListing} aria-label={product ? "Edit listing" : "New listing"} className="mt-6 space-y-5 rounded-lg border border-primary/50 p-5">
    <p className="text-xs text-muted-foreground">Typing saves as a private draft when you leave a field, including unfinished sizes and prices. Pictures need Save listing. Cancel closes the editor but keeps your text draft.</p>
    <AutosaveStatus status={autosave.status} error={autosave.error} />
    <h3 className="font-display text-xl">{product ? `Edit ${product.name}` : "New listing"}</h3>
    <div><label htmlFor="productName" className="text-sm">Product name</label><Input id="productName" name="name" defaultValue={draft?.name ?? product?.name ?? ""} required maxLength={120} className="mt-2" /></div>
    <div className="grid gap-4 sm:grid-cols-2"><div><p className="mb-2 text-sm">Category</p><MarketSelect required label="Product category" value={category} onChange={(value) => { setCategory(value); setSubcategory(""); }} options={[{ value: "", label: "Choose category" }, ...taxonomy.categories.map((c) => ({ value: c.id, label: c.name }))]} /></div><div><p className="mb-2 text-sm">Subcategory</p><MarketSelect required label="Product subcategory" value={subcategory} disabled={!category} onChange={setSubcategory} options={[{ value: "", label: "Choose subcategory" }, ...taxonomy.subcategories.filter((s) => s.category_id === category).map((s) => ({ value: s.id, label: s.name }))]} /></div></div>
    <div><label htmlFor="productImage" className="text-sm">Picture</label><Input id="productImage" name="image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-2" /></div>
    <div><label htmlFor="description" className="text-sm">Description</label><Textarea id="description" name="description" defaultValue={draft?.description ?? product?.description ?? ""} maxLength={4000} rows={5} className="mt-2" /></div>
    <fieldset><legend className="text-sm">Sizes / options and prices (USD)</legend>
      <div className="mt-2 space-y-2">{options.map((o, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2">
        <Input aria-required aria-label={`Size ${i + 1} name`} placeholder="e.g. 1g" value={o.label} maxLength={80} onChange={(e) => setOptions(options.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
        <Input aria-required aria-label={`Size ${i + 1} price`} placeholder="0.00" inputMode="decimal" value={o.price} onChange={(e) => setOptions(options.map((x, j) => j === i ? { ...x, price: e.target.value } : x))} />
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove size ${i + 1}`} onClick={() => setOptions(options.filter((_, j) => j !== i))}><X /></Button>
      </div>)}</div>
      <Button type="button" variant="outline" className="mt-2" onClick={() => setOptions([...options, { label: "", price: "" }])}><Plus /> Add size</Button>
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save listing"}</Button><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button></div>
  </form>;
}

function ProductRow({ product, onEdit }: { product: MyProduct; onEdit: () => void }) {
  const queryClient = useQueryClient();
  async function remove() {
    if (!window.confirm(`Delete "${product.name}"? This also removes its reviews.`)) return;
    await supabase.from("products").delete().eq("id", product.id);
    await queryClient.invalidateQueries({ queryKey: ["market"] });
  }
  return <li className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 py-4">
    <div className="h-14 w-14 overflow-hidden rounded bg-muted">{product.imageUrl && <img src={product.imageUrl} alt="" className="h-full w-full object-cover" />}</div>
    <div className="min-w-0"><p className="truncate font-medium">{product.name}</p><p className="truncate text-sm text-muted-foreground">{product.options.map((o) => `${o.label} ${formatUsd(o.price_cents)}`).join(" · ") || "No sizes"}</p></div>
    <div className="flex"><Button variant="ghost" size="icon" aria-label={`Edit ${product.name}`} onClick={onEdit}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={`Delete ${product.name}`} onClick={remove}><Trash2 /></Button></div>
  </li>;
}
