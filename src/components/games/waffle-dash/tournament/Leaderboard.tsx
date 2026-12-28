import { DEFAULT_CHARACTER_ID, resolveCharacterId } from "@/games/waffle-dash/characters";
import { formatTime } from "@/games/waffle-dash/party";
import { RACES_EACH, standings, type Entrant, type TournamentStatus } from "@/games/waffle-dash/tournament";
import { cn } from "@/lib/utils";
import { CharacterAvatar } from "../ui";

function note(e: Entrant, status: TournamentStatus): string {
  if (status === "open") return "Ready to race";
  if (e.racing) return `Racing now · race ${e.racesUsed} of ${RACES_EACH}`;
  if (e.current) return `Up now · ${e.racesUsed} of ${RACES_EACH} races done`;
  if (e.done || status !== "running") return e.timesMs.length === 0 ? "No time set" : "Finished";
  return "Waiting for their turn";
}

/** Every racer's best time and place: shortest first, longest last. */
export function Leaderboard({ entrants, status }: { entrants: readonly Entrant[]; status: TournamentStatus }) {
  const rows = standings(entrants);
  return (
    <section aria-labelledby="wd-leaderboard" className="wd-card min-w-0 overflow-hidden rounded-3xl border-[3px] border-foreground bg-card shadow-chunk">
      <h2 id="wd-leaderboard" className="border-b-[3px] border-foreground bg-primary px-4 py-2.5 font-display text-xl uppercase tracking-wide text-primary-foreground">
        Leaderboard
      </h2>
      {rows.length === 0 ? (
        <p className="p-4 text-sm">Nobody has joined yet.</p>
      ) : (
        <ol className="divide-y-2 divide-foreground/15">
          {rows.map(({ place, entrant: e }) => (
            <li
              key={e.position}
              data-testid="leaderboard-row"
              className={cn("grid grid-cols-[2rem_auto_minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-2.5", e.me && "bg-secondary/35", e.current && "outline-3 -outline-offset-3 outline-primary")}
            >
              <span className="font-display text-xl tabular-nums" aria-label={place === null ? "No place yet" : `Place ${place}`}>{place ?? "–"}</span>
              <CharacterAvatar characterId={e.characterId ? resolveCharacterId(e.characterId) : DEFAULT_CHARACTER_ID} size={34} />
              <span className="min-w-0">
                <span className="block truncate font-display text-base leading-tight">{e.name}{e.me ? " (you)" : ""}</span>
                <span className="block truncate text-xs text-muted-foreground">{note(e, status)}</span>
                {e.timesMs.length > 0 && (
                  <span className="block truncate text-xs tabular-nums text-muted-foreground">{e.timesMs.map((t) => formatTime(t)).join(" · ")}</span>
                )}
              </span>
              <span className="shrink-0 font-display text-lg tabular-nums">{e.bestMs === null ? "—" : formatTime(e.bestMs)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
