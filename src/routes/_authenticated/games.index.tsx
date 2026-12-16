import { createFileRoute, Link } from "@tanstack/react-router";
import { Gamepad2, Shirt, Trophy } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { GameTile } from "@/components/games/game-tile";
import { gameCatalog } from "@/games/catalog";

export const Route = createFileRoute("/_authenticated/games/")({
  head: () => ({
    meta: [
      { title: "Games — The Reference Standard" },
      { name: "description", content: "Members-only games inside The Reference Vault." },
      { property: "og:title", content: "TRS Games" },
      { property: "og:description", content: "Members-only games inside The Reference Vault." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;800;900&display=swap" }],
  }),
  component: GamesPage,
});

function GamesPage() {
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-6xl px-5 py-12 md:px-6 md:py-20">
      <header className="border-b border-border pb-8">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">The Reference Vault</p>
        <h1 className="games-title mt-4 flex items-center gap-4 font-display text-5xl font-semibold tracking-widest sm:text-6xl"><Gamepad2 aria-hidden className="size-10 shrink-0 sm:size-12" />GAMES</h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Members-only games, played right here inside the Vault. Pick one and press Play.</p>
        <Link to="/games/top-scores" className="mt-4 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-foreground underline-offset-4 hover:underline"><Trophy aria-hidden className="size-4" />Top scores</Link>
        <Link to="/games/outfit-shop" className="ml-6 mt-4 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-foreground underline-offset-4 hover:underline"><Shirt aria-hidden className="size-4" />Outfit shop</Link>
      </header>
      <section aria-label="Game catalog" className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-3">
        {gameCatalog.map((game, index) => <GameTile key={game.slug} game={game} first={index === 0} />)}
      </section>
      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">More games are on the way.</p>
    </main>
  </AccountFrame>;
}
