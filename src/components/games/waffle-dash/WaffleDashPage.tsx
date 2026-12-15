import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { WaffleDashApp } from "./WaffleDashApp";

export function WaffleDashPage() {
  // The link sits before the game and carries no z-index, so the full-screen race covers it.
  return <div className="waffle-dash relative min-h-dvh bg-background">
    <Link to="/games" className="absolute left-3 top-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[3px] border-foreground bg-card px-3 font-display text-sm uppercase tracking-wide text-foreground shadow-chunk-sm focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60">
      <ArrowLeft aria-hidden className="size-4" />Games
    </Link>
    <WaffleDashApp />
  </div>;
}
