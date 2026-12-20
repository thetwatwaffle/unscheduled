import { describe, expect, it } from "vitest";
import { dropdownSearchFilters, emptyFilters, productSummary, sortProducts, validCategoryPair, validSearchText } from "@/lib/market-search";
const products = [
  { name: "Zebra", average_rating: 2, review_count: 1, lowest_price: 100, created_at: "2026-12-01" },
  { name: "Alpha", average_rating: 5, review_count: 2, lowest_price: 900, created_at: "2026-11-01" },
  { name: "Middle", average_rating: 0, review_count: 0, lowest_price: null, created_at: "2026-10-01" },
];
describe("market search rules", () => {
  it("searches by category without typed text", () => {
    expect(dropdownSearchFilters({ ...emptyFilters, category: "cat" })).toEqual({ text: "", category: "cat", subcategory: "", rating: 0 });
  });
  it("searches by subcategory without typed text", () => {
    expect(dropdownSearchFilters({ ...emptyFilters, subcategory: "sub" })).toEqual({ text: "", category: "", subcategory: "sub", rating: 0 });
  });
  it("searches by rating without typed text", () => {
    expect(dropdownSearchFilters({ ...emptyFilters, rating: 4 })).toEqual({ text: "", category: "", subcategory: "", rating: 4 });
  });
  it("does not block dropdown searches with unfinished short text", () => {
    expect(dropdownSearchFilters({ ...emptyFilters, text: "ab", rating: 3 }).text).toBe("");
    expect(dropdownSearchFilters({ ...emptyFilters, text: " abc ", rating: 3 }).text).toBe("abc");
  });
  it("requires at least 3 characters for text but allows filter-only search", () => {
    expect(validSearchText("ab")).toBe(false); expect(validSearchText(" ab ")).toBe(false); expect(validSearchText("abc")).toBe(true); expect(validSearchText("")).toBe(true);
  });
  it("requires a category and matching subcategory for vendor listings", () => {
    const subs = [{ id: "sub", category_id: "cat" }];
    expect(validCategoryPair("cat", "sub", subs)).toBe(true); expect(validCategoryPair("other", "sub", subs)).toBe(false); expect(validCategoryPair("cat", "", subs)).toBe(false); expect(validCategoryPair("", "sub", subs)).toBe(false);
  });
  it("sorts names A-Z", () => { expect(sortProducts(products, "name-asc").map((p) => p.name)).toEqual(["Alpha", "Middle", "Zebra"]); });
  it("sorts names Z-A", () => { expect(sortProducts(products, "name-desc").map((p) => p.name)).toEqual(["Zebra", "Middle", "Alpha"]); });
  it("sorts by highest average review", () => { expect(sortProducts(products, "rating").map((p) => p.name)).toEqual(["Alpha", "Zebra", "Middle"]); });
  it("sorts lowest option prices ascending with unpriced products last", () => { expect(sortProducts(products, "price-asc").map((p) => p.name)).toEqual(["Zebra", "Alpha", "Middle"]); });
  it("sorts lowest option prices descending with unpriced products last", () => { expect(sortProducts(products, "price-desc").map((p) => p.name)).toEqual(["Alpha", "Zebra", "Middle"]); });
  it("averages 1-5 star reviews and uses the cheapest size", () => {
    expect(productSummary({ product_reviews: [{ rating: 1 }, { rating: 5 }], product_options: [{ price_cents: 900 }, { price_cents: 100 }] })).toEqual({ average_rating: 3, review_count: 2, lowest_price: 100 });
  });
});

import { BROWSE_PAGE_SIZE, browseCategoryPair, browsePage, browsePageCount, browseSort, browseSortChoices, browseSortLabels } from "@/lib/market-search";
import { readFileSync, readdirSync } from "node:fs";
describe("View products rules", () => {
  it("shows 25 products a page, in the browser and in the database", () => {
    expect(BROWSE_PAGE_SIZE).toBe(25);
    expect(browsePageCount(0)).toBe(1); expect(browsePageCount(25)).toBe(1); expect(browsePageCount(26)).toBe(2); expect(browsePageCount(51)).toBe(3);
    const file = readdirSync("drizzle/migrations").find((f) => f.endsWith("market_product_browse.sql"));
    expect(readFileSync(`drizzle/migrations/${file}`, "utf8")).toContain("LIMIT 25 OFFSET (greatest(coalesce(page_number, 1), 1) - 1) * 25");
  });
  it("offers the owner's eight sort choices", () => {
    expect(browseSortChoices.map((s) => browseSortLabels[s])).toEqual(["Name (A–Z)", "Name (Z–A)", "Price (high to low)", "Price (low to high)", "Popularity (most purchased)", "Highest rated", "Most recently added", "Favorites (most favorited)"]);
    expect(browseSort("popular")).toBe("popular"); expect(browseSort("nonsense")).toBe("newest");
  });
  it("ignores a broken page number or a removed category in the address", () => {
    expect(browsePage(-3)).toBe(1); expect(browsePage(2.9)).toBe(2); expect(browsePage(Number.NaN)).toBe(1);
    const taxonomy = { categories: [{ id: "candy" }, { id: "other" }], subcategories: [{ id: "gum", category_id: "candy" }] };
    expect(browseCategoryPair("gone", "gone", taxonomy)).toEqual({ category: "", subcategory: "" });
    expect(browseCategoryPair("", "gum", taxonomy)).toEqual({ category: "candy", subcategory: "gum" });
    expect(browseCategoryPair("other", "gum", taxonomy)).toEqual({ category: "other", subcategory: "" });
    expect(browseCategoryPair("candy", "gum", taxonomy)).toEqual({ category: "candy", subcategory: "gum" });
  });
});
