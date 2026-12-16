import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Trophy } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { TopScoreBoard } from "@/components/games/top-score-board";
import { TRACKS } from "@/games/waffle-dash/tracks";
import { waffleDashTopScoresOptions } from "@/lib/waffle-dash-records";

const TITLE = "Top Scores — TRS Games";
const DESCRIPTION = "The top 10 times for each members-only game in The Reference Vault.";

export const Route = createFileRoute("/_authenticated/games/top-scores")({
  loader: ({ context }) => Promise.all(TRACKS.map((track) => context.queryClient.ensureQueryData(waffleDashTopScoresOptions(track.id)))),
  errorComponent: () => <p className="p-6">Top scores could not load. Please refresh.</p>,
  notFoundComponent: () => <p className="p-6">Page not found.</p>,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;800;900&display=swap" }],
  }),
  component: TopScoresPage,
});

function TopScoresPage() {
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-6xl px-5 py-12 md:px-6 md:py-20">
      <header className="border-b border-border pb-8">
        <Link to="/games" className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"><ArrowLeft aria-hidden className="size-4" />Back to Games</Link>
        <h1 className="games-title mt-4 flex items-center gap-4 font-display text-5xl font-semibold tracking-widest sm:text-6xl"><Trophy aria-hidden className="size-10 shrink-0 sm:size-12" />TOP SCORES</h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">The 10 fastest members in each game. Each member appears once per track, with their best run.</p>
      </header>
      <section aria-labelledby="waffle-dash-scores" className="py-10">
        <h2 id="waffle-dash-scores" className="font-display text-3xl font-semibold uppercase tracking-widest">Waffle Dash</h2>
        <div className="mt-6 grid gap-8 lg:grid-cols-2">
          {TRACKS.map((track) => <TopScoreBoard key={track.id} trackId={track.id} name={track.name} />)}
        </div>
      </section>
    </main>
  </AccountFrame>;
}
