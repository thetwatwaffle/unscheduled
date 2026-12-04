import { ImageOff } from "lucide-react";
import { formatUsd } from "@/lib/market-math";

export type VendorCardDetails = { name: string; imageUrl: string | null; slogan: string; lowest_price: number | null };

export function VendorCard({ vendor, promotion }: { vendor: VendorCardDetails; promotion?: string }) {
  return <div className="group flex h-full flex-col rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary sm:p-4">
    <div className="flex min-w-0 flex-col items-center gap-3 sm:flex-row sm:gap-4">
      <div className="w-full min-w-0 sm:flex-1">
        <p className="line-clamp-2 break-words text-sm font-medium sm:text-base" title={vendor.name}>{vendor.name}</p>
        {vendor.lowest_price !== null && <p className="mt-2 text-xs text-primary">Starting at {formatUsd(vendor.lowest_price)}</p>}
        {vendor.slogan && <p className="mt-2 line-clamp-3 break-words text-xs leading-5 text-muted-foreground" title={vendor.slogan}>{vendor.slogan}</p>}
      </div>
      <div className="flex aspect-square w-full shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted sm:w-[44%]">
        {vendor.imageUrl ? <img src={vendor.imageUrl} alt="" loading="lazy" className="h-full w-full object-contain" /> : <ImageOff aria-hidden className="h-8 w-8 text-muted-foreground" />}
      </div>
    </div>
    {promotion && <p className="mt-auto pt-3 text-[10px] leading-4 text-primary">{promotion}</p>}
  </div>;
}