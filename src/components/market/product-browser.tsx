import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { browseProductsOptions, categoriesOptions, type BrowseFilters } from "@/lib/market-queries";
import { browsePageCount, browseSort, browseSortChoices, browseSortLabels } from "@/lib/market-search";
import { MarketSelect } from "./market-select";
import { ProductGrid } from "./product-grid";

/** "View products": every listing, two cards wide, 25 a page, with sort and category menus kept in the address. */
export function ProductBrowser({ filters, onChange }: { filters: BrowseFilters; onChange: (next: BrowseFilters) => void }) {
  const { data: taxonomy } = useSuspenseQuery(categoriesOptions);
  const { data } = useSuspenseQuery(browseProductsOptions(filters));
  const pages = browsePageCount(data.total);
  const pageLink = (page: number) => ({ view: "products", sort: filters.sort, category: filters.category, subcategory: filters.subcategory, page });
  return <section aria-labelledby="all-products-heading">
    <h2 id="all-products-heading" className="font-display text-2xl">All products <span className="text-muted-foreground">/ {data.total}</span></h2>
    <div className="mt-5 grid gap-4 sm:grid-cols-3">
      <div><p className="mb-2 text-sm">Sort by</p><MarketSelect label="Sort products" value={filters.sort} onChange={(value) => onChange({ ...filters, sort: browseSort(value), page: 1 })} options={browseSortChoices.map((value) => ({ value, label: browseSortLabels[value] }))} /></div>
      <div><p className="mb-2 text-sm">Category</p><MarketSelect label="Product category" value={filters.category} onChange={(category) => onChange({ ...filters, category, subcategory: "", page: 1 })} options={[{ value: "", label: "All categories" }, ...taxonomy.categories.map((c) => ({ value: c.id, label: c.name }))]} /></div>
      <div><p className="mb-2 text-sm">Subcategory</p><MarketSelect label="Product subcategory" value={filters.subcategory} onChange={(subcategory) => { const sub = taxonomy.subcategories.find((s) => s.id === subcategory); onChange({ ...filters, subcategory, category: sub?.category_id ?? filters.category, page: 1 }); }} options={[{ value: "", label: "All subcategories" }, ...taxonomy.subcategories.filter((s) => !filters.category || s.category_id === filters.category).map((s) => ({ value: s.id, label: `${s.name}${!filters.category ? ` · ${taxonomy.categories.find((c) => c.id === s.category_id)?.name ?? ""}` : ""}` }))]} /></div>
    </div>
    {data.products.length ? <ProductGrid products={data.products} twoWide /> : filters.page > 1 ? <p className="mt-6 text-muted-foreground">There are no products on this page. <Link to="/market" search={pageLink(1)} className="text-primary underline">Back to the first page</Link></p> : <p className="mt-6 text-muted-foreground">No products match these choices yet.</p>}
    {(pages > 1 || filters.page > 1) && <nav aria-label="Product pages" className="mt-8 flex items-center justify-between gap-3">
      {filters.page > 1 ? <Button asChild variant="outline"><Link to="/market" search={pageLink(filters.page - 1)}><ChevronLeft />Previous</Link></Button> : <Button variant="outline" disabled><ChevronLeft />Previous</Button>}
      <p className="text-sm text-muted-foreground">Page {filters.page} of {pages}</p>
      {filters.page < pages ? <Button asChild variant="outline"><Link to="/market" search={pageLink(filters.page + 1)}>Next<ChevronRight /></Link></Button> : <Button variant="outline" disabled>Next<ChevronRight /></Button>}
    </nav>}
  </section>;
}
