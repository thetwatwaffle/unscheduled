import { MemberBadges } from "@/components/member-badges";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Stars } from "@/components/market/market-card";
import { Button } from "@/components/ui/button";
import { storeReviewsOptions } from "@/lib/market-queries";

const PAGE = 10;

/** Every review this store has received, including for listings it has since removed. Reviews are written on the product page and shown here. */
export function StoreReviews({ vendorId, reviewCount, averageRating }: { vendorId: string; reviewCount: number; averageRating: number }) {
  const [limit, setLimit] = useState(PAGE);
  const { data, isError, isFetching } = useQuery({ ...storeReviewsOptions(vendorId, limit), placeholderData: keepPreviousData });
  return <section className="mt-12 border-t border-border pt-10">
    <h2 className="font-display text-2xl">Store reviews <span className="text-muted-foreground">/ {reviewCount}</span></h2>
    {reviewCount > 0
      ? <p className="mt-2 text-sm text-muted-foreground"><Stars value={Math.round(averageRating)} /> {averageRating.toFixed(1)} average across everything this store has sold</p>
      : <p className="mt-2 text-sm text-muted-foreground">No reviews yet. Buyers can review a product from its page once their order is delivered.</p>}
    {isError && <p role="alert" className="mt-4 text-sm text-muted-foreground">Reviews could not be loaded. Please refresh.</p>}
    {!data && !isError && reviewCount > 0 && <p className="mt-4 text-sm text-muted-foreground">Loading reviews…</p>}
    {data && <ul className="mt-6 divide-y divide-border">
      {data.reviews.map((review) => <li key={review.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 py-5">
        {review.product.id ? <Link to="/market/product/$productId" params={{ productId: review.product.id }} aria-label={`View ${review.product.name}`} className="block h-14 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
          {review.product.imageUrl && <img src={review.product.imageUrl} alt="" width={56} height={56} loading="lazy" className="h-full w-full object-cover" />}
        </Link> : <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
          {review.product.imageUrl && <img src={review.product.imageUrl} alt="" width={56} height={56} loading="lazy" className="h-full w-full object-cover" />}
        </div>}
        <div className="min-w-0">
          {review.product.id
            ? <Link to="/market/product/$productId" params={{ productId: review.product.id }} className="block truncate font-mono text-xs uppercase text-primary hover:underline">{review.product.name}</Link>
            : <p className="truncate font-mono text-xs uppercase text-muted-foreground">{review.product.name} · no longer listed</p>}
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium"><Stars value={review.rating} className="mr-2" />{review.author_name}<MemberBadges userId={review.user_id} /></p>
            <time className="font-mono text-xs text-muted-foreground">{new Date(review.created_at).toLocaleDateString()}{review.edit_count > 0 && " · edited"}</time>
          </div>
          {review.comment && <p className="mt-2 whitespace-pre-line break-words text-muted-foreground">{review.comment}</p>}
        </div>
      </li>)}
    </ul>}
    {data?.hasMore && <Button variant="outline" className="mt-4" disabled={isFetching} onClick={() => setLimit(limit + PAGE)}>{isFetching ? "Loading…" : "Show more reviews"}</Button>}
  </section>;
}
