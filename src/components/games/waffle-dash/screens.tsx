import { useRef, useState, type FormEvent, type ReactNode } from "react";

import {
  canStart,
  characterIdOf,
  lookIdOf,
  checkName,
  formatGap,
  formatTime,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  rankings,
  runVerdict,
  trackIdOf,
  type Party,
  type Player,
  type Ranking,
} from "@/games/waffle-dash/party";
import type { AccountRecord } from "@/games/waffle-dash/records";
import { cn } from "@/lib/utils";
import { getCharacter } from "@/games/waffle-dash/characters";
import { getTrackDef, TRACKS } from "@/games/waffle-dash/tracks";
import { OUTFIT_SLOTS } from "@/games/waffle-dash/outfits";
import { ArcadeButton, CharacterAvatar, CharacterPicker, OutfitPicker, Confetti, ItemIcon, SoundButton, WaffleHero } from "./ui";

export const LOCAL_NOTE =
  "Pass-and-play on one device. Only your own best time is saved to your TRS account; other players and their times stay in this browser on this device — there is no online multiplayer.";

const linkBtn = "font-extrabold underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60";

/** The signed-in member's stored best. Never shown for local guest players. */
function AccountBest({ account, className }: { account: AccountRecord; className?: string }) {
  return (
    <p className={cn("rounded-2xl bg-muted px-3 py-2 text-center text-sm", className)} data-testid="account-best">
      {account.load === "loading" ? (
        "Loading your best time…"
      ) : account.load === "error" ? (
        <>
          Couldn&apos;t load your account best.{" "}
          <button type="button" className={linkBtn} onClick={account.retryLoad}>
            Retry
          </button>
        </>
      ) : account.bestMs === null ? (
        "No account best yet."
      ) : (
        <>
          Your account best: <strong className="font-display text-lg tabular-nums">{formatTime(account.bestMs)}</strong>
        </>
      )}
      {account.save.status === "failed" && (
        <span className="mt-1 block text-destructive" data-testid="account-unsaved">
          Your run of {formatTime(account.save.timeMs)} is not saved to your account.{" "}
          <button type="button" className={linkBtn} onClick={account.retrySave}>
            Try saving again
          </button>
        </span>
      )}
    </p>
  );
}

/** Says "saved" only after the database confirmed it. */
function AccountSave({ account }: { account: AccountRecord }) {
  const s = account.save;
  if (s.status === "idle") return null;
  return (
    <p className={cn("mt-3 rounded-2xl bg-muted px-3 py-2 text-sm", (s.status === "failed" || s.status === "rejected") && "text-destructive")} role="status" data-testid="account-save">
      {s.status === "saving" ? (
        "Saving to your TRS account…"
      ) : s.status === "saved" ? (
        "New account best — saved to your TRS account."
      ) : s.status === "kept" ? (
        `Your account best still stands: ${formatTime(s.bestMs)}.`
      ) : s.status === "view-as" ? (
        "Runs are not saved while viewing as a member."
      ) : s.status === "rejected" ? (
        "The site couldn't confirm this run's timing, so it wasn't saved to your account."
      ) : (
        <>
          Not saved to your account.{" "}
          <button type="button" className={linkBtn} onClick={account.retrySave}>
            Try saving again
          </button>
        </>
      )}
    </p>
  );
}

/** `clear` leaves room for the "Games" link on screens whose content starts in the top-left corner. */
function Shell({ children, wide = false, clear = false }: { children: ReactNode; wide?: boolean; clear?: boolean }) {
  return (
    <main
      data-wd-screen
      tabIndex={-1}
      className="bg-gingham flex min-h-dvh flex-col items-center px-4 focus-visible:outline-hidden"
      style={{
        paddingTop: clear ? "calc(4.25rem + env(safe-area-inset-top))" : "max(1.25rem, env(safe-area-inset-top))",
        paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
      }}
    >
      <div className={cn("my-auto w-full", wide ? "max-w-2xl" : "max-w-md")}>{children}</div>
    </main>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("wd-card rounded-3xl border-[3px] border-foreground bg-card p-4 shadow-chunk sm:p-5", className)}>
      {children}
    </section>
  );
}

function Logo({ small = false, tagline = TRACKS[0]?.tagline }: { small?: boolean; tagline?: string | undefined }) {
  return (
    <header className="flex flex-col items-center text-center">
      <WaffleHero size={small ? 96 : 150} />
      <h1 className={cn("arcade-title leading-none text-secondary uppercase", small ? "text-4xl" : "text-6xl sm:text-7xl")}>
        Waffle Dash
      </h1>
      <p
        className={cn(
          "wd-bevel mt-3 rounded-full border-[3px] border-foreground bg-primary px-4 py-1 font-display tracking-wide text-primary-foreground uppercase shadow-chunk-sm",
          small ? "text-xs" : "text-sm sm:text-base",
        )}
      >
        {tagline}
      </p>
    </header>
  );
}

const iconBtn =
  "wd-bevel flex size-11 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-card text-foreground shadow-chunk-sm transition-transform active:translate-y-0.5 disabled:opacity-30 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60";

// ----------------------------------------------------------------------------------------
// Lobby
// ----------------------------------------------------------------------------------------
export function Lobby({
  party,
  memberId,
  account,
  racesFinished = 0,
  soundOn,
  onToggleSound,
  onAdd,
  onRemove,
  onMove,
  onCharacter,
  onOutfit,
  onTrack,
  onStart,
  onClear,
  onHelp,
}: {
  party: Party;
  memberId: string;
  /** Picks the course for the whole party. Without it the track cannot be changed. */
  onTrack?: ((trackId: string) => void) | undefined;
  onCharacter: (id: string, characterId: string) => void;
  /** Present only when the member owns the outfit pack for the character they race as. */
  onOutfit?: ((outfitId: string | null) => void) | undefined;
  account?: AccountRecord | undefined;
  /** The signed-in member's finished races; decides whether the secret character is listed. */
  racesFinished?: number;
  soundOn: boolean;
  onToggleSound: () => void;
  onAdd: (name: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onStart: () => void;
  onClear: () => void;
  onHelp: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** Spoken to screen readers when the list changes. */
  const [note, setNote] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const picking = party.players.find((p) => p.id === pickFor);
  const [outfitOpen, setOutfitOpen] = useState(false);
  const member = party.players.find((p) => p.id === memberId);
  const count = (n: number) => `${n} ${n === 1 ? "player" : "players"}`;
  const full = party.players.length >= MAX_PLAYERS;
  const ready = canStart(party);
  const track = getTrackDef(trackIdOf(party));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const check = checkName(party, name);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    onAdd(check.name);
    setName("");
    setError(null);
    setNote(`${check.name} added. ${count(party.players.length + 1)}.`);
    // keep typing: the next name goes straight in, whether Add was tapped or Enter pressed
    inputRef.current?.focus();
  };
  const remove = (p: Player) => {
    onRemove(p.id);
    setNote(`${p.name} removed. ${count(party.players.length - 1)}.`);
    // the row and its buttons are about to vanish; park focus somewhere that still exists
    inputRef.current?.focus({ preventScroll: true });
  };
  const move = (p: Player, i: number, dir: -1 | 1) => {
    onMove(p.id, dir);
    setNote(`${p.name} now runs ${i + 1 + dir} of ${party.players.length}.`);
  };

  return (
    <Shell>
      <Logo tagline={track.tagline} />
      <Card className="mt-6">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl uppercase">Who&apos;s racing?</h2>
          <p className="text-sm text-muted-foreground tabular-nums" data-testid="player-count">
            {party.players.length}/{MAX_PLAYERS}
          </p>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">Your TRS username is ready to race. Start now, or add other players below.</p>
        <form onSubmit={submit} className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <label htmlFor="player-name" className="sr-only">
            Additional player name
          </label>
          <input
            id="player-name"
            ref={inputRef}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            maxLength={MAX_NAME_LENGTH}
            disabled={full}
            placeholder={full ? "Table is full" : "Add another player (optional)"}
            autoComplete="off"
            enterKeyHint="done"
            aria-describedby={error ? "name-error" : undefined}
            aria-invalid={error ? true : undefined}
            className="wd-well min-h-12 min-w-0 rounded-2xl border-[3px] border-foreground bg-background px-4 text-lg font-extrabold placeholder:text-muted-foreground focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-hidden disabled:opacity-50"
          />
          <ArcadeButton type="submit" variant="butter" disabled={full}>
            Add
          </ArcadeButton>
        </form>
        {error && (
          <p id="name-error" role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}

        {party.players.length === 0 ? (
          <p className="mt-4 rounded-2xl border-[3px] border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            Add {MIN_PLAYERS} to {MAX_PLAYERS} players. Everyone races the same course.
          </p>
        ) : (
          <ol className="mt-4 space-y-2" aria-label="Players in running order">
            {party.players.map((p, i) => (
              <li
                key={p.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-2xl bg-muted py-1.5 pr-1.5 pl-1.5"
              >
                <button
                  type="button"
                  className={cn(iconBtn, "relative")}
                  onClick={() => setPickFor(p.id)}
                  aria-label={`Character for ${p.name}: ${getCharacter(p.characterId).name}. Change`}
                >
                  <CharacterAvatar characterId={lookIdOf(p)} size={34} />
                  <span
                    aria-hidden
                    className="absolute -top-2 -left-2 flex size-5 items-center justify-center rounded-full border-2 border-foreground bg-secondary font-display text-[11px] leading-none tabular-nums"
                  >
                    {i + 1}
                  </span>
                </button>
                <span className="min-w-0">
                  <span className="block truncate text-lg leading-tight font-extrabold">{p.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{getCharacter(p.characterId).name}</span>
                  {onOutfit && p.id === memberId && (
                    <button type="button" className={cn(linkBtn, "block truncate text-xs")} onClick={() => setOutfitOpen(true)}>
                      Outfit: {OUTFIT_SLOTS.find((o) => o.id === p.outfitId)?.name ?? "None"} · Change
                    </button>
                  )}
                </span>
                <span className="flex gap-1">
                  <button type="button" className={iconBtn} disabled={i === 0} onClick={() => move(p, i, -1)} aria-label={`Move ${p.name} up`}>
                    <Chevron up />
                  </button>
                  <button
                    type="button"
                    className={iconBtn}
                    disabled={i === party.players.length - 1}
                    onClick={() => move(p, i, 1)}
                    aria-label={`Move ${p.name} down`}
                  >
                    <Chevron />
                  </button>
                  <button type="button" className={cn(iconBtn, "text-destructive")} disabled={p.id === memberId} onClick={() => remove(p)} aria-label={`Remove ${p.name}`}>
                    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" aria-hidden>
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </span>
              </li>
            ))}
          </ol>
        )}

        <fieldset className="mt-5">
          <legend className="font-display text-sm tracking-wide text-muted-foreground uppercase">Track</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {TRACKS.map((t) => {
              const on = t.id === track.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    if (on) return;
                    onTrack?.(t.id);
                    setNote(`Track: ${t.name}.`);
                  }}
                  className={cn(
                    "wd-bevel flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-2xl border-[3px] border-foreground px-2 py-2 text-center shadow-chunk-sm transition-transform active:translate-y-0.5 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60",
                    on ? "bg-secondary text-secondary-foreground" : "bg-card text-foreground",
                  )}
                >
                  <span className="flex items-center gap-1" aria-hidden>
                    <ItemIcon kind="jam" size={26} trackId={t.id} />
                    <ItemIcon kind="bacon" size={26} trackId={t.id} />
                    <ItemIcon kind="butter" size={26} trackId={t.id} />
                  </span>
                  <span className="font-display text-base leading-tight uppercase">{t.name}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-center text-xs text-muted-foreground" data-testid="track-blurb">
            {track.blurb}
          </p>
        </fieldset>

        <ArcadeButton variant="primary" size="xl" className="mt-5 w-full" disabled={!ready} onClick={onStart}>
          Start race
        </ArcadeButton>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {ready
            ? party.players.length === 1
              ? "Solo run, about 45 seconds. Beat your own best time."
              : `${party.players.length} runners, one device, about 45 seconds each. Fastest time wins.`
            : "Add a player to start."}
        </p>
        {account && <AccountBest account={account} className="mt-3" />}
        <p className="sr-only" role="status">
          {note}
        </p>
      </Card>
      {outfitOpen && onOutfit && member && (
        <OutfitPicker
          characterId={characterIdOf(member)}
          selectedOutfitId={member.outfitId ?? null}
          onClose={() => setOutfitOpen(false)}
          onPick={(outfitId) => {
            onOutfit(outfitId);
            setNote(outfitId ? `${member.name} wears the ${OUTFIT_SLOTS.find((o) => o.id === outfitId)?.name} outfit.` : `${member.name} wears no outfit.`);
            setOutfitOpen(false);
          }}
        />
      )}
      {picking && (
        <CharacterPicker
          playerName={picking.name}
          selectedId={characterIdOf(picking)}
          racesFinished={racesFinished}
          onClose={() => setPickFor(null)}
          onPick={(characterId) => {
            onCharacter(picking.id, characterId);
            setNote(`${picking.name} races as ${getCharacter(characterId).name}.`);
            setPickFor(null);
          }}
        />
      )}

      <div className="mt-5 flex items-center justify-center gap-3">
        <ArcadeButton onClick={onHelp}>How to play</ArcadeButton>
        <SoundButton on={soundOn} onToggle={onToggleSound} />
        {party.players.length > 0 && <ArcadeButton onClick={onClear}>New party</ArcadeButton>}
      </div>
      <p className="mx-auto mt-5 max-w-sm text-center text-xs text-muted-foreground">{LOCAL_NOTE}</p>
    </Shell>
  );
}

function Chevron({ up = false }: { up?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-5", up && "rotate-180")} fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// ----------------------------------------------------------------------------------------
// Standings list shared by handoff, result and podium
// ----------------------------------------------------------------------------------------
const MEDAL = ["bg-gold", "bg-silver", "bg-bronze"];

function Standings({ rows, highlight, from = 0 }: { rows: Ranking[]; highlight?: string | null; from?: number }) {
  return (
    <ol className="space-y-1.5" start={from + 1}>
      {rows.slice(from).map((r) => (
        <li
          key={r.player.id}
          data-testid="standing-row"
          className={cn(
            "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-3 py-2",
            r.player.id === highlight ? "bg-secondary" : "bg-muted",
          )}
        >
          <span
            className={cn(
              "wd-dome flex size-8 items-center justify-center rounded-full border-[3px] border-foreground font-display text-sm tabular-nums",
              MEDAL[r.rank - 1] ?? "bg-card",
            )}
          >
            {r.rank}
          </span>
          <span className="flex min-w-0 items-center gap-1.5">
            <CharacterAvatar characterId={lookIdOf(r.player)} size={28} />
            <span className="truncate text-base font-extrabold">{r.player.name}</span>
          </span>
          <span className="font-display text-lg tabular-nums">{formatTime(r.timeMs)}</span>
        </li>
      ))}
    </ol>
  );
}

// ----------------------------------------------------------------------------------------
// Handoff
// ----------------------------------------------------------------------------------------
export function Handoff({
  party,
  player,
  account,
  onGo,
  onHelp,
  onQuit,
}: {
  party: Party;
  player: Player;
  /** Passed only when this runner is the signed-in member. */
  account?: AccountRecord | undefined;
  onGo: () => void;
  onHelp: () => void;
  onQuit: () => void;
}) {
  const rows = rankings(party);
  const target = rows[0];
  const solo = party.players.length === 1;
  return (
    <Shell>
      <Logo small tagline={getTrackDef(trackIdOf(party)).tagline} />
      <Card className="animate-pop-in mt-5 text-center">
        <p className="font-display text-sm tracking-wide text-muted-foreground uppercase">
          {solo ? "Your run" : `Runner ${party.turn + 1} of ${party.players.length} · Pass the device to`}
        </p>
        <h2 className="arcade-title mt-2 text-5xl leading-tight break-words text-secondary" data-testid="handoff-name">
          {player.name}
        </h2>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted-foreground" data-testid="handoff-character">
          <CharacterAvatar characterId={lookIdOf(player)} size={40} />
          Racing as {getCharacter(player.characterId).name}
        </p>
        <ol className="mt-3 flex flex-wrap items-center justify-center gap-1.5" aria-hidden data-testid="run-order">
          {party.players.map((p, i) => (
            <li
              key={p.id}
              className={cn(
                "rounded-full border-[3px] border-foreground",
                i === party.turn ? "h-4 w-8 bg-primary" : i < party.turn ? "size-4 bg-secondary" : "size-4 bg-card",
              )}
            />
          ))}
        </ol>
        <p className="mt-3 rounded-2xl bg-muted px-3 py-2 text-sm" data-testid="handoff-target">
          {target ? (
            <>
              Time to beat: <strong className="font-display text-lg tabular-nums">{formatTime(target.timeMs)}</strong> by{" "}
              {target.player.name}
            </>
          ) : (
            solo ? "No time on the board yet. Set your best." : "You run first, so you set the time to beat."
          )}
        </p>
        {account && <AccountBest account={account} className="mt-2" />}
        <p className="mt-3 text-sm text-muted-foreground">
          {solo
            ? "Same course every time: 3 laps, fastest time wins."
            : "Everyone else, eyes off the screen! Same course for every runner: 3 laps, fastest time wins."}
        </p>
        <ArcadeButton variant="primary" size="xl" className="mt-5 w-full" onClick={onGo}>
          I&apos;m {player.name} — Go!
        </ArcadeButton>
      </Card>
      {rows.length > 0 && (
        <Card className="mt-4">
          <h3 className="mb-2 font-display text-lg uppercase">Standings so far</h3>
          <Standings rows={rows} />
        </Card>
      )}
      <div className="mt-5 flex justify-center gap-3">
        <ArcadeButton onClick={onHelp}>How to play</ArcadeButton>
        <ArcadeButton onClick={onQuit}>End party</ArcadeButton>
      </div>
      <p className="mx-auto mt-5 max-w-sm text-center text-xs text-muted-foreground">{LOCAL_NOTE}</p>
    </Shell>
  );
}

// ----------------------------------------------------------------------------------------
// Single-run result
// ----------------------------------------------------------------------------------------
export function RunResultScreen({
  party,
  player,
  timeMs,
  account,
  next,
  onNext,
  onRetry,
}: {
  party: Party;
  player: Player;
  /** Passed only when this runner is the signed-in member. */
  account?: AccountRecord | undefined;
  timeMs: number;
  next: Player | null;
  onNext: () => void;
  onRetry: () => void;
}) {
  const rows = rankings(party);
  const v = runVerdict(party, player.id, timeMs);
  const headline = !v.setBest ? "Not this time" : v.leads ? (rows.length > 1 ? "Fastest on the table!" : party.players.length === 1 ? "New best!" : "First on the board!") : v.place <= 3 ? "On the podium!" : "Run recorded";
  const detail = !v.setBest
    ? `Your best still counts: ${formatTime(v.bestMs)}.`
    : v.leads
      ? rows.length > 1
        ? "You lead the table. Everyone after you has to beat this."
        : party.players.length === 1
          ? "That is your time to beat."
          : "First time on the board. That is the one to beat."
      : `Place ${v.place}, ${formatGap(v.behindMs)} behind ${v.leader?.name ?? "the leader"}.`;
  return (
    <Shell clear>
      <Card className="animate-pop-in text-center">
        <div className="flex justify-center">
          <WaffleHero size={96} cheer={v.leads} characterId={lookIdOf(player)} />
        </div>
        <p
          className={cn(
            "mx-auto w-fit rounded-full border-[3px] border-foreground px-4 py-0.5 font-display text-sm tracking-wide uppercase",
            v.leads ? "bg-gold" : v.setBest ? "bg-secondary" : "bg-muted",
          )}
          data-testid="run-headline"
        >
          {headline}
        </p>
        <p className="mt-3 font-display text-sm tracking-wide text-muted-foreground uppercase">{player.name} finished in</p>
        <h1 className="arcade-title mt-1 text-6xl text-secondary tabular-nums" data-testid="run-time">
          {formatTime(timeMs)}
        </h1>
        <p className="mt-3 text-sm text-muted-foreground" data-testid="run-detail">
          {detail}
        </p>
        {account && <AccountSave account={account} />}
        <ArcadeButton variant="primary" size="xl" className="mt-5 w-full" onClick={onNext}>
          {next ? `Next: ${next.name}` : "See the podium"}
        </ArcadeButton>
        <ArcadeButton className="mt-3 w-full" onClick={onRetry}>
          Run again (best time counts)
        </ArcadeButton>
      </Card>
      <Card className="mt-4">
        <h2 className="mb-2 font-display text-lg uppercase">Standings so far</h2>
        <Standings rows={rows} highlight={player.id} />
      </Card>
    </Shell>
  );
}

// ----------------------------------------------------------------------------------------
// Podium
// ----------------------------------------------------------------------------------------
// Listed winner first so screen readers and the keyboard meet 1st, 2nd, 3rd; `order` puts the
// winner in the middle of the row for everyone looking at it.
const STEPS: { rank: number; height: string; tone: string; label: string; order: string }[] = [
  { rank: 1, height: "h-36", tone: "bg-gold", label: "1st", order: "order-2" },
  { rank: 2, height: "h-24", tone: "bg-silver", label: "2nd", order: "order-1" },
  { rank: 3, height: "h-16", tone: "bg-bronze", label: "3rd", order: "order-3" },
];

export function Podium({ party, onRematch, onNewParty }: { party: Party; onRematch: () => void; onNewParty: () => void }) {
  const rows = rankings(party);
  const winner = rows[0];
  const second = rows[1];
  return (
    <Shell wide clear>
      <Confetti />
      <header className="text-center">
        <h1 className="arcade-title text-5xl text-secondary uppercase sm:text-6xl">Podium</h1>
        {winner && (
          <p className="mt-3 font-display text-xl break-words uppercase" data-testid="podium-winner">
            {winner.player.name} wins
            {second ? (second.timeMs === winner.timeMs ? " on a tie-break" : ` by ${formatGap(second.timeMs - winner.timeMs)}`) : ""}!
          </p>
        )}
        <p className="mt-1 text-sm text-muted-foreground">Fastest time wins. Ties go to whoever finished their run first.</p>
      </header>

      <ol className="mt-6 grid grid-cols-3 items-end gap-2 sm:gap-4" aria-label="Top three">
        {STEPS.map((s, i) => {
          const r = rows[s.rank - 1];
          if (!r) return <li key={s.rank} aria-hidden className={s.order} />;
          return (
            <li
              key={s.rank}
              className={cn("animate-pop-in flex min-w-0 flex-col items-center text-center", s.order)}
              style={{ animationDelay: `${(2 - i) * 0.18}s` }}
              data-testid={`podium-${s.rank}`}
            >
              {s.rank === 1 && (
                <>
                  <span className="rounded-full border-[3px] border-foreground bg-gold px-3 font-display text-xs tracking-wide uppercase">
                    Champion
                  </span>
                  <WaffleHero size={84} cheer characterId={lookIdOf(r.player)} />
                </>
              )}
              {s.rank !== 1 && <CharacterAvatar characterId={lookIdOf(r.player)} size={48} />}
              <p className="w-full truncate font-display text-xl sm:text-2xl">{r.player.name}</p>
              <p className="font-display text-base text-muted-foreground tabular-nums sm:text-lg">{formatTime(r.timeMs)}</p>
              <div
                className={cn(
                  "wd-tier mt-2 flex items-start justify-center rounded-t-2xl border-[3px] border-foreground pt-4 shadow-chunk",
                  // the winner's block stands in front of the other two
                  s.rank === 1 ? "z-10 w-[calc(100%+0.75rem)]" : "w-full",
                  s.height,
                  s.tone,
                )}
              >
                <span className="font-display text-3xl uppercase">{s.label}</span>
              </div>
            </li>
          );
        })}
      </ol>

      {rows.length > 3 && (
        <Card className="mt-8">
          <h2 className="mb-2 font-display text-lg uppercase">Rest of the table</h2>
          <Standings rows={rows} from={3} />
        </Card>
      )}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <ArcadeButton variant="primary" size="lg" onClick={onRematch}>
          Rematch, same players
        </ArcadeButton>
        <ArcadeButton variant="butter" size="lg" onClick={onNewParty}>
          New party
        </ArcadeButton>
      </div>
      <p className="mx-auto mt-5 max-w-sm text-center text-xs text-muted-foreground">{LOCAL_NOTE}</p>
    </Shell>
  );
}
