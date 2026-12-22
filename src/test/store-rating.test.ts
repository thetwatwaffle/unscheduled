import { expect, it } from "vitest";
import { storeRating } from "@/lib/market-search";

it("rates the whole store from every review on every listing", () => {
  expect(storeRating([
    { product_reviews: [{ rating: 5 }, { rating: 5 }, { rating: 5 }] },
    { product_reviews: [{ rating: 1 }] },
    { product_reviews: [] },
  ])).toEqual({ review_count: 4, average_rating: 4 });
});

it("shows no rating for a store with no reviews", () => {
  expect(storeRating([{ product_reviews: [] }])).toEqual({ review_count: 0, average_rating: 0 });
});
