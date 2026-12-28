import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createGame, isSlipping, step, STEP, type GameState, type Input } from "@/games/waffle-dash/engine";
import { formatTime } from "@/games/waffle-dash/party";
import { Fx, Renderer, viewScale } from "@/games/waffle-dash/render";
import { StepStream } from "@/games/waffle-dash/replay";
import { entrantLook, RACES_EACH, type Entrant } from "@/games/waffle-dash/tournament";
import { LAPS } from "@/games/waffle-dash/track";
import { requestTournamentSync } from "@/lib/waffle-dash-tournaments";
import { prefersReducedMotion } from "../ui";

const IDLE: Input = { x: 0, brake: 0, boost: false, bacon: false };
/** Watchers run a little faster than real time until they are this close behind the racer. */
const CATCH_UP_STEPS = 90;
/** Further behind than this (a late arrival, a tab left in the background): jump ahead instead of replaying it all on screen. */
const JUMP_STEPS = 720;

export interface Piece { r?: unknown; f?: unknown; d?: unknown }

/** Joins a tournament's private race feed; returns how to leave it. */
export type RaceFeed = (tournamentId: string, onPiece: (piece: Piece) => void, onJoined: () => void) => () => void;

const liveFeed: RaceFeed = (tournamentId, onPiece, onJoined) => {
  const channel = supabase.channel(`wd-race-${tournamentId}`, { config: { private: true } })
    .on("broadcast", { event: "steps" }, (message) => onPiece((message["payload"] ?? {}) as Piece))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") onJoined();
    });
  return () => void supabase.removeChannel(channel);
};

/**
 * Shows the race now being run. The racer's device passes on the buttons it pressed and this device plays
 * them through the same race engine, so watchers see the real race. Looks only: nothing here decides a time.
 */
export function SpectatorView({ tournamentId, trackId, racer, connect = liveFeed }: { tournamentId: string; trackId: string; racer: Entrant; connect?: RaceFeed }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const feed = useRef<((piece: Piece) => void) | null>(null);
  const joined = useRef(false);
  const whenJoined = useRef<(() => void) | null>(null);
  const [stage, setStage] = useState<"ready" | "running" | "finished">("ready");
  const [lap, setLap] = useState(1);
  const [finishMs, setFinishMs] = useState<number | null>(null);

  // One join per tournament; each race plugs its own listener into `feed`.
  useEffect(() => {
    joined.current = false;
    const leave = connect(tournamentId, (piece) => feed.current?.(piece), () => {
      joined.current = true;
      whenJoined.current?.();
    });
    return () => {
      joined.current = false;
      leave();
    };
  }, [tournamentId, connect]);

  const racing = racer.racing;
  const raceNo = racer.racesUsed;
  // The racer's paid outfit shows too: the page fetches its picture while the tournament runs.
  const look = entrantLook(racer);
  useEffect(() => {
    if (!racing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !ctx) return;
    setStage("ready");
    setLap(1);
    setFinishMs(null);
    const game: GameState = createGame({ trackId });
    const stream = new StepStream();
    const renderer = new Renderer(ctx, look, trackId);
    const fx = new Fx();
    fx.reduced = prefersReducedMotion();

    let lastAsk = 0;
    const ask = () => {
      const now = Date.now();
      if (now - lastAsk < 2500) return;
      lastAsk = now;
      void requestTournamentSync(tournamentId);
    };
    feed.current = (piece) => {
      if (piece.r !== raceNo || typeof piece.f !== "number" || typeof piece.d !== "string") return;
      // Missing earlier steps (opened mid-race, or a dropped piece): ask the racer's device for the race so far.
      if (stream.accept(piece.f, piece.d) === "gap") ask();
    };
    // Whoever opens the page mid-race has missed the start, so always ask once.
    if (joined.current) ask();
    else whenJoined.current = ask;

    let w = 1;
    let h = 1;
    let dpr = 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let played = 0;
    let acc = 0;
    let shownCs = -1;
    let shownProgress = -1;
    let shownLap = 1;
    let shownStage: GameState["status"] = "countdown";
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (game.status === "countdown") {
        if (stream.length > 0) {
          // The racer is already past GO: skip what is left of the countdown here.
          for (let guard = 0; game.status === "countdown" && guard < 2000; guard++) step(game, IDLE);
        } else {
          acc += dt;
          while (acc >= STEP && game.status === "countdown") {
            step(game, IDLE);
            acc -= STEP;
          }
        }
        game.events.length = 0;
        if (game.status !== "countdown") acc = 0;
      } else if (game.status === "running") {
        const backlog = stream.length - played;
        if (backlog <= 0) acc = 0; // waiting for the racer (paused, or the next piece is on its way)
        else {
          acc += dt;
          let n = Math.floor(acc / STEP);
          acc -= n * STEP;
          if (backlog > JUMP_STEPS) n = backlog - CATCH_UP_STEPS / 2;
          else if (backlog > CATCH_UP_STEPS) n *= 2;
          n = Math.min(n, backlog);
          for (let i = 0; i < n && game.status === "running"; i++) {
            step(game, stream.inputAt(played));
            played++;
            game.events.length = 0;
          }
        }
      }
      const moving = game.status === "running" && stream.length > played;
      const sc = viewScale(w, h);
      const pace = moving ? game.p.speed / game.baseSpeed : 0;
      fx.stride += (Math.min(1.25, pace * 1.05) - fx.stride) * Math.min(1, dt * 9);
      fx.run += dt * (5 + pace * 9);
      if (isSlipping(game) && moving) fx.spin += dt * 17;
      else if (fx.spin !== 0) {
        fx.spin %= Math.PI * 2;
        fx.spin += (Math.PI * 2 - fx.spin) * Math.min(1, dt * 12);
        if (Math.PI * 2 - fx.spin < 0.05) fx.spin = 0;
      }
      fx.update(dt, moving ? game.p.speed * sc : 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.draw(ctx, w, h, game, fx, now / 1000);

      // The clock and bar are written straight to the page; React re-renders only on a lap or status change.
      const cs = Math.floor(game.elapsed * 100 + 1e-6);
      if (cs !== shownCs) {
        shownCs = cs;
        if (clockRef.current) clockRef.current.textContent = (cs / 100).toFixed(2);
      }
      const progress = Math.min(100, Math.floor((game.p.dist / game.total) * 100));
      if (progress !== shownProgress) {
        shownProgress = progress;
        if (barRef.current) barRef.current.style.width = `${progress}%`;
      }
      if (game.lap !== shownLap) {
        shownLap = game.lap;
        setLap(game.lap);
      }
      if (game.status !== shownStage) {
        shownStage = game.status;
        setStage(game.status === "countdown" ? "ready" : game.status);
        if (game.status === "finished") setFinishMs(game.finishMs);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      feed.current = null;
      whenJoined.current = null;
    };
  }, [tournamentId, trackId, look, racing, raceNo]);

  return (
    <section aria-label="Live race" className="wd-card relative mx-auto aspect-[440/620] max-h-[68dvh] w-full max-w-md overflow-hidden rounded-3xl border-[3px] border-foreground bg-foreground shadow-chunk">
      {racing ? (
        <>
          <canvas ref={canvasRef} className="absolute inset-0 size-full" role="img" aria-label={`${racer.name} racing`} />
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-1.5 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate rounded-full border-[3px] border-foreground bg-card px-3 py-0.5 font-display text-sm uppercase">{racer.name}</span>
              <span className="shrink-0 rounded-full border-[3px] border-foreground bg-secondary px-3 py-0.5 font-display text-sm uppercase tabular-nums text-secondary-foreground">
                <span ref={clockRef}>0.00</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 font-display text-xs uppercase text-card">
              <span className="rounded-full bg-foreground/70 px-2.5 py-0.5">Race {raceNo} of {RACES_EACH}</span>
              <span className="rounded-full bg-foreground/70 px-2.5 py-0.5">Lap {Math.min(lap, LAPS)} of {LAPS}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full border-2 border-foreground bg-card">
              <div ref={barRef} className="h-full bg-primary" style={{ width: "0%" }} />
            </div>
          </div>
          {stage === "ready" && (
            <p className="pointer-events-none absolute inset-x-0 top-[55%] mx-auto w-fit max-w-[90%] truncate rounded-full border-[3px] border-foreground bg-card px-5 py-1 font-display text-lg uppercase shadow-chunk-sm">
              {racer.name} is on the start line
            </p>
          )}
          {stage === "finished" && finishMs !== null && (
            <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-foreground/35">
              <div className="animate-pop-in text-center">
                <p className="arcade-title text-5xl text-secondary uppercase">Finish!</p>
                <p className="arcade-title mt-2 text-3xl text-card tabular-nums">{formatTime(finishMs)}</p>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-card p-6 text-center">
          <p className="font-display text-sm uppercase tracking-wide text-muted-foreground">Up next</p>
          <p className="arcade-title max-w-full truncate text-4xl uppercase text-primary">{racer.name}</p>
          <p className="text-sm text-muted-foreground">
            {racer.racesUsed >= RACES_EACH ? "Finishing their turn…" : `Getting ready for race ${racer.racesUsed + 1} of ${RACES_EACH}. The race shows here as soon as it starts.`}
          </p>
        </div>
      )}
    </section>
  );
}
