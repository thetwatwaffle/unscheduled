import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { categoriesOptions, searchProductsOptions } from "@/lib/market-queries";
import { dropdownSearchFilters, emptyFilters, validSearchText, type SearchFilters } from "@/lib/market-search";
import { MarketSelect } from "./market-select";
import { ProductGrid } from "./product-grid";

export function ProductSearch({ action }: { action?: ReactNode }) {
  const { data: taxonomy } = useSuspenseQuery(categoriesOptions);
  const [draft, setDraft] = useState<SearchFilters>({ ...emptyFilters });
  const [filters, setFilters] = useState<SearchFilters | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState("");
  const results = useQuery({ ...searchProductsOptions(filters ?? emptyFilters), enabled: filters !== null });
  function searchFromDropdown(next: SearchFilters) {
    setDraft(next);
    setError("");
    setFilters(dropdownSearchFilters(next));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!validSearchText(draft.text)) { setError("Enter at least 3 characters, or leave the search bar empty to use filters."); return; }
    setError(""); setFilters({ ...draft, text: draft.text.trim() });
  }
  return <section className="mb-12 border-b border-border pb-10" aria-label="Product search">
    <form onSubmit={submit} className="space-y-4">
      <label htmlFor="marketSearch" className="block font-display text-2xl">Search products</label>
      <div className="flex gap-2"><div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-muted-foreground" /><Input id="marketSearch" value={draft.text} onChange={(e) => { setDraft({ ...draft, text: e.target.value }); setError(""); }} placeholder="Search all vendors" className="h-12 pl-10" /></div><Button type="submit" aria-label="Search" title="Search products" className="h-12" disabled={results.isFetching}><Search /><span className="hidden sm:inline">Search</span></Button></div>
      <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced} aria-controls="advancedSearch"><SlidersHorizontal />Advanced search</Button>{filters && <Button type="button" variant="ghost" onClick={() => { setFilters(null); setDraft({ ...emptyFilters }); setError(""); }}><X />Clear search</Button>}{action}</div>
      {advanced && <div id="advancedSearch" className="grid gap-4 sm:grid-cols-3">
        <div><p className="mb-2 text-sm">Category</p><MarketSelect label="Search category" value={draft.category} onChange={(category) => searchFromDropdown({ ...draft, category, subcategory: "" })} options={[{ value: "", label: "All categories" }, ...taxonomy.categories.map((c) => ({ value: c.id, label: c.name }))]} /></div>
        <div><p className="mb-2 text-sm">Subcategory</p><MarketSelect label="Search subcategory" value={draft.subcategory} onChange={(subcategory) => { const sub = taxonomy.subcategories.find((s) => s.id === subcategory); searchFromDropdown({ ...draft, subcategory, category: sub?.category_id ?? draft.category }); }} options={[{ value: "", label: "All subcategories" }, ...taxonomy.subcategories.filter((s) => !draft.category || s.category_id === draft.category).map((s) => ({ value: s.id, label: `${s.name}${!draft.category ? ` · ${taxonomy.categories.find((c) => c.id === s.category_id)?.name ?? ""}` : ""}` }))]} /></div>
        <div><p className="mb-2 text-sm">Minimum average rating</p><MarketSelect label="Minimum rating" value={String(draft.rating)} onChange={(rating) => searchFromDropdown({ ...draft, rating: Number(rating) })} options={[{ value: "0", label: "Any rating" }, ...[1, 2, 3, 4, 5].map((r) => ({ value: String(r), label: `${r} star${r === 1 ? "" : "s"} & up` }))]} /></div>
      </div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
    {filters && <div className="mt-8" aria-live="polite">
      <h2 className="break-words font-display text-2xl">Search results{filters.text ? ` for “${filters.text}”` : ""}</h2>
      {results.isFetching ? <p role="status" className="mt-4 text-muted-foreground">Searching…</p> : results.isError ? <p role="alert" className="mt-4 text-destructive">{results.error.message}</p> : <><p className="mt-2 text-sm text-muted-foreground">{results.data?.length ?? 0} products</p>{results.data?.length ? <ProductGrid products={results.data} /> : <p className="mt-6 text-muted-foreground">No products match your search.</p>}</>}
    </div>}
  </section>;
}
