export type SearchFilters = { text: string; category: string; subcategory: string; rating: number };
export const emptyFilters: SearchFilters = { text: "", category: "", subcategory: "", rating: 0 };
export function validSearchText(text: string) { return !text.trim() || text.trim().length >= 3; }
export function dropdownSearchFilters(filters: SearchFilters): SearchFilters {
  return { ...filters, text: validSearchText(filters.text) ? filters.text.trim() : "" };
}
export function validCategoryPair(category: string, subcategory: string, choices: { id: string; category_id: string }[]) {
  return Boolean(category && subcategory && choices.some((s) => s.id === subcategory && s.category_id === category));
}
export const sortChoices = ["newest", "rating", "name-asc", "name-desc", "price-asc", "price-desc"] as const;
export type ProductSort = typeof sortChoices[number];
export const sortLabels: Record<ProductSort, string> = { newest: "Newest first", rating: "Highest reviewed", "name-asc": "Name A–Z", "name-desc": "Name Z–A", "price-asc": "Price: low to high", "price-desc": "Price: high to low" };
export function productSummary(product: { product_reviews: { rating: number }[]; product_options: { price_cents: number }[] }) {
  const reviews = product.product_reviews;
  return { average_rating: reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0, review_count: reviews.length, lowest_price: product.product_options.length ? Math.min(...product.product_options.map((o) => o.price_cents)) : null };
}
export function sortProducts<T extends { name: string; average_rating: number; review_count: number; lowest_price: number | null; created_at: string }>(products: T[], sort: ProductSort): T[] {
  return [...products].sort((a, b) => {
    const name = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    if (sort === "name-asc") return name;
    if (sort === "name-desc") return -name;
    if (sort === "rating") return b.average_rating - a.average_rating || b.review_count - a.review_count || name;
    if (sort === "price-asc" || sort === "price-desc") {
      if (a.lowest_price === null) return b.lowest_price === null ? name : 1;
      if (b.lowest_price === null) return -1;
      return (sort === "price-asc" ? a.lowest_price - b.lowest_price : b.lowest_price - a.lowest_price) || name;
    }
    return b.created_at.localeCompare(a.created_at) || name;
  });
}

/** "View products" on the market: sort choices in the owner's order, 25 listings a page (the database limits to the same number). */
export const BROWSE_PAGE_SIZE = 25;
export const browseSortChoices = ["name-asc", "name-desc", "price-desc", "price-asc", "popular", "rating", "newest", "favorites"] as const;
export type BrowseSort = typeof browseSortChoices[number];
export const browseSortLabels: Record<BrowseSort, string> = { "name-asc": "Name (A–Z)", "name-desc": "Name (Z–A)", "price-desc": "Price (high to low)", "price-asc": "Price (low to high)", popular: "Popularity (most purchased)", rating: "Highest rated", newest: "Most recently added", favorites: "Favorites (most favorited)" };
export function browseSort(value: string): BrowseSort { return browseSortChoices.find((s) => s === value) ?? "newest"; }
export function browsePage(value: number) { return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1; }
export function browsePageCount(total: number) { return Math.max(1, Math.ceil(total / BROWSE_PAGE_SIZE)); }
/** Drops a category or subcategory the market no longer has, and a subcategory that belongs to another category. */
export function browseCategoryPair(category: string, subcategory: string, taxonomy: { categories: { id: string }[]; subcategories: { id: string; category_id: string }[] }) {
  const sub = taxonomy.subcategories.find((s) => s.id === subcategory);
  const cat = taxonomy.categories.some((c) => c.id === category) ? category : "";
  if (!sub) return { category: cat, subcategory: "" };
  return cat && sub.category_id !== cat ? { category: cat, subcategory: "" } : { category: sub.category_id, subcategory: sub.id };
}

/** One rating for the whole store: every review on every listing counts once, so a listing with more reviews weighs more. */
export function storeRating(products: { product_reviews: { rating: number }[] }[]) {
  const ratings = products.flatMap((product) => product.product_reviews.map((review) => review.rating));
  const total = ratings.reduce((sum, rating) => sum + rating, 0);
  return { review_count: ratings.length, average_rating: ratings.length ? total / ratings.length : 0 };
}
