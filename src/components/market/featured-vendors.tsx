import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { MarketCard } from "./market-card";
import { featuredSlotsWithEmpty, promotionLabel, type FeaturedVendor } from "@/lib/market-featured";

export function FeaturedVendors({ rows }: { rows: FeaturedVendor[] }) {
  const slots = featuredSlotsWithEmpty(rows);
  return <section aria-labelledby="featured-vendors-heading" className="mb-10">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <h2 id="featured-vendors-heading" className="font-display text-2xl">Featured vendors</h2>
      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Monthly selections</p>
    </div>
    <ul className="mt-5 grid gap-5 sm:grid-cols-3">
      {slots.map(({ slot, vendor }) => <li key={slot} className={vendor && slot < 3 ? `featured-market-glow featured-slot-${slot}` : ""}>
        <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-primary">Featured #{slot}</p>
        {vendor ? <Link to="/market/$vendorId" params={{ vendorId: vendor.vendor_id }} className="block h-[calc(100%-1.5rem)]" aria-label={`Visit ${vendor.vendor_name}, featured vendor ${slot}`}>
          <MarketCard imageUrl={vendor.imageUrl} name={vendor.vendor_name} round>
            <span className="mt-auto block pt-3 text-[10px] leading-4 text-primary">{promotionLabel(vendor.promotion_kind)}</span>
          </MarketCard>
        </Link> : <div className="flex h-[calc(100%-1.5rem)] min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-primary/35 bg-card/40 p-5 text-center">
          <Star aria-hidden className="h-7 w-7 text-primary/60" />
          <p className="mt-4 font-medium">Reserved position</p>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">No vendor selected this month.</p>
        </div>}
      </li>)}
    </ul>
  </section>;
}
