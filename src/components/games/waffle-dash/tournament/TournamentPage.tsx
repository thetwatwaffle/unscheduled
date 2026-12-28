import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { usePrivateGameFiles } from "@/components/games/use-private-game-files";
import { supabase } from "@/integrations/supabase/client";
import { markWaffleAssetsUnavailable, setWaffleAssetUrls, WAFFLE_DASH_FILES } from "@/games/waffle-dash/assetUrls";
import { sfx } from "@/games/waffle-dash/audio";
import { DEFAULT_CHARACTER_ID } from "@/games/waffle-dash/characters";
import { outfitSheetFile, outfitSheetFilesFor } from "@/games/waffle-dash/outfit-atlases";
import { characterIdOf, enforceOutfits, formatTime, lookIdOf, parseParty, STORAGE_KEY } from "@/games/waffle-dash/party";
import type { RunLog } from "@/games/waffle-dash/replay";
import { currentRacer, MAX_TITLE_LENGTH, nextRacer, outfitsOnShow, RACES_EACH, standings, type Entrant, type Tournament } from "@/games/waffle-dash/tournament";
import { DEFAULT_TRACK_ID, getTrackDef, TRACKS } from "@/games/waffle-dash/tracks";
import { parseLookId } from "@/games/waffle-dash/outfits";
import { myAccountOptions } from "@/lib/account-queries";
import { submitWaffleDashRun } from "@/lib/waffle-dash-records";
import { outfitPacksOptions } from "@/lib/waffle-dash-outfits";
import {
  closeTournamentRace, createTournament, endTournament, joinTournament, leaveTournament, pushTournamentSteps, removeTournamentRacer,
  skipTournamentTurn, startTournament, startTournamentRace, waffleDashTournamentKey, waffleDashTournamentOptions, waffleDashTournamentsOptions,
} from "@/lib/waffle-dash-tournaments";
import { cn } from "@/lib/utils";
import { GameScreen } from "../GameScreen";
import { ArcadeButton, Confetti, ConfirmDialog } from "../ui";
import { Leaderboard } from "./Leaderboard";
import { SpectatorView } from "./SpectatorView";
import { useTournament } from "./useTournament";
import { useVoiceChat } from "@/components/voice/useVoiceChat";
import { joinTournamentVoice } from "@/lib/waffle-dash-voice.functions";
import { voiceRoomName } from "@/lib/waffle-dash-voice";
import { voicePrioritySource } from "@/lib/voice-priority-queries";
import { voiceCaptionSource } from "@/lib/voice-captions-queries";
import { VoicePanel } from "./VoicePanel";

const SOUND_KEY = "waffle-dash:sound";
const NO_PACKS: ReadonlySet<string> = new Set();
const BACK = "inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[3px] border-foreground bg-card wd-bevel px-3 font-display text-sm uppercase tracking-wide text-foreground shadow-chunk-sm focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60";
const CARD = "wd-card rounded-3xl border-[3px] border-foreground bg-card p-4 shadow-chunk";

/** How the signed-in member looks in a race: the character (and owned outfit) they last picked in Waffle Dash. */
function useMyLook(memberId: string, ownedPacks: ReadonlySet<string> | undefined) {
  const [look, setLook] = useState({ characterId: DEFAULT_CHARACTER_ID, lookId: DEFAULT_CHARACTER_ID });
  useEffect(() => {
    try {
      const party = enforceOutfits(parseParty(window.localStorage.getItem(`${STORAGE_KEY}:${memberId}`)), memberId, ownedPacks ?? NO_PACKS);
      const me = party.players.find((p) => p.id === memberId);
      if (me) setLook({ characterId: characterIdOf(me), lookId: lookIdOf(me) });
    } catch {
      // storage unavailable: race as the classic waffle
    }
  }, [memberId, ownedPacks]);
  return look;
}

export function TournamentPage({ id }: { id: string | undefined }) {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const packs = useQuery(outfitPacksOptions);
  const ownedPacks = useMemo(
    () => (packs.isPending ? undefined : new Set((packs.data ?? []).filter((p) => p.userId === account.id).map((p) => p.characterId))),
    [packs.isPending, packs.data, account.id],
  );
  const ownedKey = ownedPacks ? [...ownedPacks].sort().join(" ") : "";
  // Outfits the racers of a running tournament wear: the site lets every watcher fetch those pictures meanwhile.
  const shown = useQuery({ ...waffleDashTournamentOptions(id ?? ""), enabled: Boolean(id) });
  const shownKey = outfitsOnShow(shown.data).map((o) => outfitSheetFile(o.characterId, o.outfitId)).sort().join(" ");
  // Pictures are members-only: fetched with this member's session. Outfit sheets for packs they own, plus the ones on show.
  const fileList = useMemo(
    () => [...new Set([...WAFFLE_DASH_FILES, ...outfitSheetFilesFor(ownedKey ? ownedKey.split(" ") : []), ...(shownKey ? shownKey.split(" ") : [])])],
    [ownedKey, shownKey],
  );
  const files = usePrivateGameFiles("waffle-dash/", fileList);
  useEffect(() => {
    if (files) setWaffleAssetUrls(files);
    else if (files === null) markWaffleAssetsUnavailable();
  }, [files]);
  useEffect(() => () => sfx.pause(), []);
  const look = useMyLook(account.id, ownedPacks);

  return (
    <div className="waffle-dash wd-depth relative min-h-dvh bg-background">
      <main className="bg-gingham min-h-dvh px-4 pb-10" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
        <div className="mx-auto w-full max-w-5xl">
          <nav aria-label="Back" className="flex flex-wrap gap-2">
            {id ? (
              <Link to="/games/waffle-dash-tournament" className={BACK}><ArrowLeft aria-hidden className="size-4" />Tournaments</Link>
            ) : (
              <Link to="/games/waffle-dash" className={BACK}><ArrowLeft aria-hidden className="size-4" />Waffle Dash</Link>
            )}
          </nav>
          {id ? <TournamentRoom key={id} id={id} memberName={account.profile.display_name} look={look} /> : <TournamentList />}
        </div>
      </main>
    </div>
  );
}

/** Runs one action at a time and shows the site's own reason when it is refused. */
function useAction(after?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Please try again.");
    } finally {
      setBusy(false);
      after?.();
    }
  }, [after]);
  return { busy, error, run };
}

const STATUS_LABEL = { open: "Open to join", running: "Racing now", finished: "Finished", cancelled: "Cancelled" } as const;

function TournamentList() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { data: list } = useSuspenseQuery(waffleDashTournamentsOptions);
  const [title, setTitle] = useState("");
  const [trackId, setTrackId] = useState(DEFAULT_TRACK_ID);
  const { busy, error, run } = useAction();
  const host = () => run(async () => {
    const id = await createTournament(title, trackId);
    await client.invalidateQueries({ queryKey: waffleDashTournamentsOptions.queryKey });
    await navigate({ to: "/games/waffle-dash-tournament", search: { id } });
  });
  return (
    <>
      <header className="mt-5 text-center">
        <h1 className="arcade-title text-5xl leading-none text-secondary uppercase sm:text-6xl">Tournaments</h1>
        <p className="mx-auto mt-3 max-w-xl text-sm">
          Every racer gets {RACES_EACH} races, one racer at a time. Any member can watch live, racing or not. The fastest single race wins.
        </p>
      </header>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <section aria-labelledby="wd-t-list" className="min-w-0">
          <h2 id="wd-t-list" className="font-display text-2xl uppercase">Join or watch</h2>
          {list.length === 0 ? (
            <p className={cn(CARD, "mt-3 text-sm")}>No tournaments right now. Host one to get things going.</p>
          ) : (
            <ul className="mt-3 grid gap-3">
              {list.map((t) => (
                <li key={t.id}>
                  <Link
                    to="/games/waffle-dash-tournament"
                    search={{ id: t.id }}
                    className={cn(CARD, "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60")}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-display text-xl">{t.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {getTrackDef(t.trackId).name} · hosted by {t.hostName} · {t.racers} {t.racers === 1 ? "racer" : "racers"}{t.joined ? " · you're in" : ""}
                      </span>
                    </span>
                    <span className={cn("shrink-0 rounded-full border-[3px] border-foreground px-3 py-0.5 font-display text-xs uppercase", t.status === "running" ? "bg-primary text-primary-foreground" : t.status === "open" ? "bg-secondary text-secondary-foreground" : "bg-card")}>
                      {STATUS_LABEL[t.status]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <form
          aria-labelledby="wd-t-host"
          className={cn(CARD, "min-w-0")}
          onSubmit={(e) => {
            e.preventDefault();
            void host();
          }}
        >
          <h2 id="wd-t-host" className="font-display text-2xl uppercase">Host a tournament</h2>
          <label htmlFor="wd-t-title" className="mt-3 block font-display text-sm uppercase">Name</label>
          <input
            id="wd-t-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={MAX_TITLE_LENGTH}
            placeholder="Friday raffle race"
            className="wd-well mt-1 min-h-12 w-full rounded-xl border-[3px] border-foreground bg-background px-3 text-base focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60"
          />
          <fieldset className="mt-3">
            <legend className="font-display text-sm uppercase">Track</legend>
            <div className="mt-1 grid gap-2">
              {TRACKS.map((track) => (
                <ArcadeButton key={track.id} variant={track.id === trackId ? "butter" : "plain"} aria-pressed={track.id === trackId} onClick={() => setTrackId(track.id)}>
                  {track.name}
                </ArcadeButton>
              ))}
            </div>
          </fieldset>
          {error && <p role="alert" className="mt-3 text-sm font-bold text-destructive">{error}</p>}
          <ArcadeButton type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy || title.trim().length === 0}>
            {busy ? "Setting up…" : "Host tournament"}
          </ArcadeButton>
        </form>
      </div>
    </>
  );
}

type Look = { characterId: string; lookId: string };
type Phase =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "racing"; raceId: string; raceNo: number }
  | { kind: "saving"; timeMs: number }
  | { kind: "unsaved"; raceId: string; log: string; timeMs: number };

function TournamentRoom({ id, memberName, look }: { id: string; memberName: string; look: Look }) {
  const client = useQueryClient();
  const query = useTournament(id);
  const refresh = useCallback(() => {
    void client.invalidateQueries({ queryKey: waffleDashTournamentKey(id) });
    void client.invalidateQueries({ queryKey: waffleDashTournamentsOptions.queryKey });
  }, [client, id]);
  const { busy, error, run } = useAction(refresh);
  const [ask, setAsk] = useState<null | "skip" | "end" | "cancel">(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [raceError, setRaceError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [copied, setCopied] = useState(false);
  // Voice lives here, above the race/lobby switch, so a racer stays connected while racing.
  const askVoice = useServerFn(joinTournamentVoice);
  const voicePriority = useMemo(() => voicePrioritySource(() => voiceRoomName(id)), [id]);
  const voiceCaptions = useMemo(() => voiceCaptionSource(() => voiceRoomName(id)), [id]);
  const voice = useVoiceChat(useCallback(() => askVoice({ data: { id } }), [askVoice, id]), "Voice chat is open only while the tournament is open or running.", voicePriority, voiceCaptions);
  useEffect(() => {
    try {
      const on = window.localStorage.getItem(SOUND_KEY) !== "off";
      setSoundOn(on);
      sfx.enabled = on;
    } catch {
      // storage unavailable: sound stays on
    }
  }, []);
  const toggleSound = () => setSoundOn((on) => {
    sfx.enabled = !on;
    try {
      window.localStorage.setItem(SOUND_KEY, !on ? "on" : "off");
    } catch {
      // ignore
    }
    if (!on) sfx.unlock();
    return !on;
  });

  // --- passing my race on to the watchers ------------------------------------------------
  const log = useRef<RunLog | null>(null);
  const sent = useRef(0);
  const wantAll = useRef(false);
  const racingNow = phase.kind === "racing";
  useEffect(() => {
    if (!racingNow) return;
    let stop = false;
    // A watcher who opened the page mid-race asks for the race so far.
    const channel = supabase.channel(`wd-race-${id}`, { config: { private: true } })
      .on("broadcast", { event: "sync" }, () => { wantAll.current = true; })
      .subscribe();
    void (async () => {
      while (!stop) {
        await new Promise((done) => setTimeout(done, 250));
        const current = log.current;
        if (stop || !current) continue;
        const all = wantAll.current;
        const from = all ? 0 : sent.current;
        const to = current.length;
        if (to <= from) continue;
        if (all) wantAll.current = false;
        if (await pushTournamentSteps(id, from, current.encodeRange(from, to))) sent.current = Math.max(sent.current, to);
        else if (all) wantAll.current = true;
      }
    })();
    return () => {
      stop = true;
      void supabase.removeChannel(channel);
    };
  }, [racingNow, id]);

  if (query.isPending) return <p className={cn(CARD, "mt-5 text-sm")}>Loading the tournament…</p>;
  if (query.isError) return <p role="alert" className={cn(CARD, "mt-5 text-sm")}>The tournament could not load. <button type="button" className="font-bold underline" onClick={() => void query.refetch()}>Try again</button></p>;
  const t = query.data;
  if (!t) return <p className={cn(CARD, "mt-5 text-sm")}>This tournament does not exist any more.</p>;

  const me = t.entrants.find((e) => e.me) ?? null;
  const now = currentRacer(t);
  const myTurn = Boolean(me && now && now.position === me.position);
  const track = getTrackDef(t.trackId);

  const handIn = async (raceId: string, recording: string, timeMs: number) => {
    setPhase({ kind: "saving", timeMs });
    // The site replays the recording and notes its own time; the tournament takes that time, never this device's.
    await submitWaffleDashRun(look.characterId, t.trackId, raceId, recording);
    const reply = await closeTournamentRace(id, false);
    refresh();
    if (reply === "recorded" || reply === "not_your_turn" || reply === "no_race") setPhase({ kind: "idle" });
    else setPhase({ kind: "unsaved", raceId, log: recording, timeMs });
  };
  const giveUp = async () => {
    setPhase({ kind: "saving", timeMs: 0 });
    const reply = await closeTournamentRace(id, true);
    refresh();
    setPhase({ kind: "idle" });
    if (reply === null) setRaceError("The site did not answer. Check your connection, then press the button again.");
  };
  const startRace = async () => {
    setRaceError(null);
    setPhase({ kind: "starting" });
    try {
      sfx.unlock();
      const reply = await startTournamentRace(id, look.characterId, parseLookId(look.lookId).outfitId);
      refresh();
      if (reply.status === "done") {
        setPhase({ kind: "idle" });
        return;
      }
      log.current = null;
      sent.current = 0;
      wantAll.current = false;
      setPhase({ kind: "racing", raceId: reply.raceId, raceNo: reply.raceNo });
    } catch (e) {
      setPhase({ kind: "idle" });
      setRaceError(e instanceof Error ? e.message : "The race could not be started.");
    }
  };

  if (phase.kind === "racing") {
    const { raceId, raceNo } = phase;
    return (
      <GameScreen
        key={raceId}
        playerName={memberName}
        characterId={look.lookId}
        trackId={t.trackId}
        turnLabel={`Race ${raceNo} of ${RACES_EACH}`}
        soundOn={soundOn}
        onToggleSound={toggleSound}
        noRestart
        quitLabel="Give up this race"
        onLog={(fresh) => {
          log.current = fresh;
          sent.current = 0;
        }}
        onFinish={(timeMs, recording) => {
          const current = log.current;
          // Send the last steps so watchers see the finish line.
          if (current && current.length > sent.current) void pushTournamentSteps(id, sent.current, current.encodeRange(sent.current));
          if (recording === null) void giveUp();
          else void handIn(raceId, recording, timeMs);
        }}
        onQuit={() => void giveUp()}
      />
    );
  }

  const board = standings(t.entrants);
  const winner = t.status === "finished" ? board.find((s) => s.place === 1)?.entrant ?? null : null;
  const upNext = nextRacer(t);
  let stage: ReactNode = null;
  if (t.status === "open") {
    stage = (
      <section className={CARD} aria-label="Before the start">
        <p className="font-display text-xl uppercase">Waiting for the host to start</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t.entrants.length} {t.entrants.length === 1 ? "racer has" : "racers have"} joined. Racers go in the order they joined, {RACES_EACH} races each.{me ? "" : " You can also just watch: stay on this page and the races show here."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {me
            ? <ArcadeButton disabled={busy} onClick={() => void run(() => leaveTournament(id))}>Leave</ArcadeButton>
            : <ArcadeButton variant="primary" size="lg" disabled={busy} onClick={() => void run(() => joinTournament(id))}>Join tournament</ArcadeButton>}
          <ArcadeButton
            onClick={() => {
              void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true), () => setCopied(false));
            }}
          >
            {copied ? "Link copied" : "Copy link"}
          </ArcadeButton>
        </div>
        {t.isHost && (
          <div className="mt-4 border-t-2 border-foreground/15 pt-3">
            <p className="font-display text-sm uppercase">Host controls</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <ArcadeButton variant="primary" disabled={busy || t.entrants.length === 0} onClick={() => void run(() => startTournament(id))}>Start tournament</ArcadeButton>
              <ArcadeButton disabled={busy} onClick={() => setAsk("cancel")}>Cancel</ArcadeButton>
            </div>
            {t.entrants.length > 0 && (
              <ul className="mt-3 grid gap-1.5" aria-label="Racers in running order">
                {t.entrants.map((e, i) => (
                  <li key={e.position} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm">
                    <span className="min-w-0 truncate">{i + 1}. {e.name}</span>
                    <button type="button" disabled={busy} className="min-h-9 shrink-0 rounded-lg border-2 border-foreground px-2 font-display text-xs uppercase focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-ring/60 disabled:opacity-45" onClick={() => void run(() => removeTournamentRacer(id, e.position))}>
                      Remove<span className="sr-only"> {e.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    );
  } else if (t.status === "running" && myTurn && me) {
    stage = <MyTurn me={me} phase={phase} error={raceError} onStart={() => void startRace()} onGiveUp={() => void giveUp()} onRetry={() => { if (phase.kind === "unsaved") void handIn(phase.raceId, phase.log, phase.timeMs); }} />;
  } else if (t.status === "running" && now) {
    // Every member may watch, racing or not.
    stage = <SpectatorView tournamentId={id} trackId={t.trackId} racer={now} />;
  } else if (t.status === "finished") {
    stage = (
      <section className={cn(CARD, "relative overflow-hidden text-center")} aria-label="Result">
        {winner && <Confetti className="z-0" />}
        <p className="font-display text-sm uppercase tracking-wide text-muted-foreground">Tournament finished</p>
        {winner ? (
          <>
            <p className="arcade-title mt-1 truncate text-5xl uppercase text-primary">{winner.name}</p>
            <p className="font-display text-xl">wins with {winner.bestMs === null ? "" : formatTime(winner.bestMs)}</p>
          </>
        ) : <p className="mt-1 font-display text-xl">Nobody set a time.</p>}
      </section>
    );
  } else if (t.status === "cancelled") {
    stage = <p className={cn(CARD, "text-sm")}>The host cancelled this tournament.</p>;
  }

  return (
    <>
      <header className="mt-5">
        <h1 className="arcade-title truncate text-4xl leading-tight text-secondary uppercase sm:text-5xl">{t.title}</h1>
        <p className="mt-1 text-sm">{track.name} · hosted by {t.hostName} · {STATUS_LABEL[t.status]}</p>
      </header>
      {error && <p role="alert" className="mt-3 text-sm font-bold text-destructive">{error}</p>}
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        <div className="grid min-w-0 gap-4">
          {stage}
          {t.status === "running" && (
            <p className="text-center text-sm" aria-live="polite">
              {upNext ? <>Next on the list: <strong>{upNext.name}</strong></> : "Last racer on the list."}
            </p>
          )}
          {t.status === "running" && t.isHost && (
            <section className={CARD} aria-label="Host controls">
              <p className="font-display text-sm uppercase">Host controls</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {now && !myTurn && <ArcadeButton disabled={busy} onClick={() => setAsk("skip")}>Skip {now.name}</ArcadeButton>}
                <ArcadeButton disabled={busy} onClick={() => setAsk("end")}>End tournament</ArcadeButton>
              </div>
            </section>
          )}
          <VoicePanel voice={voice} canJoin={t.status === "open" || t.status === "running"} />
        </div>
        <Leaderboard entrants={t.entrants} status={t.status} />
      </div>
      {ask && (
        <ConfirmDialog
          title={ask === "skip" ? `Skip ${now?.name ?? "this racer"}?` : ask === "end" ? "End the tournament now?" : "Cancel this tournament?"}
          confirmLabel={ask === "skip" ? "Skip racer" : ask === "end" ? "End tournament" : "Cancel tournament"}
          cancelLabel="Go back"
          onCancel={() => setAsk(null)}
          onConfirm={() => {
            const what = ask;
            setAsk(null);
            void run(() => (what === "skip" ? skipTournamentTurn(id) : endTournament(id)));
          }}
        >
          {ask === "skip"
            ? "Their turn ends now. They keep any times they already set and the next racer on the list goes."
            : ask === "end"
              ? "Nobody else gets to race. The leaderboard stays as it is now."
              : "Everyone who joined is let go and no races are run."}
        </ConfirmDialog>
      )}
    </>
  );
}

function MyTurn({ me, phase, error, onStart, onGiveUp, onRetry }: { me: Entrant; phase: Phase; error: string | null; onStart: () => void; onGiveUp: () => void; onRetry: () => void }) {
  const left = RACES_EACH - me.racesUsed;
  const waiting = phase.kind === "starting" || phase.kind === "saving";
  let body: ReactNode;
  if (phase.kind === "saving") {
    body = <p className="mt-2 text-sm" role="status">{phase.timeMs > 0 ? `Checking your race (${formatTime(phase.timeMs)})…` : "One moment…"}</p>;
  } else if (phase.kind === "unsaved") {
    body = (
      <>
        <p className="mt-2 text-sm" role="alert">Your race ({formatTime(phase.timeMs)}) has not reached the leaderboard yet. Check your connection and send it again.</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <ArcadeButton variant="primary" size="lg" onClick={onRetry}>Send it again</ArcadeButton>
          <ArcadeButton onClick={onGiveUp}>Give up this race</ArcadeButton>
        </div>
      </>
    );
  } else if (left <= 0) {
    // The third race was started but never handed in (the page was closed or reloaded).
    body = (
      <>
        <p className="mt-2 text-sm">Your last race was not finished, and all {RACES_EACH} of your races are used.</p>
        <ArcadeButton variant="primary" size="lg" className="mt-3" disabled={waiting} onClick={onGiveUp}>Finish my turn</ArcadeButton>
      </>
    );
  } else {
    body = (
      <>
        <p className="mt-2 text-sm">
          Race {me.racesUsed + 1} of {RACES_EACH}. Everyone is watching, and every race you start counts, so there are no restarts.
          {me.racing ? " Your last race was not finished, so it has been used up." : ""}
        </p>
        <ArcadeButton variant="primary" size="xl" className="mt-4" disabled={waiting} onClick={onStart}>
          {phase.kind === "starting" ? "Starting…" : "Start race"}
        </ArcadeButton>
      </>
    );
  }
  return (
    <section className={cn(CARD, "text-center")} aria-label="Your turn">
      <p className="arcade-title text-4xl uppercase text-primary">You're up!</p>
      {me.bestMs !== null && <p className="mt-1 font-display text-lg tabular-nums">Your best so far: {formatTime(me.bestMs)}</p>}
      {body}
      {error && <p role="alert" className="mt-3 text-sm font-bold text-destructive">{error}</p>}
    </section>
  );
}
