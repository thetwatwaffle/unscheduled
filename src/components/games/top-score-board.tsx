import { useSuspenseQuery } from "@tanstack/react-query";
import { formatTime } from "@/games/waffle-dash/party";
import { waffleDashTopScoresOptions } from "@/lib/waffle-dash-records";

/** One track's top 10, dressed in Waffle Dash's palette through its scope class. */
export function TopScoreBoard({ trackId, name }: { trackId: string; name: string }) {
  const { data: scores } = useSuspenseQuery(waffleDashTopScoresOptions(trackId));
  return <article className="waffle-dash min-w-0 overflow-hidden rounded-3xl border-[3px] border-foreground bg-card shadow-chunk">
    <h3 className="border-b-[3px] border-foreground bg-primary px-5 py-3 font-display text-2xl uppercase tracking-wide text-primary-foreground">{name}</h3>
    {scores.length === 0
      ? <p className="p-5 text-sm">No times yet. Finish a race to claim the first spot.</p>
      : <ol aria-label={`${name} top 10`} className="divide-y-2 divide-foreground/15">
          {scores.map((s) => <li key={s.rank} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
            <span className="font-display text-xl tabular-nums">{s.rank}</span>
            <span className="min-w-0">
              <span className="block truncate font-display text-lg">{s.username}</span>
              <span className="block truncate text-xs text-muted-foreground">{s.characterName}</span>
            </span>
            <span className="shrink-0 font-display text-lg tabular-nums">{formatTime(s.timeMs)}</span>
          </li>)}
        </ol>}
  </article>;
}
