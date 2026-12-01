import type { ReactNode } from "react";
import { ImageOff } from "lucide-react";

/** Shared card: picture on top, name underneath. Used for vendors and listings. */
export function MarketCard({ imageUrl, name, round = false, children }: { imageUrl: string | null; name: string; round?: boolean; children?: ReactNode }) {
  return <div className="group flex h-full flex-col items-center rounded-lg border border-border bg-card p-4 text-center transition-colors hover:border-primary">
    <div className={`flex aspect-square w-full items-center justify-center overflow-hidden bg-muted ${round ? "rounded-full" : "rounded-md"}`}>
      {imageUrl ? <img src={imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff aria-hidden className="h-8 w-8 text-muted-foreground" />}
    </div>
    <p className="mt-3 w-full break-words font-medium">{name}</p>
    {children}
  </div>;
}

export function Stars({ value, className = "" }: { value: number; className?: string }) {
  return <span className={`text-primary ${className}`} aria-label={`${value} out of 5 stars`}>{"★".repeat(value)}<span className="text-muted-foreground">{"★".repeat(5 - value)}</span></span>;
}
