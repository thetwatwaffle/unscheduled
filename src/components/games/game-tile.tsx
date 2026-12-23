import { Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import type { GameEntry } from "@/games/catalog";

/** One catalog tile, dressed in the game's own palette through its scope class. */
export function GameTile({ game, first, coverUrl }: { game: GameEntry; first: boolean; coverUrl: string | undefined }) {
  const frame = game.cover.shape === "box" ? "aspect-[10/11] p-3" : game.cover.shape === "poster" ? "aspect-[3/4] p-3" : "aspect-[4/3] p-6";
  return <article className={`${game.themeClass} game-tile flex min-w-0 flex-col overflow-hidden rounded-3xl border-[3px] border-foreground bg-card shadow-chunk`}>
    {/* The cover is members-only and arrives after the page; the box keeps its place meanwhile. */}
    {!coverUrl ? <div aria-hidden className={`${frame} w-full border-b-[3px] border-foreground bg-secondary`} /> : <img
      src={coverUrl}
      alt={game.cover.alt}
      width={game.cover.width}
      height={game.cover.height}
      {...(first ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
      className={`${frame} w-full border-b-[3px] border-foreground bg-secondary object-contain`}
    />}
    <div className="flex flex-1 flex-col p-5">
      <h2 className="arcade-title text-4xl uppercase leading-none text-secondary">{game.title}</h2>
      <p className="mt-3 self-start rounded-full border-[3px] border-foreground bg-primary px-3 py-0.5 font-display text-xs uppercase tracking-wide text-primary-foreground">{game.tagline}</p>
      <p className="mt-4 text-sm leading-6">{game.description}</p>
      <p className="mt-2 text-xs text-muted-foreground">{game.players}</p>
      <Link
        to={game.to}
        aria-label={`Play ${game.title}`}
        className="mt-5 inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-[3px] border-foreground bg-primary px-5 font-display text-2xl uppercase tracking-wide text-primary-foreground shadow-chunk transition-transform select-none active:translate-y-1 active:shadow-chunk-sm focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60"
      >
        <Play aria-hidden className="size-6 fill-current" />Play
      </Link>
    </div>
  </article>;
}
