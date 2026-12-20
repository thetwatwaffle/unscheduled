import { Link } from "@tanstack/react-router";
import { MarketCard } from "./market-card";
import { formatUsd } from "@/lib/market-math";
export function ProductGrid({ products, twoWide = false }: { twoWide?: boolean; products: { id: string; name: string; imageUrl: string | null; average_rating: number; review_count: number; lowest_price: number | null; vendor_name?: string }[] }) {
  return <ul className={`mt-6 grid grid-cols-2 gap-4 ${twoWide ? "" : "lg:grid-cols-4"}`}>{products.map((p) => <li key={p.id}><Link to="/market/product/$productId" params={{ productId: p.id }} className="block h-full"><MarketCard imageUrl={p.imageUrl} name={p.name}>{p.vendor_name && <p className="mt-1 break-words text-xs text-muted-foreground">{p.vendor_name}</p>}<p className="mt-2 text-sm">{p.lowest_price === null ? "No prices listed" : `From ${formatUsd(p.lowest_price)}`}</p><p className="mt-1 text-xs text-muted-foreground">{p.review_count ? `★ ${p.average_rating.toFixed(1)} (${p.review_count})` : "No reviews"}</p></MarketCard></Link></li>)}</ul>;
}
