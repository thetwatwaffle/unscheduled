import { useState, type FormEvent } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, Check, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { categoriesOptions } from "@/lib/market-queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MarketSelect } from "./market-select";

export function CategoryManager() {
  const { data } = useSuspenseQuery(categoriesOptions);
  const client = useQueryClient();
  const [parent, setParent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function add(event: FormEvent<HTMLFormElement>, sub: boolean) {
    event.preventDefault(); setError(""); const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "").trim();
    if (!name || (sub && !parent)) return;
    setBusy(true);
    try {
      const result = sub ? await supabase.from("market_subcategories").insert({ name, category_id: parent }) : await supabase.from("market_categories").insert({ name });
      if (result.error) throw result.error;
      form.reset(); await client.invalidateQueries({ queryKey: ["market", "categories"] });
    } catch { setError("Could not add this category. Names must be unique within their category."); } finally { setBusy(false); }
  }
  return <section aria-labelledby="market-categories-heading">
    <h1 id="market-categories-heading" className="mt-4 font-display text-4xl font-semibold">Market categories</h1>
    <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Add, rename, or remove marketplace categories and their matching subcategories. Items in use by a listing cannot be removed.</p>
    <div className="mt-5 grid gap-6 sm:grid-cols-2">
      <form onSubmit={(e) => add(e, false)}><label htmlFor="newCategory" className="text-sm">New category</label><div className="mt-2 flex gap-2"><Input id="newCategory" name="name" required maxLength={80} className="min-w-0" /><Button type="submit" size="icon" aria-label="Add category" title="Add category" disabled={busy}><Plus /></Button></div></form>
      <form onSubmit={(e) => add(e, true)} className="space-y-2"><label htmlFor="newSubcategory" className="text-sm">New subcategory</label><MarketSelect label="Parent category" value={parent} onChange={setParent} options={[{ value: "", label: "Choose category" }, ...data.categories.map((c) => ({ value: c.id, label: c.name }))]} /><div className="flex gap-2"><Input id="newSubcategory" name="name" required maxLength={80} className="min-w-0" /><Button type="submit" size="icon" aria-label="Add subcategory" title="Add subcategory" disabled={busy || !parent}><Plus /></Button></div></form>
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {data.categories.length === 0 && <p className="mt-6 text-muted-foreground">No categories yet.</p>}
    <ul className="mt-6 divide-y divide-border">{data.categories.map((c) => <li key={c.id} className="py-4"><CategoryRow item={c} sub={false} /><ul className="ml-4 border-l border-border pl-4">{data.subcategories.filter((s) => s.category_id === c.id).map((s) => <li key={s.id}><CategoryRow item={s} sub /></li>)}</ul></li>)}</ul>
  </section>;
}
function CategoryRow({ item, sub }: { item: { id: string; name: string }; sub: boolean }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false); const [name, setName] = useState(item.name); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function change(remove: boolean) {
    if (remove && !window.confirm(`Remove ${item.name}? Categories used by listings or subcategories cannot be removed.`)) return;
    if (!remove && !name.trim()) { setError("Enter a name."); return; }
    setBusy(true); setError("");
    try {
      const table = sub ? "market_subcategories" : "market_categories";
      const result = remove ? await supabase.from(table).delete().eq("id", item.id).select("id") : await supabase.from(table).update({ name: name.trim() }).eq("id", item.id).select("id");
      if (result.error || !result.data?.length) throw new Error();
      setEditing(false); await client.invalidateQueries({ queryKey: ["market"] });
    } catch { setError(remove ? "Cannot remove this item while it is in use." : "Could not save. Check the name is unique."); } finally { setBusy(false); }
  }
  return <div className="py-2"><div className="flex items-center gap-2">{editing ? <Input aria-label={`Rename ${item.name}`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1" /> : <p className="min-w-0 flex-1 break-words">{item.name}</p>}{editing ? <><Button variant="ghost" size="icon" aria-label={`Save ${item.name}`} title="Save name" disabled={busy} onClick={() => change(false)}><Check /></Button><Button variant="ghost" size="icon" aria-label="Cancel rename" title="Cancel" onClick={() => setEditing(false)}><X /></Button></> : <><Button variant="ghost" size="icon" aria-label={`Rename ${item.name}`} title="Rename" onClick={() => { setName(item.name); setEditing(true); }}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={`Remove ${item.name}`} title="Remove" disabled={busy} onClick={() => change(true)}><Trash2 /></Button></>}</div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</div>;
}
