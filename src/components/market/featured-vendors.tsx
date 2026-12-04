import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { VendorCard, type VendorCardDetails } from "./vendor-card";
import { featuredSlotsWithEmpty, promotionLabel, type FeaturedVendor } from "@/lib/market-featured";

export function FeaturedVendors({ rows, vendors }: { rows: FeaturedVendor[]; vendors: (VendorCardDetails & { id: string })[] }) {
  const slots = featuredSlotsWithEmpty(rows);
  return <section aria-labelledby="featured-vendors-heading" className="mb-10 border-b border-border pb-8">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <h2 id="featured-vendors-heading" className="font-display text-2xl">Featured vendors</h2>
      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Monthly selections</p>
    </div>
    <ul className="mt-5 grid grid-cols-2 gap-4">
      {slots.map(({ slot, vendor }) => <li key={slot} className={`min-w-0 featured-market-glow featured-slot-${slot}`}>
        {vendor ? <Link to="/market/$vendorId" params={{ vendorId: vendor.vendor_id }} className="block h-full" aria-label={`Visit ${vendor.vendor_name}, featured vendor ${slot}`}>
          <VendorCard vendor={vendors.find((store) => store.id === vendor.vendor_id) ?? { name: vendor.vendor_name, imageUrl: vendor.imageUrl, slogan: "", lowest_price: null }} promotion={promotionLabel(vendor.promotion_kind)} />
        </Link> : <div className="flex h-full min-h-80 flex-col items-center justify-center rounded-lg border border-dashed border-primary/35 bg-card p-3 text-center sm:min-h-64 sm:p-4">
          <Star aria-hidden className="h-7 w-7 text-primary/60" />
          <p className="mt-3 text-sm font-medium">Reserved #{slot}</p>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">No vendor selected this month.</p>
        </div>}
      </li>)}
    </ul>
  </section>;
}
